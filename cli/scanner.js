import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { execSync } from 'child_process';

const MAX_FILE_BYTES = 24 * 1024; // 24 KB cap per file to keep onboarding fast and within limits
const MAX_BRAIN_DIRS = 8; // Cap Antigravity brain sessions to most recent 8 with .md files
const MAX_PER_TOOL = 20; // Fair per-tool cap so one tool doesn't starve others
const MAX_TOTAL_FILES = 60; // Cap total files per onboarding run

const getAppData = () =>
  process.env.APPDATA ||
  (process.platform === 'darwin'
    ? path.join(os.homedir(), 'Library', 'Application Support')
    : path.join(os.homedir(), '.config'));

const getLocalAppData = () =>
  process.env.LOCALAPPDATA ||
  (process.platform === 'darwin'
    ? path.join(os.homedir(), 'Library', 'Application Support')
    : path.join(os.homedir(), '.local', 'share'));

function commandExists(cmd) {
  try {
    const checkCmd = process.platform === 'win32' ? `where ${cmd}` : `which ${cmd}`;
    execSync(checkCmd, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function existsAny(paths) {
  return paths.some((p) => {
    try {
      return Boolean(p) && fs.existsSync(p);
    } catch {
      return false;
    }
  });
}

function hasChatGPTDesktop() {
  const home = os.homedir();
  const appData = getAppData();
  const localAppData = getLocalAppData();

  if (process.platform === 'win32') {
    if (existsAny([path.join(appData, 'ChatGPT'), path.join(localAppData, 'ChatGPT')])) {
      return true;
    }
    const packagesDir = path.join(localAppData, 'Packages');
    try {
      if (fs.existsSync(packagesDir)) {
        const entries = fs.readdirSync(packagesDir);
        if (entries.some((e) => e.startsWith('OpenAI.ChatGPT-Desktop'))) {
          return true;
        }
      }
    } catch {
      // ignore permission errors
    }
    return false;
  }

  if (process.platform === 'darwin') {
    return existsAny([
      '/Applications/ChatGPT.app',
      path.join(home, 'Applications', 'ChatGPT.app'),
      path.join(appData, 'com.openai.chat'),
      path.join(appData, 'ChatGPT'),
    ]);
  }

  return existsAny([path.join(appData, 'ChatGPT')]);
}

/**
 * Detect installed AI apps and IDEs on the user's system.
 */
export function detectAiApps(cwd = process.cwd()) {
  const home = os.homedir();
  const appData = getAppData();

  const candidates = [
    {
      key: 'cursor',
      name: 'Cursor',
      configurable: true,
      detected:
        existsAny([
          path.join(home, '.cursor'),
          path.join(appData, 'Cursor'),
          path.join(cwd, '.cursor'),
        ]) || commandExists('cursor'),
      reason: '~/.cursor',
    },
    {
      key: 'claudecode',
      name: 'Claude Code',
      configurable: true,
      detected:
        existsAny([
          path.join(home, '.claude'),
          path.join(home, '.claude.json'),
          path.join(cwd, 'CLAUDE.md'),
        ]) || commandExists('claude'),
      reason: '~/.claude',
    },
    {
      key: 'claude',
      name: 'Claude Desktop',
      configurable: true,
      detected: existsAny([
        path.join(appData, 'Claude'),
        process.platform === 'darwin' ? '/Applications/Claude.app' : null,
      ]),
      reason: 'Claude Desktop config',
    },
    {
      key: 'codex',
      name: 'Codex',
      configurable: true,
      detected:
        existsAny([
          path.join(home, '.codex'),
          path.join(cwd, 'AGENTS.md'),
          path.join(cwd, 'AGENTS.override.md'),
        ]) || commandExists('codex'),
      reason: '~/.codex',
    },
    {
      key: 'antigravity',
      name: 'Antigravity',
      configurable: true,
      detected: existsAny([
        path.join(home, '.gemini', 'antigravity'),
        path.join(home, '.gemini', 'config', 'mcp_config.json'),
        path.join(home, '.gemini', 'GEMINI.md'),
        path.join(cwd, '.agents'),
        path.join(cwd, '.agent'),
      ]),
      reason: '~/.gemini/antigravity',
    },
    {
      key: 'vscode',
      name: 'VS Code',
      configurable: true,
      detected:
        existsAny([
          path.join(appData, 'Code'),
          path.join(home, '.vscode'),
          path.join(cwd, '.vscode'),
        ]) || commandExists('code'),
      reason: 'VS Code',
    },
    {
      key: 'chatgpt',
      name: 'ChatGPT Desktop',
      configurable: false,
      detected: hasChatGPTDesktop(),
      reason: 'Desktop app (connect via Chrome Extension / Web)',
    },
    {
      key: 'grokbot',
      name: 'Grok Build & Bot',
      configurable: true,
      detected: existsAny([path.join(home, '.grok')]) || commandExists('grok'),
      reason: '~/.grok',
    },
  ];

  return candidates;
}

/**
 * Redact common secrets/tokens before storing or summarizing.
 */
export function redactSecrets(text) {
  if (!text) return '';
  return text
    .replace(/\b((?:mw|bv)_sk_[A-Za-z0-9_-]{8,})\b/g, '[REDACTED_KEY]')
    .replace(/\b(sk-[A-Za-z0-9_-]{16,})\b/g, '[REDACTED_KEY]')
    .replace(/\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '[REDACTED_TOKEN]')
    .replace(/\b(xox[baprs]-[A-Za-z0-9-]{10,})\b/g, '[REDACTED_TOKEN]')
    .replace(/(Bearer\s*)[A-Za-z0-9._+/=-]{16,}/gi, '$1[REDACTED_TOKEN]')
    .replace(/(MEMWYRE_API_KEY\s*=\s*["']?)[^\s"']+(["']?)/gi, '$1[REDACTED_KEY]$2');
}

/**
 * Parse a readable project name from Claude Code / Cursor encoded project directory name.
 * Example: "C--Users-himan-OneDrive-Documents-brain-vault" -> "brain-vault" (or "brain_vault" if matching workspaceName)
 */
export function parseProjectNameFromSlug(slug, workspaceName = null) {
  if (!slug) return 'Global';
  let parsed = slug;
  const anchorMatch = slug.match(/-(?:documents|projects|repos|workspace|desktop|code|dev|src)-(.+)$/i);
  if (anchorMatch && anchorMatch[1]) {
    parsed = anchorMatch[1];
  } else {
    const parts = slug.split('-').filter(Boolean);
    parsed = parts.length >= 1 ? parts[parts.length - 1] : slug;
  }

  if (
    workspaceName &&
    parsed.toLowerCase().replace(/[-_]/g, '') === workspaceName.toLowerCase().replace(/[-_]/g, '')
  ) {
    return workspaceName;
  }
  return parsed;
}

function safeReadMarkdown(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size === 0) return null;
    let raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    if (!raw.trim()) return null;
    if (Buffer.byteLength(raw, 'utf8') > MAX_FILE_BYTES) {
      raw = Buffer.from(raw, 'utf8').subarray(0, MAX_FILE_BYTES).toString('utf8') + '\n\n...[truncated for onboarding]';
    }
    return {
      content: redactSecrets(raw),
      bytes: stat.size,
      mtimeMs: stat.mtimeMs,
    };
  } catch {
    return null;
  }
}

function extractTitle(content, filePath) {
  const lines = content.split(/\r?\n/);
  let inFrontmatter = false;
  let started = false;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!started && !trimmed) continue;
    if (!started && trimmed === '---') {
      started = true;
      inFrontmatter = true;
      continue;
    }
    started = true;
    if (inFrontmatter) {
      if (trimmed === '---') {
        inFrontmatter = false;
      }
      continue;
    }
    const hMatch = trimmed.match(/^#{1,3}\s+(.+)/);
    if (hMatch) {
      return hMatch[1].trim().slice(0, 80);
    }
  }
  return path.basename(filePath, path.extname(filePath));
}

