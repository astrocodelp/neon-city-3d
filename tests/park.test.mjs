import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BAYS, BENCHES, COURT, GATE, KNEE_WALLS, LAKE, LOT_ENTRANCES, LOTS, PARK, PARK_LAMPS, PARK_LOOPS, TREES, WALK,
  isParkWall, parkColliders,
} from '../js/park-plan.js';
import { edgeColliders, edgeTowers } from '../js/ring-edge-plan.js';
import { edgePenalty, outsideCity, LANDMARKS, MAP_BOUNDS } from '../js/city-layout.js';
import { router, routeLength } from '../js/heist-route.js';
import { createGps } from '../js/gps.js';
import { collisionPenalty } from '../js/vehicle-system.js';
import { PedSim } from '../js/traffic-sim.js';
import { districtAt } from '../js/districts.js';
import { gameColliders, insideBox } from './lib/footprints.mjs';

const walls = gameColliders().concat(edgeColliders()), start = { x: 0, z: 26 };
const walk = router(walls), drive = router(walls, true);
const inLake = (x, z) => ((x - LAKE.x) / LAKE.rx) ** 2 + ((z - LAKE.z) / LAKE.rz) ** 2 < 1;
const inLot = (x, z) => x > LOTS[0].x0 && z > LOTS[0].z0 && z < LOTS[0].z1;
const POINTS = { gate: [-153, 84], court: [-175, 58], shore: [-164, 104], deck: [-184, 88], river: [-203, 84], 'north lawn': [-195, 39], 'south lawn': [-198, 129], lot: [-158, 60] };

test('you can walk from the start to every part of the park, and a game saved there loads there', () => {
  for (const [name, [x, z]] of Object.entries(POINTS)) {
    const path = walk(start, { x, z }), end = path.at(-1);
    assert.ok(path.length > 1 && !path.partial && Math.hypot(end.x - x, end.z - z) < 1.5, `no way to the ${name}`);
    assert.equal(districtAt(x, z)?.name, 'Westgate', name);
    assert.equal(edgePenalty(x, z), 0, name);
    assert.equal(outsideCity(x, z), false, `${name}: the secret beyond the city must not start here`);
  }
});

test('nobody walks into the lake or the river, wherever they come from', () => {
  // flood the park and the ground outside it in half metres, with the radius of a person
  const radius = 0.45, near = walls.filter(c => c.x + c.hx > -262 && c.x - c.hx < -140), seen = new Set(), todo = [[-153, 84]];
  let inside = 0;
  while (todo.length) {
    const [x, z] = todo.pop(), key = x + ',' + z;
    if (seen.has(key) || x < -260 || x > -145 || z < -220 || z > 220 || near.some(c => insideBox(x, z, c, radius))) continue;
    seen.add(key);
    assert.ok(!inLake(x, z), `in the lake at ${key}`);
    assert.ok(x > PARK.x0 || z < PARK.z0 || z > PARK.z1, `in the river at ${key}`);
    assert.ok(x > -229.5, `in the river at ${key}`);
    if (x < PARK.x1 && x > PARK.x0 && z > PARK.z0 && z < PARK.z1) inside++;
    for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) todo.push([x + dx, z + dz]);
  }
  assert.ok(inside > 14000, `only ${inside} spots of the park are open`);
});

test('nobody gets stuck: every open spot has a way out', () => {
  const radius = 0.45, solid = (x, z) => walls.some(c => insideBox(x, z, c, radius)), out = new Set(), todo = [[-153, 84]];
  const near = (x, z) => x > PARK.x0 && x < PARK.x1 - 1 && z > PARK.z0 && z < PARK.z1;
  while (todo.length) {
    const [x, z] = todo.pop(), key = x + ',' + z;
    if (out.has(key) || !near(x, z) || solid(x, z)) continue;
    out.add(key);
    for (const [dx, dz] of [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]]) todo.push([x + dx, z + dz]);
  }
  for (let x = PARK.x0 + 0.5; x < PARK.x1 - 1; x += 0.5) for (let z = PARK.z0 + 0.5; z < PARK.z1; z += 0.5) {
    if (!solid(x, z) && !inLake(x, z)) assert.ok(out.has(x + ',' + z), `shut in at ${x}, ${z}`);
  }
});

