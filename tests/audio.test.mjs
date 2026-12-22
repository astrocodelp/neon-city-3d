import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { buildVoiceScript, splitAttribution, SPEAKERS } from '../js/voice-script.js';
import { createVoiceIndex, missingClips, heatBand } from '../js/voice-lines.js';
import { createVoiceQueue, readVolumes, writeVolumes, DEFAULT_VOLUMES, STORE_KEY, assetEntry, assetsOfType, createAudio } from '../js/audio.js';
import { createRadioSchedule, createRadio, RADIO_MAX_FAILS } from '../js/radio.js';
import { createGameEvents } from '../js/game-events.js';
import { createConversationSystem } from '../js/conversation-system.js';
import { HEISTS } from '../js/heists.js';
import { LEADS, FINAL_LEAD, brief } from '../js/case-file.js';
import { FALLBACK_NEWS } from '../js/director.js';
import { DISPATCH, RADIO, BARKS, VOICEMAILS } from '../js/ai-content.js';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('assets/ai/manifest.json', root), 'utf8'));
const cast = JSON.parse(readFileSync(new URL('assets/ai/cast.json', root), 'utf8'));
const lines = buildVoiceScript();
const index = createVoiceIndex(lines);
const seq = values => { let i = 0; return () => values[i++ % values.length]; };

