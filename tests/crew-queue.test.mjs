import test from 'node:test';
import assert from 'node:assert/strict';
import { createQueue, PAIR_AFTER, SEAT_FOR } from '../server/queue.js';
import { VERSION } from '../js/net/protocol.js';

function setup(open = async () => {}) {
  const inbox = {}, opened = [];
  let seed = 1;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const q = createQueue({ random, send: (c, text) => (inbox[c] ??= []).push(JSON.parse(text)), open: async (code, isPublic) => { opened.push([code, isPublic]); await open(); } });
  return { q, opened, quick: (c, at) => q.message(c, { t: 'quick', v: VERSION }, at), match: c => (inbox[c] || []).find(m => m.t === 'match'), last: c => inbox[c]?.at(-1) };
}

test('three who wait together share a room at once', async () => {
  const { q, quick, match, opened } = setup();
  for (const c of ['a', 'b', 'c']) await quick(c, 1000);
  assert.ok(match('a').code);
  assert.equal(match('b').code, match('a').code);
  assert.equal(match('c').code, match('a').code);
  assert.deepEqual(opened, [[match('a').code, true]]);
  assert.equal(q.waiting, 0);
});

test('one waits; two start after a while, and the next one fills the third seat', async () => {
  const { q, quick, match } = setup();
  await quick('a', 0);
  await q.tick(60_000);
  assert.equal(match('a'), undefined);
  await quick('b', 60_000);
  assert.equal(match('a').code, match('b').code, 'the first has waited long enough');
  await q.report(match('a').code, 1, 61_000);
  await q.report(match('a').code, 2, 62_000);
  await quick('c', 63_000);
  assert.equal(match('c').code, match('a').code);
  await quick('d', 64_000);
  assert.equal(match('d'), undefined, 'the third seat is held for c');
});

test('two who came at the same time give a third a moment', async () => {
  const { q, quick, match } = setup();
  await quick('a', 0); await quick('b', 10);
  assert.equal(match('a'), undefined);
  await q.tick(PAIR_AFTER);
  assert.equal(match('a').code, match('b').code);
});

test('a seat nobody came for is free again', async () => {
  const { q, quick, match } = setup();
  for (const c of ['a', 'b', 'c']) await quick(c, 0);
  const code = match('a').code;
  await q.report(code, 1, 1000); await q.report(code, 2, 2000);
  await quick('d', 3000);
  assert.equal(match('d'), undefined);
  await q.report(code, 2, SEAT_FOR);
  await q.tick(SEAT_FOR + 1);
  assert.equal(match('d').code, code);
});

test('a private room is never given to anybody else', async () => {
  const { q, quick, match, opened } = setup();
  await q.message('a', { t: 'private', v: VERSION }, 0);
  assert.equal(match('a').public, false);
  assert.deepEqual(opened, [[match('a').code, false]]);
  await quick('b', 0);
  assert.equal(match('b'), undefined);
  assert.equal(q.rooms, 0);
});

test('cancel and a lost connection leave the queue', async () => {
  const { q, quick, match } = setup();
  await quick('a', 0); await quick('b', 0);
  q.message('a', { t: 'cancel' }, 1); q.leave('b');
  await quick('c', 2);
  assert.equal(q.waiting, 1);
  assert.equal(match('c'), undefined);
});

test('an old game and a broken server are told so', async () => {
  const h = setup(async () => { throw new Error('down'); });
  h.q.message('old', { t: 'quick', v: VERSION - 1 }, 0);
  assert.equal(h.last('old').reason, 'version');
  await h.q.message('a', { t: 'private', v: VERSION }, 0);
  assert.equal(h.last('a').reason, 'server');
});

test('a thousand players in random order: every room is full or a pair, and nobody is lost', async () => {
  const { q, quick, match } = setup();
  const seats = {};
  for (let i = 0; i < 1000; i++) await quick('p' + i, i * 20);
  await q.tick(1e5);
  for (let i = 0; i < 1000; i++) { const m = match('p' + i); if (m) seats[m.code] = (seats[m.code] || 0) + 1; }
  assert.equal(Object.values(seats).reduce((a, b) => a + b, 0) + q.waiting, 1000);
  assert.ok(q.waiting <= 1);
  assert.ok(Object.values(seats).every(n => n === 2 || n === 3));
});
