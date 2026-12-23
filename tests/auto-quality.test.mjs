import test from 'node:test';
import assert from 'node:assert/strict';
import { createProbe, chooseQuality, predictMs, readAuto, writeAuto, AUTO_KEY, RENDER_VERSION } from '../js/auto-quality.js';
import { PRESET_ORDER, pixelRatio } from '../js/settings.js';
import { baseRatio } from '../js/render-budget.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const sizesFor = (w, h, dpr, mobile) => Object.fromEntries(PRESET_ORDER.map(id =>
  [id, w * h / 1e6 * pixelRatio(baseRatio(Math.max(w, h), dpr, id), id, 1, { mobile, cssPixels: w * h / 1e6 }) ** 2]));

// A device that needs a + b * megapixels per frame, on a clock of its own.
function device(a, b, { mp = 1, first = 0 } = {}) {
  let t = 0, scale = null, frames = 0;
  const scales = [];
  const probe = createProbe({ now: () => t, setScale: s => { scale = s; scales.push(s); }, finish: () => {}, pixels: () => mp * scale ** 2 });
  const draw = () => { frames++; t += a + b * mp * scale ** 2 + (frames <= 3 ? first : 0); };
  return { probe, scales, draw, run(n = 100) { for (let i = 0; i < n && !probe.done; i++) probe.frame(draw); return probe.result; }, get frames() { return frames; } };
}

test('the probe separates the cost of a frame from the cost of its pixels', () => {
  for (const [a, b] of [[3, 2], [2.5, 9], [12, 14], [6, 0.5]]) {
    const d = device(a, b, { mp: 1.4, first: 120 }), r = d.run();
    assert.ok(r.complete && r.samples === 10);
    assert.ok(Math.abs(r.fixedMs - a) < a * 0.05 + 0.02 && Math.abs(r.perMP - b) < b * 0.05 + 0.02, `${a}, ${b} read as ${r.fixedMs}, ${r.perMP}`);
    assert.deepEqual(d.scales, [1, 0.6, null], 'the size is given back');
  }
});

test('the probe stops in time, and says when it knows too little', () => {
  const slow = device(60, 140).run();
  assert.equal(slow.complete, false);
  assert.ok(Math.abs(slow.fixedMs - slow.perMP) < 1e-9, 'one size only: half each');
  const crawl = device(700, 100);
  assert.equal(crawl.run(), null);
  assert.ok(crawl.frames <= 3);
  const d = device(5, 5);
  for (let i = 0; i < 6; i++) d.probe.frame(d.draw);
  d.probe.cancel();
  assert.equal(d.scales.at(-1), null);
  assert.equal(d.probe.result, null, 'two samples are not enough');
  const before = d.frames;
  d.probe.frame(d.draw);
  assert.equal(d.frames, before + 1, 'a finished probe still draws');
});

test('three phones measured on Low', () => {
  const pick = (fixedMs, perMP, w = 844, h = 390) => chooseQuality({
    measure: { fixedMs, perMP, complete: true }, from: 'low', guess: 'low', exact: true, max: 'high', mobile: true, sizes: sizesFor(w, h, 3, true) });
  assert.deepEqual(pick(3, 2), { preset: 'medium', fps: 60 });
  assert.deepEqual(pick(3, 4), { preset: 'low', fps: 60 });
  assert.deepEqual(pick(12, 14), { preset: 'very-low', fps: 30 });
  for (const [a, b] of [[3, 2], [3, 4], [12, 14], [2, 1], [1, 1]]) assert.deepEqual(pick(a, b, 390, 844), pick(a, b), 'upright and sideways agree');
});

test('a faster device never gets a lower preset', () => {
  for (const mobile of [false, true]) for (const [a, b] of [[1, 1], [1, 0], [0.2, 2], [2, 0.3]]) {
    let last = PRESET_ORDER.length;
    for (let i = 1; i <= 200; i++) {
      const { preset } = chooseQuality({ measure: { fixedMs: a * i * 0.15, perMP: b * i * 0.15, complete: true }, from: 'medium', guess: 'medium', exact: false,
        mobile, sizes: mobile ? sizesFor(844, 390, 3, true) : sizesFor(1920, 1080, 1, false) });
      assert.ok(PRESET_ORDER.indexOf(preset) <= last);
      last = PRESET_ORDER.indexOf(preset);
    }
    assert.equal(last, 0, 'the slowest of them ends on Very low');
  }
});

test('the choice stays near the name of a known chip, and nearer after half a test', () => {
  const at = (fixedMs, perMP, more) => chooseQuality({ measure: { fixedMs, perMP, complete: true, ...more.measure }, from: 'low', guess: 'medium', exact: true, sizes: sizesFor(1280, 720, 1, false), ...more }).preset;
  assert.equal(at(0.1, 0.1, {}), 'ultra');
  assert.equal(at(0.1, 0.1, { guess: 'low' }), 'high');
  assert.equal(at(0.1, 0.1, { guess: 'low', exact: false }), 'ultra');
  assert.equal(at(0.1, 0.1, { guess: 'low', exact: false, measure: { complete: false, fixedMs: 0.1, perMP: 0.1 } }), 'medium');
  assert.equal(at(90, 90, { guess: 'high' }), 'low');
  assert.equal(at(0.1, 0.1, { max: 'low' }), 'low', 'the limit of the device wins');
  assert.equal(predictMs({ fixedMs: 4, perMP: 3 }, 'high', 'high', 2), 10);
});

test('the result belongs to one chip and one version of the game', () => {
  const store = memory(), value = { gpu: 'A', preset: 'high', fps: 30, at: 5, drops: 1, open: true };
  assert.ok(writeAuto(store, value));
  assert.deepEqual(readAuto(store, 'A'), { preset: 'high', fps: 30, at: 5, drops: 1, open: true });
  const none = { preset: null, fps: 60, at: 0, drops: 0, open: false };
  assert.deepEqual(readAuto(store, 'B'), none);
  store.setItem(AUTO_KEY, JSON.stringify({ v: 1, ...value, render: RENDER_VERSION + 'x' }));
  assert.deepEqual(readAuto(store, 'A'), none);
  store.setItem(AUTO_KEY, '{broken');
  assert.deepEqual(readAuto(store, 'A'), none);
  store.setItem(AUTO_KEY, JSON.stringify({ v: 1, gpu: 'A', render: RENDER_VERSION, preset: 'best', fps: 'x', drops: -3 }));
  assert.deepEqual(readAuto(store, 'A'), none);
  assert.equal(writeAuto({ setItem() { throw new Error('full'); } }, value), false);
});
