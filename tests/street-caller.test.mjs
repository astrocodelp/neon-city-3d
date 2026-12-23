import test from 'node:test';
import assert from 'node:assert/strict';
import { CALLER, createCaller, pickCaller } from '../js/street/caller.js';

const person = (x, z, extra = {}) => ({ holder: { position: { x, z } }, ...extra });
const here = { x: 0, z: 0 };

test('the caller is the nearest free person who can see you', () => {
  const free = person(9, 0);
  const crowd = [person(1, 0, { police: true }), person(2, 0, { intent: 'run' }), person(3, 0, { incapacitated: true }),
    person(4, 0, { health: 40 }), person(5, 0, { provoked: true }), person(6, 0), person(7, 0), person(30, 0), free];
  const picked = pickCaller(crowd, here, { lineOfSight: (a, b) => b.x !== 6, onStreet: p => p.x === 7 });
  assert.equal(picked, free);
  assert.equal(pickCaller([person(CALLER.radius + 1, 0)], here), null);
});

test('one caller at a time, then a gap; the phone goes down when the call ends', () => {
  const caller = createCaller(), a = person(3, 0), b = person(4, 0);
  assert.equal(caller.offer('assault', [a, b], here), a);
  assert.equal(a.intent, 'film');
  assert.equal(caller.offer('assault', [a, b], here), null);
  caller.tick(1, { calling: false });
  assert.equal(a.intent, 'return');
  assert.equal(caller.view, null);
  assert.equal(caller.offer('assault', [b], here), null, 'not again at once');
  caller.tick(CALLER.gap, { calling: false });
  assert.equal(caller.offer('assault', [b], here), b);
});

test('money stops the call, unless somebody died or you have none', () => {
  const caller = createCaller();
  caller.offer('assault', [person(3, 0)], here);
  assert.deepEqual(caller.offerFor({ armed: false, money: 40 }), { how: 'pay', cost: 40 });
  assert.equal(caller.offerFor({ armed: false, money: 39 }).why, 'They want $40.');
  caller.offer('death', [], here);
  assert.equal(caller.offerFor({ armed: false, money: 500 }).why, 'They will not take money for this.');
  assert.deepEqual(caller.offerFor({ armed: true, money: 0 }), { how: 'scare' });
});

test('scared, they run; a call that lands leaves a clip', () => {
  const scared = createCaller(), a = person(3, 0);
  scared.offer('vehicle-theft', [a], here);
  scared.stop({ scared: true });
  assert.equal(a.intent, 'run');
  assert.equal(scared.landed(), null);
  const landed = createCaller(), b = person(3, 0);
  landed.offer('vehicle-theft', [b], here);
  assert.equal(landed.landed(), 'vehicle-theft');
  assert.equal(b.intent, 'return');
});
