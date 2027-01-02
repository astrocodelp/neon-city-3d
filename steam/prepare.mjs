// Stage electron-builder output into Steam depot folders and render SteamPipe VDFs.
// No Steamworks account is needed for this local packaging check. The generated files
// still need a real AppID/depot IDs and an authenticated SteamCMD session to upload.
import { existsSync } from 'node:fs';
import { access, copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { MODELS, MODEL_ORDER } = require('../desktop/model-catalog.cjs');

const root = fileURLToPath(new URL('..', import.meta.url));
const release = process.env.STEAM_RELEASE_DIR || path.join(root, 'release');
const content = process.env.STEAM_CONTENT_DIR || path.join(root, 'steam', 'content');
const generated = process.env.STEAM_GENERATED_DIR || path.join(root, 'steam', 'generated');
// The same source as desktop/build.cjs, so what was built and what is staged agree.
const appId = String(process.env.STEAM_APP_ID
  || await readFile(path.join(root, 'steam_appid.txt'), 'utf8')).trim();
const depotIds = {
  windows: process.env.STEAM_DEPOT_WINDOWS || '481',
  macos: process.env.STEAM_DEPOT_MACOS || '482',
  linux: process.env.STEAM_DEPOT_LINUX || '483',
};
const legacyModelDepot = (process.env.STEAM_DEPOT_MODEL || '').trim();
const modelDepots = {};
for (const id of MODEL_ORDER) {
  const upper = id.toUpperCase();
  const value = String(
    process.env[`STEAM_DEPOT_MODEL_${upper}`]
    || process.env[`STEAM_DLC_APP_ID_${upper}`]
    // The original single model depot was Gemma; keep the old variable as a legacy alias.
    || (id === 'gemma' ? legacyModelDepot : '')
    || '',
  ).trim();
  if (value) modelDepots[id] = value;
}
// The Keratsini DLC comes from its own repository, by default the folder beside this one.
const keratsiniDepot = (process.env.STEAM_DEPOT_KERATSINI || process.env.STEAM_DLC_APP_ID_KERATSINI || '').trim();
const keratsiniSource = process.env.STEAM_KERATSINI_DIR || path.join(root, '..', 'neon-city-keratsini');
const KERATSINI_FILES = ['index.html', 'css', 'js', 'utils', 'assets', 'icons', 'vendor', 'LICENSE', 'CREDITS.md', 'THIRD_PARTY.md'];
const modelSource = process.env.STEAM_MODEL_DIR || path.join(root, 'models');
const pickDir = (env, candidates) => process.env[env] ||
  candidates.map(name => path.join(release, name)).find(existsSync) || path.join(release, candidates[0]);
const sources = {
  windows: { dir: pickDir('STEAM_WINDOWS_DIR', ['win-unpacked', 'win-arm64-unpacked', 'win-ia32-unpacked']), required: 'Neon City.exe' },
  macos: { dir: pickDir('STEAM_MACOS_DIR', ['mac-arm64', 'mac', 'mac-universal']), required: 'Neon City.app' },
  linux: { dir: pickDir('STEAM_LINUX_DIR', ['linux-unpacked', 'linux-arm64-unpacked']), required: 'neon-city-desktop' },
};
const vdfPath = value => value.replaceAll('\\', '/');

for (const [name, value] of [['AppID', appId], ...Object.entries(depotIds).map(([k, v]) => [k + ' depot', v])]) {
  if (!/^\d+$/.test(value)) throw new Error(`${name} must be numeric, got "${value}"`);
}
for (const [id, depotId] of Object.entries(modelDepots)) {
  if (!/^\d+$/.test(depotId)) throw new Error(`${id} model depot must be numeric, got "${depotId}"`);
  const model = MODELS[id];
  if (!existsSync(path.join(modelSource, model.file))) {
    throw new Error(`${id} model depot requested but ${model.file} is missing in ${modelSource}. Run: npm run ai:model -- ${id}`);
  }
}
if (keratsiniDepot) {
  if (!/^\d+$/.test(keratsiniDepot)) throw new Error(`Keratsini depot must be numeric, got "${keratsiniDepot}"`);
  for (const name of KERATSINI_FILES) {
    if (!existsSync(path.join(keratsiniSource, name))) throw new Error(`Keratsini depot requested but ${name} is missing in ${keratsiniSource}. Clone neon-city-keratsini there or set STEAM_KERATSINI_DIR.`);
  }
}
if (appId === '480') console.warn('steam: using Spacewar AppID 480 for a local packaging check only; do not upload this.');

// The AppID inside each package must be the one the VDFs upload to.
const buildAppIdFile = {
  windows: ['resources', 'build-appid.txt'],
  macos: ['Neon City.app', 'Contents', 'Resources', 'build-appid.txt'],
  linux: ['resources', 'build-appid.txt'],
};
for (const [platform, { dir, required }] of Object.entries(sources)) {
  await access(path.join(dir, required)).catch(() => {
    throw new Error(`${platform}: expected ${required} in ${dir}. Build with: npm run steam:build`);
  });
  const file = path.join(dir, ...buildAppIdFile[platform]);
  const built = await readFile(file, 'utf8').then(text => text.trim(), () => '');
  if (built !== appId) {
    const advice = process.env.STEAM_APP_ID
      ? `Rebuild it with STEAM_APP_ID=${appId}.`
      : 'Build and stage with the same AppID: put the real one in steam_appid.txt or set STEAM_APP_ID.';
    throw new Error(`${platform}: the package in ${dir} ${built ? `was built for AppID ${built}` : 'has no build-appid.txt'}, `
      + `not ${appId}${process.env.STEAM_APP_ID ? '' : ' (from steam_appid.txt)'}. ${advice}`);
  }
}

await rm(content, { recursive: true, force: true });
await rm(generated, { recursive: true, force: true });
await mkdir(generated, { recursive: true });

for (const [platform, { dir }] of Object.entries(sources)) {
  const target = path.join(content, platform);
  await mkdir(target, { recursive: true });
  // verbatimSymlinks keeps the relative links inside the macOS .app; absolute ones would point
  // at this machine and break the app and its signature.
  await cp(dir, target, { recursive: true, verbatimSymlinks: true });
}

const stagedModels = [];
for (const id of MODEL_ORDER) {
  const depotId = modelDepots[id];
  if (!depotId) continue;
  const model = MODELS[id];
  const folder = `model-${id}`;
  const target = path.join(content, folder, 'models');
  await mkdir(target, { recursive: true });
  await copyFile(path.join(modelSource, model.file), path.join(target, model.file));
  for (const license of model.licenses) {
    await copyFile(path.join(root, license.from), path.join(target, license.to));
  }
  await writeFile(path.join(target, model.noticeFile), model.notice);
  const modelTemplate = await readFile(path.join(root, 'steam', 'depot_model.vdf.example'), 'utf8');
  const modelVdf = modelTemplate
    .replaceAll('YOUR_MODEL_DEPOT_ID', depotId)
    .replace('/absolute/path/to/neon-city-3d/steam/content/model/', vdfPath(path.join(content, folder)) + '/');
  const vdfName = `depot_model_${id}.vdf`;
  await writeFile(path.join(generated, vdfName), modelVdf);
  stagedModels.push({ id, depotId, vdfName });
}

if (keratsiniDepot) {
  const target = path.join(content, 'dlc-keratsini', 'dlc', 'keratsini');
  await mkdir(target, { recursive: true });
  for (const name of KERATSINI_FILES) await cp(path.join(keratsiniSource, name), path.join(target, name), { recursive: true });
  const template = await readFile(path.join(root, 'steam', 'depot_keratsini.vdf.example'), 'utf8');
  await writeFile(path.join(generated, 'depot_keratsini.vdf'), template
    .replaceAll('YOUR_KERATSINI_DEPOT_ID', keratsiniDepot)
    .replace('/absolute/path/to/neon-city-3d/steam/content/dlc-keratsini/', vdfPath(path.join(content, 'dlc-keratsini')) + '/'));
}

const appTemplate = await readFile(path.join(root, 'steam', 'app_build.vdf.example'), 'utf8');
const modelLines = stagedModels.map(model => `    "${model.depotId}" "${model.vdfName}"\n`).join('');
const appBuild = appTemplate
  .replaceAll('YOUR_APP_ID', appId)
  .replaceAll('YOUR_WINDOWS_DEPOT_ID', depotIds.windows)
  .replaceAll('YOUR_MACOS_DEPOT_ID', depotIds.macos)
  .replaceAll('YOUR_LINUX_DEPOT_ID', depotIds.linux)
  .replace('    // OPTIONAL_MODEL_DEPOT\n', modelLines)
  .replace('    // OPTIONAL_KERATSINI_DEPOT\n', keratsiniDepot ? `    "${keratsiniDepot}" "depot_keratsini.vdf"\n` : '')
  .replaceAll('/absolute/path/to/steam-build-output/', vdfPath(path.join(generated, 'output')) + '/');
await writeFile(path.join(generated, 'app_build.vdf'), appBuild);

for (const platform of Object.keys(sources)) {
  const template = await readFile(path.join(root, 'steam', `depot_${platform}.vdf.example`), 'utf8');
  const vdf = template
    .replaceAll(`YOUR_${platform.toUpperCase()}_DEPOT_ID`, depotIds[platform])
    .replace(`/absolute/path/to/neon-city-3d/release/${platform === 'windows' ? 'win-unpacked' : platform === 'linux' ? 'linux-unpacked' : 'mac-arm64'}/`,
      vdfPath(path.join(content, platform)) + '/');
  await writeFile(path.join(generated, `depot_${platform}.vdf`), vdf);
}

console.log(`steam: staged ${Object.keys(sources).join(', ')}${stagedModels.length ? ' + model:' + stagedModels.map(model => model.id).join(',') : ''}${keratsiniDepot ? ' + Keratsini DLC' : ''} for AppID ${appId}`);
console.log(`steam: depot content -> ${content}`);
console.log(`steam: VDFs -> ${generated}`);
console.log(`steam: upload with SteamCMD: +login YOUR_BUILD_ACCOUNT +run_app_build ${path.join(generated, 'app_build.vdf')} +quit`);