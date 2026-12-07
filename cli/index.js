#!/usr/bin/env node
import * as p from '@clack/prompts';
import pc from 'picocolors';
import fs from 'fs';
import path from 'path';
import os from 'os';
import open from 'open';
import express from 'express';
import toml from '@iarna/toml';
import { spawn, execFileSync } from 'child_process';
import { detectAiApps, scanMemoryFiles, buildWorkSummary } from './scanner.js';
import { syncMemoriesToMemwyre } from './sync.js';

const MEMWYRE_MCP_URL_NATIVE = 'https://server.memwyre.tech/mcp';

// Helper to determine paths
const getAppData = () =>
  process.env.APPDATA ||
  (process.platform === 'darwin'
    ? path.join(os.homedir(), 'Library', 'Application Support')
    : path.join(os.homedir(), '.config'));

const IDE_CONFIGS = {
  cursor: {
    name: 'Cursor',
    clientName: 'Cursor',
    getPath: () => path.join(os.homedir(), '.cursor', 'mcp.json'),
    getSettings: (token) => ({
      command: 'npx',
      args: ['-y', 'mcp-remote', MEMWYRE_MCP_URL_NATIVE, '--header', `Authorization:Bearer ${token}`],
    }),
  },
  vscode: {
    name: 'VS Code',
    clientName: 'VS Code',
    getPath: () => path.join(getAppData(), 'Code', 'User', 'mcp.json'),
    getSettings: (token) => ({
      type: 'stdio',
      command: 'npx',
      args: ['-y', 'mcp-remote', MEMWYRE_MCP_URL_NATIVE, '--header', `Authorization:Bearer ${token}`],
    }),
  },
  claude: {
    name: 'Claude Desktop',
    clientName: 'Claude Desktop',
    getPath: () => path.join(getAppData(), 'Claude', 'claude_desktop_config.json'),
    getSettings: (token) => ({
      command: 'npx',
      args: ['-y', 'mcp-remote', MEMWYRE_MCP_URL_NATIVE, '--header', `Authorization:Bearer ${token}`],
    }),
  },
  codex: {
    name: 'Codex',
    clientName: 'Codex',
    getPath: () => path.join(os.homedir(), '.codex', 'config.toml'),
    getSettings: (token) => ({
      enabled: true,
      url: MEMWYRE_MCP_URL_NATIVE,
      http_headers: {
        Authorization: `Bearer ${token}`,
      },
    }),
  },
  claudecode: {
    name: 'Claude Code',
    clientName: 'Claude Code',
    execute: async (token) => {
      const { execFile } = await import('child_process');
      const util = await import('util');
      const execFileAsync = util.promisify(execFile);
      await execFileAsync('claude', [
        'mcp',
        'add',
        '--scope',
        'user',
        'memwyre',
        '--',
        'npx',
        '-y',
        'mcp-remote',
        MEMWYRE_MCP_URL_NATIVE,
        '--header',
        `Authorization:Bearer ${token}`,
      ], { shell: process.platform === 'win32' });
    },
  },
  grokbot: {
    name: 'Grok Build & Bot',
    clientName: 'Grok',
    execute: async (token) => {
      const { exec } = await import('child_process');
      const util = await import('util');
      const execAsync = util.promisify(exec);

      try {
        await execAsync(`grok plugin install @memwyre/grok-plugin`);
      } catch (e) {
        throw new Error(`Failed to install Grok plugin. Ensure the 'grok' CLI is available. Details: ${e.message}`);
      }

      p.log.warn(pc.yellow(`IMPORTANT: You must set your API key in your environment to finish setup.`));
      p.log.info(`Run this in your terminal or add it to your ~/.bashrc / ~/.zshrc:`);
      p.log.info(pc.cyan(`export MEMWYRE_API_KEY="${token}"`));
    },
  },
  antigravity: {
    name: 'Antigravity',
    clientName: 'Antigravity',
    getPath: () => {
      const idePath = path.join(os.homedir(), '.gemini', 'antigravity', 'mcp_config.json');
      const cliPath = path.join(os.homedir(), '.gemini', 'config', 'mcp_config.json');
      if (fs.existsSync(idePath)) return idePath;
      if (fs.existsSync(cliPath)) return cliPath;
      return fs.existsSync(path.join(os.homedir(), '.gemini', 'antigravity')) ? idePath : cliPath;
    },
    getSettings: (token) => ({
      command: 'npx',
      args: ['-y', 'mcp-remote', MEMWYRE_MCP_URL_NATIVE, '--header', `Authorization:Bearer ${token}`],
    }),
  },
};

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function truncateLine(text, maxLen = 84) {
  if (!text || text.length <= maxLen) return text || '';
  return text.slice(0, maxLen - 1).trimEnd() + '…';
}

