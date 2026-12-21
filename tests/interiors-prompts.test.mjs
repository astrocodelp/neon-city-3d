import test from 'node:test';
import assert from 'node:assert/strict';
import { Interiors } from '../js/interiors.js';

const bare = fields => Object.assign(Object.create(Interiors.prototype), fields);

test('venue labels name keys for keyboards only', () => {
  assert.equal(bare({ touch: () => false }).key('E · ') + 'Exit', 'E · Exit');
  assert.equal(bare({ touch: () => true }).key('E · ') + 'Exit', 'Exit');
});

test('a refused player is turned away before a venue starts loading', async () => {
  let asked = 0;
  const door = { file: 'Nexus_Cafe' };
  const venues = bare({ session: {}, current: null, loading: false, allowed: () => true, refused: () => { asked++; return true; }, near: door });
  await venues.interact();
  assert.equal(asked, 1);
  assert.equal(venues.loading, false);
});
