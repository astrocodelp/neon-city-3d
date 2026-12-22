import test from 'node:test';
import assert from 'node:assert/strict';
import { LANE, createDriveAssist, lanePoint, pointAt } from '../js/drive-assist.js';

const north = [{ x: 0, z: 0 }, { x: 0, z: 200 }];
const car = (over = {}) => ({ x: -LANE, z: 0, heading: 0, speed: 10, ...over });
const go = (input, assist = createDriveAssist()) => assist.update({ car: car(), path: north, throttle: true, dt: 1 / 60, ...input });

test('the lane point is 3 m to the right of travel', () => {
  assert.deepEqual(pointAt(north, 50), { x: 0, z: 50 });
  assert.ok(Math.abs(lanePoint(north, 20).x + LANE) < 1e-9); // heading +z, right is -x
});

test('it steers back to the lane, and leaves a car already there alone', () => {
  assert.ok(Math.abs(go({}).steer) < 0.01);
  assert.ok(go({ car: car({ x: 0 }) }).steer < -0.1, 'right of the middle is -');
});

test('the player wins at once, and help returns after a moment with the wheel left alone', () => {
  const assist = createDriveAssist();
  const off = { car: car({ x: 0 }), dt: 0.1 };
  assert.equal(go({ ...off, steer: 0.8 }, assist).steer, 0.8);
  assert.equal(go(off, assist).steer, 0);
  for (let i = 0; i < 8; i++) go(off, assist);
  assert.ok(go(off, assist).steer < -0.1);
});

test('no help when braking, reversing, stopped, off the route or heading the other way', () => {
  for (const input of [{ brake: true }, { car: car({ x: 0, speed: -3 }) }, { car: car({ x: 0, speed: 0 }), throttle: false },
    { car: car({ x: 30 }) }, { car: car({ x: 0, heading: Math.PI }) }, { path: [] }, { path: null }]) {
    assert.deepEqual(go({ car: car({ x: 0 }), ...input }), { steer: 0, slow: false }, JSON.stringify(input));
  }
});

test('it asks to slow before a corner taken fast, not on a straight', () => {
  const corner = [{ x: 0, z: 0 }, { x: 0, z: 25 }, { x: 80, z: 25 }];
  assert.equal(go({ car: car({ speed: 20 }), path: corner }).slow, true);
  assert.equal(go({ car: car({ speed: 20 }) }).slow, false);
});
