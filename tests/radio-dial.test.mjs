import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { createRadioDial, DIAL_KEY, LOCAL_TRACKS } from '../js/radio-dial.js';
import { createRadioSchedule } from '../js/radio.js';
import { createAudio } from '../js/audio.js';
import { RADIO } from '../js/ai-content.js';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('assets/ai/manifest.json', root), 'utf8'));
const wait = ms => new Promise(r => setTimeout(r, ms));
const memory = (start = {}) => {
  const map = new Map(Object.entries(start));
  return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
};
// Plays nothing; every clip lasts until it is stopped.
function stage(assets = { ...manifest.assets, ...LOCAL_TRACKS }) {
  const playing = new Set(), log = [];
  const audio = {
    manifest: { assets }, context: { currentTime: 0 },
    has: id => !!assets[id], entry: id => assets[id],
    play(id) {
      log.push(id);
      let end; const done = new Promise(r => { end = r; });
      playing.add(id);
      return { done, stop() { playing.delete(id); end(false); } };
    },
  };
  return { audio, playing, log };
}
const programme = set => [...set].filter(id => id !== 'sfx.radio-tune');

test('the dial: four stations, one audible, both directions, and the choice is remembered', async () => {
  const { audio, playing } = stage(), storage = memory(), tuned = [];
  const dial = createRadioDial({ audio, storage, onTune: t => tuned.push([t.station.id, t.on]) });
  assert.deepEqual(dial.stations.map(s => s.name), ['NEON 88.7', 'DRIFT 93.3', 'APEX 101.5', 'WIRE 106.1']);
  dial.start();
  await wait(560);
  assert.match(programme(playing).join(), /^music\.radio-\d$/);
  dial.tune(1); dial.tune(1); // two quick presses: only the last one is heard
  await wait(560);
  assert.match(programme(playing).join(), /^music\.apex-\d$/);
  dial.tune(1);
  await wait(560);
  assert.match(programme(playing).join(), /^radio\.(news|traffic|ad)-\d+$/, 'WIRE is talk without the DJ');
  dial.tune(1); dial.tune(-1); dial.tune(-1); dial.tune(-1);
  assert.equal(dial.station.id, 'drift');
  assert.equal(dial.toggle(), false);
  assert.equal(dial.on, false);
  assert.deepEqual(programme(playing), []);
  assert.deepEqual(JSON.parse(storage.map.get(DIAL_KEY)), { id: 'drift', off: true });
  dial.start();
  assert.equal(dial.on, false, 'getting into the next car does not switch it on again');
  const later = createRadioDial({ audio, storage });
  assert.equal(later.station.id, 'drift');
  assert.equal(later.powered, false);
  later.tune(1);
  assert.equal(later.on, true, 'tuning switches it on');
  later.stop();
  // One button: on, every station in turn, off, and round again.
  const touch = createRadioDial({ audio, storage: null }), seen = [];
  for (let i = 0; i < 6; i++) { touch.cycle(); seen.push(touch.on ? touch.station.id : 'off'); }
  touch.stop();
  assert.deepEqual(seen, ['neon', 'drift', 'apex', 'wire', 'off', 'neon']);
  assert.deepEqual(tuned.at(-1), ['drift', false]);
});

test('a station comes back where its song would be, and time stands still with the sound', async () => {
  const { audio, log } = stage(), offsets = [];
  const play = audio.play;
  audio.play = (id, opts) => { offsets.push([id, opts.offset ?? 0]); return play(id); };
  const dial = createRadioDial({ audio, storage: memory({ [DIAL_KEY]: '{"id":"drift"}' }) });
  dial.start(); await wait(560);
  const song = log.at(-1);
  dial.tune(1);
  audio.context.currentTime = 20;
  dial.tune(-1); await wait(560);
  assert.deepEqual(offsets.at(-1), [song, 20]);
  dial.stop();
});

