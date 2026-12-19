// `npm run check`: run `node --check` over every first-party JavaScript file.
// Vendored three.js builds and node_modules are skipped.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SKIP_DIRS = new Set(['node_modules', 'vendor', '.git', 'browser-check', 'assets', 'www', 'android', 'release', 'mobile-expo']);
const SKIP_FILES = new Set(['js/three.module.js', 'js/GLTFLoader.js']);
const EXT = /\.(?:js|mjs|cjs)$/;

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.github') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { if (!SKIP_DIRS.has(entry.name)) walk(path, out); }
    else if (EXT.test(entry.name) && !SKIP_FILES.has(relative(root, path))) out.push(path);
  }
  return out;
}

const files = walk(root).sort();
const failures = [];
for (const file of files) {
  try { execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }); }
  catch (error) { failures.push(relative(root, file)); process.stderr.write(String(error.stderr || error.message)); }
}
console.log(`node --check: ${files.length - failures.length}/${files.length} files ok`);
if (failures.length) { console.error('Failed:\n  ' + failures.join('\n  ')); process.exit(1); }
