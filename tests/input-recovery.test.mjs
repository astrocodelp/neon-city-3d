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
    querySelectorAll() { return []; },
    closest() { return null; },
    contains() { return false; },
    ...overrides,
  };
}

function harness(t, { locked = true, ...options } = {}) {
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
    interact() {}, jump() {}, save() {}, ...options,
  });
  start.hidden = true;
  session.begin();
  return { session, controls, canvas, document, window, start, startBtn };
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

// ---- pause, capture cool-down and ending screens ------------------------------------------------
const emit = (target, type, event = {}) => { for (const fn of target.listeners[type] || []) fn(event); };
const tick = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms));
const key = (document, code, extra = {}) => {
  const event = { code, key: code.replace(/^Key/, '').toLowerCase(), target: element(), repeat: false, prevented: false, preventDefault() { this.prevented = true; }, ...extra };
  if (code === 'Escape') event.key = 'Escape';
  emit(document, 'keydown', event);
  return event;
};

test('leaving the pointer lock shows a pause screen that stays blocked', async t => {
  const { session, controls, start } = harness(t);
  controls.isLocked = false;
  emit(controls, 'unlock');
  await tick();
  assert.equal(start.hidden, false);
  assert.equal(session.blocked, true);
});

test('a late lock error never unblocks the pause screen or an open panel', t => {
  const { session, controls, start } = harness(t, { locked: false });
  emit(controls, 'error');
  assert.equal(start.hidden, false);
  assert.equal(session.blocked, true);
  session.resume(false);
  session.openHelp();
  emit(controls, 'error');
  assert.equal(session.blocked, true);
});

test('Esc with no panel pauses without a mouse, and Esc again resumes', t => {
  const { session, document, start } = harness(t, { locked: false });
  key(document, 'Escape');
  assert.equal(start.hidden, false);
  assert.equal(session.blocked, true);
  key(document, 'Escape');
  assert.equal(start.hidden, true);
  assert.equal(session.blocked, false);
});

test('session.pause() releases the mouse and stays blocked through the unlock event', async t => {
  const { session, controls, start } = harness(t, { locked: true });
  controls.unlock = () => { controls.isLocked = false; emit(controls, 'unlock'); };
  assert.equal(session.pause(), true);
  await tick();
  assert.equal(controls.isLocked, false);
  assert.equal(start.hidden, false);
  assert.equal(session.blocked, true);
  session.resume(false);
  session.openHelp();
  assert.equal(session.pause(), false, 'a panel owns the screen');
});

test('a refused capture right after Esc keeps the game running and retries once', async t => {
  let time = 1000;
  const { session, controls, start } = harness(t, { now: () => time });
  controls.isLocked = false;
  emit(controls, 'unlock');
  await tick();
  time += 200;
  session.resume();
  time += 1295;                       // the refusal arrives 5 ms before the cool-down ends
  emit(controls, 'error');
  assert.equal(start.hidden, true, 'no pause screen');
  assert.equal(session.blocked, false);
  await tick(20);
  assert.equal(controls.lockCalls, 2, 'one retry');
  time += 100;
  emit(controls, 'error');
  await tick(20);
  assert.equal(controls.lockCalls, 2);
  assert.equal(start.hidden, true);
  session.resume();
  assert.equal(controls.lockCalls, 3, 'the choice did not stick as keyboard only');
});

test('a refusal outside the cool-down falls back to keyboard only', t => {
  const { session, controls, start } = harness(t, { locked: false, now: () => 100000 });
  session.resume();
  emit(controls, 'error');
  assert.equal(start.hidden, false);
  session.resume();
  assert.equal(controls.lockCalls, 1);
});

