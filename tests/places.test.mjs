// Every business at its address: reachable on foot and by car, on both maps, signed, and alone in its district.
// js/places-plan.js is the only table; nothing here types a position of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOARDS, DELIVERY, FILES, FRONT_WIDTH, FRONTS, MARKERS, signPose, spotOf } from '../js/places-plan.js';
import { BOUT, createServices, isBank, isService, SERVICES, serviceStation, TRAINING } from '../js/services.js';
import { DEALERSHIP, SHOPS } from '../js/commerce.js';
import { APARTMENTS } from '../js/apartments.js';
import { buildingName } from '../js/building-names.js';
import { createPlaceFronts, crateSolids } from '../js/place-fronts.js';
import { doorRings, doors } from '../js/interiors.js';
import { Matrix4, PerspectiveCamera, Scene } from '../js/three.module.js';
import { districtAt } from '../js/districts.js';
import { blockAt, LANDMARKS, MAP_BOUNDS, NODES, onRoad, streets } from '../js/city-layout.js';
import { CAR_SPAWNS } from '../js/car-spawns.js';
import { PED_LOOPS } from '../js/ped-paths.js';
import { OUTER_PED_LOOPS } from '../js/ped-paths-outer.js';
import { createGps } from '../js/gps.js';
import { routeLength, router } from '../js/heist-route.js';
import { createPlaces, PLACES, standOf } from '../js/outer-places.js';
import { collisionPenalty } from '../js/vehicle-system.js';
import { STREET_SOLIDS } from '../js/street-solids.js';
import { HEISTS } from '../js/heists.js';
import { faceGap, gameColliders, insideBox, loadTruth } from './lib/footprints.mjs';

const walls = gameColliders(), truth = loadTruth(), walk = router(walls.concat(STREET_SOLIDS)), drive = router(walls, true);
const SPAWN = { x: 0, z: 26 }, REACH = 2.4;
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** A point `along` the front and `off` metres before its wall. */
const before = ({ wall, axis, out }, along, off) => (axis === 'x' ? [wall + out * off, along] : [along, wall + out * off]);

