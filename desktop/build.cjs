// Copy the static game into the desktop package immediately before electron-builder runs.
// The browser game remains no-build; this copy only exists for the desktop artifact.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const out = path.join(__dirname, 'game');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const copy = name => fs.cpSync(path.join(root, name), path.join(out, name), { recursive: true });
copy('index.html');
for (const entry of fs.readdirSync(root)) {
  if (entry.endsWith('.css')) copy(entry);
}
copy('js');
copy('utils');
copy('assets');
copy('data');
copy('steam_appid.txt');
// A release must use the real app id. The checked-in 480 is Spacewar and is only for local tests.
const appId = String(process.env.STEAM_APP_ID || fs.readFileSync(path.join(out, 'steam_appid.txt'), 'utf8')).trim();
if (!/^\d+$/.test(appId)) throw new Error('STEAM_APP_ID must be numeric');
if (appId === '480') console.warn('desktop: WARNING - building with Spacewar app id 480; replace it before upload');
fs.writeFileSync(path.join(out, 'steam_appid.txt'), appId + '\n');
console.log('desktop: copied static game to desktop/game (Steam app id ' + appId + ')');