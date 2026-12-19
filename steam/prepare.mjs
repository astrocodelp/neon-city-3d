// Stage electron-builder output into Steam depot folders and render SteamPipe VDFs.
// No Steamworks account is needed for this local packaging check. The generated files
// still need a real AppID/depot IDs and an authenticated SteamCMD session to upload.
import { existsSync } from 'node:fs';
import { access, copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const release = process.env.STEAM_RELEASE_DIR || path.join(root, 'release');
const content = process.env.STEAM_CONTENT_DIR || path.join(root, 'steam', 'content');
const generated = process.env.STEAM_GENERATED_DIR || path.join(root, 'steam', 'generated');
const appId = process.env.STEAM_APP_ID || '480';
const depotIds = {
  windows: process.env.STEAM_DEPOT_WINDOWS || '481',
  macos: process.env.STEAM_DEPOT_MACOS || '482',
  linux: process.env.STEAM_DEPOT_LINUX || '483',
};
const modelDepotId = (process.env.STEAM_DEPOT_MODEL || '').trim();
const modelFile = 'gemma-4-E2B_q4_0-it.gguf';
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
if (modelDepotId && !/^\d+$/.test(modelDepotId)) throw new Error(`model depot must be numeric, got "${modelDepotId}"`);
if (modelDepotId && !existsSync(path.join(modelSource, modelFile))) {
  throw new Error(`model depot requested but ${modelFile} is missing in ${modelSource}. Run: npm run ai:model`);
}
if (appId === '480') console.warn('steam: using Spacewar AppID 480 for a local packaging check only; do not upload this.');

await rm(content, { recursive: true, force: true });
await rm(generated, { recursive: true, force: true });
await mkdir(generated, { recursive: true });

for (const [platform, { dir, required }] of Object.entries(sources)) {
  await access(path.join(dir, required)).catch(() => {
    throw new Error(`${platform}: expected ${required} in ${dir}. Build with: npm run steam:build`);
  });
  const target = path.join(content, platform);
  await mkdir(target, { recursive: true });
  await cp(dir, target, { recursive: true });
}

if (modelDepotId) {
  const target = path.join(content, 'model', 'models');
  await mkdir(target, { recursive: true });
  await copyFile(path.join(modelSource, modelFile), path.join(target, modelFile));
  await copyFile(path.join(root, 'vendor', 'LICENSE.apache-2.0.txt'), path.join(target, 'LICENSE.gemma.txt'));
  await writeFile(path.join(target, 'NOTICE.gemma.txt'),
    'Gemma 4 E2B QAT Q4_0 GGUF\n'
    + 'Source: https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf\n'
    + `Model file: ${modelFile}\n`
    + 'License: Apache License 2.0 (see LICENSE.gemma.txt)\n'
    + 'The GGUF file is distributed unmodified by Neon City.\n');
  const modelTemplate = await readFile(path.join(root, 'steam', 'depot_model.vdf.example'), 'utf8');
  const modelVdf = modelTemplate
    .replaceAll('YOUR_MODEL_DEPOT_ID', modelDepotId)
    .replace('/absolute/path/to/neon-city-3d/steam/content/model/', vdfPath(path.join(content, 'model')) + '/');
  await writeFile(path.join(generated, 'depot_model.vdf'), modelVdf);
}

const appTemplate = await readFile(path.join(root, 'steam', 'app_build.vdf.example'), 'utf8');
const modelLine = modelDepotId ? `    "${modelDepotId}" "depot_model.vdf"\n` : '';
const appBuild = appTemplate
  .replaceAll('YOUR_APP_ID', appId)
  .replaceAll('YOUR_WINDOWS_DEPOT_ID', depotIds.windows)
  .replaceAll('YOUR_MACOS_DEPOT_ID', depotIds.macos)
  .replaceAll('YOUR_LINUX_DEPOT_ID', depotIds.linux)
  .replace('    // OPTIONAL_MODEL_DEPOT\n', modelLine)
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

console.log(`steam: staged ${Object.keys(sources).join(', ')}${modelDepotId ? ' + model' : ''} for AppID ${appId}`);
console.log(`steam: depot content -> ${content}`);
console.log(`steam: VDFs -> ${generated}`);
console.log(`steam: upload with SteamCMD: +login YOUR_BUILD_ACCOUNT +run_app_build ${path.join(generated, 'app_build.vdf')} +quit`);