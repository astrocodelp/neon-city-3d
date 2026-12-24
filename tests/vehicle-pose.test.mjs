import test from 'node:test';
import assert from 'node:assert/strict';
import { createPose, stepPose, SUSPENSION } from '../js/vehicle-pose.js';
import { CLASSES, NONE } from '../js/vehicle-classes.js';

const run = (cls, input, seconds = 2, hz = 60, pose = createPose()) => {
  for (let i = 0; i < seconds * hz; i++) stepPose(pose, input, CLASSES[cls] ?? NONE, 1 / hz);
  return pose;
};

test('the nose dips under the brakes and lifts under power', () => {
  assert.ok(run('sedan', { v: 15, a: -9 }).pitch < -.02);
  assert.ok(run('sedan', { v: 5, a: 6 }).pitch > .01);
});

test('a car leans out of the bend, a motorcycle into it', () => {
  // turn + is left; roll + is the right side down
  assert.ok(run('suv', { v: 12, turn: .8 }).roll > .05);
  assert.ok(run('suv', { v: 12, turn: -.8 }).roll < -.05);
  assert.ok(run('motorcycle', { v: 12, turn: .8 }).roll < -.5);
  assert.ok(run('sports', { v: 12, turn: .8 }).roll < run('suv', { v: 12, turn: .8 }).roll, 'a sports car stays flatter');
});

test('no class leans, dips or steers past its limit', () => {
  for (const cls of Object.keys(CLASSES)) {
    const [, roll, , pitch] = SUSPENSION[cls], pose = createPose();
    for (let i = 0; i < 400; i++) {
      stepPose(pose, { v: 30, a: -40, turn: 3, steer: 1, slide: 1, bump: i === 200 ? .1 : 0 }, CLASSES[cls], 1 / 60);
      assert.ok(Math.abs(pose.steer) <= .75 && Object.values(pose).every(Number.isFinite), cls);
    }
    assert.ok(Math.abs(pose.roll) <= roll * 1.02 && Math.abs(pose.pitch) <= pitch * 1.02, `${cls} ${pose.roll} ${pose.pitch}`);
  }
});

test('it settles within a second and a half', () => {
  const pose = run('suv', { v: 14, a: -10, turn: 1 });
  run('suv', { v: 0 }, 1.5, 60, pose);
  for (const key of ['roll', 'pitch', 'steer', 'heave']) assert.ok(Math.abs(pose[key]) < .001, `${key} ${pose[key]}`);
});

test('30 and 120 pictures a second look the same', () => {
  for (const cls of ['sedan', 'motorcycle', 'bus']) {
    const a = run(cls, { v: 11, a: -5, turn: .5 }, .5, 30), b = run(cls, { v: 11, a: -5, turn: .5 }, .5, 120);
    for (const key of ['roll', 'pitch', 'steer', 'spin']) assert.ok(Math.abs(a[key] - b[key]) <= Math.abs(b[key]) * .05 + 1e-6, `${cls} ${key}`);
  }
});

test('wheels roll as far as the car moves, and the handbrake holds the rear ones', () => {
  const pose = run('sedan', { v: 10 }, 1);
  assert.ok(Math.abs(pose.spin * CLASSES.sedan.R - 10) < .01);
  assert.equal(run('sedan', { v: 10, slide: 1 }, 1).rear, 0);
  assert.ok(run('sedan', { v: -3 }, 1).spin < 0);
});

test('front wheels follow the stick at a standstill and the path at speed', () => {
  assert.ok(run('sedan', { v: 0, steer: 1 }).steer > .4);
  assert.ok(run('sedan', { v: 5, turn: .6 }).steer > .2);
  assert.ok(run('sedan', { v: -4, turn: .6 }).steer < -.2, 'backwards the same turn needs the other lock');
});

test('reduced motion keeps less than half of the lean', () => {
  const full = run('suv', { v: 12, turn: .8 }).roll, calm = run('suv', { v: 12, turn: .8, still: true }).roll;
  assert.ok(calm > 0 && calm < full * .5);
});
