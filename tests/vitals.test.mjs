import test from 'node:test';
import assert from 'node:assert/strict';
import { CALM, IMMUNE, createVitals } from '../js/vitals.js';
import { SHOTS, emptied } from '../js/injections.js';
import { SUPPLIES, readCommerce, transact } from '../js/commerce.js';

const run = (vitals, health, seconds, dt = .1) => { for (let t = 0; t < seconds; t += dt) health += vitals.update(dt, health); return health; };

test('health waits a minute, then comes back a point at a time', () => {
  const vitals = createVitals();
  assert.equal(run(vitals, 40, CALM - 1), 40);
  const later = run(vitals, 40, 31);
  assert.ok(later >= 49 && later <= 51, String(later));
  assert.equal(vitals.mending, true);
  assert.equal(run(vitals, later, 300), 100, 'and stops at full');
  assert.equal(vitals.mending, false);
});
test('any harm starts the minute again', () => {
  const vitals = createVitals();
  run(vitals, 40, CALM - 2);
  assert.equal(run(vitals, 30, CALM - 2), 30);
  assert.ok(run(vitals, 30, 10) > 30);
});
test('an injection lasts thirty seconds', () => {
  const vitals = createVitals();
  assert.equal(vitals.immune, false);
  vitals.inject(); run(vitals, 50, IMMUNE - 1);
  assert.deepEqual([vitals.immune, vitals.left], [true, 1]);
  run(vitals, 50, 1.2);
  assert.equal(vitals.immune, false);
  vitals.inject(); vitals.reset();
  assert.equal(vitals.immune, false);
});
test('an injection works at full health, is never sold, and three is the most', () => {
  const player = { money: 1000, health: 100 }, commerce = readCommerce({ bag: { shot: 9 } });
  assert.equal(commerce.bag.shot, SUPPLIES.shot.limit);
  assert.match(transact({ save: () => true, player, commerce, kind: 'consume', id: 'shot' }).message, /nothing hurts you for 30 seconds/);
  assert.equal(commerce.bag.shot, SUPPLIES.shot.limit - 1);
  assert.notEqual(transact({ save: () => true, player, commerce, kind: 'supply', id: 'shot' }).ok, true);
  assert.deepEqual([player.money, commerce.bag.shot], [1000, SUPPLIES.shot.limit - 1]);
});
test('a place is empty for the day it was emptied, across a save', () => {
  const { shots } = readCommerce(JSON.parse(JSON.stringify({ shots: { center: 2, kettle: 1, bad: 'x' } })));
  assert.deepEqual([emptied(shots, 2), emptied(shots, 3)], [['center'], []]);
  assert.equal(new Set(SHOTS.map(s => s.id)).size, 8);
  for (const { x, z } of SHOTS) assert.ok(Number.isFinite(x) && Number.isFinite(z));
});
