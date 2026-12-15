import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createGameSession } from '../js/game-session.js';
import { GeminiNano } from '../js/gemini.js';

// Regression for the release blocker on ce18f9b: game.js passes `fireWeapon`, but
// createGameSession only destructured `fire`, so KeyF and the left click called the
// no-op default and the player could never shoot.

// A minimal page: every listener is recorded so a test can press real keys.
// sync() also sets attributes and focus, so the stub carries those methods.
function fakeElement(overrides = {}) {
  const listeners = {};
  const attributes = {};
  return {
    listeners,
    attributes,
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener() {},
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute: name => (name in attributes ? attributes[name] : null),
    focus() {},
    blur() {},
    querySelector: () => null,
    closest: () => null,
    contains: () => false,
    hidden: false,
    inert: false,
    ...overrides,
  };
}

function fakePage() {
  const elements = {
    start: fakeElement(), story: fakeElement({ hidden: true }),
    heists: fakeElement({ hidden: true }),
  };
  const document = Object.assign(fakeElement(), {
    activeElement: null,
    hidden: false,
    getElementById: id => elements[id] || null,
    querySelector: () => null,
  });
  const window = fakeElement();
  // game-session wires the help panel's close button at construction time.
  const helpClose = fakeElement();
  // The help panel is closed on load; an open panel would own the keyboard.
  elements.help = fakeElement({ hidden: true, querySelector: selector => (selector === '#help-close' ? helpClose : null) });
  return { document, window, elements };
}

function session(t, fire, overrides = {}) {
  const page = fakePage();
  const canvas = fakeElement();
  const controls = Object.assign(fakeElement(), { isLocked: true, lock() {}, unlock() {} });
  // The module listens on the page's document and window; give it this test's fake
  // page and put the real globals back once the test ends.
  const globals = { document: globalThis.document, window: globalThis.window };
  Object.assign(globalThis, { document: page.document, window: page.window });
  t.after(() => {
    for (const name of ['document', 'window']) {
      if (globals[name] === undefined) delete globalThis[name]; else globalThis[name] = globals[name];
    }
  });
  // A panel is open when its module says so; the blocked-session test flips this.
  const state = { storyActive: false };
  const started = createGameSession({
    controls, canvas, story: { root: page.elements.story, active: () => state.storyActive },
    heists: { root: page.elements.heists, isOpen: () => false },
    start: page.elements.start, help: page.elements.help,
    interact() {}, jump() {}, save() {}, toggleWeapon() {},
    ...fire, ...overrides,
  });
  // Pressing Start: the game begins, the start screen goes away and the mouse is captured.
  page.elements.start.hidden = true;
  started.begin();
  return { page, canvas, controls, state, session: started };
}

const key = (code, repeat = false) => ({ code, key: code, repeat, preventDefault() {}, target: null });
const press = (page, code, repeat) => { for (const fn of page.document.listeners.keydown || []) fn(key(code, repeat)); };

test('KeyF reaches the fireWeapon that game.js passes', t => {
  const fired = [];
  const { page } = session(t, { fireWeapon: () => fired.push('weapon') });
  press(page, 'KeyF');
  assert.deepEqual(fired, ['weapon']);
});

test('a held KeyF fires once per press, not on auto-repeat', t => {
  const fired = [];
  const { page } = session(t, { fireWeapon: () => fired.push(1) });
  press(page, 'KeyF');
  press(page, 'KeyF', true);
  press(page, 'KeyF', true);
  assert.equal(fired.length, 1);
});

test('left click fires while locked and playing', t => {
  const fired = [];
  const { canvas } = session(t, { fireWeapon: () => fired.push('weapon') });
  for (const fn of canvas.listeners.mousedown || []) fn({ button: 0, preventDefault() {} });
  assert.deepEqual(fired, ['weapon']);
});

test('a blocked session ignores KeyF and clicks', t => {
  const fired = [];
  const { page, canvas, state } = session(t, { fireWeapon: () => fired.push(1) });
  // Dialogue open: the session is blocked and the canvas is no longer the input owner.
  state.storyActive = true;
  page.elements.story.hidden = false;
  for (const fn of canvas.listeners.mousedown || []) fn({ button: 0, preventDefault() {} });
  press(page, 'KeyF');
  assert.deepEqual(fired, []);
});

test('game.js wires fireWeapon into createGameSession', async () => {
  const source = await readFile(new URL('../js/game.js', import.meta.url), 'utf8');
  const call = source.slice(source.indexOf('createGameSession({'));
  const block = call.slice(0, call.indexOf('});'));
  assert.match(block, /fireWeapon/);
  assert.doesNotMatch(block, /\bfire\s*[,:]/);
});

// Regression: story.js called nano.prompt(), which GeminiNano never had. With a
// ready model that threw a TypeError and the dialogue's variation never showed.

function readyNano(text) {
  const nano = new GeminiNano();
  nano.mode = 'ready';
  nano.session = { prompt: async () => text };
  return nano;
}

test('GeminiNano exposes generateText and it resolves ok with the line', async () => {
  const nano = readyNano('A colder line from Mara.');
  assert.equal(typeof nano.generateText, 'function');
  assert.deepEqual(await nano.generateText('Rewrite this.'), { ok: true, text: 'A colder line from Mara.' });
});

test('generateText reports failure instead of rejecting', async () => {
  const nano = readyNano('');
  nano.session = { prompt: async () => { throw new Error('boom'); } };
  const result = await nano.generateText('Rewrite this.');
  assert.equal(result.ok, false);
  assert.ok(result.error);
});

test('generateText answers { ok: false } when no model is ready', async () => {
  const nano = new GeminiNano();
  assert.deepEqual(await nano.generateText('Rewrite this.'), { ok: false, reason: 'scripted' });
});

test('a ready model that answers with an object still yields its text', async () => {
  const nano = readyNano('');
  nano.session = { prompt: async () => ({ text: 'Object shaped answer.' }) };
  assert.deepEqual(await nano.generateText('Rewrite this.'), { ok: true, text: 'Object shaped answer.' });
});

test('story.js asks the model through generateText, never prompt()', async () => {
  const source = await readFile(new URL('../js/story.js', import.meta.url), 'utf8');
  assert.match(source, /nano\.generateText\(/);
  assert.doesNotMatch(source, /nano\.prompt\(/);
});
