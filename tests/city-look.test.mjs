// Rules of the city look: what each preset may spend, the light through the day, the spliced
// shaders, the neon map and the video screens. No browser needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { PRESETS } from '../js/settings.js';
import { skyAt, weatherAt, PHASES, createSkyState } from '../js/sky.js';
import { surfaceKind, spliceShader, patchMaterial } from '../js/city-shaders.js';
import { bakeLightMap, chooseSigns, MAP_SIZE, MAP_METRES } from '../js/city-glow.js';
import { bloomSizes } from '../js/post.js';
import { nextState, createSlots, clipSources, createVideoScreen } from '../js/video-screens.js';
import * as THREE from '../js/three.module.js';

const root = new URL('../', import.meta.url);
const json = file => JSON.parse(readFileSync(new URL(file, root)));

test('Low spends nothing on effects; High spends at least as much as Medium', () => {
  const [low, medium, high] = ['low', 'medium', 'high'].map(id => PRESETS[id].look);
  assert.equal(low.shaders, 0);
  assert.equal(low.bloom, null);
  assert.equal(low.mirror || low.carLights, false);
  for (const key of ['shadow', 'rain', 'videos']) assert.equal(low[key], 0, key);
  assert.ok(low.glows <= 72, 'only the patches under cars and people');
  assert.equal(medium.shadow, 0, 'a shadow pass would draw the city twice');
  assert.equal(medium.mirror, false);
  assert.equal(medium.videos, 1);
  assert.equal(high.videos, 2);
  assert.ok(high.bloom && high.mirror && high.shadow >= 1024);
  for (const key of ['shaders', 'shadow', 'rain', 'glows', 'detail', 'videos'])
    assert.ok(low[key] <= medium[key] && medium[key] <= high[key], key);
  for (const { look } of Object.values(PRESETS)) {
    assert.ok(Object.isFrozen(look));
    assert.ok(!look.mirror || look.bloom, 'the mirror needs the glow pass');
  }
});

test('the glow pass on Medium shades under a fifth of the screen before the last pass', () => {
  const [w, h] = [1920, 1080];
  const share = ({ bloom }) => {
    const sizes = bloomSizes(w, h, bloom);
    assert.equal(sizes.length, bloom.levels);
    const down = sizes.reduce((sum, [a, b]) => sum + a * b, 0);
    const up = down - sizes.at(-1)[0] * sizes.at(-1)[1];
    return (down + up) / (w * h);
  };
  assert.ok(share(PRESETS.medium.look) < 0.2, String(share(PRESETS.medium.look)));
  assert.ok(share(PRESETS.high.look) < 0.75);
  assert.ok(bloomSizes(8, 8, { divide: 4, levels: 6 }).every(([a, b]) => a >= 2 && b >= 2), 'tiny windows still work');
});

test('the sky moves smoothly, wraps at midnight and keeps noon bright and midnight dark', () => {
  assert.equal(PHASES[0].hour, 0);
  assert.equal(PHASES.at(-1).hour, 24);
  const at = m => { const s = skyAt(m); return { ...s, light: s.horizon.r + s.horizon.g + s.horizon.b }; };
  assert.ok(at(720).light > at(0).light * 4);
  assert.deepEqual([at(0).neon, at(0).night], [1, 1]);
  assert.equal(at(720).night, 0);
  assert.ok(Math.abs(at(1439.99).light - at(0).light) < 1e-3);
  assert.equal(at(1500).light, at(60).light, 'minutes past midnight wrap');
  const out = createSkyState();
  assert.equal(skyAt(300, out), out, 'no new objects per call');
  let last = at(0);
  for (let m = 1; m <= 1440; m++) {
    const now = at(m);
    assert.ok(Math.abs(now.light - last.light) < 0.03, 'colour jump at ' + m);
    assert.ok(now.sun.y > 0.2 && Math.abs(now.sun.length() - 1) < 1e-6, 'sun below the roofs at ' + m);
    last = now;
  }
});

