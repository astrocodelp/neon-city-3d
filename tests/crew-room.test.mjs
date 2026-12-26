import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, DOWN_FOR, GATHER_FOR, REVIVE_FOR, SEAT_HELD, potOf } from '../server/room.js';
import { HEISTS, heistById } from '../js/heists.js';
import { VERSION, makeCode, parse, readCode, readName, readPolice, readState } from '../js/net/protocol.js';

function setup(players = 2) {
  const inbox = {}, closed = [];
  let n = 0, now = 1000;
  const room = createRoom({ code: 'ABCDEF', send: (c, text) => (inbox[c] ??= []).push(JSON.parse(text)), close: (c, why) => closed.push([c, why]), token: () => 'token-' + ++n });
  const h = {
    room, inbox, closed,
    wait(ms) { for (let left = ms; left > 0; left -= 250) { now += 250; for (const c of h.awake) h.at(c, ...h.pos[c], h.extra[c]); room.tick(now); } },
    join: (c, m = {}) => room.join(c, { v: VERSION, name: c, ...m }, now),
    say: (c, m) => room.message(c, m, now),
    pos: {}, extra: {}, awake: [],
    at(c, x, z, extra = {}) { h.pos[c] = [x, z]; h.extra[c] = extra; room.message(c, { t: 's', x, y: 1, z, yaw: 0, v: 0, hp: 100, ...extra }, now); },
    last: (c, t) => (inbox[c] || []).filter(m => m.t === t).at(-1),
    count: (c, t) => (inbox[c] || []).filter(m => m.t === t).length,
    tick(ms = 1) { now += ms; },
  };
  for (const c of ['a', 'b', 'c'].slice(0, players)) { h.join(c); h.at(c, 0, 0); h.awake.push(c); }
  return h;
}
const stage = (id, n) => heistById(id).stages[n];
function doTask(h, c, id, n) {
  const s = stage(id, n);
  h.at(c, s.x, s.z, s.room ? { in: s.room } : {});
  h.say(c, { t: 'task', stage: n, run: h.room.job.run });
}
function toHandover(h, id) {
  h.say('a', { t: 'start', id });
  for (const n of [1, 2, 3]) doTask(h, 'a', id, n);
  h.say('a', { t: 'pol', heat: 0 });
  const s = stage(id, 4);
  for (const c of h.awake) h.at(c, s.x, s.z, { car: { id: 'car-1', model: 'Taxi', h: 0 } });
  h.wait(250);
  assert.equal(h.room.job.stage, 5);
}

test('codes read back however they are typed, names lose markup', () => {
  const code = makeCode(() => 0.5);
  assert.equal(readCode(` ${code.slice(0, 3).toLowerCase()}-${code.slice(3)} `), code);
  assert.equal(readCode('ABC'), null);
  assert.equal(readCode('ABCDE0'), null);
  assert.equal(readName('<b>Bill</b>'), 'bBillb');
  assert.equal(readName('   '), 'Player');
});

test('bad messages are refused, not repaired', () => {
  assert.equal(parse('{'), null);
  assert.equal(parse('"x"'), null);
  assert.equal(parse(JSON.stringify({ t: 's', pad: 'x'.repeat(7000) })), null);
  assert.equal(readState({ x: 'a', y: 0, z: 0, yaw: 0 }), null);
  assert.equal(readState({ x: 1e9, y: 0, z: 0, yaw: 0 }).x, 600);
  assert.deepEqual(readPolice({ cars: [['c1', 1, 2, 3], ['c2', 1, 'x', 3], 'no'], heat: 900 }).cars, [['c1', 1, 2, 3]]);
});

test('three play, a fourth is refused, and the first is the host', () => {
  const h = setup(3);
  assert.equal(h.join('e'), 0);
  assert.equal(h.last('e', 'refused').reason, 'full');
  assert.equal(h.last('c', 'room').host, 1);
  assert.equal(h.last('c', 'room').players.length, 3);
});

