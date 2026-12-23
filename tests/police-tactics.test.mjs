// The police cars do not all drive at the player (js/police-tactics.js, police-system.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTactics, pickCutoff, searchSectors, axisOf } from '../js/police-tactics.js';
import { createPolice } from '../js/police-system.js';
import { createWantedGame } from '../js/wanted-game.js';
import { createWanted } from '../js/wanted-system.js';
import { createGameEvents } from '../js/game-events.js';
import { createCarRecycler } from '../js/car-recycle.js';
import { rulesFor, spotFine, STREET } from '../js/police-rules.js';
import { onRoad } from '../js/city-layout.js';

const rngFrom = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const east = Math.PI / 2;
const driver = (x = -60, z = 28, extra = {}) => ({ x, z, heading: east, speed: 14, driving: true, health: 100, ...extra });
const car = (id, x, z) => ({ id, x, z, heading: 0, speed: 0 });

test('a heading is a street direction', () => {
  assert.deepEqual([east, 0, -east, Math.PI].map(axisOf), [0, 1, 2, 3]);
});

test('a cut-off is a junction ahead that the car can reach first', () => {
  const p = driver(), plan = pickCutoff(p, car(1, 28, -28), { heading: east, speed: 14 });
  assert.ok(plan.x > p.x, 'in front');
  assert.ok((Math.abs(plan.x - p.x) + Math.abs(plan.z - p.z)) / 14 + 2 >= (Math.abs(plan.x - 28) + Math.abs(plan.z + 28)) / 16);
  assert.equal(pickCutoff(p, car(2, -140, -140), { heading: east, speed: 30 }), null, 'too far behind to get there');
});

test('a block stands in one lane, well ahead, and leaves over half the road', () => {
  const p = driver(), plan = pickCutoff(p, car(1, 28, 28), { heading: east, speed: 14, block: true });
  assert.ok(plan.x - p.x >= 35, `ahead: ${plan.x - p.x}`);
  const offset = Math.abs(plan.z - 28);
  assert.ok(offset <= 2.5 && 6 + (offset - 2.4) >= 3.5, 'a car 4.8 m across the lane leaves 3.5 m');
});

test('search places are different junctions, the nearest first', () => {
  const places = searchSectors({ x: 30, z: 26 }, { random: rngFrom(3), reach: 2 });
  assert.deepEqual(places[0], { x: 28, z: 28 });
  assert.equal(new Set(places.map(p => p.x + ',' + p.z)).size, places.length);
  assert.ok(places.length > 6);
});

test('seen: one follows, the others get ahead, and never two blocks', () => {
  const tactics = createTactics({ random: rngFrom(5) });
  const cars = [car(1, -84, 28), car(2, -28, -28), car(3, 28, 84), car(4, 28, 28)];
  tactics.update(0.05, cars, { stars: 5, player: driver(), heading: east, speed: 14, unseen: 0, lastKnown: null });
  assert.equal(cars.filter(c => c.role === 'follow' && !c.extra).length, 1);
  assert.equal(cars[0].role, 'follow', 'the car behind stays behind');
  assert.ok(cars.filter(c => c.role === 'block').length <= 1);
  const goals = cars.filter(c => c.goal).map(c => c.goal.x + ',' + c.goal.z);
  assert.ok(goals.length >= 2, 'somebody has a plan of his own');
  assert.equal(new Set(goals).size, goals.length, 'no two to the same place');
});

test('a car on his tail never pushes past him to get ahead', () => {
  const p = driver();
  assert.equal(pickCutoff(p, car(1, -75, 28), { heading: east, speed: 14 }), null, 'behind on the same street');
  const tactics = createTactics({ random: rngFrom(5) });
  const cars = [car(1, -90, 28), car(2, -28, -28)], ctx = { stars: 5, player: p, heading: east, speed: 14, unseen: 0 };
  tactics.update(0.05, cars, ctx);
  assert.ok(['cutoff', 'block'].includes(cars[1].role), cars[1].role);
  Object.assign(cars[1], { x: p.x - 9, z: 28 }); // it came out of the side street behind him after all
  tactics.update(1.1, cars, ctx);
  assert.equal(cars[1].role, 'follow');
});

test('a block is parked well before the player gets there, or not at all', () => {
  const near = driver(-20, 30.5, { speed: 14 }), still = { update() {}, clear() {}, release() {} };
  const police = createPolice({ random: rngFrom(4), tactics: still }), c = police.add(0, 30.5, east);
  Object.assign(c, { role: 'block', goal: { x: 0, z: 30.5, across: 0 } });
  police.update(0.05, { stars: 4, player: near });
  assert.ok(!c.across, 'never across the lane 20 m in front of him');
});

