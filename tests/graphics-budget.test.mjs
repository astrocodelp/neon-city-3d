import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/three.module.js';
import { PRESETS, PRESET_ORDER, pixelRatio, isLowEnd } from '../js/settings.js';
import { baseRatio } from '../js/render-budget.js';
import { createGraphics } from '../js/graphics.js';
import { surfaceKind } from '../js/city-shaders.js';
import { createCarBodies, joinParts, carPart } from '../js/car-body.js';

const near = (a, b, e = 0.005) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const ratio = (w, h, dpr, id) => pixelRatio(baseRatio(w, dpr, id), id, 1, { cssPixels: w * h / 1e6 });

test('maxPixels limits very large screens and leaves common ones alone', () => {
  assert.equal(pixelRatio(1.5, 'medium'), 1.5, 'without a page size nothing changes');
  assert.equal(ratio(1920, 1080, 1, 'low'), 1);
  assert.equal(ratio(2560, 1440, 1, 'medium'), 1);
  assert.equal(ratio(1440, 900, 2, 'medium'), 1.5);
  assert.ok(ratio(1920, 1080, 2, 'high') >= 1.5, '4K at 200% on High is as sharp as before');
  const r = ratio(2560, 1440, 1.5, 'medium');
  near(r * r * 2560 * 1440 / 1e6, 3.7, 0.05);
  assert.equal(pixelRatio(1, 'low', 1, { cssPixels: 100 }), 0.5, 'never under half');
  assert.equal(pixelRatio(1.25, 'low', 1, { mobile: true, cssPixels: 0.33 }), 1.25, 'the phone cap stays');
});

test('High may use a sharp screen, but not on a phone', () => {
  assert.equal(baseRatio(1280, 2, 'high'), 2);
  assert.equal(baseRatio(1280, 3, 'high'), 2);
  assert.equal(baseRatio(1280, 2, 'medium'), 1.5);
  assert.equal(baseRatio(390, 3, 'high'), 1.25);
});

test('presets carry a pixel limit and a car distance, and isLowEnd names the weak ones', () => {
  for (let i = 1; i < PRESET_ORDER.length; i++) assert.ok(PRESETS[PRESET_ORDER[i]].maxPixels > PRESETS[PRESET_ORDER[i - 1]].maxPixels);
  for (const id of PRESET_ORDER) assert.ok(PRESETS[id].look.carHide >= 100, 'nothing within 100 m disappears');
  assert.deepEqual(['very-low', 'low', 'medium', 'high', 'ultra', undefined].map(isLowEnd), [true, true, false, false, false, false]);
});

// Two boxes, moved and turned inside the model, as the car files have them.
function car() {
  const holder = new THREE.Object3D(), model = new THREE.Group();
  const add = (name, options, x) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ name, ...options }));
    mesh.position.x = x; mesh.rotation.y = 0.5; mesh.scale.set(2, 1, 1);
    model.add(mesh);
    return mesh;
  };
  add('White.001', { color: 0xffffff, roughness: 0.7 }, 0);
  add('Windows.001', { color: 0x445566 }, 3);
  add('Headlights.001', { color: 0xffffff }, -3);
  model.scale.setScalar(1.5);
  holder.position.set(40, 0, -7);
  holder.add(model);
  return { holder, model };
}

test('a car becomes one mesh of the same size, and cars of one model share it', () => {
  const bodies = createCarBodies(surfaceKind), a = car();
  const before = new THREE.Box3().setFromObject(a.holder);
  const b = { holder: a.holder.clone() };
  const one = bodies.join(a.holder), two = bodies.join(b.holder, 0x123456);
  const meshes = [];
  a.holder.traverse(o => { if (o.isMesh) meshes.push(o); });
  assert.deepEqual(meshes, [one]);
  const after = new THREE.Box3().setFromObject(a.holder);
  for (const k of ['x', 'y', 'z']) { near(before.min[k], after.min[k], 1e-3); near(before.max[k], after.max[k], 1e-3); }
  assert.equal(two.material.color.getHex(), 0x123456);
  assert.equal(bodies.join(a.holder), null, 'a second look changes nothing');
  const c = car();
  assert.notEqual(bodies.join(c.holder).geometry, one.geometry);
  assert.equal(bodies.join(c.holder.clone()), null);
});

test('the parts keep their own surface', () => {
  const m = (name, color = 0xffffff) => new THREE.MeshStandardMaterial({ name, color });
  assert.equal(carPart(m('Windows.014'), 'glass').metalness, 0.6);
  assert.equal(carPart(m('Headlights.014'), 'plain').lamp, 'head');
  assert.equal(carPart(m('TailLights.014'), 'plain').lamp, 'tail');
  assert.equal(carPart(m('White.007'), 'paint', true).painted, true);
  assert.equal(carPart(m('Yellow.005'), 'paint', true).painted, false, 'a taxi stays yellow');
  assert.equal(carPart(m('White.007'), 'paint', false).painted, false);
  const { model } = car(), list = model.children;
  const { carSurface, color } = joinParts(model, [...list], surfaceKind, true).attributes;
  assert.equal(carSurface.getW(0), 1, 'the first box is bodywork');
  assert.equal(color.getX(0), 1);
  near(carSurface.getY(24), 0.6);
  near(carSurface.getZ(48), 0.5);
});

test('two-sided parts keep both faces, turned the right way', () => {
  const { model } = car(), glass = model.children[1];
  glass.material.side = THREE.DoubleSide;
  const g = joinParts(model, [...model.children], surfaceKind), { position, normal } = g.attributes;
  assert.equal(g.index.count, 4 * 36, 'three boxes, the glass twice');
  const [a, b, c, n] = Array.from({ length: 4 }, () => new THREE.Vector3());
  for (let i = 0; i < g.index.count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, g.index.getX(i + k)));
    n.fromBufferAttribute(normal, g.index.getX(i));
    assert.ok(b.sub(a).cross(c.sub(a)).dot(n) > 0, `triangle ${i / 3} faces its normal`);
  }
});

test('a pause in the middle of the warm-up starts it again, so a few frames never decide the preset', () => {
  const store = {}, storage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  const gfx = createGraphics({ search: '', storage, webdriver: false });
  let now = 0;
  const run = (frames, ms, covered) => { for (let i = 0; i < frames; i++) { now += ms; gfx.pace(now, covered); gfx.onFrame(ms, now); } };
  run(47, 90, false);               // two slow frames counted, then the player pauses for a while
  run(300, 33, true);
  assert.equal(gfx.lastWarmup, undefined, 'the menu decides nothing');
  run(40, 16, false);
  assert.equal(gfx.lastWarmup, undefined, 'nor do the two old frames');
  run(300, 16, false);
  assert.equal(gfx.lastWarmup.picked, 'medium');
});
