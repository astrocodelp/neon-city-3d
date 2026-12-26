// Rendering performance: graphics presets, dynamic resolution, bench statistics and route,
// collision buckets, instanced signals, material sides and the deployment cache headers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import {
  PRESETS, PRESET_ORDER, presetFor, stepPreset, guessPreset, pickFromWarmup, pixelRatio,
  readSettings, saveSettings, bootPreset, createDynamicResolution, SETTINGS_KEY,
} from '../js/settings.js';
import { percentile, onePercentLowFps, summarizeBench, createWindow, BENCH_PATH, samplePath, benchPose } from '../js/perf-stats.js';
import { createColliderGrid } from '../js/collider-grid.js';
import { LINES, ROAD_HALF } from '../js/traffic-sim.js';
import { characterSide, FRONT_SIDE, DOUBLE_SIDE, prepareCharacter } from '../js/material-fix.js';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }; };

// ---------- presets ----------
test('presets scale every budget monotonically from Very low to Ultra', () => {
  const { low, medium } = PRESETS;
  for (const key of ['dprCap', 'cars', 'peds', 'far', 'fogFar', 'pedHide', 'pedFullRate']) {
    for (let i = 1; i < PRESET_ORDER.length; i++) assert.ok(PRESETS[PRESET_ORDER[i - 1]][key] <= PRESETS[PRESET_ORDER[i]][key], `${key} must not shrink as quality rises`);
  }
  assert.ok(low.dprCap <= 1 && low.peds < medium.peds && low.cars < medium.cars);
  assert.equal(presetFor('nope').id, 'medium');
  assert.deepEqual(PRESET_ORDER, ['very-low', 'low', 'medium', 'high', 'ultra']);
  assert.equal(stepPreset('low', -1), 'very-low');
  assert.equal(stepPreset('very-low', -1), 'very-low');
  assert.equal(stepPreset('medium', +1), 'high');
  assert.equal(stepPreset('high', +5), 'ultra');
});

test('Medium keeps the counts the browser harnesses rely on', () => {
  // tests/browser-vehicles.cjs expects 20 traffic cars; browser-check expects >= 20 people.
  assert.equal(PRESETS.medium.cars, 20);
  assert.equal(PRESETS.medium.peds, 40);
  assert.equal(PRESETS.medium.far, 400);
  assert.equal(PRESETS.medium.dprCap, 1.5);
});

test('the GPU string gives a sensible first guess', () => {
  assert.equal(guessPreset('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'), 'very-low');
  assert.equal(guessPreset('llvmpipe (LLVM 15.0.7, 256 bits)'), 'very-low');
  assert.equal(guessPreset('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)'), 'high');
  assert.equal(guessPreset('Apple M2 Pro'), 'high');
  assert.equal(guessPreset('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)'), 'medium');
  assert.equal(guessPreset('Apple M1'), 'medium');
  assert.equal(guessPreset('Mali-G78'), 'low');
  assert.equal(guessPreset('anything', { mobile: true }), 'low');
});

test('the warm-up steps down on slow frames and up only on very fast ones', () => {
  assert.equal(pickFromWarmup('medium', 16), 'medium');
  assert.equal(pickFromWarmup('medium', 24), 'low');
  assert.equal(pickFromWarmup('high', 40), 'low');
  assert.equal(pickFromWarmup('high', 24), 'medium');
  assert.equal(pickFromWarmup('medium', 7), 'high');
  assert.equal(pickFromWarmup('medium', NaN), 'medium');
});

test('pixel ratio = layout budget, capped by the preset, scaled by dynamic resolution', () => {
  assert.equal(pixelRatio(1.5, PRESETS.medium, 1), 1.5);
  assert.equal(pixelRatio(1.5, PRESETS.low, 1), 1);
  assert.equal(pixelRatio(1.5, PRESETS.medium, 0.6), 0.9);
  assert.equal(pixelRatio(2, 'high', 1), 2);
  assert.equal(pixelRatio(1, 'low', 0.1), 0.5, 'never below half resolution');
});

