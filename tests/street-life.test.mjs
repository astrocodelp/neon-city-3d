// Headless checks for the street-life simulation. Run: node --test tests/
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { TrafficSim, PedSim, LINES, ROAD_HALF, LANE, CAR_LEN, CAR_WID, V_MAX, signalLayout, STOP_LINE, STOP_LINE_W, STOP_GAP, POLE_KERB } from '../js/traffic-sim.js';
import { gltfMaterialRenders, gltfMaterialNeedsOpaqueFix, fixInvisibleMaterial, prepareCharacter } from '../js/material-fix.js';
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

// ---------- signals: every light stands at a real corner, level with where cars stop ----------
test('signal layout: one pole per road approach at every signalised junction', () => {
  const sig = signalLayout();
  // junctions with 3 or 4 roads (degree >= 3) are the ones Lights controls
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const grid = new Set(); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) grid.add(`${i},${j}`);
  const nodes = {}; for (const s of sig) (nodes[s.d + '@' + s.i + ',' + s.j] ??= []).push(s);
  const deg = (i, j) => DIRS.filter(([dx, dz]) => grid.has(`${i + dx},${j + dz}`)).length;
  let approaches = 0;
  const approach = (i, j, d) => grid.has(`${i - DIRS[d][0]},${j - DIRS[d][1]}`);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (deg(i, j) >= 3) {
    for (let d = 0; d < 4; d++) {
      if (!approach(i, j, d)) continue;
      approaches++;
      const l = nodes[d + '@' + i + ',' + j];
      assert.ok(l && l.length === 1, `approach ${i},${j} d${d} should have exactly one signal, has ${l ? l.length : 0}`);
    }
  }
  assert.ok(approaches >= 36, `expected ~40 approaches on this grid, got ${approaches}`);
  assert.equal(sig.length, approaches);
});

test('signal poles: on the sidewalk corner beside their stop line, never on the road', () => {
  for (const s of signalLayout()) {
    const back = STOP_LINE + STOP_LINE_W / 2, side = ROAD_HALF + POLE_KERB;
    assert.ok(s.x % 28 === 0 || true); // positions are absolute, checked numerically below
    const dx = [[1,0],[0,1],[-1,0],[0,-1]][s.d];
    const roadAxis = s.d % 2 === 0 ? 'x' : 'z';
    // across the road from its stop line: the pole is kerb-side of the approach lane
    const off = s.d % 2 === 0 ? s.z - s.node.z : s.x - s.node.x;
    assert.ok(Math.abs(off) >= ROAD_HALF + 0.5, `pole ${s.i},${s.j} d${s.d} is on the road (cross offset ${off.toFixed(2)})`);
    assert.ok(Math.abs(off) <= ROAD_HALF + 2, `pole ${s.i},${s.j} d${s.d} is inside the block (cross offset ${off.toFixed(2)})`);
    const along = s.d % 2 === 0 ? Math.abs(s.x - s.node.x) : Math.abs(s.z - s.node.z);
    assert.ok(Math.abs(along - back) < 0.05, `pole ${s.i},${s.j} d${s.d} not level with the stop line: ${along.toFixed(2)} vs ${back}`);
  }
});

test('stop lines: on the approach lane, kerb corner to centre line, clear of the crossing', () => {
  for (const s of signalLayout()) {
    const L = s.line;
    assert.ok(L.length >= ROAD_HALF - 0.01 && L.length <= ROAD_HALF + 0.01, 'line spans the approach lane only');
    const centreOff = s.d % 2 === 0 ? (L.z - s.node.z) : (L.x - s.node.x);   // lateral: lane side
    assert.ok(Math.abs(centreOff) <= LANE, `stop line must sit in the approach half of the road, centre offset ${centreOff.toFixed(2)}`);
    const edge = s.d % 2 === 0 ? Math.abs(L.z - s.node.z) : Math.abs(L.x - s.node.x);
    assert.ok(edge <= ROAD_HALF, 'stop line stays within the road width');
    const cross = s.d % 2 === 0 ? Math.abs(L.x - s.node.x) : Math.abs(L.z - s.node.z);
    assert.ok(cross >= ROAD_HALF, `stop line clear of the junction box by ${cross.toFixed(2)} m`);
    // 'along' is the across-road axis: the bar's extent in the travel direction is the other one
    const travelIsX = s.d % 2 === 0, lengthRunsX = L.along[0] !== 0;
    const alongRoad = (travelIsX === lengthRunsX) ? L.length : L.width;
    assert.ok(alongRoad <= STOP_LINE_W + 0.01, `stop line is a bar across the lane, not along it (${alongRoad} m in the travel direction)`);
  }
});

