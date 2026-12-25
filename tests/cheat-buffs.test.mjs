import test from 'node:test';
import assert from 'node:assert/strict';
import { createCheatBuffs } from '../js/cheat-buffs.js';

test('cheat buffs expire, can be refreshed, and clear independently or together', () => {
  let t = 1000;
  const buffs = createCheatBuffs({ now: () => t });
  assert.equal(buffs.active('ghost'), false);
  buffs.set('ghost', 30);
  buffs.set('moonjump', 10);
  assert.equal(buffs.active('ghost'), true);
  assert.equal(buffs.remaining('ghost'), 30);
  t += 11000;
  assert.equal(buffs.active('moonjump'), false);
  assert.equal(buffs.active('ghost'), true);
  assert.equal(buffs.remaining('ghost'), 19);
  buffs.set('ghost', 5);
  t += 6000;
  assert.equal(buffs.active('ghost'), false);
  buffs.set('rainbow', 45);
  buffs.clear('rainbow');
  assert.equal(buffs.active('rainbow'), false);
  buffs.set('ghost', 20); buffs.set('timewarp', 20);
  buffs.clear();
  assert.equal(buffs.active('ghost'), false);
  assert.equal(buffs.active('timewarp'), false);
});
