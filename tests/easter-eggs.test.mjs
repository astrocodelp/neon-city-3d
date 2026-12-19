import test from 'node:test';
import assert from 'node:assert/strict';
import { createEasterEggSystem, EASTER_EGGS, EASTER_STORAGE_KEY } from '../js/easter-eggs.js';

const memoryStorage = () => ({
  data: {},
  getItem(key) { return this.data[key] ?? null; },
  setItem(key, value) { this.data[key] = value; },
});

const active = { active: true, outdoors: true, onFoot: true, moving: false, minutes: 12 * 60, distance: 200, dt: 1 };

test('easter egg definitions are unique and cover the galaxy plus ten secrets', () => {
  assert.equal(EASTER_EGGS.length, 11);
  assert.equal(new Set(EASTER_EGGS.map(egg => egg.id)).size, 11);
  for (const egg of EASTER_EGGS) {
    assert.ok(egg.id && egg.title && egg.description);
  }
});

test('konami code and classic words unlock once', () => {
  const eggs = createEasterEggSystem();
  const sequence = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];
  for (const code of sequence) eggs.key(code, '');
  assert.equal(eggs.has('konami'), true);
  assert.equal(eggs.unlock('konami'), false);
  for (const [code, key] of [['KeyR', 'r'], ['KeyO', 'o'], ['KeyS', 's'], ['KeyE', 'e'], ['KeyB', 'b'], ['KeyU', 'u'], ['KeyD', 'd']]) eggs.key(code, key);
  assert.equal(eggs.has('rosebud'), true);
  for (const [code, key] of [['KeyI', 'i'], ['KeyD', 'd'], ['KeyD', 'd'], ['KeyQ', 'q'], ['KeyD', 'd']]) eggs.key(code, key);
  assert.equal(eggs.has('iddqd'), true);
});

test('twenty jumps in fifteen seconds unlocks moon boots; old jumps expire', () => {
  let t = 1000;
  const eggs = createEasterEggSystem({ now: () => t });
  for (let i = 0; i < 19; i++) eggs.jump();
  assert.equal(eggs.has('moon-boots'), false);
  eggs.jump();
  assert.equal(eggs.has('moon-boots'), true);
  const other = createEasterEggSystem({ now: () => t });
  for (let i = 0; i < 20; i++) { other.jump(); t += 1000; }
  assert.equal(other.has('moon-boots'), false);
});

test('galaxy ending requires walking outside the map on foot for three seconds', () => {
  const eggs = createEasterEggSystem();
  eggs.tick({ ...active, outsideMap: true, dt: 2.9 });
  assert.equal(eggs.has('interstellar'), false);
  eggs.tick({ ...active, outsideMap: true, dt: 0.2 });
  assert.equal(eggs.has('interstellar'), true);
  const blocked = createEasterEggSystem();
  blocked.tick({ ...active, outsideMap: true, onFoot: false, dt: 5 });
  blocked.tick({ ...active, outsideMap: true, outdoors: false, dt: 5 });
  blocked.tick({ ...active, outsideMap: true, active: false, dt: 5 });
  assert.equal(blocked.has('interstellar'), false);
});

test('time, studio, harbor and arcade secrets use their hidden conditions', () => {
  const eggs = createEasterEggSystem();
  eggs.tick({ ...active, minutes: 11 * 60 + 11, moving: true });
  assert.equal(eggs.has('time-tourist'), false);
  eggs.tick({ ...active, minutes: 11 * 60 + 11, moving: false });
  assert.equal(eggs.has('time-tourist'), true);

  const studio = createEasterEggSystem();
  studio.tick({ ...active, venue: 'Astrocode_HQ', minutes: 30 });
  assert.equal(studio.has('studio-secrets'), true);

  const ufo = createEasterEggSystem();
  ufo.tick({ ...active, minutes: 23 * 60, harborDistance: 10, dt: 4.9 });
  assert.equal(ufo.has('close-encounter'), false);
  ufo.tick({ ...active, minutes: 23 * 60, harborDistance: 10, dt: 0.2 });
  assert.equal(ufo.has('close-encounter'), true);

  const pixel = createEasterEggSystem();
  pixel.tick({ ...active, pixelScore: 774 });
  assert.equal(pixel.has('pixel-legend'), false);
  pixel.tick({ ...active, pixelScore: 775 });
  assert.equal(pixel.has('pixel-legend'), true);
});

test('casino streak and the secret phrase unlock their eggs', () => {
  const eggs = createEasterEggSystem();
  eggs.casinoResult({ won: true });
  eggs.casinoResult({ won: true });
  eggs.casinoResult({ won: false });
  eggs.casinoResult({ won: true });
  eggs.casinoResult({ won: true });
  assert.equal(eggs.has('lucky-seven'), false);
  eggs.casinoResult({ won: true });
  assert.equal(eggs.has('lucky-seven'), true);
  eggs.phrase('  The Neon Remembers  ');
  assert.equal(eggs.has('secret-handshake'), true);
});

test('effect windows expire and unlocked ids persist', () => {
  let t = 1000;
  const storage = memoryStorage();
  const eggs = createEasterEggSystem({ now: () => t, storage });
  eggs.unlock('iddqd');
  eggs.unlock('moon-boots');
  eggs.unlock('time-tourist');
  eggs.unlock('konami');
  eggs.unlock('pixel-legend');
  assert.equal(eggs.godMode(), true);
  assert.equal(eggs.lowGravity(), true);
  assert.equal(eggs.timeFrozen(), true);
  assert.equal(eggs.rainbow(), true);
  assert.equal(eggs.pixelParty(), true);
  t += 46000;
  assert.equal(eggs.godMode(), false);
  assert.equal(eggs.lowGravity(), false);
  assert.equal(eggs.timeFrozen(), false);
  assert.equal(eggs.rainbow(), false);
  assert.equal(eggs.pixelParty(), false);
  assert.ok(storage.data[EASTER_STORAGE_KEY].includes('iddqd'));

  const restored = createEasterEggSystem({ storage });
  assert.equal(restored.count, 5);
  assert.equal(restored.has('konami'), true);
  assert.equal(restored.unlock('konami'), false);
});