test('news of what the player did reaches the talk station too, and each airs it once', () => {
  const { audio } = stage();
  const dial = createRadioDial({ audio, storage: null });
  assert.equal(dial.notify('heist:harbor-ghost:complete'), true);
  assert.equal(dial.notify('heat'), true);
  assert.equal(dial.notify('nonsense'), false);
  const talk = RADIO.map(r => ({ ...r, id: 'radio.' + r.id })).filter(s => s.kind !== 'dj');
  const wire = createRadioSchedule({ segments: talk, rotation: ['news', 'traffic', 'ad', 'traffic'], rng: () => 0.4 });
  wire.notify('heist:harbor-ghost:complete');
  const ids = Array.from({ length: 60 }, () => wire.next().id);
  assert.equal(ids[0], 'radio.news-2');
  assert.equal(ids.filter(id => id === 'radio.news-2').length, 1);
  assert.ok(ids.every(id => !id.includes('dj')));
  for (let i = 1; i < ids.length; i++) assert.notEqual(ids[i], ids[i - 1]);
});

test('without generated clips there is no radio, and broken or blocked storage does no harm', () => {
  assert.equal(createRadioDial({ audio: stage(LOCAL_TRACKS).audio, storage: null }), null);
  const { audio } = stage();
  for (const storage of [null, memory({ [DIAL_KEY]: '{broken' }), memory({ [DIAL_KEY]: '{"id":"gone"}' }), { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } }]) {
    const dial = createRadioDial({ audio, storage });
    assert.equal(dial.station.id, 'neon');
    dial.tune(1); dial.stop();
  }
});

test('a station that cannot play says so', async () => {
  const { audio } = stage(), failed = [];
  audio.play = id => ({ done: Promise.resolve(id === 'sfx.radio-tune'), stop() {} });
  const schedule = createRadioSchedule({ tracks: [], segments: [] });
  assert.equal(schedule.next(), null);
  const { createRadio } = await import('../js/radio.js');
  const radio = createRadio({ audio, schedule, onFailure: () => failed.push('empty') });
  radio.start(); await wait(560);
  assert.equal(radio.on, false);
  assert.deepEqual(failed, ['empty']);
});

test('the songs exist, are ours to ship, and only two stay in memory', async () => {
  const made = JSON.parse(readFileSync(new URL('assets/radio/provenance.json', root), 'utf8'));
  let bytes = 0;
  for (const [id, a] of Object.entries(LOCAL_TRACKS)) {
    bytes += statSync(new URL(a.file, root)).size;
    const from = made.find(m => m.id === id);
    assert.ok(from?.prompt && from.tool && from.model && from.generationId, id + ' has a record of how it was made');
    assert.deepEqual([from.file, from.title], [a.file, a.title]);
    assert.equal(manifest.assets[id], undefined, 'the generated manifest stays as it was');
  }
  assert.ok(bytes < 4.5e6);
  const fetched = [];
  class Ctx {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    node() { const p = () => ({ value: 1, setTargetAtTime() {}, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} }); return { gain: p(), frequency: p(), playbackRate: p(), connect: n => n, disconnect() {}, start() {}, stop() { this.onended?.(); } }; }
    createGain() { return this.node(); } createBiquadFilter() { return this.node(); } createWaveShaper() { return this.node(); } createBufferSource() { return this.node(); }
    decodeAudioData(_d, ok) { ok({ duration: 80 }); }
  }
  const audio = createAudio({ Ctx, storage: null, localAssets: LOCAL_TRACKS,
    fetchImpl: async url => { if (!String(url).endsWith('.json')) fetched.push(url); return { ok: true, json: async () => manifest, arrayBuffer: async () => new ArrayBuffer(8) }; } });
  audio.unlock(); await audio.loadManifest();
  assert.equal(audio.entry('music.drift-1').title, 'Slow Exit');
  for (const id of ['music.drift-1', 'music.drift-2', 'music.drift-1', 'music.apex-1', 'music.drift-1', 'music.drift-2']) { audio.play(id, { bus: 'radio' }); await wait(5); }
  assert.deepEqual(fetched.map(f => f.match(/(\w+-\d)/)[1]), ['drift-1', 'drift-2', 'apex-1', 'drift-2'], 'the least recent song is let go');
});
