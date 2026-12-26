import test from 'node:test';
import assert from 'node:assert/strict';
import { createToastQueue, createToasts, PRIORITY, TTL } from '../js/ui/toasts.js';

test('priority order is objective > money > dialogue > news', () => {
  assert.ok(PRIORITY.objective > PRIORITY.money && PRIORITY.money > PRIORITY.dialogue && PRIORITY.dialogue > PRIORITY.news);
});

test('a toast shows immediately when idle and expires after its ttl', () => {
  const q = createToastQueue();
  assert.equal(q.push('dialogue', 'Hello', 0), true);
  assert.equal(q.current.text, 'Hello');
  q.tick(TTL.dialogue - 1); assert.equal(q.current.text, 'Hello');
  q.tick(TTL.dialogue); assert.equal(q.current, null);
});

test('a higher priority toast waits for the minimum display time, then preempts', () => {
  const q = createToastQueue({ minMs: 1000 });
  q.push('dialogue', 'chatter', 0);
  q.push('objective', 'Go to the marker', 200);
  assert.equal(q.current.text, 'chatter', 'minimum display time protects the live toast');
  assert.deepEqual(q.pending.map(t => t.text), ['Go to the marker']);
  q.tick(999); assert.equal(q.current.text, 'chatter');
  q.tick(1000); assert.equal(q.current.text, 'Go to the marker');
  assert.equal(q.pending.length, 0);
});

test('lower priority never preempts; the queue serves the best waiting toast next', () => {
  const q = createToastQueue({ minMs: 500, maxWaitMs: 60000 });
  q.push('money', '+$100', 0);
  q.push('news', 'headline', 10);
  q.push('dialogue', 'line', 20);
  q.push('objective', 'objective', 30);
  q.tick(600);
  assert.equal(q.current.text, 'objective', 'objective outranks money after the minimum');
  q.tick(600 + 5200);
  assert.equal(q.current.text, 'line', 'dialogue before news');
  q.tick(600 + 5200 + 4500);
  assert.equal(q.current.text, 'headline');
});

test('equal priority takes over only after the minimum display time, in arrival order', () => {
  const q = createToastQueue({ minMs: 1000 });
  q.push('dialogue', 'one', 0); q.push('dialogue', 'two', 100); q.push('dialogue', 'three', 200);
  q.tick(500); assert.equal(q.current.text, 'one');
  q.tick(1000); assert.equal(q.current.text, 'two');
  q.tick(1500); assert.equal(q.current.text, 'two');
  q.tick(2000); assert.equal(q.current.text, 'three');
});

test('dedupe: same text is dropped while shown, queued, or recently shown', () => {
  const q = createToastQueue({ dedupeMs: 5000, minMs: 100 });
  assert.equal(q.push('money', '+$50', 0), true);
  assert.equal(q.push('money', '+$50', 50), false, 'already on screen');
  assert.equal(q.current.until, 50 + TTL.money, 'a repeat refreshes the time on screen');
  q.push('dialogue', 'x', 60);
  assert.equal(q.push('dialogue', 'x', 70), false, 'already queued');
  q.tick(60000);
  assert.equal(q.push('money', '+$50', 60001), true, 'allowed again after the window');
  const r = createToastQueue({ dedupeMs: 5000 });
  r.push('dialogue', 'again', 0); r.tick(TTL.dialogue + 1);
  assert.equal(r.push('dialogue', 'again', TTL.dialogue + 2), false, 'recently shown');
  assert.equal(r.push('dialogue', 'again', 5001 + TTL.dialogue), true);
});

test('stale queued toasts are dropped and the queue is capped, evicting the least important', () => {
  const q = createToastQueue({ maxWaitMs: 1000, minMs: 100, maxQueue: 2 });
  q.push('objective', 'live', 0);
  q.push('news', 'old news', 10);
  q.tick(2000);
  assert.deepEqual(q.pending, []);
  const c = createToastQueue({ maxQueue: 2 });
  c.push('objective', 'live', 0);
  c.push('news', 'n', 1); c.push('dialogue', 'd', 2); c.push('money', 'm', 3);
  assert.deepEqual(c.pending.map(t => t.kind).sort(), ['dialogue', 'money']);
});

test('invalid kinds and empty text are rejected', () => {
  const q = createToastQueue();
  assert.equal(q.push('bogus', 'x', 0), false);
  assert.equal(q.push('money', '   ', 0), false);
  assert.equal(q.current, null);
});

function el() { return { hidden: true, textContent: '', dataset: {} }; }

test('renderer keeps news in its own ticker and never touches the narrative element', () => {
  let t = 0;
  const narrative = el(), ticker = el();
  const toasts = createToasts({ narrative, ticker, now: () => t });
  toasts.push('news', 'Harbor manifest discrepancy');
  assert.equal(ticker.hidden, false);
  assert.equal(ticker.textContent, 'Harbor manifest discrepancy');
  assert.equal(narrative.hidden, true, 'news must not appear in #narrative');
  toasts.push('objective', 'Reach the club');
  assert.equal(narrative.textContent, 'Reach the club');
  assert.equal(ticker.textContent, 'Harbor manifest discrepancy', 'objective does not hide the ticker');
  t = TTL.objective + 10; toasts.step();
  assert.equal(narrative.hidden, true);
  toasts.dispose();
});

test('a long dialogue toast stays long enough to read, up to a cap; other kinds keep their ttl', () => {
  const q = createToastQueue();
  q.push('dialogue', 'x'.repeat(130), 0);
  assert.equal(q.current.until, 1500 + 130 * 55);
  q.tick(60000);
  q.push('dialogue', 'y'.repeat(400), 60000);
  assert.equal(q.current.until, 60000 + 12000);
  const o = createToastQueue();
  o.push('objective', 'z'.repeat(200), 0);
  assert.equal(o.current.until, TTL.objective);
});

test('a change of contract drops its stale toasts and leaves the others alone', () => {
  let t = 0;
  const narrative = el(), ticker = el();
  const toasts = createToasts({ narrative, ticker, now: () => t });
  toasts.push('objective', 'Contract accepted: A.', { topic: 'contract' });
  toasts.push('money', '+$100');
  toasts.push('objective', 'Contract abandoned. A is open again.', { topic: 'contract' });
  toasts.drop('contract');
  toasts.push('objective', 'Contract accepted: B.', { topic: 'contract' });
  assert.equal(narrative.textContent, 'Contract accepted: B.', 'no wait behind messages that no longer apply');
  assert.deepEqual(toasts.main.pending.map(x => x.text), ['+$100']);
  // The same words may be said again once they are true again.
  toasts.drop('contract');
  assert.equal(toasts.push('objective', 'Contract accepted: B.', { topic: 'contract' }), true);
  toasts.dispose();
});

test('a toast with its own limit survives a long queue', () => {
  const q = createToastQueue({ maxWaitMs: 1000, minMs: 100 });
  q.push('objective', 'first', 0, { ttl: 2000 });
  q.push('dialogue', 'stale', 0);
  q.push('dialogue', 'kept', 0, { wait: 5000 });
  q.tick(2001);
  assert.equal(q.current.text, 'kept');
});
