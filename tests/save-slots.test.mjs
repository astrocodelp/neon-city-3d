import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SLOT_IDS, MAX_SAVE, MAX_EXT, parseSave, metaOf, hasProgress, summary, ago, played, saveBlock, createSaveSlots,
} from '../js/save-slots.js';

// A store in a Map that can be told to fail.
function memory(initial = {}) {
  const map = new Map(Object.entries(initial));
  const store = {
    map, broken: [], fail: () => false, mangle: null, persistent: true,
    readLive() {
      const raw = map.get('live') ?? null, { state } = parseSave(raw);
      return { text: state === 'ok' || state === 'newer' ? raw : null, newer: state === 'newer', broken: state === 'broken', raw };
    },
    get: id => map.get(id) ?? null,
    set(id, text) {
      if (store.fail(id)) return false;
      map.set(id, store.mangle?.(id, text) ?? text);
      return true;
    },
    remove: id => { map.delete(id); return true; },
    keepBroken: text => store.broken.push(text),
  };
  return store;
}
const save = (extra = {}, money = 900) => JSON.stringify({
  version: 1, savedAt: '2026-01-01T00:00:00.000Z', state: { money, day: 1 }, ...extra,
});
const fresh = () => ({ version: 1, state: { money: 500, day: 1 } });
function make(initial) {
  const store = memory(initial);
  let time = Date.parse('2026-02-01T00:00:00Z');
  const slots = createSaveSlots({ store, now: () => (time += 1000), random: () => .5 });
  return { store, slots };
}
const stored = (store, id) => JSON.parse(store.map.get(id));
const play = (slots, seconds, money = 900) => {
  slots.addPlaytime(seconds);
  assert.equal(slots.writeLive(slots.stamp({ version: 1, state: { money, day: 1 } })), true);
};

test('parseSave tells ok, newer, broken and empty apart', () => {
  assert.equal(parseSave(save()).state, 'ok');
  assert.equal(parseSave('{"version":1}').state, 'ok');
  assert.equal(parseSave('{"version":2,"savedAt":"a"}').state, 'newer');
  for (const bad of ['{', '[1]', '"x"', 'null', '{"n":1}', `{"version":1,"a":"${'x'.repeat(MAX_SAVE)}"}`]) {
    assert.equal(parseSave(bad).state, 'broken');
  }
  for (const none of [null, undefined, '', 5]) assert.equal(parseSave(none).state, 'empty');
});

test('boot takes the live save and writes nothing', () => {
  const { store, slots } = make({ live: save(), slot1: save({ savedAt: '2027-01-01' }) });
  const before = [...store.map];
  assert.deepEqual(slots.boot(), { text: save(), newer: false, damaged: false });
  assert.deepEqual([...store.map], before);
});

test('a broken live save is kept aside and the newest other save is used', () => {
  const auto = save({ savedAt: '2026-01-03T00:00:00Z' }), slot = save({ savedAt: '2026-01-02T00:00:00Z' });
  const { store, slots } = make({ live: '{oops', auto1: auto, slot2: slot });
  assert.deepEqual(slots.boot(), { text: auto, newer: false, damaged: true });
  slots.boot();
  assert.deepEqual(store.broken, ['{oops']);
  assert.equal(store.map.get('live'), '{oops', 'booting writes to no save');
  const onlySlot = make({ live: '{oops', slot2: slot });
  assert.equal(onlySlot.slots.boot().text, slot);
});

test('a missing live save falls back without calling it damaged', () => {
  assert.deepEqual(make().slots.boot(), { text: null, newer: false, damaged: false });
  assert.deepEqual(make({ slot3: save() }).slots.boot(), { text: save(), newer: false, damaged: false });
});

