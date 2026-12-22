#!/usr/bin/env node
// Neon City AI asset pipeline. Node 22, no dependencies (ffmpeg/ffprobe optional but used).
//
//   ELEVENLABS_API_KEY=... FAL_KEY=... node tools/gen-ai-assets.mjs <command> [options]
//
// Commands
//   voices   ElevenLabs text-to-speech for every line in js/voice-script.js
//   sfx      ElevenLabs sound generation (tools/ai-asset-spec.mjs SFX)
//   music    ElevenLabs music (title theme and radio tracks)
//   art      fal.ai images (key art, title, heist cards)
//   video    fal.ai image-to-video cinematics, transcoded to H.264 720p
//   verify   ElevenLabs speech-to-text on every voice clip; scores the transcript against the script
//   manifest rebuild assets/ai/manifest.json and cast.json from files on disk (no network)
//   all      voices, sfx, music, art, video, verify, in that order
// Options
//   --only=a,b   only ids that start with one of these prefixes
//   --force      regenerate even when the request hash matches
//   --retake     with verify: regenerate clips whose transcript score is below 0.85
//   --dry        print what would be generated, call nothing
//
// Idempotent: every asset records the sha256 of its request. A rerun skips any asset whose file
// exists and whose request (model, voice, text, prompt, settings) is unchanged.
// Keys are read from the environment only. They are never printed, logged or written to disk.
import { readFile, writeFile, mkdir, stat, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { buildVoiceScript } from '../js/voice-script.js';
import { CAST, TTS, SFX_MODEL, SFX, MUSIC, STYLE, IMAGE_MODEL, VIDEO_MODEL, BUDGET, ART, VIDEO } from './ai-asset-spec.mjs';

// Node's fetch ignores HTTPS_PROXY unless NODE_USE_ENV_PROXY=1 (Node 22.21+). Behind a proxy,
// re-run this script once with it set so every request goes through the proxy.
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, ['--no-warnings', ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } });
  process.exit(r.status ?? 1);
}
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = 'assets/ai';
const MANIFEST = join(ROOT, OUT, 'manifest.json');
const PROVENANCE = join(ROOT, OUT, 'provenance.json');
const QA = join(ROOT, OUT, 'qa.json');
const CAST_FILE = join(ROOT, OUT, 'cast.json');
const EL = 'https://api.elevenlabs.io';
const FAL = 'https://queue.fal.run';

const args = process.argv.slice(2);
const cmd = args.find(a => !a.startsWith('--')) || 'help';
const opt = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
// The id filter is mutable so verify --retake can narrow voices() to the low-scoring clips.
let filter = opt.only ? (ids => id => ids.some(p => id.startsWith(p)))(String(opt.only).split(',')) : () => true;
const wanted = id => filter(id);

