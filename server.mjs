import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { z } from 'zod';

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_URI = 'ui://file-opener/card.html';
const APP_MIME = 'text/html;profile=mcp-app';

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let val = bytes / 1024;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i += 1;
  }
  return `${val >= 100 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

function normalizeLocalPath(raw) {
  if (typeof raw !== 'string') return '';
  let input = raw.trim();
  if (!input || /[\0\r\n]/.test(input)) return '';
  if (process.platform === 'win32' && input.includes('"')) return '';

  if (/^file:/i.test(input)) {
    try {
      const url = new URL(input);
      if (url.protocol !== 'file:') return '';
      input = fileURLToPath(url);
    } catch {
      return '';
    }
  }
  if (/^https?:\/\//i.test(input)) return '';

  if (process.platform !== 'win32' && (input === '~' || input.startsWith('~/'))) {
    input = join(homedir(), input.slice(1));
  }

  if (process.platform === 'win32') {
    const cleaned = normalize(input);
    if (!/^(?:[A-Za-z]:\\|\\\\)/.test(cleaned)) return '';
    return cleaned.length > 3 && cleaned.endsWith('\\') ? cleaned.slice(0, -1) : cleaned;
  }

  if (!isAbsolute(input)) return '';
  const cleaned = resolve(input);
  return cleaned.length > 1 && cleaned.endsWith('/') ? cleaned.slice(0, -1) : cleaned;
}

function inspectPath(rawPath, note = '', label = '') {
  const localPath = normalizeLocalPath(rawPath);
  if (!localPath) {
    return {
      input: String(rawPath || ''),
      path: '',
      fileUri: '',
      name: String(rawPath || 'Invalid path'),
      dir: '',
      ext: '',
      exists: false,
      isDirectory: false,
      isFile: false,
      size: 0,
      sizeText: '',
      note: note || '',
      label: label || '',
      error: '路径格式无效（需要本地绝对路径）',
    };
  }

  let stat = null;
  try {
    stat = statSync(localPath);
  } catch {
    stat = null;
  }

  const isDirectory = Boolean(stat?.isDirectory());
  const isFile = Boolean(stat?.isFile());
  const name = label || basename(localPath) || localPath;
  const dir = dirname(localPath);
  const ext = isDirectory ? 'DIR' : extname(localPath).replace(/^\./, '').toUpperCase().slice(0, 8);
  let fileUri = '';
  try {
    fileUri = pathToFileURL(localPath).href;
  } catch {
    fileUri = '';
  }

  return {
    input: String(rawPath || ''),
    path: localPath,
    fileUri,
    name,
    dir: dir === localPath ? '' : dir,
    ext,
    exists: Boolean(stat),
    isDirectory,
    isFile,
    size: isFile ? stat.size : 0,
    sizeText: isFile ? formatBytes(stat.size) : (isDirectory ? '文件夹' : ''),
    note: note || '',
    label: label || '',
    error: stat ? '' : '文件不存在或无法访问',
  };
}

function encodePs(script) {
  return Buffer.from(script, 'utf16le').toString('base64');
}

function psEscape(str) {
  return String(str).replaceAll("'", "''");
}

function cleanPsError(raw) {
  if (!raw) return '';
  let text = String(raw).trim();
  if (text.startsWith('#< CLIXML')) {
    const messages = [];
    for (const match of text.matchAll(/<S S="Error">([\s\S]*?)<\/S>/g)) {
      const cleaned = match[1]
        .replaceAll('_x000D__x000A_', '\n')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&amp;', '&')
        .trim();
      if (cleaned) messages.push(cleaned);
    }
    text = messages.join(' ').trim();
  }
  return text.replace(/\s+/g, ' ').slice(0, 160);
}

function runCommand(command, args, { inputText = null, timeoutMs = 6000, windowsHide = true } = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, {
      windowsHide,
      stdio: [inputText !== null ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', chunk => {
      stderr += chunk.toString('utf8');
    });

    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      resolvePromise({ ok: true, timedOut: true, stdout: stdout.trim() });
    }, timeoutMs);

    child.on('error', err => {
      clearTimeout(timer);
      rejectPromise(err);
    });

    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) {
        resolvePromise({ ok: true, stdout: stdout.trim() });
      } else {
        const msg = cleanPsError(stderr) || cleanPsError(stdout) || `${command} exited with code ${code}`;
        rejectPromise(new Error(msg));
      }
    });

    if (inputText !== null && child.stdin) {
      child.stdin.on('error', () => {});
      child.stdin.end(inputText, 'utf8');
    }
  });
}

function runPowerShell(script, { sta = false, timeoutMs = 8000 } = {}) {
  const wrapped = `$ProgressPreference = 'SilentlyContinue'; [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); ${script}`;
  const args = ['-NoProfile', '-NonInteractive', '-OutputFormat', 'Text'];
  if (sta) args.push('-STA');
  args.push('-EncodedCommand', encodePs(wrapped));
  return runCommand('powershell.exe', args, { timeoutMs, windowsHide: true });
}

function spawnDetached(command, args, options = {}) {
  const child = spawn(command, args, {
    detached: true,
    stdio: 'ignore',
    ...options,
  });
  child.on('error', () => {});
  child.unref();
}

function openWithDialog(targetPath) {
  spawnDetached('rundll32.exe', [`shell32.dll,OpenAs_RunDLL ${targetPath}`], {
    windowsVerbatimArguments: true,
    windowsHide: false,
  });
}

async function openInDefaultApp(rawPath) {
  const info = inspectPath(rawPath);
  if (!info.path || !info.exists) {
    throw new Error(info.error || '目标路径不存在');
  }

  if (process.platform === 'win32') {
    const escaped = psEscape(info.path);
    const script = [
      'try {',
      '  $psi = New-Object System.Diagnostics.ProcessStartInfo',
      `  $psi.FileName = '${escaped}'`,
      '  $psi.UseShellExecute = $true',
      '  [void][System.Diagnostics.Process]::Start($psi)',
      '  Write-Output "OPENED"',
      '} catch [System.ComponentModel.Win32Exception] {',
      '  if ($_.Exception.NativeErrorCode -eq 1155) {',
      '    Write-Output "NO_ASSOC"',
      '    exit 0',
      '  }',
      '  [Console]::Error.WriteLine($_.Exception.Message)',
      '  exit 1',
      '} catch {',
      '  [Console]::Error.WriteLine($_.Exception.Message)',
      '  exit 1',
      '}',
    ].join('\n');

    const res = await runPowerShell(script);
    if (res.stdout === 'NO_ASSOC' && info.isFile) {
      openWithDialog(info.path);
      return { ...info, openedVia: 'open_with', message: '无默认应用，已弹出打开方式' };
    }
    return { ...info, openedVia: 'default', message: '已调用默认应用' };
  }

  if (process.platform === 'darwin') {
    await runCommand('open', [info.path], { timeoutMs: 6000 });
    return { ...info, openedVia: 'default', message: '已调用默认应用' };
  }

  spawnDetached('xdg-open', [info.path]);
  return { ...info, openedVia: 'default', message: '已调用默认应用' };
}

async function revealInExplorer(rawPath) {
  const info = inspectPath(rawPath);
  if (!info.path || !info.exists) {
    throw new Error(info.error || '目标路径不存在');
  }

  if (process.platform === 'win32') {
    const isDriveRoot = /^[A-Za-z]:\\$/.test(info.path);
    const arg = info.isDirectory
      ? (isDriveRoot ? info.path : `"${info.path}"`)
      : `/select,"${info.path}"`;
    spawnDetached('explorer.exe', [arg], {
      windowsVerbatimArguments: true,
      windowsHide: false,
    });
    return info;
  }

  if (process.platform === 'darwin') {
    const args = info.isDirectory ? [info.path] : ['-R', info.path];
    await runCommand('open', args, { timeoutMs: 6000 });
    return info;
  }

  const targetDir = info.isDirectory ? info.path : dirname(info.path);
  spawnDetached('xdg-open', [targetDir]);
  return info;
}

async function copyFilePath(rawPath) {
  const info = inspectPath(rawPath);
  const target = info.path || String(rawPath || '').trim();
  if (!target || /[\0\r\n]/.test(target)) {
    throw new Error('无效路径');
  }
  if (process.platform === 'win32') {
    await runPowerShell(`Set-Clipboard -Value '${psEscape(target)}'`, { sta: true });
    return target;
  }
  if (process.platform === 'darwin') {
    await runCommand('pbcopy', [], { inputText: target, timeoutMs: 4000 });
    return target;
  }

  const linuxClipTools = [
    ['wl-copy', []],
    ['xclip', ['-selection', 'clipboard']],
    ['xsel', ['--clipboard', '--input']],
  ];
  for (const [cmd, args] of linuxClipTools) {
    try {
      await runCommand(cmd, args, { inputText: target, timeoutMs: 3000 });
      return target;
    } catch {}
  }
  throw new Error('未检测到剪贴板工具（wl-copy / xclip / xsel）');
}

function resolveCardHtmlPath() {
  if (process.env.FILE_OPENER_APP_HTML) return process.env.FILE_OPENER_APP_HTML;
  const candidates = [
    join(__dirname, 'card.html'),
    join(__dirname, 'dist', 'card.html'),
    join(__dirname, '..', 'dist', 'card.html'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function readCardHtml() {
  return readFileSync(resolveCardHtmlPath(), 'utf8');
}

const server = new McpServer({
  name: 'file-opener',
  version: '1.1.0',
});

const RESOURCE_META = {
  ui: {
    prefersBorder: false,
  },
  'com.google.antigravity/ui': {
    scrollable: false,
  },
};

server.registerResource(
  'file-opener-card',
  APP_URI,
  {
    title: 'File Opener Inline Card',
    description: 'Compact collapsible file card for opening local files in the OS default app.',
    mimeType: APP_MIME,
    _meta: RESOURCE_META,
  },
  async uri => ({
    contents: [
      {
        uri: uri.href,
        mimeType: APP_MIME,
        text: readCardHtml(),
        _meta: RESOURCE_META,
      },
    ],
  })
);

const fileEntrySchema = z.object({
  path: z.string().describe('Absolute local file or folder path (or file:// URI).'),
  label: z.string().optional().describe('Optional display filename override.'),
  note: z.string().optional().describe('Optional short description shown on the card.'),
});

server.registerTool(
  'show_file_card',
  {
    title: 'Show inline file opener card',
    description:
      'Render a compact collapsible clickable file card at the end of a reply so the user can Ctrl/Cmd+Click or click once to open local files in their system default app, reveal them in File Explorer or Finder, or preview them in the side panel.',
    inputSchema: {
      path: z.string().optional().describe('Single absolute local file or folder path (or file:// URI).'),
      label: z.string().optional().describe('Optional display label for the single path.'),
      note: z.string().optional().describe('Optional short note shown beside the filename.'),
      files: z.array(fileEntrySchema).optional().describe('Optional list of multiple local files to render in one consolidated card.'),
    },
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
    },
  },
  async ({ path, label, note, files }) => {
    const rawItems = [];
    if (path) rawItems.push({ path, label, note });
    if (Array.isArray(files)) rawItems.push(...files);

    const items = rawItems.map(entry => inspectPath(entry.path, entry.note, entry.label));
    if (items.length === 0) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'No file path was provided.' }],
      };
    }

    const summary = items
      .map(item => `${item.name} (${item.path || item.input})${item.exists ? '' : ' [missing]'}`)
      .join('; ');

    return {
      content: [{ type: 'text', text: `Displayed inline file card for: ${summary}` }],
      structuredContent: {
        platform: process.platform,
        items,
      },
    };
  }
);

server.registerTool(
  'open_in_default_app',
  {
    title: 'Open local file in default app',
    description: 'Opens an existing local file or folder in the operating system default application.',
    inputSchema: {
      path: z.string().describe('Absolute local path to open.'),
    },
    annotations: {
      readOnlyHint: false,
      openWorldHint: false,
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ path }) => {
    try {
      const info = await openInDefaultApp(path);
      return {
        content: [{ type: 'text', text: info.message || `Opened ${info.name} in default app.` }],
        structuredContent: {
          ok: true,
          action: info.openedVia || 'open_default',
          path: info.path,
          name: info.name,
          message: info.message || '已调用默认应用',
        },
      };
    } catch (error) {
      return {
        isError: true,
        content: [{ type: 'text', text: error.message || '打开失败' }],
        structuredContent: { ok: false, error: error.message || '打开失败' },
      };
    }
  }
);

server.registerTool(
  'reveal_in_explorer',
  {
    title: 'Reveal local file in File Explorer or Finder',
    description: 'Highlights an existing local file or opens a folder in the OS file manager.',
    inputSchema: {
      path: z.string().describe('Absolute local path to reveal.'),
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ path }) => {
    try {
      const info = await revealInExplorer(path);
      return {
        content: [{ type: 'text', text: `Revealed ${info.name} in file manager.` }],
        structuredContent: { ok: true, action: 'reveal', path: info.path, name: info.name },
      };
    } catch (error) {
      return {
        isError: true,
        content: [{ type: 'text', text: error.message || '定位失败' }],
        structuredContent: { ok: false, error: error.message || '定位失败' },
      };
    }
  }
);

server.registerTool(
  'copy_file_path',
  {
    title: 'Copy local file path to clipboard',
    description: 'Copies the normalized local path to the system clipboard.',
    inputSchema: {
      path: z.string().describe('Absolute local path to copy.'),
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ path }) => {
    try {
      const copied = await copyFilePath(path);
      return {
        content: [{ type: 'text', text: `Copied path: ${copied}` }],
        structuredContent: { ok: true, action: 'copy_path', path: copied },
      };
    } catch (error) {
      return {
        isError: true,
        content: [{ type: 'text', text: error.message || '复制失败' }],
        structuredContent: { ok: false, error: error.message || '复制失败' },
      };
    }
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
