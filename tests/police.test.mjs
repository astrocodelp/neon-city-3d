import test from 'node:test';
import assert from 'node:assert/strict';
import { createPolice, cruisersForStars, spawnCandidates, pickSpawn, createCruiserViews, SEE_DIST, PIT_DIST } from '../js/police-system.js';
import { LINES } from '../js/traffic-sim.js';
import { roadRoute } from '../js/heist-route.js';

// Real road lattice (traffic-sim LINES) and the real router; only the player and cruisers are plain objects.
const rngFrom = (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(7);
const make = (extra = {}) => createPolice({ roadRoute, random: rngFrom, ...extra });
const player = (x = 28, z = 0, extra = {}) => ({ x, z, speed: 10, driving: true, health: 100, ...extra });
const onRoadLine = p => LINES.some(L => Math.abs(p.x - L) < 1e-6 || Math.abs(p.z - L) < 1e-6);
const step = (police, seconds, ctx, dt = 0.05) => { let r; for (let t = 0; t < seconds - 1e-9; t += dt) r = police.update(dt, ctx); return r; };

test('cruiser count follows stars: 0-1 none, then stars-1 up to 4', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(cruisersForStars), [0, 0, 1, 2, 3, 4]);
  for (const [stars, count] of [[0, 0], [1, 0], [2, 1], [3, 2], [4, 3], [5, 4]]) {
    const police = make();
    step(police, 12, { stars, player: player() });
    assert.equal(police.count, count, `${stars} stars`);
    assert.equal(police.cruisers.filter(c => c.mode === 'chase').length, count);
  }
});

test('spawn points are on road lines, 60-90 m away, and prefer out-of-view spots', () => {
  const p = player(0, 0);
  const cands = spawnCandidates(p);
  assert.ok(cands.length > 10);
  for (const c of cands) {
    assert.ok(onRoadLine(c), 'on a road line');
    assert.ok(c.distance >= 59.9 && c.distance <= 90.1, `distance ${c.distance}`);
  }
  // the spawner never picks a visible spot when a hidden one exists
  const visible = (x, z) => z < 0; // pretend everything south is on screen
  for (let i = 0; i < 20; i++) assert.ok(pickSpawn(p, { random: rngFrom, visible }).z >= 0);
  const born = [];
  const police = make({ spawn: c => { born.push({ x: c.x, z: c.z }); return null; } });
  step(police, 5, { stars: 3, player: p, visible });
  assert.equal(police.count, 2);
  assert.equal(born.length, 2);
  for (const c of born) { assert.ok(Math.hypot(c.x, c.z) >= 59.9 && Math.hypot(c.x, c.z) <= 90.1); assert.ok(c.z >= 0 && onRoadLine(c)); }
});

test('cruisers re-plan every 0.5 s along real roads and close in on the player', () => {
  let plans = 0;
  const counting = (a, b) => { plans++; return roadRoute(a, b); };
  const police = make({ roadRoute: counting });
  const pl = player(28, 0, { speed: 0 });
  step(police, 1.5, { stars: 2, player: pl });
  assert.equal(police.count, 1);
  const c = police.cruisers[0];
  const d0 = Math.hypot(c.x - pl.x, c.z - pl.z);
  plans = 0;
  step(police, 2, { stars: 2, player: pl });
  assert.ok(plans >= 3 && plans <= 5, `about 4 plans in 2 s, got ${plans}`);
  step(police, 25, { stars: 2, player: pl });
  assert.ok(Math.hypot(c.x - pl.x, c.z - pl.z) < Math.min(d0, 8), 'cruiser reached the player');
});

test('line of sight is distance < 45 m and reports seenByPolice', () => {
  const police = make();
  const car = police.add(28 + SEE_DIST - 1, 0);
  // Changed on purpose: a sighting used to count on the first frame, now it takes a moment to be sure.
  assert.equal(police.update(0.05, { stars: 2, player: player(28, 0, { speed: 0 }) }).seen, false, 'not on the first frame');
  let seen = false;
  for (let t = 0; t < 2 && !seen; t += 0.05) { // held in place: the spot is off the road and it would drive away
    Object.assign(car, { x: 28 + SEE_DIST - 1, z: 0, speed: 0, heading: 0 });
    seen = police.update(0.05, { stars: 2, player: player(28, 0, { speed: 0 }) }).seen;
  }
  assert.equal(seen, true, 'within 2 s');
  const far = make();
  far.add(28 + SEE_DIST + 3, 0);
  assert.equal(far.update(0.05, { stars: 2, player: player(28, 0, { speed: 0 }) }).seen, false);
  const blocked = make();
  blocked.add(30, 0);
  assert.equal(blocked.update(0.05, { stars: 2, player: player(28, 0, { speed: 0 }), losBlocked: () => true }).seen, false);
});