const sha = v => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex');
const today = () => new Date().toISOString();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const has = bin => { try { execFileSync(bin, ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } };
const FFMPEG = has('ffmpeg');

async function readJSON(file, fallback) { try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; } }
const state = {
  manifest: await readJSON(MANIFEST, { version: 1, assets: {} }),
  provenance: await readJSON(PROVENANCE, []),
  qa: await readJSON(QA, { takes: {}, results: {} }),
};
async function save() {
  await mkdir(join(ROOT, OUT), { recursive: true });
  state.manifest.generatedAt = today();
  const sorted = Object.fromEntries(Object.entries(state.manifest.assets).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(MANIFEST, JSON.stringify({ ...state.manifest, assets: sorted }, null, 1) + '\n');
  await writeFile(PROVENANCE, JSON.stringify(state.provenance, null, 1) + '\n');
  await writeFile(QA, JSON.stringify(state.qa, null, 1) + '\n');
}

function key(name) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set. Export it in your shell; the script never stores it.`);
  return v;
}

async function http(url, init = {}, tries = 4) {
  for (let i = 1; ; i++) {
    let res;
    try { res = await fetch(url, init); } catch (e) { if (i >= tries) throw e; await sleep(1500 * i); continue; }
    if (res.ok) return res;
    const body = (await res.text()).slice(0, 300).replace(/[A-Za-z0-9_-]{32,}/g, '[redacted]');
    if ((res.status === 429 || res.status >= 500) && i < tries) { await sleep(2000 * i); continue; }
    throw new Error(`${init.method || 'GET'} ${url.split('?')[0]} -> ${res.status}: ${body}`);
  }
}
const elHeaders = () => ({ 'xi-api-key': key('ELEVENLABS_API_KEY'), 'Content-Type': 'application/json' });
const falHeaders = () => ({ Authorization: 'Key ' + key('FAL_KEY'), 'Content-Type': 'application/json' });

async function writeAsset(rel, buf) {
  const abs = join(ROOT, rel);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, buf);
  return buf.length;
}
function duration(rel) {
  if (!FFMPEG) return undefined;
  try {
    const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(ROOT, rel)]).toString().trim();
    return Math.round(Number(out) * 100) / 100 || undefined;
  } catch { return undefined; }
}
function fresh(id, hash) {
  const a = state.manifest.assets[id];
  return !opt.force && a && a.hash === hash && existsSync(join(ROOT, a.file));
}
function record(id, entry, prov) {
  state.manifest.assets[id] = entry;
  // Append-only: every paid generation stays in the log, including ones later replaced.
  state.provenance.push({ id, date: today(), file: entry.file, bytes: entry.bytes, hash: entry.hash, ...prov });
}
async function pool(items, n, fn) {
  let next = 0, failed = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) {
      const item = items[next++];
      try { await fn(item); } catch (e) { failed++; console.error(`  ! ${item.id}: ${e.message}`); }
    }
  }));
  if (failed) console.error(`${failed} item(s) failed; rerun the same command to retry only those.`);
}

// ---------- ElevenLabs ----------
const seedFor = hash => parseInt(hash.slice(0, 8), 16) % 4294967295;

async function voices() {
  const lines = buildVoiceScript().filter(l => wanted(l.id));
  const jobs = [];
  for (const l of lines) {
    const cast = CAST[l.speaker];
    if (!cast) throw new Error(`No cast entry for speaker "${l.speaker}" (${l.id})`);
    const take = state.qa.takes[l.id] || 0;
    const request = { tool: 'elevenlabs.tts', model: TTS.model, voiceId: cast.voiceId, text: l.say, format: TTS.format, take };
    const hash = sha(request).slice(0, 16);
    if (fresh(l.id, hash)) continue;
    jobs.push({ id: l.id, l, cast, request, hash });
  }
  console.log(`voices: ${jobs.length} to generate, ${lines.length - jobs.length} up to date`);
  if (opt.dry) return jobs.forEach(j => console.log('  ' + j.id));
  await pool(jobs, 4, async ({ id, l, cast, request, hash }) => {
    const res = await http(`${EL}/v1/text-to-speech/${cast.voiceId}?output_format=${TTS.format}`, {
      method: 'POST', headers: elHeaders(),
      body: JSON.stringify({ text: l.say, model_id: TTS.model, seed: seedFor(hash) }),
    });
    const buf = Buffer.from(await res.arrayBuffer());
    const file = `${OUT}/voice/${l.kind}/${id}.mp3`;
    const bytes = await writeAsset(file, buf);
    record(id, { type: 'voice', file, bytes, dur: duration(file), hash, kind: l.kind, speaker: l.speaker, text: l.say },
      { type: 'voice', tool: 'ElevenLabs', endpoint: '/v1/text-to-speech', model: TTS.model, voice: cast.voice, voiceId: cast.voiceId, text: l.say, characters: l.say.length, requestId: res.headers.get('request-id') || undefined });
    console.log(`  + ${id} (${bytes} B)`);
  });
  await save();
}

async function sfx() {
  const jobs = SFX.filter(s => wanted('sfx.' + s.id)).map(s => {
    const request = { tool: 'elevenlabs.sfx', model: SFX_MODEL, prompt: s.prompt, dur: s.dur, loop: !!s.loop };
    return { s, request, hash: sha(request).slice(0, 16), id: 'sfx.' + s.id };
  }).filter(j => !fresh(j.id, j.hash));
  console.log(`sfx: ${jobs.length} to generate`);
  if (opt.dry) return;
  await pool(jobs, 3, async ({ s, id, hash }) => {
    const res = await http(`${EL}/v1/sound-generation?output_format=mp3_44100_96`, {
      method: 'POST', headers: elHeaders(),
      body: JSON.stringify({ text: s.prompt, duration_seconds: s.dur, loop: !!s.loop, model_id: SFX_MODEL, prompt_influence: 0.5 }),
    });
    const file = `${OUT}/sfx/${s.id}.mp3`;
    const bytes = await writeAsset(file, Buffer.from(await res.arrayBuffer()));
    record(id, { type: 'sfx', file, bytes, dur: duration(file), hash, loop: !!s.loop },
      { type: 'sfx', tool: 'ElevenLabs', endpoint: '/v1/sound-generation', model: SFX_MODEL, prompt: s.prompt, params: { duration_seconds: s.dur, loop: !!s.loop } });
    console.log(`  + ${id} (${bytes} B)`);
  });
  await save();
}

async function music() {
  const jobs = MUSIC.filter(m => wanted('music.' + m.id)).map(m => {
    const request = { tool: 'elevenlabs.music', prompt: m.prompt, lengthMs: m.lengthMs };
    return { m, hash: sha(request).slice(0, 16), id: 'music.' + m.id };
  }).filter(j => !fresh(j.id, j.hash));
  console.log(`music: ${jobs.length} to generate`);
  if (opt.dry) return;
  await pool(jobs, 2, async ({ m, id, hash }) => {
    const res = await http(`${EL}/v1/music?output_format=mp3_44100_96`, {
      method: 'POST', headers: elHeaders(),
      body: JSON.stringify({ prompt: m.prompt, music_length_ms: m.lengthMs, force_instrumental: true }),
    });
    const file = `${OUT}/music/${m.id}.mp3`;
    const bytes = await writeAsset(file, Buffer.from(await res.arrayBuffer()));
    record(id, { type: 'music', file, bytes, dur: duration(file), hash, title: m.title },
      { type: 'music', tool: 'ElevenLabs', endpoint: '/v1/music', model: 'ElevenLabs Music', prompt: m.prompt, params: { music_length_ms: m.lengthMs, force_instrumental: true } });
    console.log(`  + ${id} "${m.title}" (${bytes} B)`);
  });
  await save();
}

// Speech-to-text QA: proves each clip says the scripted words. Scored on words and on letters
// (so "Eastside" transcribed as "East Side" is not a miss); the better score counts.
const words = s => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
function editRatio(x, y) {
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const row = [i];
    for (let j = 1; j <= y.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = row;
  }
  return Math.max(0, 1 - prev[y.length] / Math.max(1, x.length));
}
function similarity(script, heard) {
  const a = words(script), b = words(heard);
  return Math.max(editRatio(a, b), editRatio([...a.join('')], [...b.join('')]));
}
async function verify() {
  const voices = Object.entries(state.manifest.assets).filter(([id, a]) => a.type === 'voice' && wanted(id));
  const todo = voices.filter(([id, a]) => opt.force || state.qa.results[id]?.hash !== a.hash);
  console.log(`verify: ${todo.length} clip(s) to transcribe`);
  if (opt.dry) return;
  await pool(todo.map(([id, a]) => ({ id, a })), 4, async ({ id, a }) => {
    const form = new FormData();
    form.append('model_id', 'scribe_v1');
    form.append('file', new Blob([await readFile(join(ROOT, a.file))], { type: 'audio/mpeg' }), id + '.mp3');
    const res = await http(`${EL}/v1/speech-to-text`, { method: 'POST', headers: { 'xi-api-key': key('ELEVENLABS_API_KEY') }, body: form });
    const transcript = String((await res.json()).text || '');
    const score = Math.round(similarity(a.text, transcript) * 1000) / 1000;
    state.qa.results[id] = { hash: a.hash, score, transcript };
  });
  const low = Object.entries(state.qa.results).filter(([id, r]) => state.manifest.assets[id] && r.score < 0.85);
  const scores = Object.values(state.qa.results).map(r => r.score);
  state.qa.summary = { clips: scores.length, mean: Math.round(scores.reduce((s, v) => s + v, 0) / Math.max(1, scores.length) * 1000) / 1000, below085: low.length, model: 'scribe_v1', date: today() };
  console.log(`verify: mean score ${state.qa.summary.mean}, ${low.length} below 0.85`);
  for (const [id, r] of low) console.log(`  ~ ${id} ${r.score}: "${r.transcript}"`);
  if (opt.retake && low.length) {
    for (const [id] of low) state.qa.takes[id] = (state.qa.takes[id] || 0) + 1;
    await save();
    console.log('retaking low-scoring clips with a new seed…');
    const ids = new Set(low.map(([id]) => id)), saved = filter;
    filter = id => ids.has(id);
    try { await voices(); await verify(); } finally { filter = saved; }
    return;
  }
  await save();
}

// ---------- fal.ai ----------
function falCount(type) { return state.provenance.filter(p => p.tool === 'fal.ai' && p.type === type).length; }
async function falRun(model, input, label) {
  const sub = await (await http(`${FAL}/${model}`, { method: 'POST', headers: falHeaders(), body: JSON.stringify(input) })).json();
  const started = Date.now();
  for (;;) {
    await sleep(model.includes('video') ? 5000 : 1500);
    const st = await (await http(sub.status_url, { headers: falHeaders() })).json();
    if (st.status === 'COMPLETED') break;
    if (st.status && !['IN_QUEUE', 'IN_PROGRESS'].includes(st.status)) throw new Error(`${label}: fal status ${st.status}`);
    if (Date.now() - started > 15 * 60e3) throw new Error(`${label}: timed out in fal queue`);
  }
  const out = await (await http(sub.response_url, { headers: falHeaders() })).json();
  return { out, requestId: sub.request_id, seconds: Math.round((Date.now() - started) / 1000) };
}
async function download(url) { return Buffer.from(await (await http(url)).arrayBuffer()); }
function tmp(name) { return join(tmpdir(), 'nc-ai-' + process.pid + '-' + name); }

async function art() {
  const jobs = ART.filter(a => wanted('art.' + a.id)).map(a => {
    const prompt = a.raw ? a.prompt : a.prompt + STYLE;
    const request = { tool: 'fal.image', model: IMAGE_MODEL, prompt, size: [1280, 720], seed: a.seed };
    return { a, prompt, hash: sha(request).slice(0, 16), id: 'art.' + a.id };
  }).filter(j => !fresh(j.id, j.hash));
  console.log(`art: ${jobs.length} to generate (budget used ${falCount('image')}/${BUDGET.images})`);
  if (opt.dry) return;
  for (const { a, prompt, hash, id } of jobs) {
    if (falCount('image') >= BUDGET.images) { console.error('image budget reached; stopping'); break; }
    const seed = a.seed ?? seedFor(hash);
    const input = { prompt, image_size: { width: 1280, height: 720 }, num_inference_steps: 28, guidance_scale: 3.5, seed, num_images: 1, enable_safety_checker: true };
    const { out, requestId, seconds } = await falRun(IMAGE_MODEL, input, id);
    const src = out.images?.[0]?.url;
    if (!src) throw new Error(id + ': no image in response');
    const raw = await download(src);
    const file = `${OUT}/art/${a.id}.webp`;
    await mkdir(join(ROOT, OUT, 'art'), { recursive: true });
    if (FFMPEG) {
      const t = tmp(a.id + '.jpg'); await writeFile(t, raw);
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', t, '-c:v', 'libwebp', '-quality', '82', join(ROOT, file)]);
      await rm(t, { force: true });
    } else await writeAsset(file.replace('.webp', '.jpg'), raw);
    const bytes = (await stat(join(ROOT, file))).size;
    record(id, { type: 'image', file, bytes, hash, w: 1280, h: 720 },
      { type: 'image', tool: 'fal.ai', endpoint: `${FAL}/${IMAGE_MODEL}`, model: IMAGE_MODEL, prompt, params: { seed, steps: 28, guidance: 3.5, size: '1280x720' }, requestId, seconds, sourceBytes: raw.length, estCostUsd: 0.025 });
    await save();
    console.log(`  + ${id} (${bytes} B, ${seconds}s)`);
  }
}

function transcode(input, file, poster) {
  // H.264 720p, no audio, web-optimised; step the quality down until the file is under 4 MB.
  for (const crf of [23, 26, 29, 32]) {
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', input, '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,fps=30',
      '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', String(crf), '-an', '-movflags', '+faststart', join(ROOT, file)]);
    const size = execFileSync('stat', ['-c', '%s', join(ROOT, file)]).toString().trim();
    if (Number(size) <= 4 * 1024 * 1024) break;
  }
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', join(ROOT, file), '-frames:v', '1', '-c:v', 'libwebp', '-quality', '75', join(ROOT, poster)]);
}
async function video() {
  const jobs = VIDEO.filter(v => wanted('video.' + v.id)).map(v => {
    const from = state.manifest.assets['art.' + v.from];
    const request = { tool: 'fal.video', model: VIDEO_MODEL, prompt: v.prompt, from: from?.hash, duration: '5' };
    return { v, from, hash: sha(request).slice(0, 16), id: 'video.' + v.id };
  }).filter(j => !fresh(j.id, j.hash));
  console.log(`video: ${jobs.length} to generate (budget used ${falCount('video')}/${BUDGET.videos})`);
  if (opt.dry) return;
  if (!FFMPEG) console.warn('ffmpeg not found: keeping the raw model output (not transcoded).');
  await mkdir(join(ROOT, OUT, 'video'), { recursive: true });
  await pool(jobs, 3, async ({ v, from, hash, id }) => {
    if (!from) throw new Error(`${id}: source image art.${v.from} missing; run "art" first`);
    if (falCount('video') >= BUDGET.videos) throw new Error('video budget reached');
    // Reserve the budget slot before the slow call so parallel workers cannot overspend.
    const slot = { id: id + '#reserved', tool: 'fal.ai', type: 'video', date: today(), reserved: true };
    state.provenance.push(slot);
    let jpg = tmp(v.id + '.jpg');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', join(ROOT, from.file), '-q:v', '3', jpg]);
    const image_url = 'data:image/jpeg;base64,' + (await readFile(jpg)).toString('base64');
    await rm(jpg, { force: true });
    const input = { prompt: v.prompt, image_url, duration: '5', negative_prompt: 'text, letters, logo, watermark, blur, distortion, low quality, fast motion', cfg_scale: 0.5 };
    let result;
    try { result = await falRun(VIDEO_MODEL, input, id); }
    catch (e) { state.provenance = state.provenance.filter(p => p !== slot); throw e; }
    state.provenance = state.provenance.filter(p => p !== slot);
    const { out, requestId, seconds } = result;
    const src = out.video?.url;
    if (!src) throw new Error(id + ': no video in response');
    const raw = await download(src);
    const file = `${OUT}/video/${v.id}.mp4`, poster = `${OUT}/video/${v.id}.webp`;
    if (FFMPEG) { const t = tmp(v.id + '.raw.mp4'); await writeFile(t, raw); transcode(t, file, poster); await rm(t, { force: true }); }
    else await writeAsset(file, raw);
    const bytes = (await stat(join(ROOT, file))).size;
    record(id, { type: 'video', file, bytes, dur: duration(file), hash, poster: FFMPEG ? poster : undefined, from: 'art.' + v.from },
      { type: 'video', tool: 'fal.ai', endpoint: `${FAL}/${VIDEO_MODEL}`, model: VIDEO_MODEL, prompt: v.prompt, sourceImage: 'art.' + v.from, params: { duration: '5', cfg_scale: 0.5 }, requestId, seconds, sourceBytes: raw.length, transcode: FFMPEG ? 'libx264 720p crf<=32 faststart, no audio' : 'none', estCostUsd: 0.35 });
    await save();
    console.log(`  + ${id} (${raw.length} B raw -> ${bytes} B, ${seconds}s)`);
  });
  await save();
}

// ---------- manifest / cast ----------
async function manifest() {
  for (const [id, a] of Object.entries(state.manifest.assets)) {
    if (!existsSync(join(ROOT, a.file))) { console.warn('missing file, dropping', id); delete state.manifest.assets[id]; continue; }
    a.bytes = (await stat(join(ROOT, a.file))).size;
    if (a.dur === undefined && /\.(mp3|mp4)$/.test(a.file)) a.dur = duration(a.file);
  }
  const counts = {};
  for (const l of buildVoiceScript()) counts[l.speaker] = (counts[l.speaker] || 0) + 1;
  const cast = Object.fromEntries(Object.entries(CAST).map(([k, c]) => [k, { ...c, model: TTS.model, lines: counts[k] || 0 }]));
  await writeFile(CAST_FILE, JSON.stringify(cast, null, 1) + '\n');
  const totals = {};
  for (const a of Object.values(state.manifest.assets)) { const t = (totals[a.type] ||= { count: 0, bytes: 0 }); t.count++; t.bytes += a.bytes; }
  state.manifest.totals = totals;
  await save();
  console.log('manifest:', JSON.stringify(totals));
}

const commands = { voices, sfx, music, art, video, verify, manifest };
if (cmd === 'all') {
  for (const c of ['voices', 'sfx', 'music', 'art', 'video', 'verify', 'manifest']) await commands[c]();
} else if (commands[cmd]) {
  await commands[cmd]();
  if (cmd !== 'manifest' && !opt.dry) await manifest();
} else {
  console.log('usage: node tools/gen-ai-assets.mjs <voices|sfx|music|art|video|verify|manifest|all> [--only=prefix] [--force] [--retake] [--dry]');
}