test('a newer save locks every write', () => {
  const newer = '{"version":2,"savedAt":"a"}';
  const { store, slots } = make({ live: newer, slot1: save() });
  assert.deepEqual(slots.boot(), { text: newer, newer: true, damaged: false });
  slots.startRun();
  assert.equal(slots.locked, true);
  assert.equal(slots.writeLive(slots.stamp(fresh())), false);
  assert.equal(slots.saveTo('slot2', fresh()), false);
  assert.equal(slots.claim(fresh()), null);
  assert.equal(slots.makeLive(save()), false);
  assert.equal(slots.shelve(), false);
  assert.deepEqual([...store.map], [['live', newer], ['slot1', save()]]);
});

test('a later version 1 copy beside a newer one is still handed over', () => {
  const { store, slots } = make();
  store.readLive = () => ({ text: save(), newer: true, broken: false, raw: save() });
  assert.deepEqual(slots.boot(), { text: save(), newer: true, damaged: false });
});

test('a slot write that reads back wrong restores the old text', () => {
  const { store, slots } = make({ slot1: save() });
  store.mangle = (id, text) => (text === save() ? text : 'cut off');
  assert.equal(slots.saveTo('slot1', fresh()), false);
  assert.equal(store.map.get('slot1'), save());
  assert.equal(slots.saveTo('slot2', fresh()), false);
  assert.equal(store.map.has('slot2'), false);
});

test('a full store gives up older autosaves, never a slot', () => {
  const { store, slots } = make({ slot1: save(), auto1: save(), auto2: save() });
  store.fail = () => store.map.has('auto1') || store.map.has('auto2');
  assert.equal(slots.writeLive(slots.stamp(fresh())), true);
  assert.deepEqual([...store.map.keys()], ['slot1', 'live']);
  store.fail = () => true;
  assert.equal(slots.writeLive(slots.stamp(fresh())), false);
  assert.equal(slots.saveTo('slot2', fresh()), false);
  assert.equal(store.map.get('slot1'), save());
});

test('older autosaves come back when giving them up did not help', () => {
  const { store, slots } = make({ slot1: save({}, 1), auto1: save({}, 2), auto2: save({}, 3) });
  const before = [...store.map].sort();
  store.fail = id => !id.startsWith('auto');
  assert.equal(slots.writeLive(slots.stamp(fresh())), false);
  assert.equal(slots.saveTo('slot1', fresh()), false);
  assert.deepEqual([...store.map].sort(), before);
});

test('saveTo copies the live record, and never overwrites a newer slot', () => {
  const newer = '{"version":2}';
  const { store, slots } = make({ live: save(), slot2: newer });
  assert.equal(slots.saveTo('slot1', null), true);
  assert.equal(store.map.get('slot1'), save());
  assert.equal(slots.saveTo('slot2', null), false);
  assert.equal(slots.remove('slot2'), false);
  assert.equal(slots.saveTo('auto1', null), false);
  assert.equal(slots.remove('live'), false);
  assert.equal(slots.remove('slot1'), true);
  assert.equal(make().slots.saveTo('slot1', null), false);
});

for (const full of [0, 1, 2, 3]) {
  test(`claim with ${full} full slots`, () => {
    const initial = Object.fromEntries(SLOT_IDS.slice(0, full).map(id => [id, save({}, 111)]));
    const { store, slots } = make(initial);
    slots.startRun();
    slots.run.claim = true;
    const expected = SLOT_IDS[full] ?? null;
    assert.equal(slots.claim(fresh()), expected);
    assert.equal(slots.run.slot, expected);
    assert.equal(slots.run.claim, false);
    for (const [id, text] of Object.entries(initial)) assert.equal(store.map.get(id), text);
    if (expected) assert.equal(stored(store, expected).run.slot, expected);
    assert.deepEqual(stored(store, 'live').run, { id: slots.run.id, slot: expected });
  });
}

test('claim does not take over a broken slot, and undoes itself when the write fails', () => {
  const { store, slots } = make({ slot1: '{oops' });
  slots.startRun();
  assert.equal(slots.claim(fresh()), 'slot2');
  store.fail = id => id === 'slot3';
  assert.equal(slots.claim(fresh()), null);
  assert.equal(slots.run.slot, null);
});

