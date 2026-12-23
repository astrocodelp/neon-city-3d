import test from 'node:test';
import assert from 'node:assert/strict';
import { findClearSpot } from '../js/unstick.js';
import { blockedPose, collisionPenalty } from '../js/vehicle-system.js';

test('a clear start position is kept exactly', () => {
  const spot = findClearSpot(() => false, 3, 4);
  assert.deepEqual(spot, { x: 3, z: 4 });
});

test('the nearest clear ring point escapes a solid without walking through its centre', () => {
  const inside = (x, z) => Math.abs(x) <= 1 && Math.abs(z) <= 1;
  const spot = findClearSpot(inside, 0, 0, { step: 0.25, maxRadius: 3 });
  assert.ok(spot, 'found a way out');
  assert.equal(inside(spot.x, spot.z), false);
  assert.ok(Math.hypot(spot.x, spot.z) <= 1.5, 'does not teleport across the map');
  assert.equal(findClearSpot(() => true, 0, 0, { maxRadius: 1 }), null, 'no false escape through endless solid');
});

test('vehicle collision penalty falls while driving out of an overlap', () => {
  const wall = { x: 0, z: 0, hx: 1, hz: 0.4 };
  const overlapping = { x: 0, z: 0, heading: Math.PI / 2, speed: 0 };
  const escaping = { ...overlapping, x: 0.75 };
  const clear = { ...overlapping, x: 4 };
  assert.equal(blockedPose(overlapping, [wall], [], []), true);
  const start = collisionPenalty(overlapping, [wall], [], []);
  const middle = collisionPenalty(escaping, [wall], [], []);
  assert.ok(start > 0 && middle > 0, 'both poses overlap');
  assert.ok(middle < start, 'moving toward the exit lowers the penalty');
  assert.equal(blockedPose(clear, [wall], [], []), false);
  assert.equal(collisionPenalty(clear, [wall], [], []), 0);
});

test('vehicle overlap penalty also covers other cars and the world edge', () => {
  const other = { x: 0, z: 0, heading: 0 };
  const car = { x: 0, z: 2, heading: 0 };
  assert.ok(collisionPenalty(car, [], [other], []) > 0);
  assert.ok(collisionPenalty({ ...car, z: 3 }, [], [other], []) < collisionPenalty(car, [], [other], []));
  assert.ok(collisionPenalty({ x: 150, z: 0, heading: 0 }, [], [], []) > 0);
});
test('the early wall skip gives the same penalty as testing every footprint', async () => {
  const { collisionPenalty } = await import('../js/vehicle-system.js');
  const walls = [{ x: 0, z: 0, hx: 5, hz: 3 }, { x: 14, z: -4, hx: 2, hz: 8 }];
  const full = v => [-1.25, 0, 1.25].reduce((sum, d) => walls.reduce((n, c) => {
    const x = v.x + d * Math.sin(v.heading), z = v.z + d * Math.cos(v.heading), qx = Math.abs(x - c.x) - c.hx, qz = Math.abs(z - c.z) - c.hz;
    const signed = qx <= 0 && qz <= 0 ? -Math.min(-qx, -qz) : Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
    return n + (signed < 1.1 ? 1.1 - signed : 0);
  }, sum), 0);
  for (let x = -9; x <= 20; x += 0.7) for (let z = -14; z <= 8; z += 0.7) {
    const v = { x, z, heading: x + z };
    assert.ok(Math.abs(collisionPenalty(v, walls, [], []) - full(v)) < 1e-9);
  }
});
