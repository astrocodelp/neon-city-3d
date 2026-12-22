import test from 'node:test';
import assert from 'node:assert/strict';
import { attachJoystick, joystickVector, stickKeys, JOYSTICK_DEADZONE } from '../js/joystick.js';

test('joystick vector has a dead zone and clamps to a unit circle', () => {
  assert.deepEqual(joystickVector(0, 0, 50), { x: 0, y: 0, magnitude: 0 });
  assert.equal(joystickVector(50 * JOYSTICK_DEADZONE * 0.5, 0, 50).magnitude, 0);
  const right = joystickVector(50, 0, 50);
  assert.ok(right.x > 0.99 && Math.abs(right.y) < 1e-9);
  assert.ok(Math.abs(right.magnitude - 1) < 1e-9);
  const diagonal = joystickVector(100, 100, 50);
  assert.ok(diagonal.x > 0.7 && diagonal.y > 0.7);
  assert.ok(Math.hypot(diagonal.x, diagonal.y) <= 1);
});

test('joystick directions map to movement and look keys', () => {
  assert.deepEqual(stickKeys('move', { x: 0, y: -1 }), ['KeyW', 'ShiftLeft']);
  assert.deepEqual(stickKeys('move', { x: 0, y: 1 }), ['KeyS', 'ShiftLeft']);
  assert.deepEqual(stickKeys('move', { x: -1, y: 0 }), ['KeyA', 'ShiftLeft']);
  assert.deepEqual(stickKeys('move', { x: 1, y: 0 }), ['KeyD', 'ShiftLeft']);
  assert.deepEqual(stickKeys('move', { x: 1, y: -1 }), ['KeyW', 'KeyD', 'ShiftLeft']);
  assert.deepEqual(stickKeys('look', { x: -1, y: 0 }), ['ArrowLeft']);
  assert.deepEqual(stickKeys('look', { x: 1, y: 0 }), ['ArrowRight']);
  assert.deepEqual(stickKeys('look', { x: 0, y: -1 }), ['ArrowUp']);
  assert.deepEqual(stickKeys('look', { x: 0, y: 1 }), ['ArrowDown']);
});

test('a thumb that wobbles while pushing forward does not strafe at full lock', () => {
  assert.deepEqual(stickKeys('move', { x: 0.07, y: -0.6 }), ['KeyW']);
  assert.deepEqual(stickKeys('move', { x: -0.2, y: -0.7 }), ['KeyW']);
  assert.deepEqual(stickKeys('move', { x: 0.6, y: -0.6 }), ['KeyW', 'KeyD']);
});

test('sprint starts at 0.85 and holds until the stick drops below 0.78', () => {
  assert.deepEqual(stickKeys('move', { x: 0, y: -0.84 }), ['KeyW']);
  assert.deepEqual(stickKeys('move', { x: 0, y: -0.85 }), ['KeyW', 'ShiftLeft']);
  assert.deepEqual(stickKeys('move', { x: 0, y: -0.8 }, true), ['KeyW', 'ShiftLeft']);
  assert.deepEqual(stickKeys('move', { x: 0, y: -0.77 }, true), ['KeyW']);
  assert.deepEqual(stickKeys('look', { x: 1, y: 0 }), ['ArrowRight'], 'looking never sprints');
});

test('the stick writes its analogue position to the axis and zeroes it on release', () => {
  const listeners = {};
  const knob = { style: {} };
  const element = {
    addEventListener: (type, fn) => { listeners[type] = fn; }, setPointerCapture() {},
    querySelector: sel => (sel === '.joystick-knob' ? knob : null), classList: { add() {}, remove() {} },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
  };
  const held = new Set(), axis = { x: 0, y: 0 };
  attachJoystick(element, 'move', held, axis);
  const at = (type, x, y) => listeners[type]({ pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y, preventDefault() {} });
  at('pointerdown', 62, 25);
  assert.ok(axis.x > 0 && axis.x < 0.5 && axis.y < -0.5, 'keeps the angle that keys cannot');
  at('pointerup', 62, 25);
  assert.deepEqual(axis, { x: 0, y: 0 });
  assert.equal(held.size, 0);
});

function fakeStick(left = 12, top = 700) {
  const listeners = {};
  const element = {
    addEventListener: (type, fn) => { listeners[type] = fn; }, setPointerCapture() {}, style: {},
    querySelector: () => null, classList: { add() {}, remove() {} },
    getBoundingClientRect() {
      const [x = 0, y = 0] = (element.style.translate || '0 0').split(' ').map(parseFloat);
      return { left: left + x, top: top + y, width: 100, height: 100, bottom: top + y + 100, right: left + x + 100 };
    },
  };
  return { element, listeners };
}
const finger = (x, y) => ({ pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y, preventDefault() {} });

test('a floating stick moves its centre under the thumb, stays on screen and goes home', () => {
  globalThis.innerWidth = 390;
  const { element } = fakeStick();
  const held = new Set();
  const stick = attachJoystick(element, 'move', held);
  stick.begin(finger(120, 660), finger(120, 620));
  assert.equal(element.style.translate, '58px -90px');
  assert.ok(held.has('KeyW'));
  stick();
  assert.equal(element.style.translate, '');
  assert.equal(held.size, 0);
  stick.begin(finger(-40, 660));
  assert.equal(element.style.translate, '-4px -90px', '8 px from the edge');
  delete globalThis.innerWidth;
});

test('a route can send the sideways push to another axis, and release zeroes both', () => {
  const { element, listeners } = fakeStick(0, 0);
  const held = new Set(), axis = { x: 0, y: 0 }, look = { x: 0, y: 0 };
  let one = true;
  const stick = attachJoystick(element, 'move', held, axis,
    { route: v => (one ? { move: { x: 0, y: v.y }, look: { x: v.x } } : { move: v, look: null }), lookAxis: look });
  listeners.pointerdown(finger(100, 50));
  assert.deepEqual([axis.x, look.x, [...held]], [0, 1, []]);
  one = false;
  stick.refresh();
  assert.deepEqual([axis.x, look.x, held.has('KeyD')], [1, 0, true]);
  stick();
  assert.deepEqual([axis.x, look.x, held.size], [0, 0, 0]);
});