test('voice script: unique ids, every speaker is cast, content counts match the brief', () => {
  assert.equal(new Set(lines.map(l => l.id)).size, lines.length);
  for (const l of lines) {
    assert.ok(cast[l.speaker], `${l.id} speaker ${l.speaker} has a cast entry`);
    assert.ok(l.say && l.say.length <= 400, `${l.id} has speakable text`);
    assert.doesNotMatch(l.say, /[“”"]|^[A-Z][a-z]+:/, `${l.id} spoken text has no quote marks or "Name:" prefix`);
  }
  assert.ok(DISPATCH.length >= 40, 'about 40 dispatch lines');
  assert.equal(RADIO.length, 30);
  assert.equal(Object.keys(VOICEMAILS).length, 5);
  assert.equal(BARKS.length, 30);
  // One consistent voice per named character.
  const voiceOf = new Map();
  for (const l of lines) {
    const id = cast[l.speaker].voiceId;
    if (voiceOf.has(l.speaker)) assert.equal(voiceOf.get(l.speaker), id);
    voiceOf.set(l.speaker, id);
  }
  const named = ['mara', 'patch', 'dex', 'victor', 'luna', 'rook', 'narrator', 'anchor', 'dj', 'dispatch'];
  assert.equal(new Set(named.map(k => cast[k].voiceId)).size, named.length, 'named characters have distinct voices');
});

test('every scripted game line is in the voice script', () => {
  const text = new Set(lines.map(l => l.text));
  for (const script of Object.values(createConversationSystem().scripts)) {
    assert.ok(text.has(script.opening));
    for (const node of Object.values(script.nodes)) assert.ok(text.has(node.text), node.text);
  }
  for (const h of HEISTS) {
    assert.ok(text.has(h.brief));
    h.stages.slice(1).forEach(s => assert.ok(text.has(s.title)));
  }
  for (const l of [...LEADS, FINAL_LEAD]) assert.ok(text.has(l));
  for (const n of FALLBACK_NEWS) assert.ok(text.has(n.headline + '. ' + n.body));
});

test('coverage: every voice line id has a clip on disk and every manifest file exists', () => {
  assert.deepEqual(missingClips(lines, manifest), []);
  for (const [id, a] of Object.entries(manifest.assets)) {
    const path = new URL(a.file, root);
    assert.ok(existsSync(path), `${id} -> ${a.file}`);
    assert.equal(statSync(path).size, a.bytes, `${id} byte count matches the manifest`);
    assert.ok(a.file.startsWith('assets/ai/'));
  }
});

test('speech-to-text QA: every clip was transcribed and matches its script', () => {
  const qa = JSON.parse(readFileSync(new URL('assets/ai/qa.json', root), 'utf8'));
  for (const id of lines.map(l => l.id)) {
    const r = qa.results[id];
    assert.ok(r, `${id} was verified`);
    assert.equal(r.hash, manifest.assets[id].hash, `${id} verified against the current clip`);
    assert.ok(r.score >= 0.85, `${id} transcript score ${r.score}`);
  }
});

test('asset budget: total AI asset weight stays under 40 MB, videos under 4 MB', () => {
  const total = Object.values(manifest.assets).reduce((s, a) => s + a.bytes, 0);
  assert.ok(total < 40 * 1024 * 1024, `total ${total}`);
  for (const v of assetsOfType(manifest, 'video')) assert.ok(v.bytes <= 4 * 1024 * 1024, v.id);
  const prov = JSON.parse(readFileSync(new URL('assets/ai/provenance.json', root), 'utf8'));
  assert.ok(prov.filter(p => p.tool === 'fal.ai' && p.type === 'video').length <= 12);
  assert.ok(prov.filter(p => p.tool === 'fal.ai' && p.type === 'image').length <= 30);
  for (const id of Object.keys(manifest.assets)) assert.ok(prov.some(p => p.id === id), `${id} has provenance`);
});

test('manifest lookup helpers', () => {
  assert.equal(assetEntry(manifest, 'sfx.siren').type, 'sfx');
  assert.equal(assetEntry(manifest, 'nope'), null);
  assert.equal(assetEntry(null, 'sfx.siren'), null);
  assert.ok(assetsOfType(manifest, 'music').some(m => m.id === 'music.title'));
});

test('dialogue matching finds the voiced lines inside composite turns', () => {
  const scripts = createConversationSystem().scripts;
  assert.deepEqual(index.matchDialogue('Mara Chen — Club owner · Neon Strip', scripts['Mara Chen'].opening), ['conv.mara-chen.opening']);
  // A revisit turn: "Mara remembers you—especially “…”. <trust node>"
  const conv = createConversationSystem();
  conv.open('Patch'); conv.choose(0);
  const again = conv.open('Patch');
  assert.deepEqual(index.matchDialogue('Patch — Harbor mechanic', again.text), ['conv.patch.drive']);
  // A completed contract prepends the completion line.
  const done = createConversationSystem().open('Mara Chen', 'complete');
  assert.deepEqual(index.matchDialogue('Mara Chen — Club owner', done.text), ['conv.mara-chen.complete', 'conv.mara-chen.opening']);
  // Unknown speaker or rewritten (Nano) text: no clip.
  assert.deepEqual(index.matchDialogue('Stranger', 'Hello'), []);
  assert.deepEqual(index.matchDialogue('Rook — Street mechanic', 'A completely new line.'), []);
});

test('every dialogue turn a player can reach maps to a clip of the right speaker', () => {
  for (const [name, script] of Object.entries(createConversationSystem().scripts)) {
    const conv = createConversationSystem();
    const first = conv.open(name);
    assert.ok(index.matchDialogue(name, first.text).length, `${name} opening`);
    for (const [node, def] of Object.entries(script.nodes)) {
      const ids = index.matchDialogue(name + ' — role', def.text);
      assert.deepEqual(ids, [`conv.${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${node}`]);
      assert.equal(index.get(ids[0]).speaker, SPEAKERS[name]);
    }
  }
});

test('narrative leads, stages, briefs and voicemails resolve', () => {
  const heists = { active: () => null, get: () => ({ status: 'available' }) };
  assert.deepEqual(index.matchNarrative(brief(heists) + ' · H / Heists'), ['lead.0']);
  assert.deepEqual(index.matchNarrative('HEIST COMPLETE: Harbor Ghost +$3,000 · ' + LEADS[2]), ['lead.2']);
  assert.equal(splitAttribution(LEADS[0]).speaker, 'mara');
  for (const h of HEISTS) {
    assert.ok(index.voicemail(h.id) && index.brief(h.id));
    for (let i = 1; i < h.stages.length; i++) assert.equal(index.stage(h.id, i), `heist.${h.id}.stage.${i}`);
  }
  assert.equal(index.stage('harbor-ghost', 0), null);
});

test('dispatch picks the crime, respects heat band, district and heist, and avoids repeats', () => {
  assert.equal(heatBand(0), 0); assert.equal(heatBand(10), 1); assert.equal(heatBand(45), 2); assert.equal(heatBand(90), 3);
  const theft = index.dispatch({ crime: 'vehicle-theft', heat: 10 }, [], () => 0);
  assert.equal(index.get(theft).crime, 'vehicle-theft');
  assert.ok(index.get(theft).heat <= 1);
  assert.equal(index.dispatch({ crime: 'vehicle-theft', heat: 10, district: 'The Harbor' }, [], () => 0), 'dispatch.theft-4');
  assert.equal(index.dispatch({ crime: 'heist', heat: 5, heist: 'heights-ransom' }, [], () => 0), 'dispatch.heist-heights-ransom');
  const recent = [];
  for (let i = 0; i < 4; i++) recent.push(index.dispatch({ crime: 'clear', heat: 0 }, recent, () => 0.5));
  assert.equal(new Set(recent).size, 4, 'four clear calls without a repeat');
  assert.equal(index.dispatch({ crime: 'jaywalking' }), null);
  for (const crime of ['vehicle-theft', 'assault', 'assault-officer', 'death', 'pursuit', 'clear']) {
    for (const heat of [0, 30, 50, 90]) assert.ok(index.dispatch({ crime, heat }), `${crime}@${heat}`);
  }
  assert.ok(index.bark('flee', [], () => 0).startsWith('bark.flee-'));
});

test('voice queue: order, priority interrupts, barks dropped, ducking', async () => {
  const log = [], duck = [];
  const pending = [];
  const play = id => { log.push('play ' + id); let resolve; const done = new Promise(r => { resolve = r; }); pending.push({ id, resolve }); return { done, stop: () => { log.push('stop ' + id); resolve(false); } }; };
  const q = createVoiceQueue({ play, onDuck: on => duck.push(on) });
  const finish = async () => { pending.shift().resolve(true); await new Promise(r => setTimeout(r, 0)); };
  q.say({ ids: ['a1', 'a2'], priority: 'narrative' });
  assert.deepEqual(log, ['play a1']);
  assert.equal(q.say({ ids: ['bark'], priority: 'bark' }), false, 'bark dropped while speaking');
  q.say({ ids: ['n2'], priority: 'narrative' });
  await finish();
  assert.deepEqual(log, ['play a1', 'play a2']);
  q.say({ ids: ['d1'], priority: 'dialogue' }); // interrupts a2 and drops queued n2
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(log.slice(2), ['stop a2', 'play d1']);
  assert.equal(q.pending, 0);
  pending.splice(0, pending.length - 1);
  await finish();
  assert.equal(q.busy, false);
  assert.deepEqual(duck, [true, true, false]);
  q.say({ ids: ['b1'], priority: 'brief' });
  q.stop('dialogue');
  assert.equal(q.busy, true, 'stop("dialogue") leaves a brief playing');
  q.stop();
  assert.equal(q.busy, false);
  assert.equal(q.say({ ids: [] }), false);
});

test('volumes persist, clamp and ignore junk', () => {
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.deepEqual(readVolumes(storage), DEFAULT_VOLUMES);
  writeVolumes(storage, { ...DEFAULT_VOLUMES, music: 0.2 });
  assert.equal(readVolumes(storage).music, 0.2);
  store.set(STORE_KEY, JSON.stringify({ music: 7, voice: 'x', sfx: -1 }));
  const v = readVolumes(storage);
  assert.equal(v.music, 1); assert.equal(v.voice, DEFAULT_VOLUMES.voice); assert.equal(v.sfx, 0);
  store.set(STORE_KEY, '{broken');
  assert.deepEqual(readVolumes(storage), DEFAULT_VOLUMES);
  assert.deepEqual(readVolumes({ getItem() { throw new Error('denied'); } }), DEFAULT_VOLUMES);
});

test('audio starts when the browser blocks site data and even asking for storage throws', () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  try { assert.equal(createAudio({ Ctx: undefined }).setVolume('music', 0.3), true); }
  finally { if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete globalThis.localStorage; }
});

test('audio engine is inert without Web Audio (node, old browsers) and before unlock', async () => {
  const store = new Map();
  const audio = createAudio({ Ctx: undefined, fetchImpl: async () => ({ ok: true, json: async () => manifest }), storage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } });
  assert.equal(audio.unlock(), false);
  const h = audio.play('sfx.siren');
  assert.equal(await h.done, false);
  await audio.loadManifest();
  assert.ok(audio.has('voicemail.harbor-ghost'));
  assert.equal(audio.setVolume('music', 0.3), true);
  assert.equal(audio.setVolume('nope', 0.3), false);
  assert.equal(JSON.parse(store.get(STORE_KEY)).music, 0.3);
});

