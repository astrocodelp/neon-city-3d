// The contract journal against a minimal fake DOM: results screen, two-step abandon, checkpoint, touch copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHeistUI } from '../js/heist-ui.js';
import { HEISTS, createHeistSystem } from '../js/heists.js';
import { createWanted } from '../js/wanted-system.js';

class Node {
  constructor(tag, text) {
    this.tagName = tag; this.children = []; this.dataset = {}; this.attrs = {}; this.listeners = {};
    this._text = text || ''; this.className = ''; this.hidden = false;
  }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  replaceChildren(...c) { this.children = []; this._text = ''; c.forEach(x => this.appendChild(x)); }
  after(n) { const list = this.parent.children; list.splice(list.indexOf(this) + 1, 0, n); n.parent = this.parent; }
  get lastChild() { return this.children.at(-1); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(k, f) { this.listeners[k] = f; }
  click() { if (!this.disabled) this.listeners.click?.(); }
  focus() {} pause() {} scrollIntoView() {} getClientRects() { return [1]; } closest() { return null; }
  all() { return this.children.flatMap(c => [c, ...c.all()]); }
  querySelectorAll(sel) {
    return this.all().filter(n => {
      if (sel.startsWith('button')) return n.tagName === 'button' && !(sel.includes(':not([disabled])') && n.disabled);
      const index = /\[data-choice-index="(\d+)"\]/.exec(sel);
      if (index) return String(n.dataset.choiceIndex) === index[1] && !n.disabled;
      if (sel === '[data-autofocus]') return 'autofocus' in n.dataset;
      if (sel.startsWith('.')) return n.className.split(' ').includes(sel.slice(1));
      return n.tagName === sel;
    });
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
globalThis.document = { createElement: t => new Node(t), createTextNode: t => new Node('#text', t), activeElement: null };

function setup(options = {}) {
  const system = createHeistSystem({ wanted: createWanted() });
  const root = new Node('div');
  const calls = { accepted: [], closed: 0 };
  const ui = createHeistUI({ root, system, onAccept: h => calls.accepted.push(h.id), onClose: () => calls.closed++, ...options });
  const buttons = () => root.querySelectorAll('button');
  const find = text => buttons().find(b => b.textContent.includes(text));
  return { system, root, ui, calls, buttons, find };
}
const advance = (system, stage) => {
  while (system.get(system.activeId).stage < stage) {
    const s = system.stage(), ctx = { x: s.x, z: s.z, inVehicle: s.kind === 'getaway' }; // tasks are done on foot
    system.begin(s.x, s.z, ctx);
    system.solve(); // a step with an action is played through its own rules
    while (system.isBusy()) system.tick(.1, ctx);
  }
};

test('abandon has no digit and needs two presses, cleared by closing', () => {
  const { system, ui, find } = setup();
  const id = HEISTS[0].id;
  system.accept(id); advance(system, 3);
  ui.show();
  let drop = find('Abandon contract');
  assert.equal(drop.dataset.choiceIndex, undefined);
  assert.equal(ui.choose(0), false, 'the number key does not reach abandon');
  drop.click();
  assert.equal(drop.textContent, 'Abandon? You lose 3 of 6 steps');
  assert.equal(system.activeId, id);
  ui.hide(); ui.show();
  drop = find('Abandon contract');
  assert.ok(drop, 'the confirmation resets');
  drop.click(); drop.click();
  assert.equal(system.activeId, null);
});

test('onAbandon replaces the direct abandon', () => {
  const seen = [];
  const { system, ui, find } = setup({ onAbandon: h => seen.push(h.id) });
  system.accept(HEISTS[1].id);
  ui.show();
  const drop = find('Abandon contract'); drop.click(); drop.click();
  assert.deepEqual(seen, [HEISTS[1].id]);
});

test('a checkpoint offers to resume, and the active card names the current and next step', () => {
  const { system, root, ui, find } = setup();
  const id = HEISTS[0].id;
  system.accept(id); advance(system, 4); system.fail('x');
  ui.show();
  find('Resume at the getaway').click();
  assert.equal(system.stage().kind, 'getaway');
  ui.show();
  assert.match(root.textContent, /Now: Lose the pursuit · Next: Complete the handover/);
});

test('the guide drops the accept claim while a contract runs and has a touch version', () => {
  const touch = setup({ getTouch: () => true });
  touch.ui.show();
  assert.ok(touch.root.querySelector('.touch-only').textContent.startsWith('Tap'));
  assert.equal(touch.root.querySelector('div').attrs['aria-describedby'], 'heist-touch-help');
  assert.ok(touch.root.querySelectorAll('kbd').every(k => k.className === 'keyboard-only'));
  const { system, root, ui } = setup();
  const guide = () => root.querySelectorAll('p').find(p => p.id === 'heist-keyboard-help');
  ui.show();
  assert.match(guide().textContent, /1–5 accept/);
  system.accept(HEISTS[0].id); ui.render();
  assert.doesNotMatch(guide().textContent, /accept/);
});

test('the results screen comes first, offers the next contract and clears on close', () => {
  const { system, root, ui, find, calls } = setup({ extra: { top: d => d.appendChild(Object.assign(new Node('section'), { className: 'jobs' })) } });
  system.accept(HEISTS[0].id); advance(system, 5);
  const s = system.stage(); const result = system.begin(s.x, s.z, {});
  assert.equal(ui.wantsPanel(), false);
  ui.showResult(result, { moneyTotal: 3000 });
  assert.equal(ui.wantsPanel(), true);
  ui.show();
  assert.equal(ui.wantsPanel(), false);
  const dialog = root.querySelector('div');
  const first = dialog.children.find(c => c.tagName === 'section');
  assert.match(first.className, /heist-results/);
  for (const part of ['CONTRACT COMPLETE', 'Ghost', '$2,500 + $500 bonus', 'par 5:00', '+4 notoriety', '$3,000', HEISTS[0].closing]) {
    assert.ok(first.textContent.includes(part), part);
  }
  const next = find('Next: ' + HEISTS[1].title);
  assert.equal(next.dataset.choiceIndex, undefined);
  assert.ok('autofocus' in next.dataset);
  next.click();
  assert.equal(system.activeId, HEISTS[1].id);
  assert.deepEqual(calls.accepted, [HEISTS[1].id]);
  assert.equal(ui.isOpen(), false);
  ui.show();
  assert.equal(root.querySelector('.heist-results'), null);
});

test('the finale screen only offers the way back', () => {
  const { root, ui, find } = setup();
  ui.showResult({ heist: HEISTS[4], reward: 1600, bonus: 0, rating: 'loud', elapsed: 500 }, { finale: true });
  ui.show();
  assert.match(root.textContent, /ALL FIVE CONTRACTS COMPLETE/);
  find('Back to the city').click();
  assert.equal(ui.isOpen(), false);
});
