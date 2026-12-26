import test from 'node:test';
import assert from 'node:assert/strict';
import { CARRY_LIMIT, carry, nextCarried, readCommerce, transact } from '../js/commerce.js';

test('three weapons at most; the fourth takes the place of the one in use', () => {
  const c = readCommerce({ equipment: ['nova', 'dusk', 'ion'], carried: ['pulse'], selected: 'pulse' });
  assert.deepEqual([carry(c, 'nova'), carry(c, 'dusk'), carry(c, 'dusk')], [null, null, null]);
  assert.deepEqual([c.carried, c.selected, CARRY_LIMIT], [['pulse', 'nova', 'dusk'], 'pulse', 3]);
  c.selected = 'nova';
  assert.equal(carry(c, 'ion'), 'nova');
  assert.deepEqual([c.carried, c.selected], [['pulse', 'ion', 'dusk'], 'ion']);
  assert.ok(c.equipment.includes('nova'), 'still owned');
});

test('the wheel goes round the carried ones, both ways', () => {
  const c = readCommerce({ equipment: ['nova', 'dusk'], selected: 'pulse' });
  assert.deepEqual([nextCarried(c), nextCarried(c, -1)], ['nova', 'dusk']);
  assert.equal(nextCarried(readCommerce()), 'pulse');
});

test('an old save with many weapons keeps them all and carries three, the one in use too', () => {
  const old = readCommerce({ equipment: ['nova', 'dusk', 'ion', 'bat', 'longshot'], selected: 'longshot' });
  assert.equal(old.equipment.length, 6);
  assert.deepEqual(old.carried, ['longshot', 'pulse', 'nova']);
  assert.deepEqual(readCommerce(JSON.parse(JSON.stringify(old))), old);
  const odd = readCommerce({ equipment: ['nova', 'dusk', 'ion'], carried: ['nova', 'nova', 'dusk', 'pulse', 'ion', 'bat', 7], selected: 'ion' });
  assert.deepEqual(odd.carried, ['nova', 'dusk', 'ion'], 'the one in use is always there');
});

test('the armory hands out what is yours for nothing, and a failed save changes nothing', () => {
  const c = readCommerce({ equipment: ['nova', 'dusk', 'ion'], carried: ['pulse', 'nova', 'dusk'], selected: 'nova' }), player = { money: 0, health: 100 };
  const take = save => transact({ kind: 'equipment', id: 'ion', commerce: c, player, save: () => save });
  assert.equal(take(false).ok, undefined);
  assert.deepEqual([c.carried, c.selected], [['pulse', 'nova', 'dusk'], 'nova']);
  assert.match(take(true).message, /^Ion marksman rifle taken\. Your Nova machine pistol stays here\.$/);
  assert.deepEqual([c.carried, c.selected, player.money], [['pulse', 'ion', 'dusk'], 'ion', 0]);
  assert.match(take(true).message, /already/);
  player.money = 1000;
  transact({ kind: 'equipment', id: 'marshal', commerce: c, player, save: () => true });
  assert.deepEqual([c.carried, player.money], [['pulse', 'marshal', 'dusk'], 660]);
});