test('radio: tracks alternate with breaks, events unlock their segment once, no quick repeats', () => {
  const tracks = ['music.radio-1', 'music.radio-2', 'music.radio-3'];
  const r = createRadioSchedule({ tracks, rng: seq([0.1, 0.7, 0.4, 0.9, 0.2]) });
  const first = Array.from({ length: 12 }, () => r.next());
  assert.equal(first[0].type, 'track');
  for (let i = 1; i < first.length; i++) {
    if (first[i].type === 'track') assert.equal(first[i - 1].type, 'segment', 'never two tracks back to back');
    if (first[i].type === 'track' && first[i - 2]?.type === 'track') assert.notEqual(first[i].id, first[i - 2].id);
  }
  for (const item of first.filter(i => i.type === 'segment')) assert.ok(!item.segment.after, 'locked segments stay off air');
  assert.equal(r.notify('heist:harbor-ghost:complete'), true);
  assert.equal(r.notify('not-a-tag'), false);
  let item; let n = 0;
  do { item = r.next(); n++; } while (item.type !== 'segment' && n < 4);
  assert.equal(item.id, 'radio.news-2', 'the harbor news airs at the next break');
  const later = Array.from({ length: 40 }, () => r.next()).map(i => i.id);
  assert.ok(!later.includes('radio.news-2'), 'event news airs once');
  const segs = later.filter(id => id.startsWith('radio.'));
  for (let i = 1; i < segs.length; i++) assert.notEqual(segs[i], segs[i - 1]);
});