function listFilesRecursive(dir, exts = ['.md', '.mdc'], maxDepth = 3, depth = 0) {
  const results = [];
  if (depth > maxDepth || !fs.existsSync(dir)) return results;
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.') && depth > 0) continue;
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...listFilesRecursive(fullPath, exts, maxDepth, depth + 1));
      } else if (entry.isFile() && exts.includes(path.extname(entry.name).toLowerCase())) {
        results.push(fullPath);
      }
    }
  } catch {
    // ignore unreadable directories
  }
  return results;
}

/**
 * Scan AI tool memory/context .md files across the system and current workspace.
 */
export function scanMemoryFiles(cwd = process.cwd()) {
  const home = os.homedir();
  const discovered = [];
  const seenPaths = new Set();
  const perToolCount = new Map();

  const addFile = (filePath, { sourceApp, toolLabel, project }) => {
    if (discovered.length >= MAX_TOTAL_FILES) return false;
    if ((perToolCount.get(sourceApp) || 0) >= MAX_PER_TOOL) return false;

    let normalized;
    try {
      normalized = fs.realpathSync(filePath);
    } catch {
      normalized = path.resolve(filePath);
    }
    if (seenPaths.has(normalized)) return false;

    const read = safeReadMarkdown(normalized);
    if (!read) return false;

    seenPaths.add(normalized);
    perToolCount.set(sourceApp, (perToolCount.get(sourceApp) || 0) + 1);

    const lines = read.content.split(/\r?\n/).length;
    const tokensEstimate = Math.max(1, Math.ceil(read.content.length / 4));
    const title = extractTitle(read.content, normalized);
    const hash = crypto.createHash('sha1').update(normalized).digest('hex').slice(0, 10);

    discovered.push({
      id: hash,
      filePath: normalized,
      fileName: path.basename(normalized),
      sourceApp,
      toolLabel,
      project: project || 'Global',
      title,
      content: read.content,
      bytes: read.bytes,
      lines,
      tokensEstimate,
      mtimeMs: read.mtimeMs,
    });
    return true;
  };

  const workspaceName = path.basename(path.resolve(cwd)) || 'Workspace';

  // 1. Current Workspace context & rule .md files
  const workspaceDirectFiles = [
    { file: 'CLAUDE.md', sourceApp: 'claude-code', toolLabel: 'Claude Code' },
    { file: 'CLAUDE.local.md', sourceApp: 'claude-code', toolLabel: 'Claude Code' },
    { file: path.join('.claude', 'CLAUDE.md'), sourceApp: 'claude-code', toolLabel: 'Claude Code' },
    { file: 'AGENTS.md', sourceApp: 'codex', toolLabel: 'Codex' },
    { file: 'AGENTS.override.md', sourceApp: 'codex', toolLabel: 'Codex' },
    { file: 'GEMINI.md', sourceApp: 'antigravity', toolLabel: 'Antigravity' },
    { file: 'MEMORY.md', sourceApp: 'workspace', toolLabel: 'Workspace' },
    { file: '.cursorrules', sourceApp: 'cursor', toolLabel: 'Cursor' },
    { file: path.join('.github', 'copilot-instructions.md'), sourceApp: 'vscode', toolLabel: 'VS Code' },
  ];
  for (const item of workspaceDirectFiles) {
    const full = path.join(cwd, item.file);
    if (fs.existsSync(full)) {
      addFile(full, {
        sourceApp: item.sourceApp,
        toolLabel: item.toolLabel,
        project: workspaceName,
      });
    }
  }

  for (const ruleDir of [
    { dir: path.join(cwd, '.cursor', 'rules'), sourceApp: 'cursor', toolLabel: 'Cursor' },
    { dir: path.join(cwd, '.claude', 'rules'), sourceApp: 'claude-code', toolLabel: 'Claude Code' },
    { dir: path.join(cwd, '.agents', 'rules'), sourceApp: 'antigravity', toolLabel: 'Antigravity' },
    { dir: path.join(cwd, '.agent', 'rules'), sourceApp: 'antigravity', toolLabel: 'Antigravity' },
    { dir: path.join(cwd, '.agent', 'workflows'), sourceApp: 'antigravity', toolLabel: 'Antigravity' },
  ]) {
    for (const f of listFilesRecursive(ruleDir.dir, ['.md', '.mdc'], 2)) {
      addFile(f, {
        sourceApp: ruleDir.sourceApp,
        toolLabel: ruleDir.toolLabel,
        project: workspaceName,
      });
    }
  }

  // 2. Claude Code (~/.claude/CLAUDE.md, ~/.claude/rules/*.md, ~/.claude/projects/*/memory/*.md)
  const claudeGlobal = path.join(home, '.claude', 'CLAUDE.md');
  if (fs.existsSync(claudeGlobal)) {
    addFile(claudeGlobal, {
      sourceApp: 'claude-code',
      toolLabel: 'Claude Code',
      project: 'Global',
    });
  }
  const claudeGlobalRules = path.join(home, '.claude', 'rules');
  if (fs.existsSync(claudeGlobalRules)) {
    for (const f of listFilesRecursive(claudeGlobalRules, ['.md'], 2)) {
      addFile(f, {
        sourceApp: 'claude-code',
        toolLabel: 'Claude Code',
        project: 'Global',
      });
    }
  }
  const claudeProjectsDir = path.join(home, '.claude', 'projects');
  if (fs.existsSync(claudeProjectsDir)) {
    try {
      const projDirs = fs.readdirSync(claudeProjectsDir, { withFileTypes: true });
      for (const pd of projDirs) {
        if (!pd.isDirectory()) continue;
        const projName = parseProjectNameFromSlug(pd.name, workspaceName);
        const projClaudeMd = path.join(claudeProjectsDir, pd.name, 'CLAUDE.md');
        if (fs.existsSync(projClaudeMd)) {
          addFile(projClaudeMd, {
            sourceApp: 'claude-code',
            toolLabel: 'Claude Code',
            project: projName,
          });
        }
        const memDir = path.join(claudeProjectsDir, pd.name, 'memory');
        if (!fs.existsSync(memDir)) continue;
        for (const f of listFilesRecursive(memDir, ['.md'], 2)) {
          addFile(f, {
            sourceApp: 'claude-code',
            toolLabel: 'Claude Code',
            project: projName,
          });
        }
      }
    } catch {
      // ignore
    }
  }

  // 3. Codex (~/.codex/AGENTS.md, ~/.codex/AGENTS.override.md, ~/.codex/memories/*.md)
  for (const codexFile of ['AGENTS.md', 'AGENTS.override.md']) {
    const p = path.join(home, '.codex', codexFile);
    if (fs.existsSync(p)) {
      addFile(p, {
        sourceApp: 'codex',
        toolLabel: 'Codex',
        project: 'Global',
      });
    }
  }
  const codexMemDir = path.join(home, '.codex', 'memories');
  if (fs.existsSync(codexMemDir)) {
    for (const f of listFilesRecursive(codexMemDir, ['.md'], 2)) {
      addFile(f, {
        sourceApp: 'codex',
        toolLabel: 'Codex',
        project: 'Global',
      });
    }
  }

  // 4. Antigravity (~/.gemini/GEMINI.md, knowledge/*.md, recent non-empty brain/*/*.md)
  const geminiGlobal = path.join(home, '.gemini', 'GEMINI.md');
  if (fs.existsSync(geminiGlobal)) {
    addFile(geminiGlobal, {
      sourceApp: 'antigravity',
      toolLabel: 'Antigravity',
      project: 'Global',
    });
  }
  const knowledgeDir = path.join(home, '.gemini', 'antigravity', 'knowledge');
  if (fs.existsSync(knowledgeDir)) {
    for (const f of listFilesRecursive(knowledgeDir, ['.md'], 3)) {
      addFile(f, {
        sourceApp: 'antigravity',
        toolLabel: 'Antigravity',
        project: 'Global',
      });
    }
  }
  const brainDir = path.join(home, '.gemini', 'antigravity', 'brain');
  if (fs.existsSync(brainDir)) {
    try {
      const sessionsWithMd = fs
        .readdirSync(brainDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name !== 'tempmediaStorage' && !d.name.startsWith('.'))
        .map((d) => {
          const dirPath = path.join(brainDir, d.name);
          let mdFiles = [];
          let latestMdMtime = 0;
          try {
            mdFiles = fs
              .readdirSync(dirPath, { withFileTypes: true })
              .filter(
                (f) =>
                  f.isFile() &&
                  f.name.toLowerCase().endsWith('.md') &&
                  !f.name.includes('.resolved')
              )
              .map((f) => {
                const full = path.join(dirPath, f.name);
                const st = fs.statSync(full);
                if (st.size > 0 && st.mtimeMs > latestMdMtime) {
                  latestMdMtime = st.mtimeMs;
                }
                return { path: full, size: st.size };
              })
              .filter((f) => f.size > 0);
          } catch {
            // ignore
          }
          return { name: d.name, mdFiles, latestMdMtime };
        })
        .filter((s) => s.mdFiles.length > 0)
        .sort((a, b) => b.latestMdMtime - a.latestMdMtime)
        .slice(0, MAX_BRAIN_DIRS);

      for (const sess of sessionsWithMd) {
        for (const md of sess.mdFiles) {
          // Attribute to workspaceName only if content explicitly references it; otherwise Global
          let proj = 'Global';
          try {
            const snippet = fs.readFileSync(md.path, 'utf8').slice(0, 2000).toLowerCase();
            if (workspaceName && snippet.includes(workspaceName.toLowerCase())) {
              proj = workspaceName;
            }
          } catch {
            // ignore
          }
          addFile(md.path, {
            sourceApp: 'antigravity',
            toolLabel: 'Antigravity',
            project: proj,
          });
        }
      }
    } catch {
      // ignore
    }
  }

  // 5. Cursor (~/.cursor/rules/*.{md,mdc} and ~/.cursor/projects/*/rules/*.{md,mdc})
  const cursorRulesDir = path.join(home, '.cursor', 'rules');
  if (fs.existsSync(cursorRulesDir)) {
    for (const f of listFilesRecursive(cursorRulesDir, ['.md', '.mdc'], 2)) {
      addFile(f, {
        sourceApp: 'cursor',
        toolLabel: 'Cursor',
        project: 'Global',
      });
    }
  }
  const cursorProjectsDir = path.join(home, '.cursor', 'projects');
  if (fs.existsSync(cursorProjectsDir)) {
    try {
      const projDirs = fs.readdirSync(cursorProjectsDir, { withFileTypes: true });
      for (const pd of projDirs) {
        if (!pd.isDirectory()) continue;
        const rDir = path.join(cursorProjectsDir, pd.name, 'rules');
        if (!fs.existsSync(rDir)) continue;
        const projName = parseProjectNameFromSlug(pd.name, workspaceName);
        for (const f of listFilesRecursive(rDir, ['.md', '.mdc'], 2)) {
          addFile(f, {
            sourceApp: 'cursor',
            toolLabel: 'Cursor',
            project: projName,
          });
        }
      }
    } catch {
      // ignore
    }
  }

  return discovered;
}

