// Explicit download for the optional Steam local AI model. Nothing runs this automatically:
// the model is 3.35 GB and stays out of git. curl is used when available for fast, resumable
// downloads; a dependency-free fetch fallback keeps the script portable.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const MODEL_FILE = 'gemma-4-E2B_q4_0-it.gguf';
const MODEL_URL = process.env.NEON_LOCAL_AI_MODEL_URL ||
  `https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf/resolve/main/${MODEL_FILE}`;
const EXPECTED_BYTES = 3349516256;
const EXPECTED_SHA256 = 'fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634';
const outDir = path.join(root, 'models');
const outFile = path.join(outDir, MODEL_FILE);
const partial = path.join(outDir, `${MODEL_FILE}.download`);

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function verify(file) {
  const info = await stat(file);
  if (info.size !== EXPECTED_BYTES) return false;
  console.log('Verifying model checksum…');
  return await digest(file) === EXPECTED_SHA256;
}

async function downloadWithCurl() {
  const args = ['-L', '--fail', '--retry', '3', '-C', '-', '--progress-bar', '-o', partial, MODEL_URL];
  console.log('Downloading with curl (resume supported)…');
  const child = spawn('curl', args, { stdio: 'inherit' });
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', resolve);
  });
  if (code !== 0) throw new Error(`curl exited with ${code}`);
}

async function downloadWithFetch() {
  console.log('Downloading with Node fetch…');
  const response = await fetch(MODEL_URL, { redirect: 'follow' });
  if (!response.ok || !response.body) throw new Error(`Model download failed: HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || EXPECTED_BYTES;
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

if (await verify(outFile).catch(() => false)) {
  console.log(`Local AI model ready: ${outFile}`);
  process.exit(0);
}

await mkdir(outDir, { recursive: true });
if (await verify(partial).catch(() => false)) {
  await rename(partial, outFile);
  console.log(`Local AI model ready: ${outFile}`);
  process.exit(0);
}
const hasCurl = spawnSync('curl', ['--version'], { stdio: 'ignore' }).status === 0;
try {
  if (hasCurl) {
    try { await downloadWithCurl(); }
    catch (error) {
      console.warn('curl download failed; retrying with Node fetch:', error.message);
      await rm(partial, { force: true });
      await downloadWithFetch();
    }
  } else {
    await rm(partial, { force: true });
    await downloadWithFetch();
  }
  if (!await verify(partial)) throw new Error('Downloaded model failed size/checksum verification');
  await rename(partial, outFile);
  console.log(`Local AI model ready: ${outFile}`);
} catch (error) {
  await rm(partial, { force: true });
  throw error;
}