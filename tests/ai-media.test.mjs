// The briefing card must leave with its contract (abandon or failure).
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachAiMedia } from '../js/ai-media.js';
import { createGameEvents } from '../js/game-events.js';
import { HEISTS } from '../js/heists.js';

function element() {
  const classes = new Set();
  const node = {
    children: [], style: { setProperty() {} }, dataset: {},
    classList: { add: c => classes.add(c), contains: c => classes.has(c) },
    append(...items) { node.children.push(...items); }, prepend() {}, remove() { node.removed = true; }, setAttribute() {},
  };
  return node;
}

test('abandoning or failing the contract closes the briefing card', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const previous = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
  t.after(() => { globalThis.fetch = previous; });
  const body = element();
  const doc = { body, head: element(), getElementById: () => null, querySelector: () => null, createElement: element, addEventListener() {} };
  const events = createGameEvents();
  attachAiMedia({ events, doc, win: { addEventListener() {}, location: { search: '' } } });
  const cards = () => body.children.filter(n => n.className === 'ai-brief');
  for (const name of ['heist:abandon', 'heist:failed']) {
    events.emit('heist:accept', HEISTS[0]);
    const card = cards().at(-1);
    assert.equal(card.classList.contains('leaving'), false);
    events.emit(name, {});
    assert.equal(card.classList.contains('leaving'), true, name);
  }
});