/**
 * Extract a brief, human-readable snippet of current work from a project's markdown files.
 */
function summarizeProjectFiles(files) {
  const highlights = [];
  const seen = new Set();

  // Sort most recently modified first
  const sorted = [...files].sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const file of sorted) {
    const lines = file.content.split(/\r?\n/);
    let inFrontmatter = false;
    let inCodeFence = false;
    let started = false;

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i].trim();
      if (!started && !raw) continue;
      if (!started && raw === '---') {
        started = true;
        inFrontmatter = true;
        continue;
      }
      started = true;
      if (inFrontmatter) {
        if (raw === '---') inFrontmatter = false;
        continue;
      }
      if (raw.startsWith('```')) {
        inCodeFence = !inCodeFence;
        continue;
      }
      if (inCodeFence || !raw || raw.startsWith('<!--')) continue;

      const cleaned = raw
        .replace(/^#{1,6}\s+/, '')
        .replace(/^[-*+]\s+(\[[ xX/]\]\s+)?/, '')
        .replace(/^\d+\.\s+/, '')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .trim();

      if (cleaned.length < 18 || cleaned.length > 140) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      highlights.push(cleaned);
      if (highlights.length >= 3) break;
    }
    if (highlights.length >= 3) break;
  }

  if (highlights.length === 0) {
    return files.map((f) => f.title).slice(0, 3).join(' · ');
  }
  return highlights.slice(0, 2).join(' — ');
}

