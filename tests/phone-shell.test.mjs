import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBannerQueue } from '../js/phone/banner.js';
import { createShell } from '../js/phone/shell.js';
import { ICONS, FACES } from '../js/phone/art.js';
import { createPhonePrefs, unlocked, WALLPAPERS } from '../js/phone/settings-page.js';

const note = (title, app = 'messages', text = 'Hello') => ({ app, title, text });

test('one banner at a time, with a gap between them', () => {
  const q = createBannerQueue();
  q.push(note('A'), 0);
  q.push(note('B'), 0);
  assert.equal(q.tick(0, true).title, 'A');
  assert.equal(q.tick(5.9, true).title, 'A');
  assert.equal(q.tick(6, true), null);
  assert.equal(q.tick(7.9, true), null);
  assert.equal(q.tick(8, true).title, 'B');
});

test('a banner waits while the player is busy, and its time stands still', () => {
  const q = createBannerQueue();
  q.push(note('A'), 0);
  assert.equal(q.tick(0, false), null);
  assert.equal(q.tick(1, true).title, 'A');
  assert.equal(q.tick(3, false), null);
  assert.equal(q.tick(15, false), null);
  assert.equal(q.tick(16, true).title, 'A');
});

test('after 20 s of waiting a notice is only a badge', () => {
  const q = createBannerQueue();
  q.push(note('A'), 0);
  q.tick(0, false);
  assert.equal(q.tick(21, true), null);
  assert.equal(q.size, 0);
});

test('the fourth waiting notice is only a badge, and the same sender replaces its text', () => {
  const q = createBannerQueue();
  for (const who of ['A', 'B', 'C']) assert.equal(q.push(note(who), 0), true);
  assert.equal(q.push(note('D'), 0), false);
  assert.equal(q.push(note('B', 'messages', 'New words'), 0), true);
  assert.equal(q.size, 3);
  q.tick(0, true);
  q.tick(6, true);
  assert.equal(q.tick(8, true).text, 'New words');
});

// Enough of a DOM for the shell's page order and back stack.
function fakeDocument() {
  const doc = { activeElement: null, addEventListener() {}, removeEventListener() {}, body: { classList: { contains: () => false } }, querySelector: () => null };
  function element(tag = 'div') {
    const node = {
      tag, id: '', dataset: {}, children: [], hidden: false, ownerDocument: doc, textContent: '', className: '',
      style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} },
      setAttribute(k, v) { node.attributes[k] = v; }, removeAttribute(k) { delete node.attributes[k]; }, toggleAttribute() {}, attributes: {},
      append(...kids) { node.children.push(...kids); }, prepend() {}, replaceChildren(...kids) { node.children = kids; },
      insertBefore(child, before) {
        const i = node.children.indexOf(child);
        if (i >= 0) node.children.splice(i, 1);
        const at = node.children.indexOf(before);
        node.children.splice(at < 0 ? node.children.length : at, 0, child);
      },
      querySelector: () => null, querySelectorAll: () => [], closest: () => null, getClientRects: () => [1],
      contains: () => true, matches: query => query.split(', ').includes(node.tag),
      focus() { doc.activeElement = node; }, blur() { doc.activeElement = null; }, scrollIntoView() {},
    };
    return node;
  }
  doc.createElement = element;
  doc.createElementNS = (ns, tag) => element(tag);
  const byId = new Map();
  const named = id => { if (!byId.has(id)) byId.set(id, Object.assign(element(), { id })); return byId.get(id); };
  doc.getElementById = named;
  const root = element('section');
  const nav = element('nav'), wall = element();
  root.querySelector = query => query === '.phone-apps' ? nav : query === '.phone-wall' ? wall
    : query === '.phone-where' ? null : query.startsWith('#') ? named(query.slice(1)) : null;
  // The map card holds a label the shell decorates.
  named('phone-where').querySelector = () => element('span');
  return { doc, root, nav, named };
}

test('apps sit in their order, and one that has not landed is not there', () => {
  globalThis.document = fakeDocument().doc;
  const { root, nav } = fakeDocument();
  const shell = createShell(root, { reduced: () => true });
  shell.addPage({ id: 'settings', label: 'Settings', order: 12 });
  shell.addPage({ id: 'gps', label: 'Map', order: 1 });
  shell.addPage({ id: 'contacts', label: 'Contacts', order: 6 });
  assert.deepEqual(nav.children.map(b => b.dataset.app), ['gps', 'contacts', 'settings']);
  assert.equal(shell.openAt('messages'), false);
});

test('Back goes field, then page, then home, then lets the phone close', () => {
  const { doc, root } = fakeDocument();
  globalThis.document = doc;
  const shell = createShell(root, { reduced: () => true });
  let deeper = 1, left = 0;
  shell.addPage({ id: 'messages', label: 'Messages', back: () => deeper-- > 0, leave: () => left++ });
  shell.open();
  shell.openAt('messages');
  const field = doc.createElement('input');
  field.focus();
  assert.equal(shell.back(), true);
  assert.notEqual(doc.activeElement, field);
  assert.equal(shell.page, 'messages');
  assert.equal(shell.back(), true); // the page's own step
  assert.equal(shell.page, 'messages');
  assert.equal(shell.back(), true);
  assert.equal(shell.page, 'home');
  assert.equal(left, 1);
  assert.equal(shell.back(), false);
});

test('phone settings restore from anything, and lock nothing before there are followers', () => {
  const prefs = createPhonePrefs();
  for (const bad of [null, undefined, 7, 'x', { wall: 'nope', banners: 'no' }]) {
    prefs.restore(bad);
    assert.deepEqual(prefs.serialize(), { v: 1, wall: 'keyart', banners: true });
  }
  prefs.restore({ v: 1, wall: 'ad-noodles', banners: false });
  assert.deepEqual(prefs.serialize(), { v: 1, wall: 'ad-noodles', banners: false });
  assert.ok(WALLPAPERS.every(w => unlocked(w, undefined)));
  assert.equal(unlocked(WALLPAPERS[2], 99), false);
  assert.equal(unlocked(WALLPAPERS[2], 100), true);
});

test('every app has an icon, and every contact a face', () => {
  for (const id of ['gps', 'messages', 'feed', 'journal', 'secrets', 'contacts', 'properties', 'profile', 'progress', 'camera', 'settings']) assert.ok(ICONS[id], id);
  for (const id of ['mara', 'dex', 'victor', 'luna', 'patch', 'rook', 'you']) assert.ok(FACES[id], id);
});

test('phone text has at least 4.5:1 contrast', () => {
  const css = readFileSync(new URL('../phone.css', import.meta.url), 'utf8');
  const token = name => css.match(new RegExp('--' + name + ':(#[0-9a-f]{6})'))[1];
  const light = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  for (const [text, back] of [['ink', 'bg'], ['ink', 'panel'], ['ink', 'raise'], ['soft', 'bg'], ['soft', 'panel'], ['soft', 'raise'],
    ['dim', 'bg'], ['dim', 'panel'], ['green', 'bg'], ['blue', 'bg'], ['yellow', 'panel'], ['violet', 'panel']]) {
    assert.ok(ratio(token(text), token(back)) >= 4.5, `${text} on ${back}: ${ratio(token(text), token(back)).toFixed(2)}`);
  }
});
