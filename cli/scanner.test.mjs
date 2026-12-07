import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  redactSecrets,
  parseProjectNameFromSlug,
  scanMemoryFiles,
  buildWorkSummary,
} from './scanner.js';
import { syncMemoriesToMemwyre } from './sync.js';

test('redactSecrets masks API keys, Memwyre keys, GitHub tokens, and Bearer tokens', () => {
  const input = [
    'OPENAI_API_KEY=sk-1234567890abcdef123456',
    'MEMWYRE=mw_sk_abcdef1234567890',
    'BV=bv_sk_abcdef1234567890',
    'GH=ghp_abcdefghijklmnopqrstuvwxyz123456',
    'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test',
    'Authorization:Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9+test/==',
    'MEMWYRE_API_KEY="mw_secret_token_999"',
  ].join('\n');

  const out = redactSecrets(input);
  assert.ok(!out.includes('sk-1234567890abcdef123456'));
  assert.ok(!out.includes('mw_sk_abcdef1234567890'));
  assert.ok(!out.includes('bv_sk_abcdef1234567890'));
  assert.ok(!out.includes('ghp_abcdefghijklmnopqrstuvwxyz123456'));
  assert.ok(!out.includes('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'));
  assert.ok(!out.includes('mw_secret_token_999'));
  assert.ok(out.includes('[REDACTED_KEY]'));
  assert.ok(out.includes('[REDACTED_TOKEN]'));
});

test('parseProjectNameFromSlug extracts readable project name and aligns with workspaceName', () => {
  assert.equal(parseProjectNameFromSlug('C--Users-himan-OneDrive-Documents-brain-vault'), 'brain-vault');
  assert.equal(
    parseProjectNameFromSlug('C--Users-himan-OneDrive-Documents-brain-vault', 'brain_vault'),
    'brain_vault'
  );
  assert.equal(parseProjectNameFromSlug('-Users-alice-projects-acme-app'), 'acme-app');
  assert.equal(parseProjectNameFromSlug('-Users-alice-myapp'), 'myapp');
  assert.equal(parseProjectNameFromSlug(''), 'Global');
});

test('scanMemoryFiles and buildWorkSummary extract workspace .md files and ignore code fences', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memwyre-scan-test-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'CLAUDE.md'),
      [
        '# Acme Project',
        '```bash',
        'echo "this fenced line should not be in summary"',
        '```',
        '- Building real-time sync engine with FastAPI and Redis',
      ].join('\n'),
      'utf8'
    );
    fs.mkdirSync(path.join(tmpDir, '.cursor', 'rules'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, '.cursor', 'rules', 'style.mdc'),
      '---\ndescription: Style\n---\n# Code Style\n- Prefer small single-purpose functions and strict TypeScript types\n',
      'utf8'
    );

    const files = scanMemoryFiles(tmpDir);
    const workspaceFiles = files.filter((f) => f.filePath.startsWith(fs.realpathSync(tmpDir)));
    assert.equal(workspaceFiles.length, 2);

    const summary = buildWorkSummary(
      [
        { key: 'claudecode', name: 'Claude Code', detected: true, configurable: true },
        { key: 'cursor', name: 'Cursor', detected: true, configurable: true },
      ],
      workspaceFiles
    );

    assert.equal(summary.totalApps, 2);
    assert.equal(summary.totalFiles, 2);
    assert.equal(summary.totalProjects, 1);
    assert.ok(summary.totalBytes > 0);
    assert.ok(summary.estimatedTokens > 0);
    assert.ok(!summary.projects[0].summary.includes('fenced line should not'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('syncMemoriesToMemwyre handles 409 project conflict, skips duplicates, and aborts on 401', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  let projectGetCount = 0;

  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : null });
    if (url.endsWith('/projects/') && (!opts.method || opts.method === 'GET')) {
      projectGetCount++;
      if (projectGetCount === 1) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response(JSON.stringify([{ id: 33, name: 'ConflictProj' }]), { status: 200 });
    }
    if (url.endsWith('/projects/') && opts.method === 'POST') {
      return new Response(JSON.stringify({ detail: 'Already exists' }), { status: 409 });
    }
    if (url.includes('/memory/?limit=200')) {
      return new Response(JSON.stringify([{ id: 1, title: 'Already Synced (OLD.md)' }]), { status: 200 });
    }
    if (url.endsWith('/memory/') && opts.method === 'POST') {
      return new Response(JSON.stringify({ id: 100 }), { status: 200 });
    }
    return new Response('Not found', { status: 404 });
  };

  try {
    const res = await syncMemoriesToMemwyre({
      apiBase: 'https://example.test/api/v1',
      token: 'tok_test',
      files: [
        {
          fileName: 'OLD.md',
          title: 'Already Synced',
          content: 'Old content',
          project: 'ConflictProj',
          sourceApp: 'claude-code',
        },
        {
          fileName: 'CLAUDE.md',
          title: 'Project Context',
          content: 'Working on Memwyre onboarding',
          project: 'ConflictProj',
          sourceApp: 'claude-code',
        },
      ],
    });

    assert.equal(res.syncedCount, 1);
    assert.equal(res.skippedCount, 1);
    const memPosts = calls.filter((c) => c.url.endsWith('/memory/') && c.method === 'POST');
    assert.equal(memPosts.length, 1);
    assert.equal(memPosts[0].body.project_id, 33);

    // Verify 401 aborts immediately
    globalThis.fetch = async (url, opts = {}) => {
      if (url.endsWith('/projects/') && (!opts.method || opts.method === 'GET')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes('/memory/?limit=200')) {
        return new Response('Unauthorized', { status: 401 });
      }
      if (url.endsWith('/memory/') && opts.method === 'POST') {
        return new Response('Unauthorized', { status: 401 });
      }
      return new Response('Unauthorized', { status: 401 });
    };

    const authFailRes = await syncMemoriesToMemwyre({
      apiBase: 'https://example.test/api/v1',
      token: 'bad_tok',
      files: [
        { fileName: 'A.md', title: 'A', content: 'a', project: 'Global', sourceApp: 'codex' },
        { fileName: 'B.md', title: 'B', content: 'b', project: 'Global', sourceApp: 'codex' },
      ],
    });
    assert.equal(authFailRes.authFailed, true);
    assert.equal(authFailRes.syncedCount, 0);
    assert.equal(authFailRes.skippedCount, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