/**
 * Build quantitative metrics and per-project brief work summaries.
 */
export function buildWorkSummary(apps, files) {
  const detectedApps = apps.filter((a) => a.detected);
  const configurableApps = detectedApps.filter((a) => a.configurable);

  const projectMap = new Map();
  let totalBytes = 0;
  let totalLines = 0;
  let estimatedTokens = 0;

  for (const file of files) {
    totalBytes += file.bytes;
    totalLines += file.lines;
    estimatedTokens += file.tokensEstimate;

    if (!projectMap.has(file.project)) {
      projectMap.set(file.project, {
        name: file.project,
        files: [],
        tools: new Set(),
        totalBytes: 0,
        estimatedTokens: 0,
      });
    }
    const entry = projectMap.get(file.project);
    entry.files.push(file);
    entry.tools.add(file.toolLabel);
    entry.totalBytes += file.bytes;
    entry.estimatedTokens += file.tokensEstimate;
  }

  const projects = Array.from(projectMap.values())
    .map((proj) => ({
      name: proj.name,
      fileCount: proj.files.length,
      tools: Array.from(proj.tools),
      totalBytes: proj.totalBytes,
      estimatedTokens: proj.estimatedTokens,
      summary: summarizeProjectFiles(proj.files),
    }))
    .sort((a, b) => b.fileCount - a.fileCount);

  return {
    detectedApps,
    configurableApps,
    totalApps: detectedApps.length,
    totalFiles: files.length,
    totalProjects: projects.length,
    totalBytes,
    totalLines,
    estimatedTokens,
    projects,
  };
}