test('evenings are wet, middays are dry, and rain always means wet ground', () => {
  assert.deepEqual(weatherAt(720, 1), { rain: 0, wet: 0 });
  assert.ok(weatherAt(480, 1).rain === 0, 'the first morning is dry overhead');
  for (const day of [1, 2, 3, 9]) {
    let rained = false;
    for (let m = 0; m < 1440; m += 5) {
      const { rain, wet } = weatherAt(m, day);
      assert.ok(rain >= 0 && rain <= 1 && wet >= rain && wet <= 1);
      rained ||= rain === 1;
    }
    assert.ok(rained, 'day ' + day);
    assert.ok(weatherAt(1300, day).wet >= 0.6);
  }
});

test('city materials are recognised and spliced without losing a line of the stock shader', () => {
  assert.equal(surfaceKind('NC14 Asphalt'), 'road');
  assert.equal(surfaceKind('NC14 Pavement'), 'pavement');
  assert.equal(surfaceKind('NC4 Warm Window'), 'window');
  assert.equal(surfaceKind('NC4 Dark Glass'), 'glass');
  assert.equal(surfaceKind('Tower Grey.001'), 'brick');
  assert.equal(surfaceKind('Tower Blue.001'), 'wall');
  assert.equal(surfaceKind('White.007'), 'paint');
  assert.equal(surfaceKind('Skin'), 'plain');
  const stock = THREE.ShaderLib.standard, includes = s => s.match(/#include <\w+>/g).sort();
  for (const kind of ['road', 'pavement', 'window', 'wall', 'brick', 'glass', 'shopglass', 'neon', 'paint', 'plain']) {
    const out = spliceShader(stock, kind);
    assert.deepEqual(includes(out.vertexShader), includes(stock.vertexShader));
    // Fog is the one stock part replaced, by the haze.
    assert.deepEqual(includes(out.fragmentShader), includes(stock.fragmentShader).filter(i => i !== '#include <fog_fragment>'));
    assert.ok(!/NC_POOL_GAIN|NC_FILL|NC_FACE|undefined/.test(out.fragmentShader));
  }
});

test('on Low a patched material compiles the stock shader', () => {
  const material = new THREE.MeshStandardMaterial(), state = { tier: 0, uniforms: {} };
  patchMaterial(material, 'road', state);
  const shader = { uniforms: {}, vertexShader: 'v', fragmentShader: 'f' };
  material.onBeforeCompile(shader);
  assert.deepEqual(shader, { uniforms: {}, vertexShader: 'v', fragmentShader: 'f' });
  const off = material.customProgramCacheKey();
  state.tier = 1;
  assert.notEqual(material.customProgramCacheKey(), off);
});

test('the neon map puts light where the sign is, at its height', () => {
  const data = bakeLightMap([[20, 6, -30, 1, 0, 0.4, 12, 0]]);
  const at = (x, z) => { const k = (Math.floor((z / MAP_METRES + 0.5) * MAP_SIZE) * MAP_SIZE + Math.floor((x / MAP_METRES + 0.5) * MAP_SIZE)) * 4; return data.slice(k, k + 4); };
  const here = at(20, -30);
  assert.ok(here[0] > 60 && here[1] === 0 && here[2] < here[0]);
  assert.ok(Math.abs(here[3] / 255 * 24 - 6) < 0.3);
  assert.deepEqual([...at(-60, 60)], [0, 0, 0, 0]);
});

test('the generated city files fit together', () => {
  const lights = json('assets/city/city-lights.json'), screens = json('assets/city/video-screens.json');
  assert.ok(lights.lights.length > 500 && lights.lights.every(l => l.length === 8 && l.every(Number.isFinite)));
  const signs = chooseSigns(lights.signs);
  assert.ok(signs.length > 60 && signs.length < lights.signs.length);
  assert.ok(signs.every(s => s.bottom >= 5.5 && s.height > 3), 'signs hang over doors, people and traffic lights');
  assert.deepEqual(chooseSigns(lights.signs), signs, 'the same signs every visit');
  assert.ok(screens.screens.length >= 3);
  for (const s of screens.screens) {
    assert.ok(Math.abs(s.width / s.height - 16 / 9) < 0.01, s.name);
    assert.ok(s.y - s.height / 2 > 6, s.name + ' hangs clear of doors and traffic lights');
    // Centred on a wall the generator checked, and in front of its fins but not floating.
    assert.ok(lights.walls.some(w => {
      const dx = s.x - w.x, dz = s.z - w.z, nx = Math.sin(w.yaw), nz = Math.cos(w.yaw);
      const out = dx * nx + dz * nz, along = dx * nz - dz * nx;
      return Math.abs(along) < 0.1 && out > -0.05 && out < 0.4 && Math.abs(Math.sin((w.yaw - s.yaw) / 2)) < 0.01;
    }), s.name + ' is on a checked wall');
  }
  const used = [...screens.screens.flatMap(s => s.clips), ...screens.casinoWall];
  for (const name of used) assert.ok(screens.clips[name], name);
  for (const clip of Object.values(screens.clips)) {
    assert.ok(existsSync(new URL(clip.video, root)) && existsSync(new URL(clip.poster, root)), clip.video);
    assert.doesNotMatch(clip.video, /eastside-dawn/, 'the last contract is not shown in the street');
  }
});

const near = { distance: 20, inView: true, active: true, slot: true, failed: false, ready: true, motion: true, hidden: 0 };
test('a screen loads only when near, in view and running', () => {
  assert.equal(nextState('off', { ...near, distance: 200 }), 'off');
  assert.equal(nextState('off', { ...near, distance: 80, slot: false }), 'still');
  assert.equal(nextState('still', { ...near, ready: false }), 'loading');
  assert.equal(nextState('loading', near), 'playing');
  assert.equal(nextState('still', { ...near, inView: false }), 'still');
  assert.equal(nextState('still', { ...near, active: false }), 'still', 'a paused game starts nothing');
  assert.equal(nextState('still', { ...near, slot: false }), 'still');
});
test('a playing screen holds on pause and lets go when left', () => {
  assert.equal(nextState('playing', { ...near, active: false }), 'held');
  assert.equal(nextState('held', near), 'playing');
  assert.equal(nextState('playing', { ...near, inView: false, hidden: 1 }), 'held');
  assert.equal(nextState('held', { ...near, inView: false, hidden: 5 }), 'still');
  assert.equal(nextState('playing', { ...near, distance: 52 }), 'playing', 'no flicker at the edge');
  assert.equal(nextState('playing', { ...near, distance: 70 }), 'still');
  assert.equal(nextState('playing', { ...near, distance: 120 }), 'off');
  assert.equal(nextState('playing', { ...near, slot: false }), 'still');
});
test('failure, refusal and reduced motion leave the picture', () => {
  for (const state of ['off', 'still', 'loading', 'playing', 'held']) {
    assert.equal(nextState(state, { ...near, failed: true }), 'still');
    assert.equal(nextState(state, { ...near, motion: false }), 'still');
  }
});
test('the pool never holds more than its limit, and a clearly closer screen wins', () => {
  const slots = createSlots(1);
  assert.ok(slots.ask('a', 40));
  assert.ok(!slots.ask('b', 35), 'not close enough to interrupt');
  assert.ok(slots.ask('b', 20));
  assert.ok(!slots.has('a') && slots.size === 1);
  slots.setLimit(2);
  assert.ok(slots.ask('a', 40));
  slots.setLimit(0);
  assert.equal(slots.size, 0);
  assert.ok(!slots.ask('a', 1));
});
test('unknown clips in the data file are skipped', () => {
  const data = { clips: { one: { video: 'a.mp4', poster: 'a.webp' }, broken: {} } };
  assert.deepEqual(clipSources(data, ['missing', 'broken', 'one']), { sources: ['a.mp4'], poster: 'a.webp' });
  assert.deepEqual(clipSources(data, undefined), { sources: [], poster: null });
});

test('a held screen pauses its video without waiting for a frame, and plays again', () => {
  const video = { paused: true, addEventListener() {}, removeEventListener() {}, setAttribute() {}, removeAttribute() {}, load() {},
    play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; } };
  const screen = createVideoScreen({ sources: ['clip.mp4'], doc: { createElement: () => video } });
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 400);
  camera.position.z = 20;
  camera.updateMatrixWorld(true);
  screen.update(0.05, camera, true);
  assert.equal(video.paused, false);
  screen.hold();
  assert.deepEqual([screen.state, video.paused], ['held', true]);
  screen.update(0.05, camera, true);
  assert.equal(video.paused, false);
  screen.dispose();
});
