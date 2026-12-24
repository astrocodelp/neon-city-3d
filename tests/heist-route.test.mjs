// GPS routes checked against the city geometry (footprints-truth.json, rasterised from the
// tiles) and against the traffic lattice, not against the collider set the router itself uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { router, roadRoute, routeLength, smooth, onRoad, guidance } from '../js/heist-route.js';
import { HEISTS, createHeistSystem } from '../js/heists.js';
import { doors } from '../js/interiors.js';
import { PED_LOOPS } from '../js/ped-paths.js';
import { LINES, ROAD_HALF, LANE } from '../js/traffic-sim.js';
import { gameColliders, loadTruth } from './lib/footprints.mjs';

const walls = gameColliders();
const truth = loadTruth();
const walk = router(walls), drive = router(walls, true);
const stages = HEISTS.flatMap(h => h.stages.map((s, i) => ({ ...s, label: `${h.id} stage ${i}` })));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Colliders grown by 0.4 m, rasterised once at 0.1 m so the 0.25 m segment sampling stays fast.
// The picture reaches past the river in the west (js/park-plan.js): every wall has to lie inside it.
const GROW = 0.4, R = 0.1, ORG = -240, GN = 4800;
const grown = new Uint8Array(GN * GN);
for (const c of walls) {
  const a = Math.max(0, Math.ceil((c.x - c.hx - GROW - ORG) / R)), b = Math.min(GN - 1, Math.floor((c.x + c.hx + GROW - ORG) / R));
  const p = Math.max(0, Math.ceil((c.z - c.hz - GROW - ORG) / R)), q = Math.min(GN - 1, Math.floor((c.z + c.hz + GROW - ORG) / R));
  for (let k = p; k <= q; k++) grown.fill(1, k * GN + a, k * GN + b + 1);
}
const nearWall = (x, z) => grown[Math.round((z - ORG) / R) * GN + Math.round((x - ORG) / R)] === 1;

// Every 0.25 m of every segment (the first one included) must miss the real buildings; it must
// also keep 0.4 m from colliders, except right at a start that is itself that close to a wall.
function crossings(path) {
  const start = path[0], hugging = nearWall(start.x, start.z), out = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], n = Math.max(1, Math.ceil(dist(a, b) / 0.25));
    for (let k = 0; k <= n; k++) {
      const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n;
      if (truth.hit(x, z)) out.push(`building at ${x.toFixed(1)},${z.toFixed(1)}`);
      else if (nearWall(x, z) && !(hugging && Math.hypot(x - start.x, z - start.z) < 1)) out.push(`wall within 0.4 m at ${x.toFixed(1)},${z.toFixed(1)}`);
    }
  }
  return out;
}

const sidewalk = [];
for (const loop of PED_LOOPS) for (let i = 0; i < loop.pts.length; i += 2) sidewalk.push({ x: loop.pts[i], z: loop.pts[i + 1] });
const starts = Array.from({ length: 200 }, (_, k) => sidewalk[Math.floor(k * sidewalk.length / 200)]);

// Our own processor time, so that a busy machine does not count as a slow route.
const cpu = since => { const { user, system } = process.cpuUsage(since); return (user + system) / 1000; };
test('200 sidewalk starts reach all 30 contract stages without touching a building', () => {
  let ms = 0, n = 0;
  const failures = [];
  for (const s of stages) {
    const goal = s.approach || s;
    for (const start of starts) {
      const t0 = process.cpuUsage();
      const path = walk(start, goal);
      ms += cpu(t0); n++;
      const where = `${s.label} from ${start.x},${start.z}`;
      if (path.length < 2 || path.partial) { failures.push(`${where}: no route`); continue; }
      if (dist(path.at(-1), s) > 2) failures.push(`${where}: ends ${dist(path.at(-1), s).toFixed(1)} m away`);
      const bad = crossings(path);
      if (bad.length) failures.push(`${where}: ${bad[0]}`);
    }
  }
  assert.deepEqual(failures.slice(0, 5), []);
  assert.ok(ms / n < 5, `routes take ${(ms / n).toFixed(2)} ms on average`);
});

test('walking routes are smoothed polylines, not staircases', () => {
  for (const s of stages) {
    const path = walk({ x: 0, z: 26 }, s.approach || s);
    assert.ok(path.length <= 24, `${s.label}: ${path.length} vertices`);
    // Distance along the route is never shorter than the straight line, and not absurdly longer.
    assert.ok(routeLength(path) >= dist(path[0], path.at(-1)) - 1e-6);
    assert.ok(routeLength(path) < 3 * dist({ x: 0, z: 26 }, s) + 30, `${s.label}: detour`);
  }
});

test('the router never comes back empty from any sidewalk or road point', () => {
  const target = { x: 84, z: 66 };
  for (const p of sidewalk) assert.ok(walk(p, target).length > 1, `sidewalk ${p.x},${p.z}`);
  for (const L of LINES) for (let t = -90; t <= 90; t += 6) {
    for (const p of [{ x: L + LANE, z: t }, { x: t, z: L - LANE }]) {
      assert.ok(walk(p, stages[1]).length > 1, `road ${p.x},${p.z} on foot`);
      assert.ok(drive(p, target).length > 1, `road ${p.x},${p.z} driving`);
    }
  }
});

