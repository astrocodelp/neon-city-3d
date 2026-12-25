import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHEAT_CODES,
  CHEAT_LISTING,
  CHEAT_STORAGE_KEY,
  createCheatSystem,
  maskedCode,
  normalizeCode,
} from '../js/cheat-codes.js';

const memoryStorage = () => ({
  data: {},
  getItem(key) { return this.data[key] ?? null; },
  setItem(key, value) { this.data[key] = value; },
});

test('cheat catalog is substantial, unique, normalized and executable', () => {
  assert.ok(CHEAT_CODES.length >= 10);
  assert.equal(new Set(CHEAT_CODES.map(cheat => cheat.id)).size, CHEAT_CODES.length);
  assert.equal(new Set(CHEAT_CODES.map(cheat => cheat.code)).size, CHEAT_CODES.length);

  for (const cheat of CHEAT_CODES) {
    assert.match(cheat.code, /^[A-Z0-9]+(?: [A-Z0-9]+)*$/);
    assert.equal(normalizeCode(cheat.code), cheat.code);
    assert.ok(cheat.id && cheat.title && cheat.hint && cheat.effect);
    assert.equal(typeof cheat.effect, 'string');
    assert.ok(!normalizeCode(cheat.hint).includes(cheat.code), `${cheat.id} hint reveals its code`);
    if ('duration' in cheat) assert.ok(Number.isFinite(cheat.duration) && cheat.duration > 0);
  }
});

test('normalization trims, uppercases, collapses whitespace and strips punctuation', () => {
  assert.equal(normalizeCode('  full-send!!!  '), 'FULLSEND');
  assert.equal(normalizeCode('\t gImMeCa$sh \n'), 'GIMMECASH');
  assert.equal(normalizeCode('  NIGHT   RIDER  '), 'NIGHT RIDER');
  assert.equal(normalizeCode(null), '');
  assert.equal(normalizeCode(undefined), '');
});

test('every catalog code matches and activates through messy input', () => {
  const activated = [];
  const cheats = createCheatSystem({ onActivate: cheat => activated.push(cheat.id) });

  for (const cheat of CHEAT_CODES) {
    assert.equal(cheats.match(cheat.code), cheat);
    assert.equal(cheats.match(`  ${cheat.code.toLowerCase()}  `), cheat);
    const result = cheats.activate(` ${cheat.code.toLowerCase()}! `);
    assert.equal(result.ok, true);
    assert.equal(result.cheat, cheat);
    assert.equal(result.reason, undefined);
  }

  assert.deepEqual(activated, CHEAT_CODES.map(cheat => cheat.id));
});

test('activation is repeatable while discovery is recorded only once', () => {
  const activated = [];
  const storage = memoryStorage();
  const cheats = createCheatSystem({ storage, onActivate: cheat => activated.push(cheat.id) });

  assert.equal(cheats.isDiscovered('heal-me'), false);
  assert.equal(cheats.activate('HEALME').ok, true);
  assert.equal(cheats.discover('heal-me'), false);
  assert.equal(cheats.activate('heal me').ok, false, 'non-code spacing is not an alias');
  assert.equal(cheats.activate('healme').ok, true);

  assert.deepEqual(activated, ['heal-me', 'heal-me']);
  assert.equal(cheats.isDiscovered('heal-me'), true);
  assert.deepEqual(JSON.parse(storage.data[CHEAT_STORAGE_KEY]), ['heal-me']);
});

test('discovered ids persist and revealed entries survive a new system', () => {
  const storage = memoryStorage();
  const first = createCheatSystem({ storage });

  assert.equal(first.discover('moon-jump'), true);
  assert.equal(first.discover('moon-jump'), false);
  assert.equal(first.discover('not-a-cheat'), false);
  assert.equal(first.activate('ghostmode').ok, true);

  const restored = createCheatSystem({ storage });
  assert.equal(restored.isDiscovered('moon-jump'), true);
  assert.equal(restored.isDiscovered('ghost-mode'), true);
  assert.equal(restored.isDiscovered('rainbow-road'), false);
  assert.equal(restored.entries.find(entry => entry.id === 'moon-jump').code, 'MOONJUMP');
  assert.equal(restored.entries.find(entry => entry.id === 'ghost-mode').found, true);
});

test('unknown and blank input return clear reasons without activating', () => {
  let calls = 0;
  const cheats = createCheatSystem({ onActivate: () => calls++ });

  const unknown = cheats.activate('not-a-real-cheat');
  assert.equal(unknown.ok, false);
  assert.equal(unknown.cheat, undefined);
  assert.match(unknown.reason, /unknown cheat code/i);
  assert.equal(cheats.match('not-a-real-cheat'), null);

  const blank = cheats.activate(' ... ');
  assert.equal(blank.ok, false);
  assert.match(blank.reason, /enter a cheat code/i);
  assert.equal(calls, 0);
});

test('checklist masks codes until discovery, then reveals only discovered entries', () => {
  const cheats = createCheatSystem();

  assert.equal(CHEAT_LISTING.length, CHEAT_CODES.length);
  for (const cheat of CHEAT_CODES) {
    const masked = maskedCode(cheat.code);
    const listed = CHEAT_LISTING.find(entry => entry.id === cheat.id);
    const entry = cheats.entries.find(item => item.id === cheat.id);

    assert.ok(!masked.includes(cheat.code));
    assert.match(masked, /^[• ]+$/);
    assert.equal(listed.code, masked);
    assert.equal(listed.discovered, false);
    assert.equal(listed.found, false);
    assert.equal(entry.code, masked);
    assert.equal(entry.discovered, false);
  }

  cheats.activate('rainbowroad');
  const discovered = cheats.entries.find(entry => entry.id === 'rainbow-road');
  const hidden = cheats.entries.find(entry => entry.id === 'full-send');
  assert.equal(discovered.code, 'RAINBOWROAD');
  assert.equal(discovered.discovered, true);
  assert.equal(discovered.found, true);
  assert.equal(hidden.code, maskedCode('FULLSEND'));
  assert.equal(hidden.discovered, false);
});

test('missing or corrupt optional storage never blocks activation', () => {
  const storage = {
    getItem() { return '{broken'; },
    setItem() { throw new Error('storage unavailable'); },
  };
  const cheats = createCheatSystem({ storage });

  assert.equal(cheats.isDiscovered('heal-me'), false);
  assert.equal(cheats.activate('healme').ok, true);
  assert.equal(cheats.isDiscovered('heal-me'), true);
});
