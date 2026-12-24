import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'dist');
mkdirSync(outDir, { recursive: true });

// 1. Build single-file inline MCP App UI (dist/card.html)
const uiTemplatePath = join(root, 'src', 'ui', 'template.html');
const uiEntryPath = join(root, 'src', 'ui', 'app.js');
const uiOutPath = join(outDir, 'card.html');

const uiResult = await build({
  entryPoints: [uiEntryPath],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['es2022'],
  minify: true,
  platform: 'browser',
});

const bundledJs = uiResult.outputFiles[0].text;
const template = readFileSync(uiTemplatePath, 'utf8');
if (!template.includes('<!-- INLINE_SCRIPT -->')) {
  throw new Error('Missing <!-- INLINE_SCRIPT --> placeholder in template.html');
}
const html = template.replace('<!-- INLINE_SCRIPT -->', () => `<script>${bundledJs}</script>`);
writeFileSync(uiOutPath, html, 'utf8');
console.log(`Built ${uiOutPath} (${Buffer.byteLength(html, 'utf8')} bytes)`);

// 2. Build self-contained Node MCP server bundle (dist/server.mjs) — zero node_modules needed at runtime
const serverEntryPath = join(root, 'server.mjs');
const serverOutPath = join(outDir, 'server.mjs');

await build({
  entryPoints: [serverEntryPath],
  outfile: serverOutPath,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: ['node18'],
  minify: true,
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
});

const serverBytes = Buffer.byteLength(readFileSync(serverOutPath, 'utf8'), 'utf8');
console.log(`Built ${serverOutPath} (${serverBytes} bytes)`);
