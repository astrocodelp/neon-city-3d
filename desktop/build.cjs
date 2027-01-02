// Copy the static game into the desktop package immediately before electron-builder runs.
// The browser game remains no-build; this copy only exists for the desktop artifact.
const fs = require('node:fs');
const path = require('node:path');
const { MODELS, MODEL_ORDER } = require('./model-catalog.cjs');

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
copy('icons');
copy('steam_appid.txt');
// The AI models are optional Steam DLCs by default (one free DLC per model). A standalone
// AI build can opt in with NEON_BUNDLE_LOCAL_AI=1; Steam depot builds stage models separately.
const dlcAppIds = {};
for (const id of MODEL_ORDER) {
  const upper = id.toUpperCase();
  const value = String(
    process.env[`STEAM_DLC_APP_ID_${upper}`]
    || process.env[`STEAM_DEPOT_MODEL_${upper}`]
    // The original single-DLC variables belonged to Gemma; keep them as a legacy alias.
    || (id === 'gemma' ? (process.env.STEAM_DLC_APP_ID || process.env.STEAM_DEPOT_MODEL || '') : '')
    || '',
  ).trim();
  if (value && !/^\d+$/.test(value)) {
    throw new Error(`STEAM_DLC_APP_ID_${upper} / STEAM_DEPOT_MODEL_${upper} must be numeric`);
  }
  dlcAppIds[id] = value;
}
const preferredModel = String(process.env.STEAM_AI_PREFERRED_MODEL || process.env.NEON_LOCAL_AI_PREFER || 'deepseek').trim().toLowerCase();
if (!MODELS[preferredModel]) throw new Error(`STEAM_AI_PREFERRED_MODEL must be one of: ${MODEL_ORDER.join(', ')}`);
fs.writeFileSync(path.join(__dirname, 'ai-config.json'), JSON.stringify({
  dlcAppId: dlcAppIds.gemma || '',
  dlcAppIds,
  preferredModel,
}, null, 2) + '\n');

// The Keratsini DLC is a depot of its own (steam/prepare.mjs); the base game only knows its AppID.
const keratsini = String(process.env.STEAM_DLC_APP_ID_KERATSINI || '').trim();
if (keratsini && !/^\d+$/.test(keratsini)) throw new Error('STEAM_DLC_APP_ID_KERATSINI must be numeric');
fs.writeFileSync(path.join(__dirname, 'dlc-config.json'), JSON.stringify({ keratsini }) + '\n');

const models = path.join(__dirname, 'models');
fs.rmSync(models, { recursive: true, force: true });
fs.mkdirSync(models, { recursive: true });
const modelSource = path.join(root, 'models');
const crossBuild = process.env.NEON_STEAM_CROSS_BUILD === '1';
const bundleModel = process.env.NEON_BUNDLE_LOCAL_AI === '1' && !crossBuild;
let runtimeAvailable = true;
try { require.resolve('node-llama-cpp', { paths: [__dirname] }); } catch { runtimeAvailable = false; }
const requestedBundle = String(process.env.NEON_BUNDLE_LOCAL_AI_MODELS || '')
  .split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
for (const id of requestedBundle) {
  if (!MODELS[id]) throw new Error(`NEON_BUNDLE_LOCAL_AI_MODELS contains unknown model "${id}"`);
}
const bundleModels = (requestedBundle.length ? requestedBundle : MODEL_ORDER).map(id => MODELS[id]);
let bundledModels = 0;
if (bundleModel && runtimeAvailable) {
  for (const model of bundleModels) {
    const sourceFile = path.join(modelSource, model.file);
    if (!fs.existsSync(sourceFile)) continue;
    fs.copyFileSync(sourceFile, path.join(models, model.file));
    for (const license of model.licenses) {
      fs.copyFileSync(path.join(root, license.from), path.join(models, license.to));
    }
    fs.writeFileSync(path.join(models, model.noticeFile), model.notice);
    bundledModels++;
    console.log('desktop: bundled local AI model', model.file);
  }
}
if (bundledModels === 0) {
  if (crossBuild) {
    console.log('desktop: cross-platform Steam build; local AI models excluded (use the optional model depots)');
  } else if (bundleModel && !runtimeAvailable) {
    console.warn('desktop: model found but node-llama-cpp is not installed; model not bundled');
  } else {
    console.log('desktop: local AI models not bundled (optional DLCs)');
  }
}
// A release must use the real app id. The checked-in 480 is Spacewar and is only for local tests.
const appId = String(process.env.STEAM_APP_ID || fs.readFileSync(path.join(out, 'steam_appid.txt'), 'utf8')).trim();
if (!/^\d+$/.test(appId)) throw new Error('STEAM_APP_ID must be numeric');
if (appId === '480') console.warn('desktop: WARNING - building with Spacewar app id 480; replace it before upload');
fs.writeFileSync(path.join(out, 'steam_appid.txt'), appId + '\n');
// A second copy for extraResources: electron-builder leaves the source of an extra resource
// out of app.asar, and main.cjs reads steam_appid.txt from inside it.
fs.writeFileSync(path.join(out, 'build-appid.txt'), appId + '\n');
console.log('desktop: copied static game to desktop/game (Steam app id ' + appId + ')');