test('an ending screen swallows game keys and hands Escape to onHardEscape', t => {
  let left = 0;
  const { session, controls, document, window, start } = harness(t, { locked: false, onHardEscape: () => left++ });
  session.block();
  assert.equal(key(document, 'Tab').prevented, false);
  assert.equal(key(document, 'Enter').prevented, false);
  key(document, 'KeyP');
  assert.equal(left, 0);
  assert.equal(key(document, 'Escape').prevented, true);
  key(document, 'Escape', { repeat: true });
  assert.equal(left, 1);
  emit(window, 'blur');
  document.hidden = true;
  emit(document, 'visibilitychange');
  assert.equal(start.hidden, true, 'the pause screen does not cover the ending');
  assert.equal(session.blocked, true);
  assert.equal(controls.lockCalls, 0);
});

test('clearing held keys also centres the stick axes', t => {
  const { session } = harness(t);
  session.axes.move.x = 0.5; session.axes.look.y = -1; session.held.add('KeyW');
  session.pause();
  assert.deepEqual(session.axes, { move: { x: 0, y: 0 }, look: { x: 0, y: 0 } });
  assert.equal(session.held.size, 0);
});

test('help opened from the pause screen closes back to it without asking for the mouse', t => {
  const { session, controls, start } = harness(t, { locked: false });
  session.pause();
  session.openHelp();
  session.close();
  assert.equal(start.hidden, false);
  assert.equal(session.blocked, true);
  assert.equal(controls.lockCalls, 0);
});

// ---- the phone's own Back, and leaving it for another screen --------------------------------------
function phoneHarness(t, options = {}) {
  const phone = element({ hidden: true });
  const events = [];
  const made = harness(t, { phone, onPhoneClose: () => events.push('closed'), ...options });
  made.session.openPhone();
  return { ...made, phone, events };
}

test('Esc and back() step back inside the phone before they close it', t => {
  let pages = 2;
  const { session, document, phone, events } = phoneHarness(t, { onPhoneBack: () => pages-- > 0 });
  key(document, 'Escape', { key: 'Escape' });
  session.back();
  assert.equal(phone.hidden, false);
  key(document, 'Escape', { key: 'Escape' });
  assert.equal(phone.hidden, true);
  assert.deepEqual(events, ['closed']);
});

test('close() leaves the phone at once, whatever page is open', t => {
  const { session, phone } = phoneHarness(t, { onPhoneBack: () => true });
  session.close();
  assert.equal(phone.hidden, true);
});

test('swap() opens the next screen without asking for the mouse', t => {
  const { session, controls, phone, start, events } = phoneHarness(t);
  session.swap(session.pause);
  assert.equal(phone.hidden, true);
  assert.equal(start.hidden, false);
  assert.equal(controls.lockCalls, 0);
  assert.deepEqual(events, ['closed']);
  session.swap(() => events.push('ran'));
  assert.deepEqual(events, ['closed'], 'swap does nothing when the phone is not open');
});

test('Esc and Enter are left to the input method while it composes a word', t => {
  const { document, phone } = phoneHarness(t);
  const event = key(document, 'Escape', { key: 'Escape', isComposing: true });
  assert.equal(phone.hidden, false);
  assert.equal(event.prevented, false);
});

function savesHarness(t, options = {}) {
  const saves = element({ hidden: true });
  const made = harness(t, { saves, ...options });
  return { ...made, saves };
}

test('the save panel opens over the start screen and Esc returns there without starting', t => {
  const { session, controls, document, start, saves } = savesHarness(t);
  start.hidden = false;
  assert.equal(session.openSaves(), true);
  assert.equal(session.panel, 'saves');
  assert.equal(start.inert, true);
  key(document, 'Escape', { key: 'Escape' });
  assert.equal(saves.hidden, true);
  assert.equal(start.hidden, false);
  assert.equal(start.inert, false);
  assert.equal(controls.lockCalls, 0);
});

test('Esc takes the save panel question back before it closes the panel', t => {
  let question = true;
  const { session, document, saves } = savesHarness(t, { savesBack: () => { const had = question; question = false; return had; } });
  session.openSaves();
  key(document, 'Escape', { key: 'Escape' });
  assert.equal(saves.hidden, false);
  session.close(); // the controller's B
  assert.equal(saves.hidden, true);
});

test('a session without a save panel refuses to open one', t => {
  const { session } = harness(t);
  assert.equal(session.openSaves(), false);
});
