import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
const require = createRequire(import.meta.url);
const { createModelDownload } = require('../desktop/ai-download.cjs');
const { resolveLocalAIConfig } = require('../desktop/local-ai-core.cjs');
const { MODELS } = require('../desktop/model-catalog.cjs');

const data = randomBytes(300_000);
const model = { id: 'deepseek', file: 'm.gguf', url: 'https://x/m', bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
function setup(t, { serve = data, cut = Infinity, space = 1e12 } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'neon-ai-')), told = [], asked = [];
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const d = createModelDownload({ dir, tell: s => told.push(s), freeSpace: async () => space, fetch: async (_url, { headers }) => {
    const from = Number(/bytes=(\d+)-/.exec(headers.Range || '')?.[1] || 0); asked.push(from);
    const part = serve.subarray(from, Math.min(serve.length, from + cut));
    return { ok: true, status: from ? 206 : 200, body: Readable.from([part.subarray(0, part.length >> 1), part.subarray(part.length >> 1)]) };
  } });
  return { d, dir, told, asked, file: path.join(dir, model.file) };
}

test('a model downloads, is checked and is found at the next start', async t => {
  const { d, dir, told, file } = setup(t);
  assert.equal(d.start(model), true);
  assert.equal(d.start(model), false, 'one at a time');
  assert.equal(await d.done, true);
  assert.deepEqual(readFileSync(file), data);
  assert.equal(told.at(-1).state, 'done');
  writeFileSync(path.join(dir, MODELS.deepseek.file), 'x');
  assert.equal(resolveLocalAIConfig({ env: {}, userPath: dir }).source, 'download');
});

test('a broken connection goes on where it stopped', async t => {
  const { d, asked, file } = setup(t, { cut: 200_000 });
  d.start(model); assert.equal(await d.done, false);
  assert.equal(existsSync(file), false);
  d.start(model); assert.equal(await d.done, true);
  assert.deepEqual(asked, [0, 200_000]);
  assert.deepEqual(readFileSync(file), data);
});

test('a wrong file and a full disk leave nothing behind', async t => {
  const bad = setup(t, { serve: randomBytes(data.length) });
  bad.d.start(model); assert.equal(await bad.d.done, false);
  assert.equal(existsSync(bad.file) || existsSync(bad.file + '.part'), false);
  const full = setup(t, { space: 10 });
  full.d.start(model); await full.d.done;
  assert.equal(full.told.at(-1).reason, 'space');
});