test('the run, its slot and a pending claim survive a reload', () => {
  const first = make();
  first.slots.startRun();
  first.slots.run.claim = true;
  play(first.slots, 40.7);
  assert.equal(stored(first.store, 'live').run.claim, true);
  const second = make(Object.fromEntries(first.store.map));
  assert.equal(second.slots.adopt(second.slots.boot().text), true);
  assert.equal(second.slots.run.claim, true);
  assert.equal(second.slots.claim(fresh()), 'slot1');
  const third = make(Object.fromEntries(second.store.map));
  third.slots.adopt(third.slots.boot().text);
  assert.deepEqual(third.slots.run, { id: first.slots.run.id, slot: 'slot1', claim: false });
  assert.equal(third.slots.playtime, 40);
});

test('older autosaves rotate by play time, or sooner after a finished contract', () => {
  const { store, slots } = make();
  slots.startRun();
  assert.equal(slots.rotate(), false, 'nothing written yet');
  play(slots, 59);
  assert.equal(slots.rotate({ milestone: true }), false);
  play(slots, 1);
  assert.equal(slots.rotate(), false);
  assert.equal(slots.rotate({ milestone: true }), true);
  assert.equal(store.map.get('auto1'), store.map.get('live'));
  play(slots, 299);
  assert.equal(slots.rotate(), false);
  play(slots, 1);
  assert.equal(slots.rotate(), true);
  assert.equal(stored(store, 'auto2').playtime, 360);
});

test('rotation after a reload counts from the last older autosave of this run', () => {
  const first = make();
  first.slots.startRun();
  play(first.slots, 310);
  first.slots.rotate();
  play(first.slots, 100);
  const next = make(Object.fromEntries(first.store.map));
  next.slots.adopt(next.slots.boot().text);
  play(next.slots, 199);
  assert.equal(next.slots.rotate(), false);
  play(next.slots, 1);
  assert.equal(next.slots.rotate(), true);
});

test('the ring replaces this run before the game that was left', () => {
  const old = save({ run: { id: 'old' }, savedAt: '2025-01-01' });
  const { store, slots } = make({ auto1: old });
  slots.startRun();
  for (let i = 0; i < 4; i++) { play(slots, 300); assert.equal(slots.rotate(), true); }
  assert.equal(store.map.get('auto1'), old);
  assert.equal(stored(store, 'auto2').playtime, 1200);
});

test('shelve keeps a game with progress once, and nothing without it', () => {
  assert.equal(make({ live: JSON.stringify(fresh()) }).slots.shelve(), false);
  assert.equal(make().slots.shelve(), false);
  const { store, slots } = make({ live: save() });
  assert.equal(slots.shelve(), true);
  assert.equal(slots.shelve(), true);
  assert.equal(store.map.get('auto1'), save());
  assert.equal(store.map.has('auto2'), false);
});

test('makeLive writes the record with a new time', () => {
  const { store, slots } = make({ live: save({}, 1) });
  assert.equal(slots.makeLive(save({}, 2)), true);
  assert.equal(stored(store, 'live').state.money, 2);
  assert.ok(Date.parse(stored(store, 'live').savedAt) > Date.parse('2026-02-01'));
  assert.equal(slots.makeLive('{oops'), false);
  assert.equal(slots.read('slot1'), null);
});

test('list puts the newest older autosave first', () => {
  const { slots } = make({ auto1: save({ savedAt: '2026-01-01' }), auto2: save({ savedAt: '2026-01-02' }), slot2: '{' });
  assert.deepEqual(slots.list().map(r => [r.id, r.state]), [['live', 'empty'], ['slot1', 'empty'], ['slot2', 'broken'],
    ['slot3', 'empty'], ['auto2', 'ok'], ['auto1', 'ok']]);
});

