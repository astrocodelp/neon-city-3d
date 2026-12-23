import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/three.module.js';
import { createGroundMarks } from '../js/fx/ground-marks.js';

const at = (mesh, i) => { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixPosition(m); };

test('nothing is drawn until a tyre bites; prints follow the distance and wrap round', () => {
  const scene = new THREE.Scene(), ground = createGroundMarks(scene, { marks: 8 });
  assert.ok(scene.children.every(mesh => !mesh.visible));
  const car = { x: 28, z: 0, heading: 0 };
  ground.skid(car, 1); ground.skid(car, 1);
  assert.equal(ground.tyres.count, 2, 'standing still adds nothing');
  assert.deepEqual(at(ground.tyres, 0).toArray().map(v => +v.toFixed(2)), [27.2, 0.06, -1.35]);
  for (let i = 1; i < 20; i++) { car.z = i * 0.7; ground.skid(car, 1); }
  assert.equal(ground.tyres.count, 8);
  assert.equal(ground.tyres.visible, true);
  car.x = 40; ground.skid(car, 1);
  assert.ok([...Array(8).keys()].some(i => at(ground.tyres, i).y > 0.4), 'higher on the pavement');
});

test('marks go after a while and sparks within a third of a second', () => {
  const scene = new THREE.Scene(), ground = createGroundMarks(scene);
  ground.skid({ x: 28, z: 0, heading: 0 }, 1);
  ground.spark(0, 0.7, 0, 1, 0, 3); ground.update(0.01);
  assert.equal(ground.glow.visible, false, 'a light brush throws none');
  for (let i = 0; i < 9; i++) ground.spark(0, 0.7, 0, 1, 0, 20);
  ground.update(0.01);
  assert.equal(ground.glow.count, 24);
  ground.update(0.36);
  assert.equal(ground.glow.visible, false);
  ground.update(45);
  assert.equal(ground.tyres.visible, false);
  ground.dispose();
  assert.equal(scene.children.length, 0);
});

test('low quality has marks and no sparks', () => {
  const scene = new THREE.Scene(), ground = createGroundMarks(scene, { marks: 64, sparks: 0 });
  ground.spark(0, 0.7, 0, 1, 0, 20); ground.update(0.1);
  assert.equal(scene.children.length, 1);
});
