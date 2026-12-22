import test from 'node:test';
import assert from 'node:assert/strict';
import { visibility, createSenses } from '../js/police-senses.js';

const man = (extra = {}) => ({ id: 'o', x: 0, z: 0, yaw: 0, ...extra }); // yaw 0 looks along +z
const at = (x, z, extra = {}) => ({ x, z, driving: false, ...extra });
const range = 40;

test('a man on foot sees ahead, poorly to the side and not behind; a cruiser looks round', () => {
  assert.ok(visibility(man(), at(0, 10), { range }) > 0.8);
  assert.ok(visibility(man(), at(10, -1), { range }) < visibility(man(), at(0, 10), { range }) / 2);
  assert.equal(visibility(man(), at(0, -10), { range }), 0);
  assert.equal(visibility(man(), at(0, -2), { range }), 1, 'right behind him counts');
  assert.ok(visibility(man({ wide: true }), at(0, -10), { range }) > 0);
});

test('distance, crowd and range reduce what is seen', () => {
  const near = visibility(man(), at(0, 10), { range }), far = visibility(man(), at(0, 30), { range });
  assert.ok(far < near);
  assert.equal(visibility(man(), at(0, 40), { range }), 0);
  assert.ok(visibility(man(), at(0, 20), { range, crowd: 8 }) < visibility(man(), at(0, 20), { range }));
  assert.equal(visibility(man(), at(0, 20, { driving: true }), { range, crowd: 8 }), visibility(man(), at(0, 20), { range }));
  assert.ok(visibility(man(), at(0, 30), { range: range * 0.75 }) < far, 'night shortens the range');
});

test('seen needs a moment, walls block, and a lock survives a short loss', () => {
  const senses = createSenses();
  const opts = { rangeOf: () => range, lock: 0.9, losBlocked: () => false };
  const run = (seconds, player, extra = {}) => {
    let seen;
    for (let t = 0; t < seconds - 1e-9; t += 0.05) seen = senses.update(0.05, [man()], player, { ...opts, ...extra });
    return seen;
  };
  assert.equal(run(0.5, at(0, 10)), false);
  assert.equal(run(1, at(0, 10)), true);
  assert.equal(run(0.5, at(0, -10)), true, 'held for a moment');
  assert.equal(run(0.3, at(0, -10)), false);
  senses.clear();
  assert.equal(run(3, at(0, 10), { losBlocked: () => true }), false);
  assert.equal(senses.vis('o'), 0);
});

test('no wall is tested for a player out of range, and near ones are tested a few times a second', () => {
  const senses = createSenses();
  let tests = 0;
  const step = player => senses.update(0.05, [man()], player, { rangeOf: () => range, lock: 1, losBlocked: () => { tests++; return false; } });
  for (let i = 0; i < 20; i++) step(at(0, 90));
  assert.equal(tests, 0);
  for (let i = 0; i < 40; i++) step(at(0, 10));
  assert.ok(tests >= 7 && tests <= 11, 'about 5 a second, got ' + tests);
});
