import test from 'node:test';
import assert from 'node:assert/strict';
import { describe, ADVANCED } from '../js/graphics-panel.js';
import { PRESETS, CUSTOM_KEY, CUSTOM_VALUES, applyOverrides, readCustom, saveCustom } from '../js/settings.js';
import { AUTO_KEY, readAuto, writeAuto } from '../js/auto-quality.js';
import { createGraphics } from '../js/graphics.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const auto = { choice: 'auto', name: 'Adreno 740', preset: PRESETS.medium, fps: 60, measured: true };

test('the line under the settings, state by state', () => {
  assert.equal(describe(auto), 'Detected: Adreno 740. Picked Medium, 60 fps.');
  assert.equal(describe({ ...auto, measured: false }), 'Detected: Adreno 740. Picked Medium.', 'no promise without a measurement');
  assert.equal(describe({ ...auto, waiting: 'menu' }), 'Auto will test your device while this menu is open.');
  assert.equal(describe({ ...auto, waiting: 'outside' }), 'Auto will test your device the next time you pause outdoors.');
  assert.equal(describe({ ...auto, probing: true }), 'Testing your device. You can play now.');
  assert.equal(describe({ ...auto, lighter: true, fps: 30 }), 'Detected: Adreno 740. Picked Medium, 30 fps. Running a little lighter to stay smooth.');
  assert.equal(describe({ ...auto, choice: 'high', preset: PRESETS.high, needsReload: true }), 'High: 56 people, 28 cars, 400 m view. Traffic and people change after a reload.');
  assert.match(describe({ ...auto, capped: true, fps: 30 }), /30 fps\. Your device limits the screen to 30 fps/);
  assert.doesNotMatch(describe({ ...auto, wrongGpu: true }), /Windows/, 'not while the game runs well');
  assert.match(describe({ ...auto, wrongGpu: true, preset: PRESETS.low }), /High performance/);
  assert.match(describe({ ...auto, software: true }), /^No graphics chip found/);
});

test('the player\'s own choices change the preset, and only what they name', () => {
  const { low, medium, high, ultra } = PRESETS;
  assert.equal(applyOverrides(medium, {}), medium);
  assert.equal(applyOverrides(medium, { fps: '30', scale: '50' }), medium, 'these are not part of the preset');
  assert.equal(applyOverrides(medium, { view: 'normal', crowd: 'normal', shadow: 'off' }), medium, 'nothing differs: the same object');
  assert.equal(applyOverrides(ultra, { shadow: 'on', glow: 'on' }), ultra, 'On never takes away');
  const shadow = applyOverrides(low, { shadow: 'on' });
  assert.deepEqual([shadow.id, shadow.look.shadow, shadow.look.shadowRange, shadow.look.bloom], ['low', 2048, 46, null]);
  assert.equal(applyOverrides(high, { shadow: 'off' }).look.shadowRange, 0);
  const crowd = applyOverrides(medium, { crowd: 'many', view: 'near' });
  assert.deepEqual([crowd.cars, crowd.peds, crowd.far], [32, 64, 160]);
  assert.equal(crowd.look, medium.look, 'the glow pass is not rebuilt for a crowd');
  assert.deepEqual([applyOverrides(high, { glow: 'off' }).look.bloom, applyOverrides(high, { glow: 'off' }).look.mirror], [null, false]);
  assert.equal(applyOverrides(medium, { glow: 'on' }).look.mirror, true);
});

test('every row of the panel offers values the settings accept, and bad ones are dropped', () => {
  for (const [key, , values] of ADVANCED) assert.deepEqual(Object.keys(values), CUSTOM_VALUES[key], key);
  const store = memory();
  saveCustom(store, { view: 'near', shadow: 'maybe', scale: '75', other: 1 });
  assert.deepEqual(readCustom(store), { view: 'near', scale: '75' });
  store.setItem(CUSTOM_KEY, 'no');
  assert.deepEqual(readCustom(store), {});
});

// graphics.js with a renderer that only remembers its size.
function boot({ gpu = 'ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)', touch = true, storage = memory(), search = '' } = {}) {
  Object.assign(globalThis, { innerWidth: 844, innerHeight: 390, devicePixelRatio: 3 });
  const before = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: touch });
  const gl = { RENDERER: 1, getExtension: () => null, getParameter: () => gpu, readPixels() {} };
  const renderer = {
    ratio: 1, domElement: Object.assign(new EventTarget(), { width: 1, height: 1 }), getContext: () => gl, setRenderTarget() {}, render() { this.draws = (this.draws ?? 0) + 1; },
    setPixelRatio(r) { this.ratio = r; }, setSize(w, h) { this.domElement.width = w * this.ratio; this.domElement.height = h * this.ratio; },
  };
  const scene = { userData: {} }, camera = { updateProjectionMatrix() {} };
  const gfx = createGraphics({ search, storage, webdriver: false });
  gfx.attach(renderer, camera, scene);
  gfx.trafficOptions(null); gfx.pedOptions(null, camera);
  globalThis.matchMedia = before;
  let now = 1000;
  const run = (n, ms, covered) => { for (let i = 0; i < n; i++) { now += ms; if (gfx.pace(now, covered)) { gfx.onFrame(ms, now); if (gfx.shouldDraw(covered)) gfx.render(scene, camera); } } };
  return { gfx, renderer, storage, scene, camera, run };
}

