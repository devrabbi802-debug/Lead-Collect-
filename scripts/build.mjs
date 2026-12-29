// Build the unpacked Chrome extension into ./extension
import { build } from 'esbuild';
import { cp, mkdir, rm, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const out = path.join(root, 'extension');

await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, 'icons'), { recursive: true });

await build({
  entryPoints: [path.join(src, 'app.js')],
  outfile: path.join(out, 'app.js'),
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: ['chrome114'],
  minify: true,
  legalComments: 'none',
  logLevel: 'info',
});

const files = ['manifest.json', 'app.html', 'app.css', 'theme.js', 'background.js', 'content-maps.js'];
for (const file of files) {
  await cp(path.join(src, file), path.join(out, file));
}

const icons = ['icon16.png', 'icon32.png', 'icon48.png', 'icon128.png'];
for (const icon of icons) {
  if (existsSync(path.join(src, 'icons', icon))) {
    await cp(path.join(src, 'icons', icon), path.join(out, 'icons', icon));
  }
}

const entries = await readdir(out, { withFileTypes: true });
let total = 0;
const lines = [];
for (const entry of entries) {
  const full = path.join(out, entry.name);
  if (entry.isDirectory()) {
    const nested = await readdir(full);
    for (const name of nested) {
      const size = (await stat(path.join(full, name))).size;
      total += size;
      lines.push(`  icons/${name}  ${(size / 1024).toFixed(1)} KB`);
    }
  } else {
    const size = (await stat(full)).size;
    total += size;
    lines.push(`  ${entry.name}  ${(size / 1024).toFixed(1)} KB`);
  }
}
console.log(`Built extension → ${out} (${(total / 1024).toFixed(0)} KB)`);
console.log(lines.join('\n'));
