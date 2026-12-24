import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const templatePath = join(root, 'src', 'ui', 'template.html');
const entryPath = join(root, 'src', 'ui', 'app.js');
const outDir = join(root, 'dist');
const outPath = join(outDir, 'card.html');

const result = await build({
  entryPoints: [entryPath],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['es2022'],
  minify: true,
  platform: 'browser',
});

const bundledJs = result.outputFiles[0].text;
const template = readFileSync(templatePath, 'utf8');
if (!template.includes('<!-- INLINE_SCRIPT -->')) {
  throw new Error('Missing <!-- INLINE_SCRIPT --> placeholder in template.html');
}

const html = template.replace('<!-- INLINE_SCRIPT -->', () => `<script>${bundledJs}</script>`);
mkdirSync(outDir, { recursive: true });
writeFileSync(outPath, html, 'utf8');
console.log(`Built ${outPath} (${Buffer.byteLength(html, 'utf8')} bytes)`);
