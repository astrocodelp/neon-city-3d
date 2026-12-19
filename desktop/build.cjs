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
// Optional local AI weights. The folder is git-ignored and populated by `npm run ai:model`.
const models = path.join(__dirname, 'models');
fs.rmSync(models, { recursive: true, force: true });
fs.mkdirSync(models, { recursive: true });
const modelSource = path.join(root, 'models');
const crossBuild = process.env.NEON_STEAM_CROSS_BUILD === '1';
let runtimeAvailable = true;
try { require.resolve('node-llama-cpp', { paths: [__dirname] }); } catch { runtimeAvailable = false; }
if (crossBuild) {
  console.log('desktop: cross-platform Steam build; local AI model excluded (build AI per OS)');
} else if (fs.existsSync(modelSource) && runtimeAvailable) {
  fs.cpSync(modelSource, models, { recursive: true });
} else if (fs.existsSync(modelSource) && !runtimeAvailable) {
  console.warn('desktop: model found but node-llama-cpp is not installed; model not bundled');
}
const modelFile = path.join(models, 'gemma-4-E2B_q4_0-it.gguf');
if (fs.existsSync(modelFile)) {
  fs.copyFileSync(path.join(root, 'vendor', 'LICENSE.apache-2.0.txt'), path.join(models, 'LICENSE.gemma.txt'));
  fs.writeFileSync(path.join(models, 'NOTICE.gemma.txt'),
    'Gemma 4 E2B QAT Q4_0 GGUF\n'
    + 'Source: https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf\n'
    + 'Model file: gemma-4-E2B_q4_0-it.gguf\n'
    + 'License: Apache License 2.0 (see LICENSE.gemma.txt)\n'
    + 'The GGUF file is distributed unmodified by Neon City.\n');
  console.log('desktop: bundled local AI model', modelFile);
} else {
  console.log('desktop: no local AI model (scripted story fallback)');
}
// A release must use the real app id. The checked-in 480 is Spacewar and is only for local tests.
const appId = String(process.env.STEAM_APP_ID || fs.readFileSync(path.join(out, 'steam_appid.txt'), 'utf8')).trim();
if (!/^\d+$/.test(appId)) throw new Error('STEAM_APP_ID must be numeric');
if (appId === '480') console.warn('desktop: WARNING - building with Spacewar app id 480; replace it before upload');
fs.writeFileSync(path.join(out, 'steam_appid.txt'), appId + '\n');
console.log('desktop: copied static game to desktop/game (Steam app id ' + appId + ')');