test('the test runs behind the menu, is kept, and does not run twice', async () => {
  const a = boot();
  assert.equal(a.gfx.preset.id, 'medium');
  assert.equal(a.gfx.status.waiting, 'menu');
  a.run(10, 16, true);
  assert.equal(a.gfx.status.probing, false, 'not before the menu is ready');
  await a.gfx.menuReady();
  a.run(4, 16, true);
  assert.equal(a.gfx.status.probing, true);
  a.run(80, 16, true);
  assert.equal(a.gfx.status.probing, false);
  assert.ok(a.gfx.lastProbe.complete);
  assert.equal(readAuto(a.storage, a.gfx.gpu).preset, a.gfx.preset.id);
  const b = boot({ storage: a.storage });
  assert.equal(b.gfx.preset.id, a.gfx.preset.id);
  await b.gfx.menuReady();
  b.run(80, 16, true);
  assert.equal(b.gfx.lastProbe, undefined);
  const c = boot({ storage: a.storage, gpu: 'Mali-G57' });
  assert.equal(c.gfx.status.waiting, 'menu', 'another chip is tested again');
});

test('PLAY in the middle of the test keeps the preset and gives the resolution back', async () => {
  const a = boot(), full = a.renderer.ratio;
  await a.gfx.menuReady();
  a.run(24, 16, true);
  assert.equal(a.gfx.status.probing, true);
  a.gfx.playStarted();
  assert.equal(a.renderer.ratio, full);
  assert.equal(a.gfx.preset.id, 'medium');
  a.run(20, 16, false);
  assert.equal(a.gfx.preset.id, 'medium', 'half a test waits for the next pause');
});

test('a phone that was closed in the middle of play starts one preset lower', () => {
  const storage = memory(), gpu = 'Adreno (TM) 740';
  writeAuto(storage, { gpu, preset: 'medium', fps: 60, at: 1, drops: 0, open: true });
  assert.equal(boot({ gpu, storage }).gfx.preset.id, 'low');
  assert.deepEqual([readAuto(storage, gpu).drops, readAuto(storage, gpu).open], [1, false]);
  assert.equal(boot({ gpu, storage }).gfx.preset.id, 'low', 'and stays there');
  writeAuto(storage, { gpu, preset: 'medium', fps: 60, at: 1, drops: 0, open: true });
  assert.equal(boot({ gpu, storage, touch: false }).gfx.preset.id, 'medium', 'a computer does not close pages');
});

test('a phone in power saving mode is aimed at 30, at full resolution', () => {
  const a = boot();
  a.run(60, 1000 / 30, true);
  a.run(200, 1000 / 30, false);
  assert.deepEqual([a.gfx.governor.target, a.gfx.dyn.scale, a.gfx.status.capped], [30, 1, true]);
});

test('the choices of the player: quality, a fixed resolution, a new test', () => {
  const a = boot();
  a.gfx.setChoice('ultra');
  assert.deepEqual([a.gfx.preset.id, a.gfx.status.needsReload, a.gfx.status.waiting], ['ultra', true, null]);
  a.gfx.setChoice('medium');
  assert.equal(a.gfx.status.needsReload, false, 'back on what the scene was made with');
  const full = a.renderer.ratio;
  a.gfx.setOverride('scale', '50');
  assert.ok(Math.abs(a.renderer.ratio - full / 2) < 0.01 && !a.gfx.dyn.enabled);
  assert.deepEqual(readCustom(a.storage), { scale: '50' });
  a.gfx.resetOverrides();
  assert.equal(a.renderer.ratio, full);
  assert.equal(a.gfx.dyn.enabled, true);
  writeAuto(a.storage, { gpu: a.gfx.gpu, preset: 'low', fps: 30, at: 1, drops: 2, open: false });
  a.gfx.retest();
  assert.equal(JSON.parse(a.storage.getItem(AUTO_KEY)).preset, null);
  assert.deepEqual([a.gfx.settings.choice, a.gfx.status.waiting], ['auto', 'menu']);
});

test('a computer that plays far too slowly gets a lower preset without waiting for a pause, a phone at 30 does not', () => {
  const run = (touch, gpu, ms) => {
    const { gfx } = boot({ gpu, touch });
    const first = gfx.preset.id;
    let now = performance.now();
    for (let i = 0; i < 60000 / ms; i++) { now += ms; gfx.pace(now, false); gfx.onFrame(ms, now); }
    return [first, gfx.preset.id];
  };
  const pc = 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 (0x00001F82) Direct3D11 vs_5_0 ps_5_0, D3D11)';
  assert.deepEqual(run(false, pc, 40), ['high', 'very-low'], '25 fps');
  assert.deepEqual(run(false, pc, 16.7), ['high', 'high'], '60 fps');
  assert.deepEqual(run(true, undefined, 40), ['medium', 'medium'], 'a phone waits for the menu');
});

test('a remembered preset that is too heavy now is left within half a minute, and the lower one is kept', () => {
  const storage = memory();
  const { gfx } = boot({ gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)', touch: false, storage });
  writeAuto(storage, { gpu: gfx.gpu, preset: 'high', fps: 60, at: 1, drops: 0, open: false });
  const again = boot({ gpu: gfx.gpu, touch: false, storage }).gfx;
  let now = performance.now(), seconds = 0;
  while (again.preset.id === 'high' && seconds < 60) { now += 45; seconds += 0.045; again.pace(now, false); again.onFrame(45, now); }
  assert.equal(again.preset.id, 'medium');
  assert.ok(seconds < 30, `${seconds} s`);
  assert.equal(readAuto(storage, gfx.gpu).preset, 'medium', 'and it is remembered');
});