function getBoxMaxWidth() {
  const cols = process.stdout.columns || 92;
  return Math.min(Math.max(cols - 12, 52), 92);
}

function renderDiscoverySummary(apps, summary) {
  const maxW = getBoxMaxWidth();
  const lines = [];

  lines.push(
    [
      `${pc.bold('Tools')} ${pc.cyan(String(summary.totalApps))}`,
      `${pc.bold('Files')} ${pc.cyan(String(summary.totalFiles))}`,
      `${pc.bold('Projects')} ${pc.cyan(String(summary.totalProjects))}`,
      `${pc.bold('Context')} ${pc.cyan(`~${summary.estimatedTokens.toLocaleString()} tokens`)} ${pc.dim(`(${formatBytes(summary.totalBytes)})`)}`,
    ].join(pc.dim('  │  '))
  );

  const detected = apps.filter((a) => a.detected);
  if (detected.length > 0) {
    lines.push('');
    lines.push(pc.bold('Detected on System:'));
    const badges = detected.map((a) =>
      a.configurable ? `${pc.green('✓')} ${a.name}` : `${pc.yellow('○')} ${a.name} ${pc.dim('(app)')}`
    );
    let currentLine = '  ';
    for (const badge of badges) {
      const sep = currentLine.length > 2 ? '   ' : '';
      // Strip ANSI codes for width calculation
      const plainLen = (currentLine + sep + badge).replace(/\x1b\[[0-9;]*m/g, '').length;
      if (plainLen > maxW && currentLine.length > 2) {
        lines.push(currentLine);
        currentLine = '  ' + badge;
      } else {
        currentLine += sep + badge;
      }
    }
    if (currentLine.length > 2) {
      lines.push(currentLine);
    }
  }

  if (summary.projects.length > 0) {
    lines.push('');
    lines.push(pc.bold('Brief Summary of Your Current Work:'));
    for (const proj of summary.projects.slice(0, 5)) {
      const toolsStr = pc.dim(`[${proj.tools.join(', ')}]`);
      const fileLabel = `${proj.fileCount} ${proj.fileCount === 1 ? 'file' : 'files'}`;
      lines.push(
        `  ${pc.cyan('▸')} ${pc.bold(proj.name)} ${pc.dim(`(${fileLabel})`)} ${toolsStr}`
      );
      if (proj.summary) {
        lines.push(`    ${pc.dim(truncateLine(proj.summary, maxW - 4))}`);
      }
    }
    if (summary.projects.length > 5) {
      lines.push(pc.dim(`  …and ${summary.projects.length - 5} more projects`));
    }
  }

  p.note(lines.join('\n'), 'Memwyre System Scan');
}

function getWindowsDefaultBrowserExe() {
  try {
    const userChoice = execFileSync(
      'reg',
      [
        'query',
        'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice',
        '/v',
        'ProgId',
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    );
    const progMatch = userChoice.match(/ProgId\s+REG_SZ\s+(\S+)/);
    if (progMatch?.[1]) {
      const cmdOut = execFileSync(
        'reg',
        ['query', `HKCR\\${progMatch[1]}\\shell\\open\\command`, '/ve'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      );
      const exeMatch = cmdOut.match(/REG_SZ\s+"([^"]+\.exe)"/i) || cmdOut.match(/REG_SZ\s+(\S+\.exe)/i);
      if (exeMatch?.[1] && fs.existsSync(exeMatch[1])) {
        return exeMatch[1];
      }
    }
  } catch {
    // ignore and try standard browser paths
  }

  const fallbacks = [
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ];
  return fallbacks.find((p) => fs.existsSync(p)) || null;
}

function spawnDetached(cmd, args, { timeoutMs = 6500, ...extraOpts } = {}) {
  return new Promise((resolve) => {
    try {
      const child = spawn(cmd, args, {
        detached: true,
        stdio: 'ignore',
        ...extraOpts,
      });
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ ok: true, code: null });
        }
      }, timeoutMs);
      child.once('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ ok: false, code: -1, error: err?.message });
        }
      });
      child.once('exit', (code) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ ok: code === 0, code });
        }
      });
      child.unref();
    } catch (err) {
      resolve({ ok: false, code: -1, error: err?.message });
    }
  });
}

