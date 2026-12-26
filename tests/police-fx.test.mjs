import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/three.module.js';
import { createPoliceFx } from '../js/police-fx.js';

const setup = () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(); camera.position.set(0, 1.6, 4); camera.updateMatrixWorld();
  const fx = createPoliceFx({ scene, camera, random: () => .5 });
  const mesh = name => scene.getObjectByName(name), squares = name => (mesh(name).visible ? mesh(name).geometry.drawRange.count / 6 : 0);
  return { scene, fx, mesh, squares };
};
const from = { x: 0, y: 1.3, z: 0 };

test('a firefight is two draw calls, whatever is fired, and nothing is left on screen afterwards', () => {
  const { scene, fx, squares, mesh } = setup();
  for (let i = 0; i < 60; i++) { fx.spawn(from, { x: 30, y: 1.3, z: i / 10 }, { hit: i % 2 === 0, wall: i % 2 ? { normal: { x: -1, y: 0, z: 0 } } : null }); fx.update(.016); }
  assert.equal(scene.children.length, 2);
  assert.ok(squares('gunfire') > 5 && squares('gun_smoke') > 5);
  for (let i = 0; i < 200; i++) fx.update(.1);
  assert.equal(fx.activeShots, 0); assert.equal(fx.marks, 0);
  assert.equal(mesh('gunfire').visible || mesh('gun_smoke').visible, false);
});

test('a shot is a short streak that flies, never a line from the gun to the target', () => {
  const { fx, mesh } = setup();
  fx.spawn(from, { x: 40, y: 1.3, z: 0 }, { flash: false });
  let last = -1;
  for (let i = 0; i < 6; i++) {
    fx.update(.016);
    const p = mesh('gunfire').geometry.attributes.position, xs = [0, 1, 2, 3].map(k => p.getX(k));
    assert.ok(Math.max(...xs) - Math.min(...xs) < 3, 'under three metres');
    assert.ok(Math.min(...xs) > last, 'it moves on'); last = Math.min(...xs);
  }
  for (let i = 0; i < 8; i++) fx.update(.016);
  assert.equal(fx.activeShots, 0, 'gone in a fifth of a second');
});

test('walls and streets keep a mark for a while, people do not', () => {
  const { fx } = setup();
  fx.spawn(from, { x: 5, y: 1.3, z: 0 }, { hit: true }); assert.equal(fx.marks, 0);
  fx.spawn(from, { x: 5, y: 1.3, z: 0 }, { wall: { normal: { x: -1, y: 0, z: 0 } } }); fx.spawn(from, { x: 5, y: 0, z: 0 }, { wall: { kind: 'ground' } });
  assert.equal(fx.marks, 2);
  fx.update(1); assert.equal(fx.marks, 2);
  fx.clear(); assert.equal(fx.marks + fx.activeShots, 0);
});
