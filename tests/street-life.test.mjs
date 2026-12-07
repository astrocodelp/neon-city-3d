// Headless checks for the street-life simulation. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TrafficSim, PedSim, LINES, ROAD_HALF, CAR_LEN, CAR_WID, V_MAX } from '../js/traffic-sim.js';
import { PED_LOOPS } from '../js/ped-paths.js';

const DT = 1 / 60, SECONDS = 60;

// oriented-box overlap (separating axis test) for two cars
function corners(c, shrink = 0) {
  const l = CAR_LEN / 2 - shrink, w = CAR_WID / 2 - shrink, hx = c.hx, hz = c.hz, rx = -hz, rz = hx;
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [c.x + hx * l * a + rx * w * b, c.z + hz * l * a + rz * w * b]);
}
function overlap(A, B) {
  for (const P of [A, B]) for (let i = 0; i < 4; i++) {
    const p = P[i], q = P[(i + 1) % 4], nx = q[1] - p[1], nz = p[0] - q[0];
    const pa = A.map(v => v[0] * nx + v[1] * nz), pb = B.map(v => v[0] * nx + v[1] * nz);
    if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
  }
  return true;
}
const onRoad = (x, z) => Math.abs(x) <= 90 && Math.abs(z) <= 90 && LINES.some(L => Math.abs(x - L) <= ROAD_HALF || Math.abs(z - L) <= ROAD_HALF);
const inBlock = (x, z) => [-56, 0, 56].some(cx => [-56, 0, 56].some(cz => Math.abs(x - cx) < 22 && Math.abs(z - cz) < 22));

for (const seed of [1, 7, 42, 1234]) {
  test(`cars, seed ${seed}: 60 s with no crash, no teleport, no reversing, on the road`, () => {
    const sim = new TrafficSim({ seed, count: 20 });
    const prev = sim.cars.map(c => ({ x: c.x, z: c.z }));
    let minSpeedSum = 0, maxV = 0, moved = new Array(sim.cars.length).fill(0), redRuns = 0;
    const wasOnEdge = sim.cars.map(c => c.piece.kind === 'edge');
    for (let f = 0; f < SECONDS / DT; f++) {
      // cars about to enter a junction on red
      const before = sim.cars.map(c => ({ kind: c.piece.kind, st: c.piece.kind === 'edge' ? sim.lights.state(c.piece.to, c.piece.d, sim.t) : null, toEnd: c.piece.len - c.s }));
      sim.update(DT);
      sim.cars.forEach((c, k) => {
        if (before[k].kind === 'edge' && c.piece.kind === 'turn' && before[k].st === 'R') redRuns++;
        const d = Math.hypot(c.x - prev[k].x, c.z - prev[k].z);
        assert.ok(d <= V_MAX * DT * 1.05 + 1e-6, `car ${k} jumped ${d.toFixed(3)} m in one frame`);
        if (d > 1e-6) { // moving forward along its heading, never backwards or sideways
          const dot = ((c.x - prev[k].x) * c.hx + (c.z - prev[k].z) * c.hz) / d;
          assert.ok(dot > 0.95, `car ${k} moves against its heading (dot ${dot.toFixed(3)})`);
        }
        assert.ok(Math.abs(Math.hypot(c.hx, c.hz) - 1) < 1e-6);
        for (const [x, z] of corners(c, 0.3)) assert.ok(onRoad(x, z), `car ${k} off the road at ${x.toFixed(1)},${z.toFixed(1)}`);
        moved[k] += d; maxV = Math.max(maxV, c.v); prev[k] = { x: c.x, z: c.z };
      });
      for (let i = 0; i < sim.cars.length; i++) for (let j = i + 1; j < sim.cars.length; j++) {
        const a = sim.cars[i], b = sim.cars[j];
        if (Math.hypot(a.x - b.x, a.z - b.z) > 6) continue;
        assert.ok(!overlap(corners(a), corners(b)), `cars ${i} and ${j} collide at t=${sim.t.toFixed(2)} (${a.piece.id} / ${b.piece.id})`);
      }
    }
    void wasOnEdge; void minSpeedSum;
    assert.equal(redRuns, 0, 'a car entered a junction on red');
    assert.ok(maxV <= V_MAX + 1e-9);
    const stuck = moved.filter(m => m < 20).length;
    assert.ok(stuck <= 2, `${stuck} cars moved less than 20 m in 60 s (gridlock?)`);
  });
}

test('cars stop for the player standing in the lane', () => {
  const sim = new TrafficSim({ seed: 5, count: 20 });
  // put the player 25 m ahead of car 0 in its lane
  const c = sim.cars[0], p = c.piece.at(Math.min(c.piece.len, c.s + 25)), player = { x: p.x, z: p.z };
  let minD = Infinity;
  for (let f = 0; f < 30 / DT; f++) {
    sim.update(DT, player);
    for (const car of sim.cars) minD = Math.min(minD, Math.hypot(car.x - player.x, car.z - player.z));
  }
  assert.ok(minD > CAR_LEN / 2 + 0.5, `a car came within ${minD.toFixed(2)} m of the player`);
});

test('pedestrian loops: on the sidewalk, never on the road', () => {
  assert.equal(PED_LOOPS.length, 18);
  for (const l of PED_LOOPS) for (let i = 0; i < l.pts.length; i += 2) {
    const x = l.pts[i], z = l.pts[i + 1];
    assert.ok(inBlock(x, z), `loop point ${x},${z} is not on a block's sidewalk`);
    assert.ok(!onRoad(x, z), `loop point ${x},${z} is on the road`);
  }
});

for (const seed of [2, 9]) {
  test(`pedestrians, seed ${seed}: 60 s, walk speed, spacing, no teleports, stay on sidewalks`, () => {
    const sim = new PedSim(PED_LOOPS, { seed, count: 24 });
    const prev = sim.peds.map(p => ({ x: p.x, z: p.z }));
    let minGap = Infinity;
    for (let f = 0; f < SECONDS / DT; f++) {
      sim.update(DT);
      sim.peds.forEach((p, k) => {
        const d = Math.hypot(p.x - prev[k].x, p.z - prev[k].z);
        assert.ok(d <= 1.7 * DT + 1e-6, `pedestrian ${k} jumped ${d.toFixed(3)} m`);
        assert.ok(inBlock(p.x, p.z) && !onRoad(p.x, p.z), `pedestrian ${k} left the sidewalk`);
        prev[k] = { x: p.x, z: p.z };
      });
      for (let i = 0; i < sim.peds.length; i++) for (let j = i + 1; j < sim.peds.length; j++)
        if (sim.peds[i].loop === sim.peds[j].loop) minGap = Math.min(minGap, Math.hypot(sim.peds[i].x - sim.peds[j].x, sim.peds[i].z - sim.peds[j].z));
    }
    assert.ok(minGap > 1.0, `two pedestrians on one loop got ${minGap.toFixed(2)} m apart`);
  });
}

test('pedestrians stop for the player', () => {
  const sim = new PedSim(PED_LOOPS, { seed: 3, count: 24 });
  const p0 = sim.peds[0], L = sim.loops[p0.loop], q = sim.at(L, p0.s + 3 * L.dir), player = { x: q.x, z: q.z };
  let minD = Infinity;
  for (let f = 0; f < 20 / DT; f++) { sim.update(DT, player); minD = Math.min(minD, Math.hypot(sim.peds[0].x - player.x, sim.peds[0].z - player.z)); }
  assert.ok(minD > 0.4, `pedestrian walked into the player (${minD.toFixed(2)} m)`);
});