test('the registry restores early and late systems and keeps unknown names', () => {
  const seen = [];
  const system = name => ({ serialize: () => ({ name }), restore: (data, { fresh }) => seen.push([name, data, fresh]) });
  const { slots } = make();
  slots.register('story', system('story'));
  slots.adopt(save({ ext: { story: { a: 1 }, gone: { b: 2 } } }));
  slots.register('secrets', system('secrets'));
  assert.deepEqual(seen, [['story', { a: 1 }, false], ['secrets', null, false]]);
  assert.deepEqual(slots.stamp({}).ext, { story: { name: 'story' }, gone: { b: 2 }, secrets: { name: 'secrets' } });
  assert.throws(() => slots.register('story', system('story')), /already registered/);
});

test('fresh is true for a new run and an adopted game without progress, not for an old save', () => {
  const seen = [];
  const { slots } = make();
  slots.register('secrets', { serialize: () => 1, restore: (data, { fresh }) => seen.push([data, fresh]) });
  assert.deepEqual(seen, [], 'nothing is loaded yet');
  slots.startRun();
  slots.adopt(JSON.stringify(fresh()));
  slots.adopt(save());
  assert.deepEqual(seen, [[null, true], [null, true], [null, false]]);
});

test('a system that throws or grows too large keeps its last good value', t => {
  const warn = t.mock.method(console, 'warn', () => {});
  let value = () => ({ ok: 1 });
  const { slots } = make();
  slots.startRun();
  slots.register('street', { serialize: () => value(), restore: () => {} });
  slots.register('laps', { serialize: () => 2, restore: () => { throw new Error('bad'); } });
  assert.deepEqual(slots.stamp({}).ext, { street: { ok: 1 }, laps: 2 });
  for (value of [() => { throw new Error('x'); }, () => 'x'.repeat(MAX_EXT), () => undefined]) {
    assert.deepEqual(slots.stamp({}).ext, { street: { ok: 1 }, laps: 2 });
  }
  assert.equal(warn.mock.callCount(), 2);
});

test('data a system could not read is written back unchanged until another game is loaded', t => {
  t.mock.method(console, 'warn', () => {});
  const { slots } = make();
  slots.register('story', { serialize: () => ({ chapter: 1 }), restore: data => { if (data?.chapter === 9) throw new Error('bad'); } });
  slots.adopt(save({ ext: { story: { chapter: 9 } } }));
  assert.deepEqual(slots.stamp({}).ext, { story: { chapter: 9 } });
  slots.startRun();
  assert.deepEqual(slots.stamp({}).ext, { story: { chapter: 1 } });
});

test('keepCheck asks only for a game that is nowhere else', () => {
  const live = (playtime, run = { id: 'r' }) => save({ run, playtime });
  const slot = (playtime, id = 'r') => save({ run: { id }, playtime }, 700);
  const check = initial => make(initial).slots.keepCheck();
  assert.equal(check({ live: JSON.stringify(fresh()) }), null);
  assert.equal(check({}), null);
  assert.equal(check({ live: live(100), slot2: slot(40) }), null);
  assert.deepEqual(check({ live: live(101), slot2: slot(40) }), { suggest: 'slot1' });
  assert.deepEqual(check({ live: live(500, { id: 'r', slot: 'slot3' }), slot3: slot(40) }), { suggest: 'slot3' });
  assert.deepEqual(check({ live: live(500, { id: 'r', slot: 'slot1' }), slot1: slot(40, 'other') }), { suggest: 'slot2' });
  assert.deepEqual(check({ live: live(100), slot1: slot(100, 'a'), slot2: slot(100, 'b'), slot3: slot(100, 'c') }), { suggest: null });
  // An old save has no run; its exact copy still counts as kept.
  assert.deepEqual(check({ live: save() }), { suggest: 'slot1' });
  assert.equal(check({ live: save(), slot1: save() }), null);
});

