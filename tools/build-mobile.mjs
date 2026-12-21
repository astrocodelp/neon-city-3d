// Copy only the static web game into www/ for the Capacitor Android shell.
// The browser/Vercel deployment still serves the repository root directly.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(root, 'www');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const copy = name => fs.cpSync(path.join(root, name), path.join(out, name), { recursive: true });
copy('index.html');
copy('manifest.webmanifest');
copy('sw.js');
for (const entry of fs.readdirSync(root)) {
  if (entry.endsWith('.css')) copy(entry);
}
// screenshots/ is left out: only the web install prompt and store pages use it.
for (const dir of ['js', 'utils', 'assets', 'data', 'icons']) copy(dir);
console.log('mobile: copied static game to www/');
