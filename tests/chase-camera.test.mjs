import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE_FOV, createChaseCamera, fovFor } from '../js/chase-camera.js';

const car = (over = {}) => ({ x: 0, z: 0, heading: 0, speed: 10, ...over });
const behind = view => Math.hypot(view.x, view.z);

test('an upright screen gets a wider view, up to 86; sideways stays 72', () => {
  assert.equal(fovFor(16 / 9), BASE_FOV);
  assert.equal(fovFor(1), BASE_FOV);
  assert.equal(fovFor(390 / 844), 86);
  assert.ok(Math.abs(fovFor(0.75) - 79) < 1e-9);
});

test('upright the camera sits higher and further back, and a reversing car is centred', () => {
  const wide = createChaseCamera().update(car(), 1 / 60, { aspect: 2 });
  const tall = createChaseCamera().update(car(), 1 / 60, { aspect: 0.5 });
  assert.ok(behind(tall) > behind(wide) + 1 && tall.y > wide.y && tall.lz > wide.lz);
  assert.equal(createChaseCamera().update(car({ speed: -5 }), 1 / 60, { aspect: 2 }).lz, 0);
});

test('a wall shortens the boom at once and it grows back slowly', () => {
  const chase = createChaseCamera();
  chase.update(car(), 1 / 60);
  const near = chase.update(car(), 1 / 60, { clear: (x, z) => z > -4 });
  assert.ok(behind(near) < 4.01);
  const after = chase.update(car(), 0.1);
  assert.ok(behind(after) > behind(near) && behind(after) <= behind(near) + 0.6 + 1e-9);
});

test('the camera lags a turn, unless motion is reduced; reset snaps it', () => {
  const chase = createChaseCamera();
  chase.update(car(), 1 / 60);
  const turned = chase.update(car({ heading: Math.PI / 2 }), 1 / 60);
  assert.ok(turned.x > -2, 'still mostly behind the old heading');
  chase.reset();
  assert.ok(chase.update(car({ heading: Math.PI / 2 }), 1 / 60).x < -7);
  const still = createChaseCamera({ reduced: () => true });
  still.update(car(), 1 / 60);
  assert.ok(still.update(car({ heading: Math.PI / 2 }), 1 / 60).x < -7);
});
