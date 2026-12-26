// Builds release/win-unpacked on a Mac or Linux, without wine: npm run dist:windows
// steamworks.js already ships its Windows files. The Windows parts of the local AI are npm packages that
// npm skips on another system, so they are fetched here, in the versions the lockfile names and with their checksums.
const { spawnSync, execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { version } = require('../package.json');
const lock = require('./package-lock.json').packages;

const NATIVE = ['@node-llama-cpp/win-x64', '@node-llama-cpp/win-x64-vulkan', '@reflink/reflink-win32-x64-msvc'];
const run = (...args) => {
  const { status } = spawnSync(process.execPath, args, { cwd: __dirname, stdio: 'inherit' });
  if (status) process.exit(status);
};

async function fetchNative(name) {
  const dir = path.join(__dirname, 'node_modules', name), { version, resolved, integrity } = lock['node_modules/' + name];
  try { if (JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version === version) return; } catch { /* not here yet */ }
  const response = await fetch(resolved);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  const file = Buffer.from(await response.arrayBuffer()), [kind, sum] = integrity.split(/-(.*)/s);
  if (crypto.createHash(kind).update(file).digest('base64') !== sum) throw new Error(name + ': wrong checksum');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('tar', ['xzf', '-', '-C', dir, '--strip-components=1'], { input: file });
}

// electron-builder sets the icon and the names with wine; this does the same in plain JavaScript.
async function brand(exe) {
  const { NtExecutable, NtExecutableResource, Resource, Data } = await import('resedit');
  const file = NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true }), res = NtExecutableResource.from(file);
  const icon = Data.IconFile.from(fs.readFileSync(path.join(__dirname, '../icons/icon.ico')));
  for (const group of Resource.IconGroupEntry.fromEntries(res.entries)) {
    Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, icon.icons.map(i => i.data));
  }
  const info = Resource.VersionInfo.fromEntries(res.entries)[0], [lang] = info.getAllLanguagesForStringValues();
  const [major, minor, patch] = version.split('.').map(Number);
  info.setFileVersion(major, minor, patch, 0, lang.lang);
  info.setProductVersion(major, minor, patch, 0, lang.lang);
  info.setStringValues(lang, { ProductName: 'Neon City', FileDescription: 'Neon City', CompanyName: 'Astrocode', LegalCopyright: 'Astrocode', OriginalFilename: 'Neon City.exe', InternalName: 'Neon City' });
  info.outputToResourceEntries(res.entries);
  res.outputResource(file);
  fs.writeFileSync(exe, Buffer.from(file.generate()));
}

(async () => {
  for (const name of NATIVE) await fetchNative(name);
  run('build.cjs');
  run('pack.cjs', '--win', '--x64', '--dir', '-c.npmRebuild=false', '-c.win.signAndEditExecutable=false');
  await brand(path.join(__dirname, '../release/win-unpacked/Neon City.exe'));
  console.log('desktop: release/win-unpacked is ready');
})().catch(error => { console.error(error); process.exit(1); });
