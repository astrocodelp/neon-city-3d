// Explicit download for the optional Steam local AI models. Nothing runs this automatically:
// the GGUF files stay out of git. curl is used when available for fast, resumable downloads;
// a dependency-free fetch fallback keeps the script portable.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { MODELS, MODEL_ORDER, modelById } = require('../desktop/model-catalog.cjs');

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = path.join(root, 'models');

const requestedIds = process.argv.slice(2).map(value => value.trim().toLowerCase()).filter(Boolean);
const ids = requestedIds.length === 0
  ? ['deepseek']
  : requestedIds.includes('all')
    ? [...MODEL_ORDER]
    : requestedIds;
for (const id of ids) {
  if (!modelById(id)) {
    console.error(`Unknown model "${id}". Choose from: ${MODEL_ORDER.join(', ')}, all`);
    process.exit(1);
  }
}

function modelUrl(model, single) {
  const specific = process.env[`NEON_LOCAL_AI_MODEL_URL_${model.id.toUpperCase()}`];
  if (specific) return specific;
  if (single && process.env.NEON_LOCAL_AI_MODEL_URL) return process.env.NEON_LOCAL_AI_MODEL_URL;
  return model.url;
}

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function verify(file, model) {
  const info = await stat(file);
  if (info.size !== model.bytes) return false;
  console.log(`Verifying ${model.name} checksum…`);
  return await digest(file) === model.sha256;
}

async function downloadWithCurl(url, partial) {
  const args = ['-L', '--fail', '--retry', '3', '-C', '-', '--progress-bar', '-o', partial, url];
  console.log('Downloading with curl (resume supported)…');
  const child = spawn('curl', args, { stdio: 'inherit' });
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', resolve);
  });
  if (code !== 0) throw new Error(`curl exited with ${code}`);
}

async function downloadWithFetch(url, partial, expectedBytes) {
  console.log('Downloading with Node fetch…');
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || !response.body) throw new Error(`Model download failed: HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || expectedBytes;
  let downloaded = 0;
  let lastPercent = -1;
  const output = createWriteStream(partial);
  try {
    for await (const chunk of Readable.fromWeb(response.body)) {
      downloaded += chunk.length;
      if (!output.write(chunk)) await new Promise(resolve => output.once('drain', resolve));
      const percent = Math.floor(downloaded / total * 100);
      if (percent !== lastPercent && percent % 2 === 0) {
        lastPercent = percent;
        process.stdout.write(`\r  ${percent}% (${(downloaded / 1e9).toFixed(2)} GB)`);
      }
    }
    output.end();
    await finished(output);
    console.log();
  } catch (error) {
    output.destroy();
    throw error;
  }
}

const hasCurl = spawnSync('curl', ['--version'], { stdio: 'ignore' }).status === 0;
await mkdir(outDir, { recursive: true });

for (const id of ids) {
  const model = MODELS[id];
  const outFile = path.join(outDir, model.file);
  const partial = path.join(outDir, `${model.file}.download`);
  if (await verify(outFile, model).catch(() => false)) {
    console.log(`${model.name} ready: ${outFile}`);
    continue;
  }
  if (await verify(partial, model).catch(() => false)) {
    await rename(partial, outFile);
    console.log(`${model.name} ready: ${outFile}`);
    continue;
  }
  const url = modelUrl(model, ids.length === 1);
  console.log(`Downloading ${model.name} (${model.size})…`);
  try {
    if (hasCurl) {
      try { await downloadWithCurl(url, partial); }
      catch (error) {
        console.warn('curl download failed; retrying with Node fetch:', error.message);
        await rm(partial, { force: true });
        await downloadWithFetch(url, partial, model.bytes);
      }
    } else {
      await rm(partial, { force: true });
      await downloadWithFetch(url, partial, model.bytes);
    }
    if (!await verify(partial, model)) throw new Error(`${model.name} failed size/checksum verification`);
    await rename(partial, outFile);
    console.log(`${model.name} ready: ${outFile}`);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}
