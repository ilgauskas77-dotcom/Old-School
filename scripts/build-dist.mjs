import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'dist');

const EXCLUDED_NAMES = new Set([
  'dist',
  'node_modules',
  'scripts',
  'server.js',
  'package.json',
  'package-lock.json',
  'bun.lock',
  'metadata.json'
]);

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
  const name = entry.name;
  if (name.startsWith('.') || EXCLUDED_NAMES.has(name)) continue;

  const src = path.join(root, name);
  const dest = path.join(outDir, name);

  if (entry.isDirectory()) {
    fs.cpSync(src, dest, { recursive: true });
  } else if (entry.isFile()) {
    fs.copyFileSync(src, dest);
  }
}

console.log(`Built Cloudflare Pages output in ${outDir}`);