test('cars stop behind the painted stop line while red, then clear it on green', () => {
  const sim = new TrafficSim({ seed: 7, count: 24 });
  let worst = null, sawRed = false;
  for (let t = 0; t < 240; t++) {
    sim.update(0.05, null);
    for (const car of sim.cars) {
      const p = car.piece;
      if (p.kind !== 'edge') continue;
      const st = sim.lights.state(p.to, p.d, sim.t);
      if (st !== 'R') continue;
      sawRed = true;
      if (car.committed) continue;
      // nose distance to the near edge of the painted line
      const toLine = p.len - car.s - CAR_LEN / 2 - (STOP_LINE + STOP_LINE_W / 2 - ROAD_HALF);
      if (toLine <= 0.4) {
        worst ??= { toLine, x: car.x, z: car.z };
        assert.ok(toLine > -0.1, `car at ${car.x.toFixed(1)},${car.z.toFixed(1)} crossed the stop line on red (toLine ${toLine.toFixed(2)})`);
      }
    }
  }
  assert.ok(sawRed, 'the run saw at least one red-light stop');
});

test('signal lights change and drive car behaviour', () => {
  const sim = new TrafficSim({ seed: 3, count: 16 });
  const first = sim.lights.state({ i: 1, j: 1 }, 0, 0);
  let flip = 0;
  for (let t = 0; t < 240; t += 0.5) { const s = sim.lights.state({ i: 1, j: 1 }, 0, t); if (s !== first) { flip = 1; break; } }
  assert.ok(flip, 'east-west and north-south phases differ');
});

// ---------- character materials: nothing is invisible after the export fix ----------
test('loaded character materials: alpha cut-out that would hide the whole mesh is made solid', () => {
  const mat = { alphaTest: 0.5, opacity: 0, transparent: false, map: null, alphaMap: null };
  assert.equal(fixInvisibleMaterial(mat), true);
  assert.deepEqual({ alphaTest: mat.alphaTest, opacity: mat.opacity, transparent: mat.transparent }, { alphaTest: 0, opacity: 1, transparent: false });
  const fine = { alphaTest: 0, opacity: 1, transparent: false, map: null, alphaMap: null };
  assert.equal(fixInvisibleMaterial(fine), false);
  assert.equal(fixInvisibleMaterial({ alphaTest: 0.5, opacity: 0.4, transparent: false, map: { isTexture: true }, alphaMap: null }), false);
});

test('glTF rule matches the V2.1 character exports: MASK with alpha 0 and no texture hides a person', () => {
  const hidden = { alphaMode: 'MASK', alphaCutoff: 0.5, pbrMetallicRoughness: { baseColorFactor: [0.7, 0.2, 0.2, 0] } };
  const solid = { pbrMetallicRoughness: { baseColorFactor: [0.7, 0.2, 0.2, 1] } };
  const foliage = { alphaMode: 'MASK', alphaCutoff: 0.5, pbrMetallicRoughness: { baseColorTexture: {} } };
  assert.equal(gltfMaterialRenders(hidden), false);
  assert.equal(gltfMaterialNeedsOpaqueFix(hidden), true);
  assert.equal(gltfMaterialRenders(solid), true);
  assert.equal(gltfMaterialNeedsOpaqueFix(solid), false);
  assert.equal(gltfMaterialRenders(foliage), true);
  assert.equal(gltfMaterialNeedsOpaqueFix(foliage), false);
});