test('settings: URL beats saved choice; automation gets a fixed Medium without dynamic resolution', () => {
  const store = memory();
  assert.deepEqual(readSettings({ search: '', storage: store }), { choice: 'auto', dynamic: true, autoPreset: null });
  assert.deepEqual(readSettings({ search: '', storage: store, webdriver: true }), { choice: 'medium', dynamic: false, autoPreset: null });
  assert.equal(readSettings({ search: '?quality=low', storage: store, webdriver: true }).choice, 'low');
  assert.equal(readSettings({ search: '?dynres=1', storage: store, webdriver: true }).dynamic, true);
  assert.equal(readSettings({ search: '?quality=bogus', storage: store }).choice, 'auto');
  assert.ok(saveSettings(store, { choice: 'high', dynamic: false, autoPreset: 'low' }));
  assert.deepEqual(readSettings({ search: '', storage: store }), { choice: 'high', dynamic: false, autoPreset: 'low' });
  store.setItem(SETTINGS_KEY, '{not json');
  assert.equal(readSettings({ search: '', storage: store }).choice, 'auto', 'a corrupt save falls back to defaults');
  assert.equal(saveSettings({ setItem() { throw new Error('quota'); } }, { choice: 'low' }), false);
});

test('boot preset: an explicit choice, else the remembered auto pick, else the GPU guess', () => {
  assert.equal(bootPreset({ choice: 'high' }, 'SwiftShader'), 'high');
  assert.equal(bootPreset({ choice: 'auto', autoPreset: 'low' }, 'RTX 4090'), 'low');
  assert.equal(bootPreset({ choice: 'auto', autoPreset: null }, 'RTX 4090'), 'high');
});

// ---------- dynamic resolution ----------
test('dynamic resolution steps down 0.1 at a time to 0.6 under sustained slow frames', () => {
  const d = createDynamicResolution();
  const scales = [];
  for (let i = 0, now = 0; i < 400; i++, now += 40) { const s = d.update(40, now); if (s != null) scales.push(s); }
  assert.deepEqual(scales, [0.9, 0.8, 0.7, 0.6]);
  assert.equal(d.scale, 0.6);
});

test('dynamic resolution recovers on fast frames and holds steady in the dead band', () => {
  const d = createDynamicResolution();
  for (let now = 0; now < 20000; now += 40) d.update(40, now);
  assert.equal(d.scale, 0.6);
  let changes = 0;
  for (let now = 20000; now < 40000; now += 17.5) if (d.update(17.5, now) != null) changes++;
  assert.equal(changes, 0, '17.5 ms is above the up threshold (17) and below high (18): no hunting');
  for (let now = 40000; now < 60000; now += 8) d.update(8, now);
  assert.equal(d.scale, 1);
});

test('dynamic resolution scales back up on a vsync-capped 60 Hz display', () => {
  const frame = 1000 / 60;
  // The finding: one clamped stall after 10 s of perfect 60 fps must not cost resolution for good.
  const d = createDynamicResolution();
  let now = 0;
  for (let i = 0; i < 600; i++, now += frame) d.update(frame, now);
  d.update(100, now); now += 100;
  for (let i = 0; i < 7200; i++, now += frame) d.update(frame, now);
  assert.equal(d.scale, 1, 'a single hitch does not move the scale');
  // Ten 60 ms hitches 2 s apart do not ratchet it down either.
  for (let h = 0; h < 10; h++) {
    d.update(60, now); now += 60;
    for (let i = 0; i < 120; i++, now += frame) d.update(frame, now);
  }
  assert.equal(d.scale, 1);
  // Real sustained load drops it; back at 60 fps it climbs all the way up again.
  for (let i = 0; i < 300; i++, now += 40) d.update(40, now);
  assert.equal(d.scale, 0.6);
  for (let i = 0; i < 60 * 20; i++, now += frame) d.update(frame, now);
  assert.equal(d.scale, 1, 'steady 16.7 ms frames recover full resolution');
  assert.ok(Math.abs(d.refreshMs - frame) < 0.01);
});