test('radio: repeatable heat chatter and works with no music', () => {
  const r = createRadioSchedule({ tracks: [], rng: () => 0 });
  r.notify('heat');
  const ids = Array.from({ length: 4 }, () => r.next().id);
  assert.ok(ids.some(id => id === 'radio.dj-6' || id === 'radio.traffic-2'));
  assert.ok(ids.every(id => id.startsWith('radio.')));
});

// A minimal Web Audio stand-in: enough graph for createAudio(); every decode fails.
class StubAudioContext {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
  node() { const param = () => ({ value: 1, setTargetAtTime() {}, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} }); return { gain: param(), frequency: param(), connect: n => n, disconnect() {} }; }
  createGain() { return this.node(); }
  createBiquadFilter() { return this.node(); }
  createWaveShaper() { return this.node(); }
  resume() { return Promise.resolve(); }
  decodeAudioData(_d, _ok, fail) { fail(new Error('stub')); }
}

for (const [label, fetchImpl] of [
  ['manifest 404', async () => ({ ok: false, status: 404, json: async () => ({}) })],
  ['network error', async () => { throw new Error('offline'); }],
  ['clips 404', async url => (String(url).endsWith('manifest.json') ? { ok: true, json: async () => manifest } : { ok: false, status: 404 })],
]) {
  test(`radio with unplayable audio (${label}) never starves the event loop and switches itself off`, async () => {
    const audio = createAudio({ Ctx: StubAudioContext, fetchImpl, storage: null });
    assert.equal(audio.unlock(), true);
    await audio.loadManifest();
    const radio = createRadio({ audio, schedule: createRadioSchedule({ tracks: ['music.radio-1', 'music.radio-2'] }), retryMs: 20 });
    let ticks = 0;
    const iv = setInterval(() => ticks++, 10);
    radio.start();
    await new Promise(r => setTimeout(r, 900));
    clearInterval(iv);
    assert.ok(ticks >= 20, `timers kept firing (${ticks} ticks)`);
    assert.equal(radio.on, false, `gave up after ${RADIO_MAX_FAILS} failures in a row`);
    radio.start();
    assert.equal(radio.on, true, 'getting back in the car tries again');
    radio.stop();
  });
}