test('traffic coming the other way does not leave a police car standing nose to nose', () => {
  const police = createPolice({ random: rngFrom(3) }), c = police.add(-50, 25, east);
  const waits = { x: -44, z: 25, hx: -1, hz: 0, v: 0 }; // the oncoming lane, waiting for the police car
  for (let t = 0; t < 12; t += 0.05) police.update(0.05, { stars: 2, player: driver(60, 31, { speed: 0 }), obstacles: [waits] });
  assert.ok(c.x > -30, `still at ${c.x.toFixed(0)}`);
});

test('two stars only follow', () => {
  const tactics = createTactics();
  const cars = [car(1, -84, 28), car(2, -28, -28)];
  tactics.update(0.05, cars, { stars: 2, player: driver(), heading: east, speed: 14, unseen: 0 });
  assert.deepEqual(cars.map(c => c.role), ['follow', 'follow']);
});

test('unseen: one goes to the last seen place and the rest round it, then on', () => {
  const tactics = createTactics({ random: rngFrom(9) });
  const cars = [car(1, 0, 28), car(2, -84, -28), car(3, 84, -84)];
  const lastKnown = { x: 28, z: 28 }, ctx = { stars: 4, player: driver(-140, -140), heading: east, speed: 14, unseen: 3, lastKnown };
  tactics.update(0.05, cars, ctx);
  assert.deepEqual(cars.map(c => c.role), ['sector', 'sector', 'sector']);
  assert.deepEqual({ x: cars[0].goal.x, z: cars[0].goal.z }, lastKnown);
  const first = cars.map(c => c.goal.x + ',' + c.goal.z);
  assert.equal(new Set(first).size, 3);
  for (const c of cars) Object.assign(c, { x: c.goal.x, z: c.goal.z });
  for (let t = 0; t < 4; t += 0.05) tactics.update(0.05, cars, ctx);
  assert.ok(cars.every((c, i) => c.goal.x + ',' + c.goal.z !== first[i]), 'a look, then the next street');
});

test('a chase at five stars spreads over different streets and stays on the road', () => {
  const police = createPolice({ random: rngFrom(11) });
  const p = driver(-60, 28, { speed: 0 });
  for (let t = 0; t < 8; t += 0.05) police.update(0.05, { stars: 5, player: p });
  let x = -60;
  const roles = new Set();
  for (let t = 0; t < 8; t += 0.05) {
    x += 11 * 0.05;
    police.update(0.05, { stars: 5, player: driver(x, 28, { speed: 11 }) });
    for (const c of police.cruisers) { roles.add(c.role); assert.ok(onRoad(c.x, c.z, 1), `car ${c.id} at ${c.x},${c.z}`); }
  }
  assert.ok(roles.has('follow') && (roles.has('cutoff') || roles.has('block')), [...roles].join());
});

test('a follower keeps its distance behind a car that drives', () => {
  const police = createPolice({ random: rngFrom(2) });
  const c = police.add(-100, 28, east);
  let x = -70, least = Infinity;
  for (let t = 0; t < 14; t += 0.05) {
    x += 10 * 0.05;
    police.update(0.05, { stars: 2, player: driver(x, 28, { speed: 10 }) });
    if (t > 4) least = Math.min(least, x - c.x);
  }
  assert.ok(least > rulesFor(2).gap * 0.8, `closest ${least.toFixed(1)} m`);
  assert.ok(x - c.x < 45, `still on the tail, ${(x - c.x).toFixed(1)} m`);
});

test('a parked block costs speed once when it is hit, and can be driven round', () => {
  const still = { update() {}, clear() {}, release: c => { c.role = 'follow'; } }; // the car stays where the test puts it
  const park = () => {
    const police = createPolice({ random: rngFrom(4), tactics: still });
    const c = police.add(28, 30.5, 0);
    Object.assign(c, { role: 'block', goal: { x: 28, z: 30.5, across: 0 } });
    police.update(0.05, { stars: 4, player: driver(28, 90, { speed: 0 }) });
    assert.equal(c.across, true);
    return police;
  };
  const beside = park().update(0.05, { stars: 4, player: driver(28, 25.5, { speed: 12 }) });
  assert.equal(beside.pit.length, 0, '5 m beside it there is room');
  const police = park(), hits = [], said = [];
  for (let i = 0; i < 2; i++) {
    const r = police.update(0.05, { stars: 4, player: driver(27, 30.5, { speed: 12 }) });
    hits.push(...r.pit); said.push(...r.say);
  }
  assert.equal(hits.length, 1);
  assert.ok(hits[0].block && hits[0].slow < 0.5);
  assert.equal(said.filter(l => l.type === 'block').length, 1, 'and it is said');
});

