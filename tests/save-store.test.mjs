import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveStore } from '../js/save-store.js';
import { createPlatform } from '../js/platform.js';

function storage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); }, removeItem: k => { map.delete(k); } };
}
const at = (time, n = 0) => JSON.stringify({ version: 1, savedAt: `2026-01-0${time}T00:00:00Z`, n });
const web = () => createPlatform({ native: null });
// The desktop bridge over a plain object of files.
function desktop({ slots = true, fail = () => false } = {}) {
  const files = {};
  const save = { read: () => files.live ?? null, write: text => { if (!fail('live')) files.live = text; } };
  if (slots) Object.assign(save, {
    readAll: () => ({ ...files }),
    store: (id, text) => !fail(id) && !!(files[id] = text),
    remove: id => delete files[id],
  });
  return { files, platform: createPlatform({ native: { save } }) };
}

test('the browser keeps each save under its own key', () => {
  const local = storage(), store = createSaveStore({ platform: web(), storage: local });
  for (const id of ['live', 'slot1', 'slot2', 'slot3', 'auto1', 'auto2']) assert.equal(store.set(id, at(1)), true);
  assert.deepEqual([...local.map.keys()], ['neon-city-save-v1', 'neon-city-slot-1', 'neon-city-slot-2',
    'neon-city-slot-3', 'neon-city-auto-1', 'neon-city-auto-2']);
  assert.equal(store.get('slot2'), at(1));
  assert.equal(store.remove('live'), false);
  assert.equal(store.remove('slot2'), true);
  assert.equal(store.get('slot2'), null);
  assert.equal(store.set('../x', 'y'), false);
  store.keepBroken('{oops');
  assert.equal(local.map.get('neon-city-save-broken'), '{oops');
  assert.equal(store.persistent, true);
});

test('broken text is reported, not handed over', () => {
  const store = createSaveStore({ platform: web(), storage: storage({ 'neon-city-save-v1': '{oops' }) });
  assert.deepEqual(store.readLive(), { text: null, newer: false, broken: true, raw: '{oops' });
  const none = createSaveStore({ platform: web(), storage: storage() });
  assert.equal(none.readLive().broken, false);
});

test('storage that throws or is missing fails quietly', () => {
  const boom = () => { throw new Error('quota'); };
  for (const local of [null, { getItem: boom, setItem: boom, removeItem: boom }]) {
    const store = createSaveStore({ platform: web(), storage: local });
    assert.equal(store.persistent, false);
    assert.equal(store.readLive().text, null);
    assert.equal(store.get('slot1'), null);
    assert.equal(store.set('live', at(1)), false);
    assert.equal(store.set('slot1', at(1)), false);
    assert.equal(store.remove('slot1'), false);
    assert.doesNotThrow(() => store.keepBroken('x'));
  }
});

test('the desktop keeps slots only in files, and a deleted slot stays deleted', () => {
  const { files, platform } = desktop(), local = storage();
  const store = createSaveStore({ platform, storage: local });
  assert.equal(store.set('slot1', at(1)), true);
  assert.equal(files.slot1, at(1));
  assert.equal(local.map.size, 0);
  assert.equal(store.get('slot1'), at(1));
  assert.equal(store.remove('slot1'), true);
  assert.equal(createSaveStore({ platform, storage: local }).get('slot1'), null);
  store.set('live', at(2));
  assert.equal(files.live, at(2));
  assert.equal(local.map.get('neon-city-save-v1'), at(2));
  assert.equal(store.persistent, true);
});

test('a confirmed live write that misses the file leaves localStorage alone', () => {
  const local = storage({ 'neon-city-save-v1': at(1) });
  const { platform } = desktop({ fail: id => id === 'live' });
  const store = createSaveStore({ platform, storage: local });
  assert.equal(store.set('live', at(2), { confirm: true }), false);
  assert.equal(local.map.get('neon-city-save-v1'), at(1));
});

test('an older desktop shell keeps slots in localStorage', () => {
  const { platform } = desktop({ slots: false }), local = storage();
  const store = createSaveStore({ platform, storage: local });
  assert.equal(store.set('slot3', at(1)), true);
  assert.equal(local.map.get('neon-city-slot-3'), at(1));
  assert.equal(store.set('live', at(2), { confirm: true }), true);
  assert.equal(store.remove('slot3'), true);
});