test('a dropped player gets the seat back with the token, and loses it after a minute', () => {
  const h = setup(2), token = h.last('b', 'welcome').token;
  h.room.leave('b', 2000); h.awake.pop();
  assert.equal(h.last('a', 'room').players[1].on, false);
  assert.equal(h.join('b2', { token }), 2);
  h.room.leave('b2', 3000);
  h.wait(SEAT_HELD + 5000);
  assert.equal(h.room.size, 1);
});

test('the host role moves on when the host leaves, and the contract stays', () => {
  const h = setup(2);
  h.say('a', { t: 'start', id: HEISTS[0].id });
  h.room.leave('a', 2000);
  assert.equal(h.room.host, 2);
  assert.equal(h.room.job.id, HEISTS[0].id);
});

test('only the host starts, stops and speaks for the police', () => {
  const h = setup(2);
  h.say('b', { t: 'start', id: HEISTS[0].id });
  assert.equal(h.room.job, null);
  h.say('b', { t: 'pol', heat: 90 });
  assert.equal(h.last('a', 'pol'), undefined);
  h.say('b', { t: 'phit', to: 1, d: 50, x: 0, y: 0, z: 0 });
  assert.equal(h.last('a', 'pshot'), undefined);
  h.say('b', { t: 'heat', a: 40 });
  assert.equal(h.last('a', 'heat').a, 40);
});

test('two tasks run side by side; the third waits for both', () => {
  const h = setup(2), id = 'after-hours-ledger';
  h.say('a', { t: 'start', id });
  assert.deepEqual(h.room.job.assign, { 1: 1, 2: 2 });
  doTask(h, 'b', id, 3);
  assert.deepEqual(h.room.job.done, []);
  doTask(h, 'b', id, 2);
  assert.deepEqual(h.room.job.assign, { 1: 1, 2: 1 });
  doTask(h, 'a', id, 1);
  assert.deepEqual(h.room.job.assign, { 1: 3, 2: 3 });
  doTask(h, 'a', id, 3);
  assert.equal(h.room.job.stage, 4);
  assert.equal(h.last('a', 'alarm').heat, heistById(id).alarmHeat);
});

test('contracts whose tasks depend on each other stay in order', () => {
  for (const id of ['harbor-ghost', 'heights-ransom']) {
    const h = setup(2);
    h.say('a', { t: 'start', id });
    assert.deepEqual(h.room.job.assign, { 1: 1, 2: 1 });
    doTask(h, 'b', id, 2);
    assert.deepEqual(h.room.job.done, []);
  }
});

test('a task counts only at the task, and only for the running contract', () => {
  const h = setup(2), id = 'dead-drop-frequency';
  h.say('a', { t: 'start', id });
  h.at('a', 300, 300);
  h.say('a', { t: 'task', stage: 1, run: h.room.job.run });
  const s = stage(id, 1);
  h.at('a', s.x, s.z, s.room ? { in: s.room } : {});
  h.say('a', { t: 'task', stage: 1, run: 99 });
  assert.deepEqual(h.room.job.done, []);
});

test('all five contracts can be finished, and the pot always adds up', () => {
  for (const heist of HEISTS) for (const n of [1, 2, 3]) {
    const h = setup(n);
    toHandover(h, heist.id);
    const s = stage(heist.id, 5);
    for (const c of h.awake) h.at(c, s.x, s.z);
    h.wait(250);
    const over = h.last('a', 'over');
    assert.equal(over.result, 'paid');
    assert.equal(Object.keys(over.shares).length, n);
    assert.equal(Object.values(over.shares).reduce((a, b) => a + b, 0), potOf(heist, n));
    assert.equal(h.room.job, null);
  }
});

