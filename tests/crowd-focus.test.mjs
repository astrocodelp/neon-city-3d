// The crowd follows the player round the bigger city, out of sight. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCrowdFocus } from '../js/crowd-focus.js';
import { TrafficSim, PedSim } from '../js/traffic-sim.js';
import { PED_LOOPS } from '../js/ped-paths.js';
import { OUTER_PED_LOOPS } from '../js/ped-paths-outer.js';

const LOOPS = [...PED_LOOPS, ...OUTER_PED_LOOPS], DT = 1 / 20, HIDE = 45;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const within = (list, p, r) => list.filter(o => dist(o, p) < r).length;

function city(player, seed = 4) {
  const traffic = { sim: new TrafficSim({ seed, count: 20 }) }, peds = { sim: new PedSim(LOOPS, { seed, count: 40 }) };
  return { player, traffic, peds, hide: HIDE, hidden: (x, z) => z > player.z || dist({ x, z }, player) > 90 }; // looking north
}
function run(ctx, focus, seconds, each = () => {}) {
  for (let f = 0; f < seconds / DT; f++) {
    ctx.traffic.sim.update(DT, ctx.player, ctx.vehicles); ctx.peds.sim.update(DT, ctx.player);
    each(focus.update(DT, ctx));
  }
}

test('a quiet corner of the ring fills with cars and people within a minute', () => {
  for (const player of [{ x: 0, z: 26 }, { x: 112, z: 112 }, { x: -118, z: -130 }]) {
    const ctx = city(player);
    run(ctx, createCrowdFocus(), 60);
    const cars = within(ctx.traffic.sim.cars, player, 100), people = within(ctx.peds.sim.peds, player, HIDE + 20);
    assert.ok(cars >= 11, `${cars} of 20 cars near ${player.x}, ${player.z}`);
    assert.ok(people >= 18, `${people} of 40 people near ${player.x}, ${player.z}`);
  }
});

test('nothing appears or vanishes in view, and only a few move at a time', () => {
  const ctx = city({ x: 112, z: 112 }), focus = createCrowdFocus();
  const all = () => [...ctx.traffic.sim.cars, ...ctx.peds.sim.peds].map(o => ({ x: o.x, z: o.z }));
  let before = all(), moves = 0;
  const moved = () => moves++;
  Object.assign(ctx, { moved });
  for (let f = 0; f < 60 / DT; f++) {
    ctx.traffic.sim.update(DT, ctx.player); ctx.peds.sim.update(DT, ctx.player);
    before = all(); moves = 0;
    const done = focus.update(DT, ctx), now = all();
    assert.ok(done.cars <= 2 && done.peds <= 3);
    const jumped = now.filter((p, i) => dist(p, before[i]) > 0);
    assert.equal(jumped.length, moves); assert.equal(moves, done.cars + done.peds);
    before.forEach((p, i) => { if (dist(p, now[i]) > 0) for (const q of [p, now[i]]) assert.ok(ctx.hidden(q.x, q.z), `${q.x}, ${q.z} was in view`); });
    for (const [i, a] of ctx.traffic.sim.cars.entries()) for (const b of ctx.traffic.sim.cars.slice(i + 1)) assert.ok(dist(a, b) > 2.4, 'two cars in one place');
  }
});

test('a street that is busy enough gets no more people', () => {
  const ctx = city({ x: 112, z: 112 }), focus = createCrowdFocus();
  run(ctx, focus, 60, ({ peds }) => { if (peds) assert.ok(within(ctx.peds.sim.peds, ctx.player, HIDE) <= 22); });
});

test('whoever the game still needs stays, and a full view moves nobody', () => {
  const ctx = city({ x: 130, z: 130 }), places = () => [...ctx.traffic.sim.cars, ...ctx.peds.sim.peds].map(o => [o.x, o.z].join());
  const before = places(), focus = createCrowdFocus();
  for (let k = 0; k < 50; k++) focus.update(1, { ...ctx, keepCar: () => true, keepPed: () => true });
  for (let k = 0; k < 50; k++) focus.update(1, { ...ctx, hidden: () => false });
  assert.deepEqual(places(), before);
});

test('at most twelve places are looked at for one move', () => {
  const ctx = city({ x: 130, z: 130 }); let looks = 0;
  const from = new Set([...ctx.traffic.sim.cars, ...ctx.peds.sim.peds].map(o => [o.x, o.z].join()));
  const hidden = (x, z) => from.has([x, z].join()) || (looks++, false);
  createCrowdFocus().update(1, { ...ctx, hidden });
  assert.ok(looks > 0 && looks <= 12 * 60, `${looks} looks`);
});

test('a car that cannot get round a parked one leaves once nobody looks', () => {
  const ctx = city({ x: -28, z: 60 }), [car] = ctx.traffic.sim.cars.splice(0, Infinity, ...ctx.traffic.sim.cars.slice(0, 1));
  const lane = ctx.traffic.sim.freeLane((x, z) => Math.abs(z - 31) < 0.1 && x < -65 && x > -80);
  Object.assign(car, lane, { v: 0 }); ctx.traffic.sim.plan(car); ctx.traffic.sim.place();
  ctx.vehicles = [{ x: -55, z: 31, heading: Math.PI / 2, speed: 0 }, { x: -54, z: 26.5, heading: Math.PI / 2, speed: 0 }];
  let seen = true; ctx.hidden = () => !seen;
  const focus = createCrowdFocus();
  run(ctx, focus, 40);
  assert.ok(dist(car, ctx.vehicles[0]) < 12, 'it stands behind the two cars while somebody looks');
  seen = false;
  run(ctx, focus, 2);
  assert.ok(dist(car, ctx.vehicles[0]) > 20);
});
