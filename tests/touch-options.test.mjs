import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, TOUCH_KEY, bodyClasses, createTouchOptions, readTouchOptions, stickRoute, touchWords, writeTouchOptions } from '../js/touch-options.js';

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

test('lines name the stick and the buttons that are on the screen', () => {
  const seat = 'Driver seat. Left stick drives · right stick steers · Jump / Brake brakes · Use / Car to exit.';
  const walk = 'Left stick moves, push fully to run · right stick looks · follow the gold route';
  assert.equal(touchWords(seat, DEFAULTS), seat);
  assert.equal(touchWords(seat, { ...DEFAULTS, drive: 'pedals' }), 'Driver seat. The stick steers · Gas drives · Brake brakes · Use / Car to exit.');
  assert.equal(touchWords('Follow the gold chevrons · tap Jump / Brake', { ...DEFAULTS, drive: 'pedals' }), 'Follow the gold chevrons · hold Brake');
  assert.equal(touchWords(walk, { ...DEFAULTS, hand: 'left' }), 'Right stick moves, push fully to run · left stick looks · follow the gold route');
  assert.equal(touchWords(walk, { ...DEFAULTS, walk: 'one' }), 'The stick walks and turns, push fully to run · drag the view to look · follow the gold route');
  assert.equal(touchWords(null, DEFAULTS), null);
});

test('aim help and vibration start on, and the box explains aim help', () => {
  assert.deepEqual([DEFAULTS.aimHelp, DEFAULTS.buzz, DEFAULTS.slideTold], [true, true, false]);
  const note = {}, inputs = { '#touch-aim': { addEventListener(type, fn) { this.fn = fn; } }, '#touch-buzz': { addEventListener() {} } };
  const options = createTouchOptions({ root: { querySelector: id => (id === '#touch-note' ? note : inputs[id]) }, storage: store(),
    body: { classList: { toggle() {} } }, touch: true });
  assert.equal(inputs['#touch-aim'].checked, true);
  inputs['#touch-aim'].checked = false; inputs['#touch-aim'].fn();
  assert.equal(options.value.aimHelp, false);
  options.set('aimHelp', true);
  assert.equal(note.textContent, 'Pulls shots to anyone fighting you and away from bystanders.');
});