test('the doors, the shops and the homes read the one table', () => {
  assert.equal(doors.length, 21);
  assert.deepEqual(doors.map(d => d.file).sort(), [...FILES].sort());
  for (const d of doors) {
    assert.deepEqual({ x: d.x, z: d.z }, spotOf(d.file), d.file);
    assert.match(MARKERS[d.file] ?? '', /^[A-Z$]$/, d.file + ' has a letter on the map');
    assert.equal(d.name, buildingName(d.file));
  }
  for (const [file, home] of Object.entries({ ...SHOPS, ...APARTMENTS })) assert.deepEqual({ x: home.x, z: home.z }, spotOf(file));
  for (const [id, car] of Object.entries(DEALERSHIP)) assert.deepEqual([car.x, car.z, car.heading], [DELIVERY[id].x, DELIVERY[id].z, DELIVERY[id].heading]);
  assert.throws(() => spotOf('Nowhere'));
  // the old addresses are typed nowhere else
  const source = ['interiors', 'commerce', 'apartments', 'game'].map(f => readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8')).join();
  assert.doesNotMatch(source, /-?22\.6|-?20\.1|21\.1/);
});

test('every door is on free pavement before a wall, and away from every other door', () => {
  for (const d of doors) {
    assert.ok(!truth.hit(d.x, d.z) && !walls.some(w => insideBox(d.x, d.z, w)), d.file + ' is not in a wall');
    if (FRONTS[d.file]) {                                  // the doors that stayed are on the kerb line, as they always were
      assert.equal(onRoad(d.x, d.z), false, d.file);
      const near = Math.min(...walls.map(w => faceGap(d.x, d.z, w)));
      assert.ok(near >= 1.4 && near <= 2.6, `${d.file} is ${near.toFixed(2)} m from a wall`);
      for (const o of doors) if (o !== d) assert.ok(gap(o, d) > 10, `${d.file} and ${o.file}`);
    }
  }
});

test('planters, benches and containers are solid and in nobody\'s way', () => {
  assert.ok(STREET_SOLIDS.length > 200);
  const free = (x, z, pad, what) => { const c = STREET_SOLIDS.find(s => insideBox(x, z, s, pad)); assert.ok(!c, `${what} at ${x.toFixed(1)}, ${z.toFixed(1)} is in the solid at ${c?.x}, ${c?.z}`); };
  for (const s of STREET_SOLIDS) {
    assert.ok(!onRoad(s.x, s.z) && s.prop && s.top > .75 && Math.max(s.hx, s.hz) < 4, `${s.x}, ${s.z}`);
    assert.ok(!walls.some(w => insideBox(s.x, s.z, w)), `${s.x}, ${s.z} is no part of a building`);
  }
  for (const d of doors) free(d.x, d.z, .8, d.file);               // the whole ring before the door is free
  for (const p of PLACES) free(standOf(p).x, standOf(p).z, .45, p.id);
  for (const c of CAR_SPAWNS) free(c.x, c.z, 1, 'a parked car');
  for (const c of crateSolids()) free(c.x, c.z, .6, 'a crate');
  for (const [file, f] of Object.entries(FRONTS)) for (const [x, z] of f.bays) free(x, z, 1, file + ' bay');
  for (const { pts } of [...PED_LOOPS, ...OUTER_PED_LOOPS]) for (let i = 0; i < pts.length; i += 2) {
    const [x, z, u, v] = [pts[i], pts[i + 1], pts[(i + 2) % pts.length], pts[(i + 3) % pts.length]], steps = Math.ceil(Math.hypot(u - x, v - z) / .2) || 1;
    for (let n = 0; n <= steps; n++) free(x + (u - x) * n / steps, z + (v - z) * n / steps, .2, 'a walk');
  }
  // a contract point may be at a planter, but you always get close enough to use it
  for (const h of HEISTS) for (const s of h.stages) { const end = walk(SPAWN, s).at(-1); assert.ok(gap(end, s) < 2.5, `${h.id} ${s.kind}: ${gap(end, s).toFixed(1)} m away`); }
});

test('the wall of each front is there and flat for its whole width', () => {
  for (const [file, f] of Object.entries(FRONTS)) for (let s = -FRONT_WIDTH / 2; s <= FRONT_WIDTH / 2; s += .5) {
    assert.ok(!truth.hit(...before(f, f.along + s, .4)), `${file} is free at ${s}`);
    assert.ok([.1, .4, .7, 1].some(d => truth.hit(...before(f, f.along + s, -d))), `${file} has a wall at ${s}`);
  }
});

const goals = [...doors.map(d => ({ name: d.file, x: d.x, z: d.z, approach: d.approach })), ...PLACES.map(p => ({ name: p.id, ...standOf(p) })),
  ...LANDMARKS.map(l => ({ name: l.id, x: l.x, z: l.z, reach: 14 }))];
test('a person walks from the start to every door, place and landmark', () => {
  for (const g of goals) {
    const path = walk(SPAWN, g.approach ?? g);
    assert.ok(path.length > 1 && !path.partial, g.name);
    let at = path[0];
    for (const p of path.slice(1)) {
      const n = Math.max(1, Math.ceil(gap(at, p) / .2));
      for (let i = 1; i <= n; i++) {
        const x = at.x + (p.x - at.x) * i / n, z = at.z + (p.z - at.z) * i / n;
        assert.ok(!walls.some(w => insideBox(x, z, w, .35)), `${g.name}: stuck at ${x.toFixed(1)}, ${z.toFixed(1)}`);
        assert.ok(!STREET_SOLIDS.some(w => insideBox(x, z, w, .45)), `${g.name}: into a planter or a bench at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
      at = p;
    }
    assert.ok(gap(at, g) <= (g.reach ?? REACH), `${g.name}: ends ${gap(at, g).toFixed(1)} m away`);
  }
});

test('a car drives from the start to the kerb of every front', () => {
  for (const [file, f] of Object.entries(FRONTS)) {
    const bay = f.bays[0] ?? [DELIVERY.ridge.x, DELIVERY.ridge.z], path = drive(SPAWN, { x: bay[0], z: bay[1] });
    assert.ok(path.length > 1 && !path.partial, file);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], heading = Math.atan2(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(gap(a, b)));
      for (let k = 1; k <= n; k++) {
        const v = { x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n, heading };
        assert.equal(collisionPenalty(v, walls, [], []), 0, `${file}: wall at ${v.x.toFixed(1)}, ${v.z.toFixed(1)}`);
      }
    }
    assert.ok(gap(path.at(-1), f) < 12, `${file}: the car stops ${gap(path.at(-1), f).toFixed(1)} m away`);
    assert.ok(routeLength(path) < 300, file);
  }
});

test('a car drives every street of the city both ways without a wall', () => {
  assert.ok(NODES.size >= 36);
  for (const s of streets()) for (const lane of [-3, 3]) for (let t = s.from; t <= s.to; t += .5) {
    const v = s.axis === 'z' ? { x: s.at + lane, z: t, heading: 0 } : { x: t, z: s.at + lane, heading: Math.PI / 2 };
    assert.equal(collisionPenalty(v, walls, [], []), 0, `wall at ${v.x}, ${v.z}`);
  }
});

test('the GPS line ends on every door, and both maps can show it', () => {
  for (const d of doors) {
    if (d.approach) assert.ok(gap(d, d.approach) <= 2, d.file);
    for (const driving of [false, true]) {
      const gps = createGps({ walk, drive });
      gps.update(SPAWN, { target: d }, driving, 1);
      const line = gps.ahead(SPAWN);
      assert.ok(line.length > 1 && gap(line.at(-1), d) < .01, d.file);
      if (!driving) assert.equal(gps.lost, false, d.file);
    }
    assert.ok(d.x > MAP_BOUNDS.x0 && d.x < MAP_BOUNDS.x1 && d.z > MAP_BOUNDS.z0 && d.z < MAP_BOUNDS.z1, d.file);
  }
});

test('each moved business is in its own district', () => {
  for (const [file, f] of Object.entries(FRONTS)) assert.equal(districtAt(f.x, f.z)?.name, f.area, file);
  assert.equal(new Set(Object.values(FRONTS).map(f => f.area)).size, Object.keys(FRONTS).length);
});

test('the sign hangs at the door, faces the street and says the name', () => {
  const short = { Ironcomb_Barber: 'IRONCOMB BARBER', Underground_Fight_Club: 'THE PIT' };
  for (const [file, f] of Object.entries(FRONTS)) {
    const s = signPose(file), look = [Math.sin(s.turn), Math.cos(s.turn)];
    assert.ok(gap(s, f) < 6, file);
    assert.ok(!truth.hit(s.x, s.z) || Math.abs((f.axis === 'x' ? s.x : s.z) - f.wall) < .2, file);
    const off = f.axis === 'x' ? look[0] : look[1];
    assert.ok(Math.abs(off - f.out) < 1e-9, file + ' faces the street');
    // null: the name is written in js/building-names.js and nowhere else
    assert.equal(f.sign ?? buildingName(file).toUpperCase(), short[file] ?? buildingName(file).toUpperCase());
  }
});

test('the rings before the doors are one draw call, and each still goes out alone', () => {
  const scene = new Scene(), rings = doorRings(scene, doors), at = new Matrix4();
  const [mesh] = scene.children, size = i => { mesh.getMatrixAt(i, at); return at.elements[0]; };
  assert.equal(scene.children.length, 1);
  assert.equal(mesh.count, doors.length);
  rings[3].visible = false;
  assert.deepEqual([rings[3].visible, size(3), size(4), mesh.visible], [false, 0, 1, true]);
  rings[3].visible = true;
  assert.deepEqual([size(3), at.elements[12], at.elements[14]], [1, doors[3].x, doors[3].z].map(Math.fround));
  for (const ring of rings) ring.visible = false;
  assert.equal(mesh.visible, false, 'nothing near, nothing drawn');
});

// The boards are drawn on a canvas; here any call to it is accepted.
const blank = new Proxy(function () {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : blank), apply: () => blank, set: () => true });
function buildFronts() {
  const before = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => blank }) };
  try { return createPlaceFronts(new Scene()); } finally { if (before) globalThis.document = before; else delete globalThis.document; }
}

test('nothing of a front stands where people walk', () => {
  const at = buildFronts().group.children[0].geometry, p = at.attributes.position, index = at.index;
  const boxes = [];
  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    const of = [0, 1, 2].map(k => (index ? index.getX(i + k) : i + k)), [xs, ys, zs] = ['getX', 'getY', 'getZ'].map(get => of.map(v => p[get](v)));
    if (Math.max(...ys) < .5 || Math.min(...ys) > 2.2) continue;         // paint on the ground, and what hangs over a head
    boxes.push([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]);
  }
  assert.ok(boxes.length > 1000);
  for (const { pts } of [...PED_LOOPS, ...OUTER_PED_LOOPS]) for (let i = 0; i < pts.length; i += 2) {
    const [x, z, u, v] = [pts[i], pts[i + 1], pts[(i + 2) % pts.length], pts[(i + 3) % pts.length]], steps = Math.ceil(Math.hypot(u - x, v - z) / .2) || 1;
    for (let n = 0; n <= steps; n++) {
      const a = x + (u - x) * n / steps, b = z + (v - z) * n / steps;
      if (!Object.values(FRONTS).some(f => Math.hypot(a - f.x, b - f.z) < 9)) continue;
      for (const [x0, x1, z0, z1] of boxes) if (a > x0 - .2 && a < x1 + .2 && b > z0 - .2 && b < z1 + .2) assert.fail(`a walk goes through a front at ${a.toFixed(1)}, ${b.toFixed(1)}`);
    }
  }
});

test('all fronts are three meshes, drawn only for a player who can see one', () => {
  const fronts = buildFronts(), camera = new PerspectiveCamera(), { meshes, triangles, boards } = fronts.stats();
  const drawn = (x, z, tx, tz) => { camera.position.set(x, 2, z); camera.lookAt(tx, 2, tz); camera.updateMatrixWorld(); fronts.update(camera, 720); return fronts.stats().drawn; };
  assert.equal(meshes, 3);
  assert.ok(triangles < 30000, String(triangles));
  assert.deepEqual(boards, [...Object.entries(FRONTS).map(([file, f]) => f.sign ?? buildingName(file).toUpperCase()), ...Object.keys(BOARDS).map(file => buildingName(file).toUpperCase())]);
  // Every door has its own name on its wall; the club has neon tubes (js/neon-signs.js).
  assert.deepEqual([...Object.keys(FRONTS), ...Object.keys(BOARDS), 'After_Dark_Nightclub'].sort(), [...FILES].sort());
  for (const [file, f] of Object.entries(FRONTS)) assert.equal(drawn(f.x + (f.axis === 'x' ? f.out * 8 : 0), f.z + (f.axis === 'z' ? f.out * 8 : 0), f.x, f.z), 3, file);
  assert.equal(drawn(400, 400, 500, 500), 0);
  fronts.dispose();
});

test('the crates stop cars and stand off every walk', () => {
  for (const { x, z, hx, hz } of crateSolids()) {
    assert.ok(!onRoad(x, z), `${x}, ${z}`);
    for (const { pts } of [...PED_LOOPS, ...OUTER_PED_LOOPS]) for (let i = 0; i < pts.length; i += 2) {
      const [a, b, u, v] = [pts[i], pts[i + 1], pts[(i + 2) % pts.length], pts[(i + 3) % pts.length]];
      for (let t = 0; t <= 1; t += .01) assert.ok(Math.abs(a + (u - a) * t - x) > hx + .25 || Math.abs(b + (v - b) * t - z) > hz + .25, `${x}, ${z}`);
    }
  }
});

test('bays, the delivery kerb and the loading spots are free', () => {
  const crossing = (x, z) => [...NODES.values()].some(n => Math.abs(n.x - x) < 9 && Math.abs(n.z - z) < 9);
  const parked = [];
  for (const [file, f] of Object.entries(FRONTS)) {
    for (const [x, z] of f.bays) {
      parked.push({ x, z, file });
      assert.ok(!crossing(x, z), file + ' bay at a junction');
      assert.equal(collisionPenalty({ x, z, heading: f.axis === 'x' ? 0 : Math.PI / 2 }, walls, [], []), 0, file);
      for (const c of CAR_SPAWNS) assert.ok(gap(c, { x, z }) > 5, file);
    }
    const [x, z] = f.loading, block = blockAt(x, z);
    assert.ok(block && block === blockAt(f.x, f.z), file + ': the goods come to the same block');
    assert.ok(!truth.hit(x, z), file);
    const path = walk(SPAWN, { x, z });
    assert.ok(!path.partial && gap(path.at(-1), { x, z }) < 2, file + ': the loading spot is reached on foot');
  }
  for (const [id, d] of Object.entries(DELIVERY)) {
    assert.ok(!crossing(d.x, d.z), id);
    assert.equal(collisionPenalty(d, walls, [], []), 0, id);
    for (const [other, o] of Object.entries(DELIVERY)) if (other !== id) assert.ok(gap(d, o) >= 5, id + ' and ' + other);
  }
});

test('the new places have a worker line, a desk to stand at and the debt menu of a bank', () => {
  const workers = readFileSync(new URL('../js/venue-workers.js', import.meta.url), 'utf8');
  for (const d of doors) assert.ok(workers.includes(`${d.file}: [`), d.file);
  for (const [file, s] of Object.entries(SERVICES)) {
    assert.equal(serviceStation(file, s.counter), s.station);
    assert.equal(serviceStation(file, { x: 5, z: 4 }), undefined);
    assert.ok(Math.hypot(s.counter.x - s.clerk.x, s.counter.z - s.clerk.z) < 2.15 && s.clerk.z < s.desk && s.desk < s.counter.z, file);
    assert.ok(!SHOPS[file] && isService(file));
  }
  assert.ok(isBank('Neon_Bank') && isBank('Meridian_Bank') && !isBank('Neon_Gym'));
});

test('the gym trains once a day and never above full health', () => {
  const s = createServices(), p = { money: 50, health: 60, day: 3 };
  assert.equal(s.train(p).paid, true);
  assert.deepEqual(p, { money: 50 - TRAINING.price, health: 60 + TRAINING.health, day: 3 });
  assert.equal(s.train(p).paid, undefined);
  p.day = 4; p.health = 95;
  s.train(p);
  assert.equal(p.health, 100);
  assert.equal(p.money, 10);
  p.day = 5; p.health = 50;
  assert.equal(s.train(p).paid, undefined, 'too poor');
});

test('a bout is won by timing, costs the stake, and pays once a day', () => {
  const inBand = v => { for (let t = 0; t < 3; t += .01) { const q = v(t); if (q.at > q.from && q.at < q.to) return t; } throw new Error('never in the band'); };
  const fight = (hits) => {
    const s = createServices(() => .5), p = { money: 100, health: 80, day: 2 };
    let now = 10;
    s.fight(p, now);
    assert.equal(p.money, 100 - BOUT.stake);
    let out;
    for (let r = 0; r < 3; r++) {
      const wait = inBand(t => s.view(now + t));
      now += r < hits ? wait : 0;                          // at the start of a round the marker is outside the band
      out = s.fight(p, now);
    }
    assert.equal(out.over, true);
    assert.equal(s.view(now), null);
    assert.equal(s.fight(p, now).paid, undefined, 'one a day');
    return { s, p };
  };
  assert.equal(fight(3).p.money, 100 - BOUT.stake + BOUT.prize);
  assert.equal(fight(2).p.money, 135);
  const lost = fight(1);
  assert.deepEqual([lost.p.money, lost.p.health], [75, 70]);
  const again = createServices();
  again.restore(lost.s.serialize());
  assert.equal(again.fight({ money: 100, health: 80, day: 2 }, 0).paid, undefined, 'a reload is not a second go');
  again.restore({ trained: 'x', fought: -4 });
  assert.deepEqual(again.serialize(), { v: 1, trained: 0, fought: 0 });
});

test('nobody waits in the ring for ever: a round without a strike is lost', () => {
  const s = createServices(() => .5), p = { money: 100, health: 80, day: 2 };
  assert.equal(s.tick(p, 5), null, 'no bout');
  s.fight(p, 10);
  assert.equal(s.tick(p, 10 + BOUT.wait), null);
  let now = 10, out;
  for (let r = 0; r < 3; r++) out = s.tick(p, now += BOUT.wait + .1);
  assert.deepEqual([out.over, out.act, p.money, p.health], [true, 'lost', 75, 70]);
  assert.equal(s.view(now), null);
});

test('an old save hears once that the shops have moved, a new game does not', () => {
  const places = createPlaces();
  places.restore({ v: 1, seen: ['noodles'], looks: 1, daily: { noodles: 2 } });
  assert.equal(places.tellMoved(), true);
  assert.equal(places.tellMoved(), false);
  const saved = places.serialize(), next = createPlaces();
  assert.equal(saved.moved, 1);
  next.restore(saved);
  assert.equal(next.tellMoved(), false);
  assert.deepEqual(next.serialize(), saved);
  next.restore(null);
  assert.equal(next.tellMoved(), true, 'older than the outer places');
  next.restore(null, { fresh: true });
  assert.equal(next.tellMoved(), false);
});
