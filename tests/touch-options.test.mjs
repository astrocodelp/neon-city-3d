import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, TOUCH_KEY, bodyClasses, readTouchOptions, stickRoute, writeTouchOptions } from '../js/touch-options.js';

const store = value => {
  const data = new Map(value === undefined ? [] : [[TOUCH_KEY, value]]);
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), data };
};

test('nothing stored, junk or a blocked storage gives the defaults', () => {
  for (const storage of [store(), store('not json'), store('42'), null, { getItem() { throw new Error('blocked'); } }]) {
    assert.deepEqual(readTouchOptions(storage), { ...DEFAULTS });
  }
});

test('each bad value falls back on its own and look is kept in range', () => {
  const read = readTouchOptions(store(JSON.stringify({ hand: 'left', walk: 'three', buzz: 'no', look: 9, extra: 1 })));
  assert.deepEqual(read, { ...DEFAULTS, hand: 'left', look: 2 });
});

test('writing never throws', () => {
  const storage = store();
  assert.equal(writeTouchOptions(storage, { ...DEFAULTS, large: true }), true);
  assert.equal(readTouchOptions(storage).large, true);
  assert.equal(writeTouchOptions({ setItem() { throw new Error('full'); } }, DEFAULTS), false);
});

test('the choices only dress a touch screen', () => {
  const options = { ...DEFAULTS, hand: 'left', drive: 'pedals' };
  assert.deepEqual(bodyClasses(options, true), { 'hand-left': true, 'one-thumb': false, pedals: true, 'text-large': false });
  assert.ok(Object.values(bodyClasses(options, false)).every(on => !on));
});

test('one thumb walks and turns; with pedals the stick only steers', () => {
  const v = { x: 0.5, y: -1 };
  assert.deepEqual(stickRoute(v, DEFAULTS, false), { move: v, look: null });
  assert.deepEqual(stickRoute(v, { ...DEFAULTS, walk: 'one' }, false), { move: { x: 0, y: -1 }, look: { x: 0.5 } });
  assert.deepEqual(stickRoute(v, { ...DEFAULTS, walk: 'one' }, true), { move: v, look: null });
  assert.deepEqual(stickRoute(v, { ...DEFAULTS, drive: 'pedals' }, true), { move: { x: 0.5, y: 0 }, look: null });
});