test('dynamic resolution backs off when a step up immediately misses vsync', () => {
  const d = createDynamicResolution();
  let now = 0, ups = 0;
  for (let i = 0; i < 300; i++, now += 40) d.update(40, now);
  for (let i = 0; i < 240; i++, now += 1000 / 60) d.update(1000 / 60, now);
  // From here: full resolution misses vsync (33 ms), anything less makes 60 fps.
  for (let t = 0; t < 30000; t += 1) {
    const ms = d.scale >= 0.99 ? 1000 / 30 : 1000 / 60;
    const prev = d.scale;
    d.update(ms, now); now += ms;
    if (d.scale > prev) ups++;
    if (now > 1e6) break;
  }
  assert.ok(ups <= 7, `stepped up ${ups} times instead of hunting`);
});

test('dynamic resolution waits a second between changes and ignores stalls', () => {
  const d = createDynamicResolution();
  let changes = 0;
  for (let now = 0; now < 2500; now += 30) if (d.update(30, now) != null) changes++;
  assert.ok(changes <= 3, `changed ${changes} times in 2.5 s`);
  const e = createDynamicResolution();
  e.update(16, 0);
  e.update(5000, 2000);              // one tab-switch frame
  assert.ok(e.ema < 25, 'a single stall is clamped before it enters the average');
  assert.equal(e.update(NaN, 3000), null);
  const off = createDynamicResolution(); off.enabled = false;
  for (let now = 0; now < 10000; now += 50) assert.equal(off.update(50, now), null);
});

// ---------- statistics ----------
test('percentiles, 1% low and the bench summary', () => {
  assert.equal(percentile([], 50), null);
  assert.equal(percentile([5, 1, 3], 50), 3);
  assert.equal(percentile([1, 2, 3, 4], 100), 4);
  const frames = Array(990).fill(16).concat(Array(10).fill(50));
  assert.equal(percentile(frames, 50), 16);
  assert.equal(percentile(frames, 99), 16);
  assert.equal(percentile(frames, 100), 50);
  assert.equal(onePercentLowFps(frames), 20);
  const s = summarizeBench({ frameMs: frames, cpuMs: [2, 3, 4], gpuMs: [], draws: [300, 412, 280], tris: [1, 5, 2] }, { gpu: 'x' });
  assert.equal(s.gpu, 'x');
  assert.equal(s.frames, 1000);
  assert.equal(s.p50, 16); assert.equal(s.low1, 20); assert.equal(s.maxDraws, 412); assert.equal(s.maxTris, 5);
  assert.equal(s.gpuP50, null, 'no timer query: null, not zero');
  assert.equal(s.longFrames, 0);
  assert.ok(Math.abs(s.fps - 1000 * 1000 / (990 * 16 + 500)) < 0.1);
  const w = createWindow(3); [1, 2, 3, 4].forEach(v => w.push(v));
  assert.deepEqual(w.values().sort(), [2, 3, 4]);
});