test('radio skips ids the manifest lacks without playing them and keeps going when clips play', async () => {
  const played = [];
  const audio = {
    has: id => id !== 'radio.dj-1',
    entry: () => ({ dur: 1 }),
    play(id) { played.push(id); return { done: new Promise(r => setTimeout(() => r(true), 1)), stop() {} }; },
  };
  const items = [{ type: 'segment', id: 'radio.dj-1', segment: {} }, { type: 'track', id: 'music.radio-1' }];
  let i = 0;
  const schedule = { next: () => items[i++ % 2], notify: () => true };
  const radio = createRadio({ audio, schedule, onSubtitle: () => {} });
  radio.start();
  await new Promise(r => setTimeout(r, 650));
  assert.equal(radio.on, true, 'one missing id per cycle is not a reason to stop');
  assert.ok(!played.includes('radio.dj-1'));
  assert.ok(played.filter(id => id === 'music.radio-1').length >= 3);
  radio.stop();
});

test('game events isolate failing listeners', () => {
  const ev = createGameEvents();
  const seen = [];
  const warn = console.warn; console.warn = () => {};
  ev.on('crime', () => { throw new Error('boom'); });
  ev.on('crime', c => seen.push(c.type));
  const off = ev.on('*', (p, name) => seen.push(name));
  ev.emit('crime', { type: 'assault' });
  off();
  ev.emit('crime', { type: 'death' });
  console.warn = warn;
  assert.deepEqual(seen, ['assault', 'crime', 'death']);
});

test('game.js wiring stays thin and the pipeline never stores keys', () => {
  const game = readFileSync(new URL('js/game.js', root), 'utf8');
  const hook = game.slice(game.indexOf('// ---- AI media hook-in'), game.indexOf('// ---- end AI media hook-in'));
  assert.ok(hook.length > 0 && hook.split('\n').length <= 16);
  assert.ok((game.match(/gameEvents\.emit\(/g) || []).length >= 8);
  const tool = readFileSync(new URL('tools/gen-ai-assets.mjs', root), 'utf8');
  assert.match(tool, /process\.env\[name\]/);
  for (const f of ['assets/ai/manifest.json', 'assets/ai/provenance.json', 'assets/ai/qa.json', 'assets/ai/cast.json']) {
    const text = readFileSync(new URL(f, root), 'utf8');
    assert.doesNotMatch(text, /xi-api-key|Authorization|sk_[a-f0-9]{20,}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}:[a-f0-9]{32}/i, f);
  }
});

test('suspend and resume follow tab visibility, and temporary levels never touch saved volumes', () => {
  const calls = [];
  let hidden = false, context = null;
  class Ctx extends StubAudioContext {
    constructor() { super(); context = this; this.gains = []; }
    createGain() { const n = this.node(); n.gain.setTargetAtTime = v => { n.gain.value = v; }; this.gains.push(n); return n; }
    suspend() { this.state = 'suspended'; calls.push('suspend'); return Promise.resolve(); }
    resume() { this.state = 'running'; calls.push('resume'); return Promise.resolve(); }
  }
  const audio = createAudio({ Ctx, fetchImpl: async () => ({ ok: false }), storage: null, isHidden: () => hidden });
  audio.unlock();
  hidden = true;
  audio.suspend();
  audio.unlock(); audio.resume();
  assert.deepEqual(calls, ['suspend'], 'a hidden page stays silent');
  hidden = false;
  audio.resume();
  assert.deepEqual(calls, ['suspend', 'resume']);
  const radio = audio.output('radio').destination;
  audio.setLevel('radio', 0.3);
  assert.ok(Math.abs(radio.gain.value - DEFAULT_VOLUMES.radio * 0.3) < 1e-9);
  audio.setVolume('radio', 0.5);
  assert.equal(radio.gain.value, 0.15);
  assert.equal(audio.volumes().radio, 0.5);
  audio.setLevel('radio', 1);
  assert.equal(radio.gain.value, 0.5);
  assert.ok(context);
});