test('search: unseen cruisers head for the last known position, not the live player', () => {
  const police = make();
  police.add(28, 40);
  const pl = player(28, 0, { speed: 0 });
  police.update(0.05, { stars: 2, player: pl });           // seen at 40 m: last known = (28, 0)
  assert.deepEqual(police.lastKnown, { x: 28, z: 0 });
  const away = { ...pl, x: -84, z: 84 };                     // player teleports far away, out of sight
  step(police, 8, { stars: 2, player: away });
  assert.deepEqual(police.lastKnown, { x: 28, z: 0 }, 'did not learn the new position');
  assert.ok(police.unseenFor >= 6);
});

test('PIT contact slows the player and hurts, once per cooldown; parked players are not rammed', () => {
  const police = make();
  const c = police.add(28, 2, Math.PI);
  c.speed = 8;
  const r = police.update(0.05, { stars: 2, player: player(28, 0, { speed: 12 }) });
  assert.equal(r.pit.length, 1);
  assert.ok(r.pit[0].slow < 1 && r.pit[0].damage > 0);
  assert.equal(police.update(0.05, { stars: 2, player: player(28, 0, { speed: 12 }) }).pit.length, 0, 'cooldown');
  const parked = make(); const p2 = parked.add(28, 2); p2.speed = 0;
  assert.equal(parked.update(0.05, { stars: 2, player: player(28, 0, { speed: 0 }) }).pit.length, 0);
  assert.ok(PIT_DIST === 2.5);
  const farAway = make(); farAway.add(28, 4).speed = 8;
  assert.equal(farAway.update(0.05, { stars: 2, player: player(28, 0, { speed: 12 }) }).pit.length, 0, '4 m is not contact');
});

// The arrest is made by people now: it used to be a hidden 2 s timer near a parked cruiser, and at
// 3 stars with low health it was instant.
const outcomeOf = (police, seconds, ctx) => {
  for (let t = 0; t < seconds; t += 0.05) { const r = police.update(0.05, ctx); if (r.outcome) return { at: t, outcome: r.outcome, busted: r.busted }; }
  return null;
};

test('stopped beside a cruiser at 2 or 3 stars: the crew gets out and the arrest takes its time', () => {
  for (const stars of [2, 3]) {
    const police = make(); police.add(28, 6);
    const end = outcomeOf(police, 30, { stars, player: player(28, 0, { speed: 0, heading: 0 }) });
    assert.equal(end?.busted, true, `${stars} stars`);
    assert.ok(end.at > 6 && end.at < 20, `after ${end.at.toFixed(1)} s`);
  }
});

test('driving off ends the arrest, and one star never ends in a cell', () => {
  const police = make(); police.add(28, 6);
  const stopped = player(28, 0, { speed: 0, heading: 0 });
  for (let t = 0; t < 30 && !police.arresting; t += 0.05) police.update(0.05, { stars: 3, player: stopped });
  assert.equal(police.arresting, true);
  step(police, 1.5, { stars: 3, player: { ...stopped, speed: 9 } });
  assert.equal(police.arresting, false);
  const one = make(); one.add(28, 6);
  assert.equal(outcomeOf(one, 20, { stars: 1, player: stopped })?.busted || false, false);
});

test('low health at 3 stars makes the arrest quicker, never instant', () => {
  const time = health => { const police = make(); police.add(28, 5); return outcomeOf(police, 30, { stars: 3, player: player(28, 0, { driving: false, speed: 0, health }) }).at; };
  const weak = time(20), fit = time(100);
  assert.ok(weak > 3, `weak: ${weak}`);
  assert.ok(weak < fit, `${weak} < ${fit}`);
});

test('sim: a stationary player on foot at 2 stars is eventually busted, never stuck', () => {
  const police = make();
  const still = player(28, 0, { driving: false, speed: 0, health: 100 });
  let bustedAt = null;
  for (let t = 0; t < 120 && bustedAt === null; t += 0.05) if (police.update(0.05, { stars: 2, player: still }).busted) bustedAt = t;
  assert.notEqual(bustedAt, null, 'a parked cruiser must not keep a standing player "seen" forever');
  assert.ok(police.count >= 1);
});