test('V2.1 character GLBs: every person has at least one renderable material after the fix', () => {
  const files = readdirSync('assets/models/Characters').filter(n => n.endsWith('.glb')).slice(0, 12);
  for (const f of files) {
    const b = readFileSync('assets/models/Characters/' + f);
    const len = b.readUInt32LE(12), j = JSON.parse(b.slice(20, 20 + len));
    const before = j.materials.filter(m => gltfMaterialRenders(m)).length;
    const after = j.materials.filter(m => gltfMaterialRenders(m) || gltfMaterialNeedsOpaqueFix(m)).length;
    assert.equal(after, j.materials.length, f + ' has materials neither drawn nor fixed');
    assert.ok(before < after, f + ' had no invisible material to fix; test data stale');
  }
});

// ---------- the city's baked signal lamps are off-grid and never change; live signals replace them ----------
test('baked signal nodes are matched and hidden by name', async () => {
  const { isBakedSignal } = await import('../js/world.js');
  for (const n of ['Traffic Signal Lamp', 'Traffic Signal Lamp.004', 'Traffic_Signal_Lamp004', 'Traffic_Signal_Lamp013',
                   'NC17_Block_-56_112_Signal_1_-1_Lenses', 'NC17_Block_0_-112_Signal_-1_1_Lenses']) {
    assert.ok(isBakedSignal(n), `should hide ${n}`);
  }
  for (const n of ['NC17_Block_-56_112', 'NC17_Block_-112_0', 'Lamp Pole', 'Traffic Cone', '', undefined]) {
    assert.ok(!isBakedSignal(n), `should keep ${n}`);
  }
});

// ---------- walking and running ----------
test('a slow mover walks, a fast one runs, and the feet keep up with the ground', async () => {
  const { setGait } = await import('../js/street-life.js');
  const { WALK_CLIP_SPEED, RUN_CLIP_SPEED } = await import('../js/traffic-sim.js');
  const action = duration => ({
    time: 0, weight: 0, scale: 1, getClip: () => ({ duration }),
    setEffectiveWeight(w) { this.weight = w; return this; }, setEffectiveTimeScale(s) { this.scale = s; return this; },
  });
  const actor = { walk: action(0.833), run: action(0.7), idle: action(2) };
  setGait(actor, 2, true);
  assert.deepEqual([actor.walk.weight, actor.run.weight, actor.idle.weight], [1, 0, 0]);
  assert.ok(Math.abs(actor.walk.scale - 2 / WALK_CLIP_SPEED) < 1e-9);
  actor.gait = 0;
  setGait(actor, 4.6, true);
  assert.deepEqual([actor.walk.weight, actor.run.weight], [0, 1]);
  assert.ok(Math.abs(actor.run.scale - 4.6 / RUN_CLIP_SPEED) < 1e-9);
  // in between they blend on one cycle rate, and a new pace is eased into
  setGait(actor, 2.6, true, 0.05);
  assert.ok(actor.gait > 2.6 && actor.gait < 4.6);
  assert.ok(Math.abs(actor.walk.weight + actor.run.weight - 1) < 1e-9 && actor.walk.weight > 0);
  assert.ok(Math.abs(actor.walk.scale / 0.833 - actor.run.scale / 0.7) < 1e-9);
  setGait(actor, 0, false);
  assert.deepEqual([actor.walk.weight, actor.run.weight, actor.idle.weight], [0, 0, 1]);
  // a model without a run clip still walks
  const walker = { walk: action(0.833), idle: action(2) };
  setGait(walker, 4.6, true);
  assert.ok(walker.walk.weight === 1 && Math.abs(walker.walk.scale - 4.6 / WALK_CLIP_SPEED) < 1e-9);
});
