import test from 'node:test';
import assert from 'node:assert/strict';
import { joystickVector, stickKeys, JOYSTICK_DEADZONE } from '../js/joystick.js';

test('joystick vector has a dead zone and clamps to a unit circle', () => {
  assert.deepEqual(joystickVector(0, 0, 50), { x: 0, y: 0, magnitude: 0 });
  assert.equal(joystickVector(50 * JOYSTICK_DEADZONE * 0.5, 0, 50).magnitude, 0);
  const right = joystickVector(50, 0, 50);
  assert.ok(right.x > 0.99 && Math.abs(right.y) < 1e-9);
  assert.ok(Math.abs(right.magnitude - 1) < 1e-9);
  const diagonal = joystickVector(100, 100, 50);
  assert.ok(diagonal.x > 0.7 && diagonal.y > 0.7);
  assert.ok(Math.hypot(diagonal.x, diagonal.y) <= 1);
});

test('joystick directions map to movement and look keys', () => {
  assert.deepEqual(stickKeys('move', { x: 0, y: -1 }), ['KeyW']);
  assert.deepEqual(stickKeys('move', { x: 0, y: 1 }), ['KeyS']);
  assert.deepEqual(stickKeys('move', { x: -1, y: 0 }), ['KeyA']);
  assert.deepEqual(stickKeys('move', { x: 1, y: 0 }), ['KeyD']);
  assert.deepEqual(stickKeys('move', { x: 1, y: -1 }), ['KeyW', 'KeyD']);
  assert.deepEqual(stickKeys('look', { x: -1, y: 0 }), ['ArrowLeft']);
  assert.deepEqual(stickKeys('look', { x: 1, y: 0 }), ['ArrowRight']);
  assert.deepEqual(stickKeys('look', { x: 0, y: -1 }), ['ArrowUp']);
  assert.deepEqual(stickKeys('look', { x: 0, y: 1 }), ['ArrowDown']);
});