test('a hunt taken up again starts with the cars a street away and nobody close onto you', () => {
  const events = createGameEvents();
  const wanted = createWanted({ onChange: c => events.emit('wanted:change', c) });
  const police = createPolice({ random: rngFrom(6) });
  let busted = 0;
  const wg = createWantedGame({ wanted, police, events, story: { showNarrative() {} }, state: { health: 100, money: 500 },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)), onBusted: () => busted++ });
  const officer = { id: 'cop', police: true, holder: { position: { x: 28, z: 9 }, rotation: { y: Math.PI } } };
  wanted.addHeat(70, 'resume');
  const env = { player: { x: 28, z: 0 }, driving: null, speed: 0, patrols: [officer] };
  wg.update(0.05, env);
  assert.equal(police.count, 2);
  for (const c of police.cruisers) {
    const d = Math.hypot(c.x - 28, c.z);
    assert.ok(d >= STREET[0] - 1 && d <= STREET[1] + 1, `car ${d.toFixed(0)} m off`);
  }
  for (let t = 0; t < 7; t += 0.05) wg.update(0.05, env);
  assert.equal(police.officers.list.filter(o => o.kind === 'patrol').length, 0, 'the officer beside you has not noticed yet');
  assert.equal(busted, 0);
  assert.equal(wanted.stars, 3);
  for (let t = 0; t < 4; t += 0.05) wg.update(0.05, env);
  assert.ok(police.officers.list.some(o => o.kind === 'patrol'), 'then he does');
});

test('hurting somebody costs more than $40 on the spot and brings a new order first', () => {
  assert.deepEqual([spotFine(500), spotFine(500, true), spotFine(60), spotFine(100, true), spotFine(0, true)], [40, 120, 30, 50, 0]);
  let warned = 0;
  const events = createGameEvents(), said = [];
  const wanted = createWanted({ onChange: c => events.emit('wanted:change', c) });
  const police = { update: () => ({ seen: true, pit: [], say: [{ type: 'order' }] }), vis: () => 1, officers: { list: [], warn: () => warned++ } };
  const wg = createWantedGame({ wanted, police, events, story: { showNarrative: t => said.push(t) }, state: { health: 100, money: 500 },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)), onBusted() {} });
  assert.equal(wg.hurt, false);
  wg.crime({ type: 'assault', report: { seen: false, reported: false }, targetId: 'a' });
  assert.equal(wg.hurt, false, 'nobody knows');
  wg.crime({ type: 'assault', report: { seen: true, reported: true }, targetId: 'a' });
  assert.equal(wg.hurt, true);
  assert.equal(warned, 1);
  wg.update(0.05, { player: { x: 0, z: 0 }, driving: null });
  assert.ok(said.some(t => /You hurt someone/.test(t)));
  events.emit('police:fined', {});
  assert.equal(wg.hurt, false);
});

test('the police keep a stolen car: a street car goes home, one out of traffic goes back', () => {
  const spawns = [{ x: 100, z: 28, heading: 0, occupied: false }];
  const taken = { id: 'car-0', x: 0, z: 0, heading: 1, occupied: false, maxSpeed: 30 };
  const removed = [];
  const lifted = { id: 'traffic-4', x: 2, z: 2, holder: { parent: { remove: h => removed.push(h) } } };
  const owned = { id: 'owned-x', playerOwned: true, x: 0, z: 0 };
  const vehicles = [taken, lifted, owned];
  const recycle = createCarRecycler({ vehicles, traffic: {}, spawns, dealership: {} });
  assert.equal(recycle.impound(taken, { x: 0, z: 0 }), true);
  assert.deepEqual([taken.x, taken.z, taken.maxSpeed], [100, 28, undefined]);
  // Somebody parked on its kerb: it goes to another free one, and never stays outside the station.
  const kerbs = [{ x: 50, z: 28, heading: 0 }, { x: 90, z: 28, heading: 0 }], late = { id: 'car-0', x: 0, z: 0 };
  assert.equal(createCarRecycler({ vehicles: [late, { id: 'x', x: 50, z: 28 }], traffic: {}, spawns: kerbs, dealership: {} }).impound(late, { x: 0, z: 0 }), true);
  assert.equal(late.x, 90);
  assert.equal(recycle.impound(lifted, { x: 0, z: 0 }), true);
  assert.equal(recycle.impound(owned, { x: 0, z: 0 }), false);
  assert.deepEqual(vehicles.map(v => v.id), ['car-0', 'owned-x']);
  assert.equal(removed.length, 1);
});