test('stars hold the getaway up', () => {
  const h = setup(1), id = HEISTS[0].id;
  h.say('a', { t: 'start', id });
  for (const n of [1, 2, 3]) doTask(h, 'a', id, n);
  const s = stage(id, 4);
  h.at('a', s.x, s.z, { car: { id: 'car-1', model: 'Taxi', h: 0 } });
  h.wait(GATHER_FOR + 1000);
  assert.equal(h.room.job.stage, 4);
});

test('the money goes to whoever stands at the fixer', () => {
  const h = setup(3), id = HEISTS[0].id;
  toHandover(h, id);
  const s = stage(id, 5);
  h.at('a', s.x, s.z); h.at('b', s.x, s.z); h.at('c', 200, 200);
  h.say('b', { t: 'down' });
  h.wait(GATHER_FOR - 1000);
  assert.equal(h.room.job?.stage, 5, 'the crew waits for the others first');
  h.at('b', 200, 200); // woke at the clinic
  h.wait(2000);
  assert.deepEqual(h.last('c', 'over').shares, { 1: potOf(heistById(id), 3) });
});

test('friendly fire works at any time, within reach and at the pace of the weapon', () => {
  const h = setup(2);
  h.at('a', 0, 0); h.at('b', 10, 0);
  h.say('a', { t: 'fire', gun: 'pulse', yaw: 0, hit: 2 });
  assert.equal(h.last('b', 'hurt').d, 34);
  h.tick(50);
  h.say('a', { t: 'fire', gun: 'pulse', yaw: 0, hit: 2 });
  assert.equal(h.count('b', 'hurt'), 1, 'too soon');
  h.tick(1000); h.at('b', 200, 0);
  h.say('a', { t: 'fire', gun: 'pulse', yaw: 0, hit: 2 });
  assert.equal(h.count('b', 'hurt'), 1, 'too far');
  h.tick(1000); h.at('b', 10, 0); h.say('a', { t: 'down' });
  h.say('a', { t: 'fire', gun: 'pulse', yaw: 0, hit: 2 });
  assert.equal(h.count('b', 'hurt'), 1, 'nobody shoots lying down');
});

test('a friend close by revives; without one the clinic does', () => {
  const h = setup(2);
  h.at('a', 0, 0); h.at('b', 1, 0);
  h.say('a', { t: 'down' });
  h.wait(REVIVE_FOR + 250); // the first tick only starts the clock
  assert.deepEqual([h.last('b', 'up').id, h.last('b', 'up').by], [1, 2]);
  h.at('b', 100, 0); h.say('a', { t: 'down' });
  h.wait(DOWN_FOR - 1000);
  assert.equal(h.count('b', 'up'), 1);
  h.wait(1500);
  assert.equal(h.last('b', 'up').by, 0);
});

test('the contract fails when the whole crew is down', () => {
  const h = setup(2);
  h.say('a', { t: 'start', id: HEISTS[0].id });
  h.say('a', { t: 'down' });
  assert.ok(h.room.job);
  h.say('b', { t: 'down' });
  assert.equal(h.last('a', 'over').result, 'wiped');
  assert.equal(h.room.job, null);
});

test('a host whose game stands still (a hidden tab) hands the police over', () => {
  const h = setup(2);
  h.awake.shift();
  h.wait(11_000);
  assert.equal(h.room.host, 2);
  assert.equal(h.last('a', 'room').host, 2);
});

test('a flood is cut off', () => {
  const h = setup(2);
  for (let i = 0; i < 600; i++) h.say('a', { t: 'signal', n: 0 });
  assert.ok(h.count('b', 'signal') <= 90);
  assert.deepEqual(h.closed.at(-1), ['a', 'flood']);
});

test('the host can remove a player, who does not keep the seat', () => {
  const h = setup(2);
  h.say('b', { t: 'kick', id: 1 });
  assert.equal(h.room.size, 2);
  h.say('a', { t: 'kick', id: 2 });
  assert.equal(h.room.size, 1);
  assert.equal(h.last('b', 'refused').reason, 'kicked');
});
