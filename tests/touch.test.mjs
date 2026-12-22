import test from 'node:test';
import assert from 'node:assert/strict';
import { attachDragLook, attachTaps, dragLook, keepAwake } from '../js/touch.js';
import { applyAxisLook } from '../js/input.js';
import { deliverPhoto, SCREENSHOT_NOTE } from '../js/photo-mode.js';

function target() {
  const listeners = {};
  return {
    listeners,
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter(f => f !== fn); },
    emit(type, event) { for (const fn of [...(listeners[type] || [])]) fn(event); },
  };
}

function button({ down = false, skip = false } = {}) {
  const b = {
    clicks: 0, disabled: false, dataset: down ? { tap: 'down' } : {},
    click() { this.clicks++; }, matches: () => skip,
    closest: () => b, getBoundingClientRect: () => ({ left: 0, top: 0, right: 60, bottom: 48 }),
  };
  return b;
}

const touch = (el, x = 10, y = 10, id = 2, cancelable = true) => ({
  cancelable, prevented: false, preventDefault() { this.prevented = true; },
  changedTouches: [{ target: el, identifier: id, clientX: x, clientY: y }],
});

test('a second finger clicks a button once; a scroll or a drag off it does not', () => {
  const root = target(), b = button();
  attachTaps([root, null]);
  root.emit('touchstart', touch(b));
  assert.equal(b.clicks, 0, 'waits for the finger to lift');
  const end = touch(b);
  root.emit('touchend', end);
  assert.equal(b.clicks, 1);
  assert.equal(end.prevented, true, 'the browser makes no second click');
  for (const lift of [touch(b, 40, 10), touch(b, 10, 90), touch(b, 10, 10, 2, false)]) {
    root.emit('touchstart', touch(b));
    root.emit('touchend', lift);
  }
  assert.equal(b.clicks, 1);
});

test('Fire acts on contact, and hold-to-use buttons are left to their own handlers', () => {
  const root = target(), fire = button({ down: true }), jump = button({ skip: true });
  attachTaps([root]);
  root.emit('touchstart', touch(fire));
  assert.equal(fire.clicks, 1);
  root.emit('touchend', touch(fire));
  assert.equal(fire.clicks, 1);
  root.emit('touchstart', touch(jump));
  root.emit('touchend', touch(jump));
  assert.equal(jump.clicks, 0);
});

test('dragging the right half turns a quarter degree per pixel', () => {
  const euler = { x: 0, y: 0 };
  dragLook(euler, 40, 8);
  assert.ok(Math.abs(euler.y + 10 * Math.PI / 180) < 1e-9);
  assert.ok(Math.abs(euler.x + 2 * Math.PI / 180) < 1e-9);
  const canvas = target(), camera = { rotation: { x: 0, y: 0 } };
  let ok = true;
  attachDragLook(canvas, camera, () => ok, () => 400);
  const at = (type, x, id = 1) => canvas.emit(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: 0 });
  at('pointerdown', 100); at('pointermove', 180);
  assert.equal(camera.rotation.y, 0, 'the left half is for the move stick');
  at('pointerdown', 300); at('pointermove', 340);
  assert.ok(camera.rotation.y < 0);
  const turned = camera.rotation.y;
  ok = false; at('pointermove', 380);
  assert.equal(camera.rotation.y, turned, 'nothing turns behind a panel or in a car');
});

test('stick look is analogue and does nothing at rest', () => {
  const euler = { x: 0, y: 0 };
  assert.equal(applyAxisLook(euler, { x: 0, y: 0 }, 0.1), false);
  applyAxisLook(euler, { x: 0.5, y: 0 }, 0.1);
  const half = -euler.y;
  euler.y = 0;
  applyAxisLook(euler, { x: 1, y: 0 }, 0.1);
  assert.ok(half > 0 && -euler.y > 2 * half, 'a small push gives fine aim');
});

test('the screen is kept awake only while wanted and visible', async () => {
  let asked = 0, released = 0, want = true;
  const doc = Object.assign(target(), { hidden: false });
  const nav = { wakeLock: { request: async () => { asked++; return { release: async () => { released++; } }; } } };
  const sync = keepAwake(() => want, { nav, doc });
  await sync(); await sync();
  assert.equal(asked, 1);
  want = false; await sync();
  assert.equal(released, 1);
  await keepAwake(() => true, { nav: {}, doc })(); // no support: nothing happens
});

function photoWindow(extra = {}) {
  const links = [];
  const win = Object.assign(target(), {
    links,
    matchMedia: () => ({ matches: true }),
    navigator: {},
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    File: class { constructor(parts, name) { this.name = name; } },
    FileReader: class { readAsDataURL() { this.result = 'data:image/png;base64,QUJD'; queueMicrotask(() => this.onload()); } },
    document: { createElement: () => { const a = { click: () => links.push(a.download) }; return a; } },
  }, extra);
  return win;
}

test('an app shell that saves photos gets base64 and its answer is reported', async () => {
  for (const ok of [true, false]) {
    const sent = [];
    const win = photoWindow({ NEON_SHELL: { version: 1, photo: true } });
    win.ReactNativeWebView = { postMessage: message => {
      sent.push(JSON.parse(message));
      win.emit('neon-shell-photo', { detail: { ok } });
    } };
    assert.equal(await deliverPhoto({}, 'a.png', win), ok ? 'PNG captured.' : SCREENSHOT_NOTE);
    assert.deepEqual(sent, [{ type: 'photo', name: 'a.png', data: 'QUJD' }]);
  }
});

test('phones share, app web views ask for a screenshot, browsers download', async () => {
  const shared = [];
  const phone = photoWindow({ navigator: { canShare: () => true, share: async data => shared.push(data) } });
  assert.equal(await deliverPhoto({}, 'a.png', phone), 'PNG captured.');
  assert.equal(shared[0].files.length, 1);
  assert.equal(phone.links.length, 0);
  const old = photoWindow({ ReactNativeWebView: { postMessage() { throw new Error('old shell must not be sent a photo'); } } });
  assert.equal(await deliverPhoto({}, 'a.png', old), SCREENSHOT_NOTE);
  const browser = photoWindow();
  assert.equal(await deliverPhoto({}, 'a.png', browser), 'PNG captured.');
  assert.deepEqual(browser.links, ['a.png']);
});
