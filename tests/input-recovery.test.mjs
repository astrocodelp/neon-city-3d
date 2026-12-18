import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameSession } from '../js/game-session.js';

function element(overrides = {}) {
  const listeners = {};
  return {
    listeners,
    hidden: false,
    inert: false,
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener() {},
    setAttribute() {},
    getAttribute() { return null; },
    focus() {},
    querySelector() { return null; },
    closest() { return null; },
    contains() { return false; },
    ...overrides,
  };
}

function harness(t, { locked = true } = {}) {
  const startBtn = element();
  const start = element({ querySelector: selector => (selector === '#startBtn' ? startBtn : null) });
  const helpClose = element();
  const help = element({ hidden: true, querySelector: selector => (selector === '#help-close' ? helpClose : null) });
  const document = element({
    hidden: false,
    activeElement: null,
    getElementById: () => null,
    querySelector: () => null,
  });
  const window = element();
  const previous = { document: globalThis.document, window: globalThis.window };
  Object.assign(globalThis, { document, window });
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  });
  const controls = element({
    isLocked: locked,
    lockCalls: 0,
    unlockCalls: 0,
    lock() { this.lockCalls++; },
    unlock() { this.unlockCalls++; this.isLocked = false; },
  });
  const canvas = element();
  const session = createGameSession({
    controls, canvas, start, help,
    story: { root: element({ hidden: true }), active: () => false },
    heists: { root: element({ hidden: true }), isOpen: () => false },
    interact() {}, jump() {}, save() {},
  });
  start.hidden = true;
  session.begin();
  return { session, controls, canvas, document, start, startBtn };
}

test('the click that re-captures an escaped mouse is not swallowed by the fire guard', t => {
  const { session, controls, canvas } = harness(t, { locked: false });
  session.resume(); // sets fireGuard and attempts capture
  assert.equal(controls.lockCalls, 1);
  assert.equal(session.fireGuard, true, 'resume guard is armed');
  for (const fn of canvas.listeners.click || []) fn();
  assert.equal(controls.lockCalls, 2, 'the first canvas click retries pointer lock');
  assert.equal(session.fireGuard, false, 'capture click is not treated as a shot');
});

test('a normal locked click does not re-request pointer lock', t => {
  const { controls, canvas } = harness(t, { locked: true });
  for (const fn of canvas.listeners.click || []) fn();
  assert.equal(controls.lockCalls, 0);
});

test('hiding the tab releases a stale pointer lock before showing the resume screen', t => {
  const { controls, document, start } = harness(t, { locked: true });
  document.hidden = true;
  for (const fn of document.listeners.visibilitychange || []) fn();
  assert.equal(controls.unlockCalls, 1);
  assert.equal(start.hidden, false);
});