function isChromiumExe(exePath) {
  if (!exePath) return false;
  const base = path.basename(exePath).toLowerCase();
  return base === 'chrome.exe' || base === 'msedge.exe' || base === 'brave.exe';
}

async function openBrowserUrl(url, onFallback) {
  if (process.platform === 'win32') {
    const browserExe = getWindowsDefaultBrowserExe();

    // 1. Try normal launch in the user's active browser profile (wait up to 6.5s to catch Chrome exit 21)
    if (browserExe) {
      const res = await spawnDetached(browserExe, [url], { timeoutMs: 6500 });
      if (res.ok) return;

      // 2. Chromium ProcessSingleton lock / IDE terminal isolation (exit code 21):
      //    launch a dedicated CLI auth browser profile so a visible window always opens.
      if (isChromiumExe(browserExe)) {
        if (onFallback) onFallback('Active browser profile locked (code 21); opening dedicated Memwyre login window...');
        const profileDir = path.join(os.tmpdir(), 'memwyre-cli-browser');
        const isoRes = await spawnDetached(
          browserExe,
          [`--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check', '--new-window', url],
          { timeoutMs: 2500 }
        );
        if (isoRes.ok) return;
      }
    }

    const safeUrl = url.replace(/"/g, '');
    const cmdRes = await spawnDetached(
      'cmd.exe',
      ['/d', '/s', '/c', `start "" "${safeUrl}"`],
      { windowsVerbatimArguments: true, timeoutMs: 2500 }
    );
    if (cmdRes.ok) return;

    try {
      const exp = spawn('explorer.exe', [url], { detached: true, stdio: 'ignore' });
      exp.unref();
      return;
    } catch {
      // fall through to open()
    }
  }

  try {
    await open(url);
  } catch {
    throw new Error(`Could not open browser automatically. Please open this URL manually:\n${url}`);
  }
}

async function authenticate(clientName, { waitForEnter = true } = {}) {
  if (process.env.MEMWYRE_API_KEY && process.env.MEMWYRE_API_KEY.trim()) {
    return process.env.MEMWYRE_API_KEY.trim();
  }

  const app = express();
  let server;
  let settled = false;
  let resolveAuth;
  let rejectAuth;

  const authPromise = new Promise((resolve, reject) => {
    resolveAuth = resolve;
    rejectAuth = reject;
  });

  const timeout = setTimeout(() => {
    if (!settled) {
      settled = true;
      try { server?.close(); } catch { /* ignore */ }
      rejectAuth(new Error('Authentication timed out after 5 minutes.'));
    }
  }, 5 * 60 * 1000);

  app.get('/callback', (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (token) {
      settled = true;
      clearTimeout(timeout);
      res.send(
        '<html><body style="font-family: sans-serif; text-align: center; padding: 50px;"><h2>Authentication Successful!</h2><p>You can close this tab and return to your terminal.</p></body></html>'
      );
      resolveAuth(token);
      setTimeout(() => server.close(), 1000);
    } else {
      settled = true;
      clearTimeout(timeout);
      res.status(400).send('Missing token');
      rejectAuth(new Error('Missing token in callback'));
      setTimeout(() => server.close(), 1000);
    }
  });

  const port = await new Promise((resolve) => {
    server = app.listen(0, () => resolve(server.address().port));
  });

  const frontendUrl = process.env.MEMWYRE_FRONTEND_URL || 'https://app.memwyre.tech';
  const authUrl = `${frontendUrl}/login?cli_port=${port}&client=${encodeURIComponent(clientName)}`;

  p.log.info(`Auth page: ${pc.underline(pc.cyan(authUrl))}`);

  if (waitForEnter) {
    const proceed = await p.text({
      message: `Press ${pc.bold('[Enter]')} to open the Memwyre auth page in your browser`,
      placeholder: 'Hit Enter to continue (Ctrl+C to cancel)',
      defaultValue: '',
    });

    if (p.isCancel(proceed)) {
      settled = true;
      clearTimeout(timeout);
      try { server.close(); } catch { /* ignore */ }
      p.cancel('Authentication cancelled.');
      process.exit(0);
    }
  }

  const authSpinner = p.spinner();
  authSpinner.start('Opening Memwyre auth page in your browser...');
  try {
    await Promise.race([
      authPromise,
      openBrowserUrl(authUrl, (msg) => authSpinner.message(msg)).then(() => {
        if (!settled) {
          authSpinner.message('Waiting for authentication in your browser (or Ctrl+Click the Auth page link above)...');
        }
      }),
    ]);
    const token = await authPromise;
    authSpinner.stop('Authenticated successfully!');
    return token;
  } catch (err) {
    authSpinner.stop('Authentication failed.');
    throw err;
  }
}

async function updateMcpConfig(ideKey, token) {
  const ide = IDE_CONFIGS[ideKey];

  if (ide.execute) {
    await ide.execute(token);
    return `${ide.name} (CLI)`;
  }

  const configPath = ide.getPath();
  const isToml = configPath.endsWith('.toml');
  const isVSCode = ide.clientName === 'VS Code';
  const rootKey = isToml ? 'mcp_servers' : isVSCode ? 'servers' : 'mcpServers';

  let config = { [rootKey]: {} };

  if (fs.existsSync(configPath)) {
    try {
      const content = fs.readFileSync(configPath, 'utf8');
      const parsed = isToml ? toml.parse(content) : JSON.parse(content);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        config = parsed;
      }
      if (!config[rootKey] || typeof config[rootKey] !== 'object' || Array.isArray(config[rootKey])) {
        config[rootKey] = {};
      }
    } catch {
      const backupPath = `${configPath}.bak`;
      try {
        fs.copyFileSync(configPath, backupPath);
        p.log.warn(`Could not parse ${configPath}; backed up to ${backupPath} before writing.`);
      } catch {
        p.log.warn(`Could not parse existing config at ${configPath}. Creating fresh MCP section.`);
      }
    }
  } else {
    const dir = path.dirname(configPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  if (isToml) {
    config[rootKey]['memwyre'] = ide.getSettings(token);
    fs.writeFileSync(configPath, toml.stringify(config), 'utf8');
  } else {
    config[rootKey]['memwyre'] = ide.getSettings(token)[rootKey]?.memwyre || ide.getSettings(token);
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
  }

  return configPath;
}

async function handleImportCommand(target) {
  if (!target) {
    p.log.error('Usage: npx -y install-memwyre import <link-or-slug>');
    process.exit(1);
  }

  let slug = target.trim();
  let version = null;
  const match = slug.match(/\/p\/([A-Za-z0-9_-]+)(?:\/v\/(\d+))?/);
  if (match) {
    slug = match[1];
    if (match[2]) version = match[2];
  } else {
    slug = slug.replace(/\.md$/, '');
  }

  const apiBase = process.env.MEMWYRE_API_URL || 'https://server.memwyre.tech/api/v1';
  const s = p.spinner();
  try {
    const token = await authenticate('CLI Import', { waitForEnter: true });

    s.start(`Importing "${slug}"${version ? ` (v${version})` : ''} into your Memwyre...`);
    const url = `${apiBase}/public/spaces/${encodeURIComponent(slug)}/duplicate${version ? `?v=${version}` : ''}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Import failed (${res.status}): ${errBody}`);
    }
    const data = await res.json();
    s.stop(`Imported ${data.memories_imported} memories into Space "${data.project_name}"!`);
    p.outro(pc.green('Space imported! Open Memwyre or query it via your connected MCP client.'));
    process.exit(0);
  } catch (err) {
    s.stop('Import failed.');
    p.log.error(err.message);
    process.exit(1);
  }
}

async function main() {
  console.log('');
  p.intro(
    `${pc.bgCyan(pc.black(' Memwyre '))} ${pc.dim('One persistent memory across all your AI tools')}`
  );

  const args = process.argv.slice(2);
  if (args[0] === 'import') {
    await handleImportCommand(args[1]);
    return;
  }

  const flags = new Set(args.map((a) => a.toLowerCase()));
  const isDryRun = flags.has('--scan') || flags.has('--dry-run');
  const autoYes = flags.has('--yes') || flags.has('-y') || flags.has('--all');
  const skipSync = flags.has('--no-sync');

  // Parse explicit IDE flag(s) if provided
  const explicitIdes = [];
  const argMap = {
    '--cursor': 'cursor',
    '--claude': 'claude',
    '--vscode': 'vscode',
    '--codex': 'codex',
    '--claudecode': 'claudecode',
    '--claude-code': 'claudecode',
    '--grokbot': 'grokbot',
    '--antigravity': 'antigravity',
  };
  const clientAliases = {
    'claude-code': 'claudecode',
    'claude_code': 'claudecode',
    'claude-desktop': 'claude',
    'vs-code': 'vscode',
  };

  for (const arg of args) {
    const lower = arg.toLowerCase();
    if (argMap[lower]) {
      if (!explicitIdes.includes(argMap[lower])) explicitIdes.push(argMap[lower]);
    } else if (lower.startsWith('--client=')) {
      const rawClient = lower.slice('--client='.length);
      const resolved = clientAliases[rawClient] || rawClient;
      if (IDE_CONFIGS[resolved]) {
        if (!explicitIdes.includes(resolved)) explicitIdes.push(resolved);
      } else {
        p.log.warn(`Unknown client "${rawClient}". Choose from the list below.`);
      }
    } else if (lower === '-codex') {
      if (!explicitIdes.includes('codex')) explicitIdes.push('codex');
    }
  }

  // Step 1: Auto-detect AI apps & tap into their .md memory files
  const scanSpinner = p.spinner();
  scanSpinner.start('Scanning your system for AI tools and .md memory files...');
  const apps = detectAiApps(process.cwd());
  const memoryFiles = scanMemoryFiles(process.cwd());
  const summary = buildWorkSummary(apps, memoryFiles);
  scanSpinner.stop(
    `Found ${pc.cyan(String(summary.totalApps))} AI ${summary.totalApps === 1 ? 'tool' : 'tools'}, ${pc.cyan(String(summary.totalFiles))} memory ${summary.totalFiles === 1 ? 'file' : 'files'} across ${pc.cyan(String(summary.totalProjects))} ${summary.totalProjects === 1 ? 'project' : 'projects'}.`
  );

  renderDiscoverySummary(apps, summary);

  if (isDryRun) {
    p.outro(pc.green('Dry-run scan complete. Run `npx -y install-memwyre` to connect and sync.'));
    process.exit(0);
  }

  // Step 2: Choose AI apps to connect
  let selectedIdes = [];
  if (explicitIdes.length > 0) {
    selectedIdes = explicitIdes;
    p.log.step(`Auto-selected IDE(s): ${selectedIdes.map((k) => IDE_CONFIGS[k].name).join(', ')}`);
  } else {
    const detectedConfigurable = apps.filter((a) => a.detected && a.configurable).map((a) => a.key);

    if (autoYes && detectedConfigurable.length > 0) {
      selectedIdes = detectedConfigurable;
      p.log.step(
        `Auto-connecting detected AI tools: ${selectedIdes.map((k) => IDE_CONFIGS[k].name).join(', ')}`
      );
    } else {
      const options = Object.entries(IDE_CONFIGS).map(([key, cfg]) => {
        const isDetected = detectedConfigurable.includes(key);
        return {
          value: key,
          label: cfg.name,
          hint: isDetected ? 'detected on system' : undefined,
        };
      });

      const choice = await p.multiselect({
        message: 'Select AI tools to connect to Memwyre (space to toggle, enter to confirm):',
        options,
        initialValues: detectedConfigurable.length > 0 ? detectedConfigurable : ['cursor'],
        required: true,
      });

      if (p.isCancel(choice)) {
        p.cancel('Operation cancelled.');
        process.exit(0);
      }
      selectedIdes = choice;
    }
  }

  // Step 3: Confirm initial context build from discovered .md files
  let shouldSyncMemories = !skipSync && memoryFiles.length > 0;
  if (shouldSyncMemories && !autoYes) {
    const confirmSync = await p.confirm({
      message: `Import ${summary.totalFiles} memory files across ${summary.totalProjects} projects to build your initial Memwyre context?`,
      initialValue: true,
    });
    if (p.isCancel(confirmSync)) {
      p.cancel('Operation cancelled.');
      process.exit(0);
    }
    shouldSyncMemories = confirmSync;
  }

  // Step 4: Authenticate once (waits for Enter before opening browser in interactive mode)
  const clientLabel =
    selectedIdes.length === 1 ? IDE_CONFIGS[selectedIdes[0]].clientName : 'Memwyre CLI Setup';
  let token;
  try {
    token = await authenticate(clientLabel, { waitForEnter: !autoYes });
  } catch (err) {
    p.log.error(err.message);
    process.exit(1);
  }

  // Step 5: Wire MCP config for all selected AI tools
  const connected = [];
  const failedApps = [];
  for (const ideKey of selectedIdes) {
    try {
      const target = await updateMcpConfig(ideKey, token);
      connected.push({ key: ideKey, name: IDE_CONFIGS[ideKey].name, target });
      p.log.success(`Connected ${pc.cyan(IDE_CONFIGS[ideKey].name)} (${pc.dim(target)})`);
    } catch (err) {
      failedApps.push({ name: IDE_CONFIGS[ideKey].name, error: err.message });
      p.log.warn(`Skipped ${IDE_CONFIGS[ideKey].name}: ${err.message}`);
    }
  }

  // Step 6: Sync discovered .md memories into Memwyre
  let syncResult = { syncedCount: 0, skippedCount: 0, projectsCreated: 0, errors: [] };
  if (shouldSyncMemories) {
    const apiBase = process.env.MEMWYRE_API_URL || 'https://server.memwyre.tech/api/v1';
    const syncSpinner = p.spinner();
    syncSpinner.start(`Building initial Memwyre context (0/${memoryFiles.length})...`);
    syncResult = await syncMemoriesToMemwyre({
      apiBase,
      token,
      files: memoryFiles,
      onProgress: (current, total, file) => {
        syncSpinner.message(`Syncing [${current}/${total}] ${file.project} · ${file.fileName}`);
      },
    });
    syncSpinner.stop(
      `Synced ${pc.green(String(syncResult.syncedCount))} memories (${syncResult.projectsCreated} new projects initialized).`
    );
    if (syncResult.errors.length > 0) {
      p.log.warn(syncResult.errors[0]);
    }
  }

  // Step 7: Final Quantitative "Time to Dopamine" Summary
  const maxW = getBoxMaxWidth();
  const contextLine = shouldSyncMemories
    ? `${pc.bold('Initial Context Built:')} ${pc.cyan(`${syncResult.syncedCount} memories`)} synced${
        syncResult.skippedCount > 0 ? pc.dim(` (${syncResult.skippedCount} skipped/existing)`) : ''
      } · ${pc.cyan(`~${summary.estimatedTokens.toLocaleString()} tokens`)} discovered`
    : `${pc.bold('Initial Context:')} ${pc.dim('Skipped memory import (MCP connected)')}`;

  const finalLines = [
    `${pc.bold('AI Tools Connected:')} ${pc.green(`${connected.length}/${selectedIdes.length}`)} ${pc.dim(`(${connected.map((c) => c.name).join(', ') || 'none'})`)}`,
    `${pc.bold('Projects Discovered:')} ${pc.cyan(String(summary.totalProjects))} ${summary.projects.length > 0 ? pc.dim(`(${summary.projects.slice(0, 4).map((pr) => pr.name).join(', ')})`) : ''}`,
    contextLine,
  ];

  if (summary.projects.length > 0) {
    finalLines.push('');
    finalLines.push(pc.bold('Active Work Now in Memwyre:'));
    for (const proj of summary.projects.slice(0, 3)) {
      const desc = truncateLine(proj.summary || `${proj.fileCount} context files`, maxW - proj.name.length - 6);
      finalLines.push(`  ${pc.green('✓')} ${pc.bold(proj.name)}: ${pc.dim(desc)}`);
    }
  }

  finalLines.push('');
  finalLines.push(
    `${pc.bold('Try it right now:')} Restart your AI tool and ask ${pc.cyan('"What am I currently working on?"')}`
  );

  p.note(finalLines.join('\n'), 'Memwyre is Live');
  p.outro(pc.green('Setup complete! Your AI tools now share one persistent memory.'));
  process.exit(failedApps.length > 0 && connected.length === 0 ? 1 : 0);
}

main().catch((err) => {
  p.log.error(err?.message || String(err));
  process.exit(1);
});
