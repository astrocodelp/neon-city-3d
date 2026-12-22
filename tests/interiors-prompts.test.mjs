import test from 'node:test';
import assert from 'node:assert/strict';
import { Interiors, doors } from '../js/interiors.js';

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

test('a refused door gives the reason in its prompt, before it is pressed, on every control type', () => {
  const door = doors.find(d => d.file === 'Neon_Bank');
  const asked = [];
  for (const mode of [false, true, 'pad']) {
    let police = true;
    const venues = bare({ current: null, loading: false, allowed: () => true, permitted: d => d === door, markers: [],
      speak: {}, panel: {}, status: {}, toggle: {}, touch: () => mode, refused: quiet => { asked.push(quiet); return police; } });
    venues.refresh(door, null);
    assert.equal(venues.toggle.textContent, 'Lose the police to enter ' + door.name);
    police = false; // the same door, once the police have lost the player
    venues.refresh(door, null);
    assert.equal(venues.toggle.textContent, (mode === 'pad' ? 'A · ' : mode ? '' : 'E · ') + 'Enter ' + door.name);
  }
  assert.ok(asked.every(quiet => quiet === true), 'asking for the prompt says nothing aloud');
});

test('the casino button follows the controls in use while the player stands still', () => {
  let mode = false;
  const venues = bare({ touch: () => mode, service: {}, status: {}, current: {} });
  Object.defineProperty(venues, 'station', { value: { label: 'Roulette' } });
  venues.refreshCasinoService();
  assert.equal(venues.service.textContent, 'E / R · Play Roulette');
  venues.status.textContent = 'kept';
  mode = 'pad';
  venues.refreshCasinoService();
  assert.equal(venues.service.textContent, 'A · Play Roulette');
  assert.equal(venues.status.textContent, 'kept');
});