// ---------- bench route ----------
test('the bench route starts at the spawn, stays on streets and crosses tile borders', () => {
  assert.deepEqual([BENCH_PATH[0].x, BENCH_PATH[0].z], [0, 26]);
  assert.equal(BENCH_PATH[0].t, 0); assert.equal(BENCH_PATH.at(-1).t, 1);
  const onRoad = p => LINES.some(L => Math.abs(p.x - L) <= ROAD_HALF || Math.abs(p.z - L) <= ROAD_HALF);
  const tiles = new Set();
  for (let u = 0; u <= 1; u += 0.002) {
    const p = samplePath(u);
    assert.ok(onRoad(p), `bench camera leaves the road at u=${u.toFixed(3)} (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
    tiles.add(Math.floor(p.x / 60) + '_' + Math.floor(p.z / 60));
  }
  assert.ok(tiles.size >= 6, `route visits ${tiles.size} tiles`);
  const a = benchPose(0.5);
  assert.ok(Math.hypot(a.lookX - a.x, a.lookZ - a.z) > 1, 'the camera looks along the route');
  const end = benchPose(1);
  assert.ok(Math.hypot(end.lookX - end.x, end.lookZ - end.z) > 1, 'the last frame still has a heading');
});

// ---------- collision buckets ----------
test('bucketed collision returns exactly what the full scan returns', () => {
  const boxes = JSON.parse(read('assets/city/colliders.json')).cells.filter(c => c.top >= 2.5 && c.hx >= 0.4 && c.hz >= 0.4);
  const R = 0.45;
  const collideWith = (list, px, pz) => {
    for (let pass = 0; pass < 2; pass++) {
      let moved = false;
      for (const c of list(px, pz)) {
        const dx = px - c.x, dz = pz - c.z;
        const ox = c.hx + R - Math.abs(dx), oz = c.hz + R - Math.abs(dz);
        if (ox <= 0 || oz <= 0) continue;
        if (ox < oz) px = c.x + Math.sign(dx || 1) * (c.hx + R); else pz = c.z + Math.sign(dz || 1) * (c.hz + R);
        moved = true;
      }
      if (!moved) break;
    }
    return [px, pz];
  };
  const grid = createColliderGrid(boxes);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let pushed = 0, maxNear = 0;
  for (let i = 0; i < 20000; i++) {
    const x = -200 + rnd() * 400, z = -250 + rnd() * 450;
    const full = collideWith(() => boxes, x, z), fast = collideWith(grid.near, x, z);
    if (full[0] !== x || full[1] !== z) pushed++;
    assert.deepEqual(fast, full, `differs at (${x}, ${z})`);
    maxNear = Math.max(maxNear, grid.near(x, z).length);
  }
  assert.ok(pushed > 1000, 'the sample includes many points inside buildings');
  assert.ok(maxNear < boxes.length / 5, `a cell holds ${maxNear} of ${boxes.length} boxes`);
});

// ---------- signals ----------
test('the signals draw as four instanced meshes and lenses follow the phase', async () => {
  globalThis.matchMedia ??= () => ({ matches: false });
  const { Traffic } = await import('../js/agents.js');
  const { TrafficSim, signalLayout } = await import('../js/traffic-sim.js');
  const added = [];
  const t = new Traffic({ add: o => added.push(o) }, { count: 0, seed: 1 });
  t.sim = new TrafficSim({ seed: 1, count: 0 });
  t.addSignalLamps();
  assert.deepEqual(added.map(o => [o.name, o.isInstancedMesh, o.count]),
    [['signal_poles', true, 112], ['signal_heads', true, 112], ['signal_lenses', true, 336], ['signal_stoplines', true, 112]]);
  const layout = signalLayout();
  assert.equal(layout.length, 112);
  t.lamps.forEach((l, i) => { assert.equal(l.g.position.x, layout[i].x); assert.equal(l.g.position.z, layout[i].z); assert.equal(l.g.position.y, 0.4); });
  const check = () => {
    const c = new (t.lensMesh.instanceColor.array.constructor)(3);
    for (const l of t.lamps) {
      const lit = Object.entries(l.lenses).filter(([k, lens]) => lens.color === t.lensMat[k].on).map(([k]) => k);
      assert.deepEqual(lit, [l.lit]);
      for (const [k, lens] of Object.entries(l.lenses)) {
        c.set(t.lensMesh.instanceColor.array.subarray(lens.index * 3, lens.index * 3 + 3));
        assert.deepEqual([...c], lens.color.toArray().map(Math.fround), 'GPU colour matches the lamp state');
      }
    }
  };
  t.draw(0); check();
  const v = t.lensMesh.instanceColor.version;
  t.draw(0);
  assert.equal(t.lensMesh.instanceColor.version, v, 'no upload when no phase changed');
  for (let i = 0; i < 600; i++) t.sim.update(1 / 20, null, []);
  t.draw(0); check();
});

// ---------- materials ----------
test('city materials: front faces by default, double-sided only for open surfaces', async () => {
  const { isDoubleSided } = await import('../js/world.js');
  for (const n of ['NC3 Glass', 'NC16 Pink Neon', 'NC19 Foliage Olive', 'NC17 Cyan Display', 'NC4 Skyline', 'NC21 Astrocode Official Logo']) assert.ok(isDoubleSided(n), n);
  for (const n of ['NC14 Asphalt', 'NC16 Roof', 'NC4 Concrete', 'Tower Grey.001', 'NC17 Container Orange', 'Sidewalk.001']) assert.ok(!isDoubleSided(n), n);
});

test('characters and cars render front faces, except hair cards and glass', () => {
  assert.equal(characterSide('Jacket.003'), FRONT_SIDE);
  assert.equal(characterSide('Grey.014'), FRONT_SIDE);
  assert.equal(characterSide('Hair.031'), DOUBLE_SIDE);
  assert.equal(characterSide('Eyebrows.004'), DOUBLE_SIDE);
  assert.equal(characterSide('Windows.015'), DOUBLE_SIDE);
  const mats = [{ name: 'Pants.020', side: 2 }, { name: 'Hair.023', side: 2 }];
  prepareCharacter({ traverse: f => mats.forEach(material => f({ isMesh: true, material })) });
  assert.deepEqual(mats.map(m => m.side), [0, 2]);
});

// ---------- one three.js, and caching ----------
test('every module imports the single js/three.module.js', () => {
  const files = ['js', 'utils'].flatMap(d => readdirSync(new URL(d + '/', root)).filter(f => f.endsWith('.js')).map(f => `${d}/${f}`));
  for (const f of files) assert.ok(!/from\s+['"][^'"]*vendor\/three/.test(read(f)), `${f} imports a second copy of three.js`);
  assert.match(read('js/PointerLockControls.js'), /from '\.\/three\.module\.js'/);
  assert.ok(!existsSync(new URL('vendor/three.module.js', root)) && !existsSync(new URL('vendor/three.min.js', root)));
  assert.ok(existsSync(new URL('vendor/LICENSE.three.txt', root)), 'keep the three.js licence');
});

test('vercel.json caches binary assets for a year and revalidates asset JSON', () => {
  const headers = JSON.parse(read('vercel.json')).headers;
  const rule = src => headers.find(h => h.source === src)?.headers.find(x => x.key === 'Cache-Control')?.value;
  const bin = headers.find(h => /^\/assets\/.*glb/.test(h.source));
  assert.ok(bin, 'a rule for /assets binaries');
  assert.match(bin.headers[0].value, /max-age=31536000.*immutable/);
  assert.ok(new RegExp('^' + bin.source + '$').test('/assets/city/tile_0_0.glb'));
  assert.ok(new RegExp('^' + bin.source + '$').test('/assets/city/tex/-1_-2_10.webp'));
  assert.ok(!new RegExp('^' + bin.source + '$').test('/assets/city/colliders.json'), 'colliders change between releases');
  assert.match(rule('/assets/(.*)\\.json'), /must-revalidate/);
});

test('debug globals other than ?debug hooks stay off in normal play', () => {
  const src = read('js/game.js');
  for (const name of ['__ncGameplay', '__ncDirector']) {
    for (const line of src.split('\n').filter(l => l.includes(`window.${name} =`))) assert.match(line, /if \(DEBUG\)/, line.trim());
  }
});

test('a phone on Low keeps 1.25, and drops under 0.8 only while frames stay over 33 ms', () => {
  assert.equal(pixelRatio(3, PRESETS.low, 1, { mobile: true }), 1.25);
  assert.equal(pixelRatio(3, PRESETS.low, 1), 1);
  const run = ms => {
    const d = createDynamicResolution({ min: 0.8, floor: 0.6 });
    for (let now = 0; now < 30000; now += ms) d.update(ms, now);
    return d.scale;
  };
  assert.equal(run(28), 0.8);
  assert.equal(run(50), 0.6);
});