test('a car drives into the lot through both gaps, into every bay, and nowhere else', () => {
  const path = drive(start, { x: -155, z: 57 }), end = path.at(-1);
  assert.ok(!path.partial && Math.hypot(end.x + 155, end.z - 57) < 2, 'no way into the lot');
  assert.ok(routeLength(path) < 260);
  for (const [a, b] of LOT_ENTRANCES) for (let x = -146; x >= -156; x -= 0.25) {
    assert.equal(collisionPenalty({ x, z: (a + b) / 2, heading: Math.PI / 2 }, walls, [], []), 0, `gap ${a} shut at ${x}`);
  }
  for (const z of BAYS.z) for (let x = -156; x >= BAYS.x; x -= 0.25) {
    assert.equal(collisionPenalty({ x, z, heading: -Math.PI / 2 }, walls, [], []), 0, `bay ${z} shut at ${x}`);
  }
  for (let z = 34; z < 134; z += 0.25) {
    if (LOT_ENTRANCES.some(([a, b]) => z > a && z < b)) continue;
    assert.ok(collisionPenalty({ x: KNEE_X, z, heading: Math.PI / 2 }, walls, [], []) > 0, `open for a car at ${z}`);
  }
  // flood the lot with the body of a car in any direction: it never leaves
  const free = (x, z) => [0, 0.79, 1.57, 2.36].some(heading => collisionPenalty({ x, z, heading }, walls, [], []) === 0);
  const seen = new Set(), todo = [[-155, 57]];
  while (todo.length) {
    const [x, z] = todo.pop(), key = x + ',' + z;
    if (seen.has(key) || x > -151 || !free(x, z)) continue;
    seen.add(key);
    assert.ok(inLot(x, z), `a car in the park at ${key}`);
    for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) todo.push([x + dx, z + dz]);
  }
  assert.ok(seen.size > 800);
});
const KNEE_X = -150.75;

test('the GPS leads to the park on foot and to its lot by car', () => {
  const gps = createGps({ walk, drive });
  for (const [goal, driving] of [[LANDMARKS.find(l => l.id === 'park'), false], [{ x: -155, z: 57 }, true]]) {
    gps.update(start, { target: { x: goal.x, z: goal.z }, key: 'park ' + driving }, driving, 0);
    const end = gps.path.at(-1);
    assert.ok(Math.hypot(end.x - goal.x, end.z - goal.z) < 3, `${end.x}, ${end.z}`);
  }
  assert.ok(MAP_BOUNDS.x0 < PARK.x0);
});

test('people walk their loop without a tree, a bench or water in the way', () => {
  assert.equal(PARK_LOOPS.length, 2);
  for (const { pts } of PARK_LOOPS) for (let i = 0; i < pts.length; i += 2) {
    const [x, z, u, v] = [pts[i], pts[i + 1], pts[(i + 2) % pts.length], pts[(i + 3) % pts.length]];
    for (let f = 0; f < 1; f += 0.02) {
      const a = x + (u - x) * f, b = z + (v - z) * f;
      assert.ok(!inLake(a, b) && !walls.some(c => insideBox(a, b, c, 0.4)), `${a}, ${b}`);
    }
  }
});

test('the park never fills up: only so many people walk each loop', () => {
  const sim = new PedSim(PARK_LOOPS, { count: 60 });
  sim.peds.forEach(p => { p.loop = -1; });
  const placed = sim.peds.filter(p => sim.relocate(p, () => true)).length;
  assert.equal(placed, PARK_LOOPS.reduce((n, l) => n + l.max, 0));
});

test('nothing stands on the court or on the way to the river, and no tower in the park', () => {
  const court = { x: COURT.x, z: COURT.z, hx: COURT.w / 2, hz: COURT.l / 2 };
  const way = { x: (WALK.x0 + WALK.x1) / 2, z: 84, hx: (WALK.x1 - WALK.x0) / 2, hz: 2 };
  for (const [x, z] of [...TREES, ...BENCHES]) assert.ok(!insideBox(x, z, court, 1) && !insideBox(x, z, way, 0.4) && !inLake(x, z) && !inLot(x, z), `${x}, ${z}`);
  for (const [x, , z] of PARK_LAMPS) assert.ok(!insideBox(x, z, court, 0.2) && !insideBox(x, z, way) && !inLake(x, z), `lamp ${x}, ${z}`);
  assert.ok(edgeTowers().filter(t => t.side.id === 'west').every(t => t.along - t.half > PARK.z1 || t.along + t.half < PARK.z0));
  assert.ok(isParkWall({ x: -151, z: 56, hx: 0.5 }) && isParkWall({ x: -151, z: 112, hx: 0.5 }) && !isParkWall({ x: -151, z: 0, hx: 0.5 }) && !isParkWall({ x: 151, z: 56, hx: 0.5 }));
  for (const z of GATE.posts) assert.ok(!KNEE_WALLS.some(([a, b]) => z > a && z < b));
  for (const c of parkColliders()) assert.ok(c.hx > 0 && c.hz > 0 && c.top > 0);
});
