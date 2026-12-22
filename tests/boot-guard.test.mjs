import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../js/boot-guard.js', import.meta.url), 'utf8');

function load({ protocol = 'https:', entries = true } = {}) {
  const listeners = {}, timers = new Map();
  let nextTimer = 0, progress = null, now = 0;
  const elements = {};
  const element = id => ({ id, textContent: '', addEventListener() {}, remove() { delete elements[this.id]; } });
  elements.loading = element('loading');
  elements['load-text'] = element('load-text');
  elements['load-text'].parentNode = { insertBefore: node => { elements[node.id] = node; } };
  const window = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: type => { delete listeners[type]; },
  };
  runInNewContext(source, {
    window, location: { protocol, reload() {} },
    document: { getElementById: id => elements[id] || null, createElement: () => element('') },
    performance: { setResourceTimingBufferSize() {} },
    PerformanceObserver: class { constructor(fn) { if (entries) progress = fn; } observe() {} },
    setTimeout: (fn, ms) => { timers.set(++nextTimer, { fn, at: now + ms }); return nextTimer; },
    clearTimeout: id => timers.delete(id),
  });
  const pass = ms => {
    now += ms;
    for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.fn(); }
  };
  return { window, listeners, elements, pass, progress: () => progress(), text: () => elements['load-text'].textContent };
}
const MESSAGE = 'The city could not load. Check your connection.';

test('a script that fails to arrive shows the message and a retry button', () => {
  const page = load();
  page.listeners.error({ target: { tagName: 'IMG' } });
  assert.equal(page.elements['boot-retry'], undefined, 'a broken picture is not a failed boot');
  page.listeners.error({ target: { tagName: 'SCRIPT' } });
  assert.equal(page.text(), MESSAGE);
  assert.equal(page.elements['boot-retry'].textContent, 'Try again');
});

test('a module that fails to run is reported by its file name', () => {
  const page = load();
  page.listeners.error({ target: page.window, filename: 'https://x.test/js/world.js?v=2' });
  assert.equal(page.text(), MESSAGE);
});

test('a slow load that keeps moving is not called a failure', () => {
  const page = load();
  for (let i = 0; i < 6; i++) { page.pass(20000); page.progress(); }
  assert.equal(page.elements['boot-retry'], undefined);
  page.pass(25000);
  assert.equal(page.text(), MESSAGE);
  page.progress();
  assert.equal(page.elements['boot-retry'], undefined, 'progress takes the message back');
  assert.equal(page.text(), 'Still loading…');
});

test('a finished boot ends the watch, a failed one keeps its own reason', () => {
  const ready = load();
  ready.window.__neonBoot.ready();
  ready.pass(60000);
  assert.equal(ready.text(), '');
  assert.equal(ready.listeners.error, undefined);
  const failed = load();
  failed.window.__neonBoot.fail('Could not load the city: nope');
  assert.equal(failed.text(), 'Could not load the city: nope');
  assert.ok(failed.elements['boot-retry']);
});

test('the game reports its own progress when there are no resource entries', () => {
  const page = load({ protocol: 'file:', entries: false });
  for (let i = 0; i < 4; i++) { page.pass(60000); page.window.__neonBoot.progress(); }
  assert.equal(page.elements['boot-retry'], undefined);
  page.pass(89000);
  assert.equal(page.elements['boot-retry'], undefined, 'a disk load gets longer than a web load');
  page.pass(1000);
  assert.equal(page.text(), 'The city could not load. Try again.');
  page.window.__neonBoot.progress();
  assert.equal(page.elements['boot-retry'], undefined);
  assert.equal(page.text(), 'Still loading…');
});