test('cruisers drop out and despawn at 0 stars, and extra cruisers leave when stars fall', () => {
  const police = make();
  const pl = player(28, 0);
  step(police, 14, { stars: 5, player: pl });
  assert.equal(police.count, 4);
  step(police, 0.2, { stars: 3, player: pl });
  assert.equal(police.cruisers.filter(c => c.mode === 'chase').length, 2);
  assert.equal(police.cruisers.filter(c => c.mode === 'leave').length, 2);
  step(police, 25, { stars: 0, player: pl });
  assert.equal(police.count, 0, 'all gone after leaving');
});

test('cruiser views are pooled, strobe red/blue and dispose cleanly (no WebGL)', async () => {
  const made = [];
  class Obj { constructor() { this.position = { set: (x, y, z) => Object.assign(this.position, { x, y, z }) }; this.rotation = {}; this.children = []; this.visible = true; }
    add(...c) { this.children.push(...c); } clone() { return new Obj(); } }
  const THREE = { BoxGeometry: class {}, MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } }, Group: Obj, Mesh: class extends Obj { constructor(g, m) { super(); this.material = m; } } };
  const scene = { added: [], add(o) { this.added.push(o); } };
  const views = createCruiserViews({ scene, THREE, loadModel: async () => ({ scene: new Obj() }) });
  await views.init();
  assert.equal(scene.added.length, 4, 'four pooled cruisers, no more');
  const police = createPolice({ roadRoute, random: rngFrom, spawn: c => { const v = views.spawn(c); made.push(v); return v; } });
  step(police, 12, { stars: 5, player: player() });
  assert.equal(police.count, 4);
  const holders = scene.added.filter(h => h.visible);
  assert.equal(holders.length, 4);
  const bar = h => h.children.filter(c => c.material);
  const seenColours = new Set();
  for (const t of [0, 0.13, 0.26, 0.4]) { police.cruisers[0].view.sync(police.cruisers[0], t); const [r, b] = bar(holders.find(h => h.position.x === police.cruisers[0].x)); seenColours.add(r.visible + ':' + b.visible); }
  assert.deepEqual([...seenColours].sort(), ['false:true', 'true:false']);
  police.clear();
  assert.equal(scene.added.filter(h => h.visible).length, 0);
  assert.equal(views.spawn({ x: 0, z: 0, heading: 0 }) !== null, true, 'slots are reusable after clear');
});

test('patrols are eyes only while there are stars, and nothing is tested while calm and unarmed', () => {
  const patrol = { id: 'ped-0', x: 28, z: 10, yaw: Math.PI };
  let walls = 0;
  const police = make();
  const ctx = stars => ({ stars, player: player(28, 0, { speed: 0, driving: false }), patrols: [patrol], losBlocked: () => { walls++; return false; } });
  step(police, 2, ctx(0));
  assert.equal(walls, 0);
  assert.equal(step(police, 2, { ...ctx(0), armed: true }).seen, false, 'no hunt without stars');
  assert.ok(police.vis('ped-0') > 0.5, 'but the officer does see the weapon');
  assert.equal(step(police, 2, ctx(1)).seen, true);
});

test('a patrol on foot knows a walker from afar but a passing car only close by', () => {
  const at = (z, driving) => step(make(), 3, { stars: 1, player: player(28, 0, { speed: 0, driving }), patrols: [{ id: 'ped-0', x: 28, z, yaw: Math.PI }] }).seen;
  assert.equal(at(25, false), true);
  assert.equal(at(25, true), false);
  assert.equal(at(8, true), true);
});

test('a look car drives to the scene, waits, and leaves without touching anybody', () => {
  const police = make();
  const look = { x: 28, z: 28 };
  const pl = player(-84, -84, { speed: 0 });
  let arrived = false;
  for (let t = 0; t < 45 && !look.done; t += 0.05) {
    police.update(0.05, { stars: 1, player: pl, look });
    const c = police.cruisers[0];
    if (c && Math.hypot(c.x - look.x, c.z - look.z) < 8) arrived = true;
  }
  assert.ok(look.done);
  assert.ok(arrived, 'it reached the scene');
  police.update(0.05, { stars: 1, player: pl, look });
  assert.ok(police.cruisers.every(c => c.mode === 'leave'));
});