test('driving routes stay on the road lattice except for the last 8 m', () => {
  const roadStarts = [];
  for (let k = 0; k < 100; k++) {
    const L = LINES[k % 4], t = -84 + (k * 37) % 169, side = k % 2 ? LANE : -LANE;
    roadStarts.push(k % 3 ? { x: L + side, z: t } : { x: t, z: L + side });
  }
  const goals = [...stages.filter(s => s.kind === 'getaway'), ...stages.filter(s => onRoad(s.x, s.z))];
  for (const start of roadStarts) for (const goal of goals) {
    for (const path of [drive(start, goal), roadRoute(start, goal)]) {
      assert.ok(path.length > 1);
      assert.ok(dist(path.at(-1), goal) < 2, 'driving route stops short');
      const total = routeLength(path);
      let along = 0;
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i], d = dist(a, b), n = Math.max(1, Math.ceil(d / 0.5));
        for (let k = 0; k <= n; k++) {
          const s = along + d * k / n;
          if (s > total - 8) break;
          const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n;
          assert.ok(onRoad(x, z), `off road at ${x.toFixed(1)},${z.toFixed(1)} from ${start.x},${start.z} to ${goal.x},${goal.z}`);
        }
        along += d;
      }
    }
  }
});

test('roadRoute follows road centre lines through junctions', () => {
  const path = roadRoute({ x: 4, z: 23.6 }, { x: 84, z: 66 });
  assert.deepEqual(path[1], { x: 4, z: 28 });
  for (let i = 2; i < path.length - 1; i++) {
    const a = path[i - 1], b = path[i];
    assert.ok((a.x === b.x && LINES.includes(a.x)) || (a.z === b.z && LINES.includes(a.z)), 'leg is not along a road');
  }
  // Manhattan-shortest over the lattice: 4 m to the road, then 80 east and 38 south.
  assert.equal(Math.round(routeLength(path)), Math.round(4.4 + 80 + 38));
});

test('a goal sealed off from the start gives a partial route, not an empty one', () => {
  const ring = [{ x: 0, z: -12, hx: 12, hz: 1, top: 9 }, { x: 0, z: 12, hx: 12, hz: 1, top: 9 },
    { x: -12, z: 0, hx: 1, hz: 12, top: 9 }, { x: 12, z: 0, hx: 1, hz: 12, top: 9 }];
  const r = router(ring);
  const path = r({ x: 40, z: 40 }, { x: 0, z: 0 });
  assert.ok(path.length > 1);
  assert.equal(path.partial, true);
  assert.ok(dist(path.at(-1), { x: 0, z: 0 }) < 16);
});

test('smooth pulls the string only where the shortcut is clear and not dearer', () => {
  const pts = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1 }, { x: 2, z: 2 }];
  assert.deepEqual(smooth(pts, (a, b) => dist(a, b)), [pts[0], pts[4]]);
  assert.deepEqual(smooth(pts, (a, b) => (a.x !== b.x && a.z !== b.z ? Infinity : dist(a, b))), [pts[0], pts[2], pts[4]]);
});

test('targets against a facade carry a walkable approach point', () => {
  for (const p of [...stages, ...doors]) {
    if (walk.free(p.x, p.z)) continue;
    assert.ok(p.approach, `${p.label || p.name} needs an approach point`);
    assert.ok(walk.free(p.approach.x, p.approach.z) && dist(p, p.approach) <= 2);
  }
  for (const s of stages) if (s.room) assert.ok(doors.some(d => d.file === s.room && s.x === d.x && s.z === d.z));
});

test('paid saves cannot be reset or replayed',()=>{
 const h=createHeistSystem(),id=HEISTS[0].id;
 h.restore({activeId:id,progress:{[id]:{status:'active',rewarded:2500,stage:5}}});
 assert.equal(h.active(),null);assert.equal(h.abandon(id),false);assert.equal(h.accept(id),false);
});

test('getaway guidance prefers a free car, names a theft and asks for the stars first', () => {
  const s = HEISTS[0].stages[4];
  const h = { stage: () => s, stars: 0 }, player = { x: 0, z: 0 };
  const taken = { x: 20, z: 0, occupied: true }, free = { x: 60, z: 0, occupied: false };
  const go = (car, cars) => guidance(h, player, car, cars, null, [], false);
  assert.equal(go(null, [taken, free]).target, free);
  assert.equal(go(null, [taken, free]).action, 'Get in the marked car');
  assert.equal(go(null, [taken, { x: 200, z: 0 }]).action, 'Steal the marked car');
  assert.equal(go(null, [{ ...taken, playerOwned: true }, free]).action, 'Get in the marked car');
  assert.equal(go(null, [{ ...taken, model: 'CityBus' }]).action, 'Steal the marked bus');
  assert.equal(go(null, [{ ...free, model: 'Bike' }]).action, 'Get on the marked motorcycle');
  assert.equal(go({}, []).action, 'Stop in the gold ring');
  h.stars = 2;
  assert.deepEqual(go({}, []), { target: s, action: 'Lose the police first', key: '2 stars' });
});

test('a contract task is done on foot, not from the driver seat', () => {
  const h = createHeistSystem();
  h.accept(HEISTS[1].id);
  const s0 = h.stage();
  h.begin(s0.x, s0.z);
  const task = h.stage();
  assert.equal(task.kind, 'objective');
  assert.equal(h.block(task.x, task.z, { inVehicle: true }), 'on-foot');
  assert.equal(h.canInteract(task.x, task.z, { inVehicle: true }), false);
  assert.equal(h.canInteract(task.x, task.z, { inVehicle: false }), true);
  assert.equal(guidance(h, { x: 0, z: 0 }, true, [], null, [], false).action, 'Park and get out');
});