test('loading an earlier save of the same run starts a branch that is not kept by the later one', () => {
  const { store, slots } = make({ slot1: save({ run: { id: 'r', slot: 'slot1' }, playtime: 100 }) });
  const load = id => { assert.equal(slots.makeLive(slots.fork(slots.read(id))), true); slots.adopt(slots.read('live')); };
  load('slot1');
  assert.equal(slots.keepCheck(), null, 'nothing was played since');
  play(slots, 900);
  assert.deepEqual(slots.keepCheck(), { suggest: 'slot1' });
  assert.equal(slots.saveTo('slot2', null), true);
  assert.equal(stored(store, 'slot2').run.slot, 'slot2', 'a copy belongs to the slot it is in');
  assert.equal(slots.keepCheck(), null);
  load('slot1');
  play(slots, 300, 333);
  assert.deepEqual(slots.keepCheck(), { suggest: 'slot1' }, 'slot2 has more play time, but of another branch');
  // Slot 1 moves on along its own branch; a game from an older autosave must not replace it.
  store.map.set('auto1', slots.read('live'));
  play(slots, 600);
  assert.equal(slots.saveTo('slot1', null), true);
  load('auto1');
  play(slots, 2000);
  assert.deepEqual(slots.keepCheck(), { suggest: 'slot3' });
});

test('saveBlock gives the first reason that fits', () => {
  const ok = { locked: false, persistent: true, stars: 0, progress: true };
  assert.equal(saveBlock(ok), null);
  assert.equal(saveBlock({ ...ok, stars: 1 }), 'stars');
  assert.equal(saveBlock({ ...ok, stars: 1, progress: false }), 'empty');
  assert.equal(saveBlock({ ...ok, progress: false, persistent: false }), 'storage');
  assert.equal(saveBlock({ ...ok, persistent: false, locked: true }), 'locked');
});

test('the words for a save', () => {
  const now = Date.parse('2026-01-10T00:00:00Z');
  assert.equal(ago(now - 59e3, now), 'just now');
  assert.equal(ago(now - 60e3, now), '1 min ago');
  assert.equal(ago(now - 3600e3, now), '1 h ago');
  assert.equal(ago(now - 86400e3, now), '1 day ago');
  assert.equal(ago(now - 2 * 86400e3, now), '2 days ago');
  assert.deepEqual([45, 60, 720, 4320].map(played), ['45 s', '1 min', '12 min', '1 h 12 min']);
  const meta = metaOf({ state: { day: 3, money: 1240 }, world: { x: 0, z: 0 },
    heists: { progress: { 'harbor-ghost': { status: 'complete' }, 'eastside-dawn': { rewarded: 1600 } } } });
  assert.equal(summary(meta), 'Day 3 · $1,240 · Downtown Core · 2 of 5 contracts');
  assert.equal(summary(metaOf({})), 'Day 1 · $500 · 0 of 5 contracts');
});

test('metaOf clamps whatever it is given', () => {
  const meta = metaOf({ state: { day: -4, money: NaN, minutes: '9' }, playtime: -1, wanted: { heat: 45 },
    jobs: { economy: { debt: 1e9 } }, heists: { activeId: 'harbor-ghost', progress: { 'harbor-ghost': { stage: 2 } } } });
  assert.deepEqual([meta.day, meta.money, meta.minutes, meta.playtime, meta.debt, meta.stars], [1, 500, 480, 0, 25000, 2]);
  assert.deepEqual(meta.contract, { title: 'Harbor Ghost', steps: 6, step: 3 });
  for (const bad of [null, 5, 'x', { state: 'x', heists: 7, world: [] }]) assert.equal(metaOf(bad).money, 500);
});

test('hasProgress is false for a game just started', () => {
  assert.equal(hasProgress(fresh()), false);
  assert.equal(hasProgress({ version: 1, commerce: { garage: [] }, homes: { loft: false } }), false);
  for (const more of [{ playtime: 30 }, { state: { day: 2 } }, { state: { money: 499 } }, { homes: { garden: true } },
    { commerce: { garage: ['city'] } }, { heists: { progress: { 'harbor-ghost': { attempt: 1 } } } }]) {
    assert.equal(hasProgress({ version: 1, ...more }), true, JSON.stringify(more));
  }
});
