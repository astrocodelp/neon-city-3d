import test from 'node:test';
import assert from 'node:assert/strict';
import { CALM, IMMUNE, createVitals } from '../js/vitals.js';
import * as THREE from '../js/three.module.js';
import { OUT_SHOTS, createInjections } from '../js/injections.js';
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
test('sixteen injections lie about the city', () => {
  const found = createInjections({ scene: new THREE.Scene(), ground: .4 });
  found.update(.1, { x: 0, z: 0 }, {}, true);
  assert.equal(found.views.filter(v => v.id === 'shot' && !v.gone).length, OUT_SHOTS);
});
