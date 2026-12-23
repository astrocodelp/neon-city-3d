// The city plan: counts per phase, lookups against slow loops, and the same answers as the old code
// on today's map. Run: node --test tests/
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as city from '../js/city-layout.js';
import { TrafficSim, signalLayout, LINES, ROAD_HALF, rng } from '../js/traffic-sim.js';
import { roadPoint, spawnCandidates } from '../js/police-system.js';
import { collisionPenalty } from '../js/vehicle-system.js';

const { setPhase, streets, NODES, DIRS, step, hasEdge, nodeAt } = city;
afterEach(() => setPhase(city.PHASE));

const metres = () => streets().reduce((sum, s) => sum + s.to - s.from, 0);
const directed = () => [...NODES.values()].flatMap(n => [0, 1, 2, 3].filter(d => step(n, d)).map(d => [n, d]));
// straight or right, left only when neither exists: the rule of traffic-sim.js
const exits = (n, d) => { const out = [d, (d + 1) % 4].filter(e => step(n, e)); return out.length ? out : [(d + 3) % 4].filter(e => step(n, e)); };
function points(count, seed, lo = -190, hi = 320) {
  const random = rng(seed), out = [];
  // whole and half metres often, so the kerbs and ends themselves are tested
  for (let k = 0; k < count; k++) { const p = () => { const v = lo + random() * (hi - lo); return k % 2 ? Math.round(v * 2) / 2 : v; }; out.push([p(), p()]); }
  return out;
}

test('the shipped map has the ring, and the core keeps the old lines and junction ids', () => {
  assert.equal(city.PHASE, 1);
  assert.equal(city.phase(), 1);
  setPhase(0);
  assert.deepEqual(LINES, [-84, -28, 28, 84]);
  assert.equal(ROAD_HALF, 6);
  const old = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) old.push(`${i},${j}`);
  assert.deepEqual([...NODES.keys()], old, 'the order feeds the traffic seed');
  for (const n of NODES.values()) {
    assert.deepEqual([n.x, n.z], [LINES[n.i], LINES[n.j]]);
    assert.equal(n.degree, (n.i > 0) + (n.i < 3) + (n.j > 0) + (n.j < 3));
  }
});

for (const [phase, nodes, length, signals, blocks] of [[0, 16, 1344, 40, 9], [1, 36, 3360, 112, 25], [2, 54, 4760, 142, 32]]) {
  test(`phase ${phase}: ${nodes} junctions, ${length} m, ${signals} signals, no dead end`, () => {
    setPhase(phase);
    assert.equal(NODES.size, nodes);
    assert.equal(metres(), length);
    assert.equal(signalLayout().length, signals);
    assert.equal(city.BLOCKS.length, blocks);
    assert.equal(city.edgeMidpoints().length, length / 56);
    for (const n of NODES.values()) {
      assert.ok(n.degree >= 2, `junction ${n.i},${n.j} is a dead end`);
      assert.equal(nodeAt(n.i, n.j), n);
    }
    for (const [n, d] of directed()) {
      const m = step(n, d);
      assert.deepEqual([m.x, m.z], [n.x + DIRS[d][0] * 56, n.z + DIRS[d][1] * 56]);
      assert.equal(step(m, (d + 2) % 4), n, 'every street runs both ways');
      assert.ok(exits(m, d).length, `nowhere to go from ${m.i},${m.j} heading ${d}`);
    }
  });

  test(`phase ${phase}: lookups equal a slow loop over the streets`, () => {
    setPhase(phase);
    const covers = (s, x, z, r, open) => {
      const [across, along] = s.axis === 'z' ? [x, z] : [z, x], gap = Math.abs(across - s.at);
      return (open ? gap < r : gap <= r) && along >= s.from - r && along <= s.to + r;
    };
    for (const [x, z] of points(20000, 11 + phase)) {
      const at = `${x}, ${z}`;
      for (const pad of [0, 3.5]) assert.equal(city.onRoad(x, z, pad), streets().some(s => covers(s, x, z, 6 + pad, true)), `onRoad ${at} pad ${pad}`);
      assert.equal(city.verticalAt(x, z), streets().find(s => s.axis === 'z' && covers(s, x, z, 6))?.at, `verticalAt ${at}`);
      assert.equal(city.horizontalAt(x, z), streets().find(s => s.axis === 'x' && covers(s, x, z, 6))?.at, `horizontalAt ${at}`);
      const crossing = [...NODES.values()].some(n => { const a = Math.abs(x - n.x), b = Math.abs(z - n.z); return a <= 10 && b <= 10 && (a >= 6 || b >= 6); });
      assert.equal(city.nearCrossing(x, z), crossing, `nearCrossing ${at}`);
      const block = city.BLOCKS.find(b => Math.abs(x - b.x) <= b.hx && Math.abs(z - b.z) <= b.hz) || null;
      assert.equal(city.blockAt(x, z), block, `blockAt ${at}`);
      assert.equal(city.inAlley(x, z), Boolean(block) && Math.abs(x - block.x) < block.hx - 4.5 && Math.abs(z - block.z) < block.hz - 4.5, `inAlley ${at}`);
    }
  });

  test(`phase ${phase}: blocks stay off the streets, every street has a pavement and lies in PLAY`, () => {
    setPhase(phase);
    for (const b of city.BLOCKS) for (const s of streets()) {
      const [x0, x1, z0, z1] = s.axis === 'z' ? [s.at - 6, s.at + 6, s.from - 6, s.to + 6] : [s.from - 6, s.to + 6, s.at - 6, s.at + 6];
      assert.ok(b.x + b.hx <= x0 || b.x - b.hx >= x1 || b.z + b.hz <= z0 || b.z - b.hz >= z1, `block ${b.id} covers ${s.axis}=${s.at}`);
    }
    for (const s of streets()) for (let t = s.from; t <= s.to; t += 1) {
      const [x, z] = s.axis === 'z' ? [s.at, t] : [t, s.at];
      assert.equal(city.edgePenalty(x, z), 0, `street point ${x}, ${z} is out of play`);
      const sides = [-1, 1].map(side => city.hasPavement(s.axis, s.at, side, t));
      assert.ok(sides[0] || sides[1], `no pavement at ${x}, ${z}`);
      for (const side of [-1, 1]) {
        const touches = city.BLOCKS.some(b => {
          const [c, h, o, w] = s.axis === 'z' ? [b.x, b.hx, b.z, b.hz] : [b.z, b.hz, b.x, b.hx];
          return Math.abs(c - side * h - (s.at + side * 6)) < 1e-9 && Math.abs(t - o) - w <= 12;
        });
        assert.equal(city.hasPavement(s.axis, s.at, side, t), touches, `hasPavement ${s.axis}=${s.at} side ${side} at ${t}`);
      }
    }
  });

  test(`phase ${phase}: traffic drives it for five minutes without a crash or a jam`, () => {
    setPhase(phase);
    const sim = new TrafficSim({ seed: 7, count: 20 }), stopped = sim.cars.map(() => 0);
    let closest = Infinity, longest = 0;
    for (let f = 0; f < 300 * 30; f++) {
      sim.update(1 / 30);
      sim.cars.forEach((c, k) => {
        stopped[k] = c.v < 0.1 ? stopped[k] + 1 / 30 : 0; longest = Math.max(longest, stopped[k]);
        assert.ok(city.onRoad(c.x, c.z), `car ${k} left the road at ${c.x}, ${c.z}`);
        for (let j = 0; j < k; j++) closest = Math.min(closest, Math.hypot(c.x - sim.cars[j].x, c.z - sim.cars[j].z));
      });
    }
    assert.ok(closest > 2.3, `two cars came within ${closest.toFixed(2)} m`);
    assert.ok(longest < 40, `a car stood for ${longest.toFixed(0)} s`);
  });
}

test('phase 2 is one network: a car can get from any lane to any other', () => {
  setPhase(2);
  const all = directed(), id = (n, d) => `${n.i},${n.j},${d}`, back = new Map();
  assert.equal(all.length, 170);
  const forward = ([n, d]) => { const m = step(n, d); return exits(m, d).map(e => [m, e]); };
  for (const e of all) for (const f of forward(e)) back.set(id(...f), [...(back.get(id(...f)) || []), e]);
  const reach = next => { const seen = new Set([id(...all[0])]), queue = [all[0]]; while (queue.length) for (const f of next(queue.pop())) if (!seen.has(id(...f))) { seen.add(id(...f)); queue.push(f); } return seen.size; };
  assert.equal(reach(forward), 170);
  assert.equal(reach(e => back.get(id(...e)) || []), 170);
});

// What the GPS used while the city was the core only.
const coreRoad = (x, z) => LINES.some(L => (Math.abs(x - L) < ROAD_HALF && Math.abs(z) <= 90) || (Math.abs(z - L) < ROAD_HALF && Math.abs(x) <= 90));

test('the core gives the answers of the code it replaced', () => {
  setPhase(0);
  for (const [x, z] of points(6000, 5, -130, 130)) {
    const p = { x, z }, old = roadPoint(p), at = `${x}, ${z}`;
    assert.deepEqual(city.clampToRoad(p), { x: old.x, z: old.z }, `clampToRoad ${at}`);
    assert.equal(city.onRoad(x, z), coreRoad(x, z), `onRoad ${at}`);
    assert.equal(city.edgePenalty(x, z), Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - 109), `edgePenalty ${at}`);
  }
  const place = s => [s.x, s.z, s.heading, s.distance].map(v => (Math.round(v * 1e6) / 1e6 || 0)).join();
  for (const [x, z] of points(200, 6, -90, 90)) {
    // the police spawner also used 12 m past the last junction; the layout stops at the junction
    const old = spawnCandidates({ x, z }).filter(s => Math.abs(s.x) <= 84 && Math.abs(s.z) <= 84);
    assert.deepEqual(city.roadSpots({ x, z }, 60, 90).map(place).sort(), old.map(place).sort());
  }
});

test('road searches respect the merged blocks of phase 2', () => {
  setPhase(2);
  assert.equal(city.onRoad(196, -84), false);
  assert.equal(city.onRoad(28, 168), false);
  assert.equal(hasEdge(5, 0, 0), false);
  assert.deepEqual(city.clampToRoad({ x: 10, z: 166 }), { x: 10, z: 145.1 }, 'the market square has no street through it');
  const inFair = city.projectToRoad({ x: 200, z: -90 });
  assert.deepEqual([inFair.x, inFair.z, inFair.axis, inFair.at, inFair.d], [200, -140, 'x', -140, 50]);
  // x = 252 has a gap from -28 to 140, x = 140 is two list entries that touch
  assert.equal(city.sameStreet({ x: 252, z: -60 }, { x: 252, z: 170 }), false);
  assert.equal(city.sameStreet({ x: 252, z: -60 }, { x: 252, z: -100 }), true);
  assert.equal(city.sameStreet({ x: 140, z: 0 }, { x: 140, z: 250 }), true);
  assert.equal(city.sameStreet({ x: 140, z: 0 }, { x: 84, z: 0 }), false);
  assert.equal(city.sameStreet({ x: 196, z: -100 }, { x: 196, z: -60 }), false);
  for (const s of city.roadSpots({ x: 200, z: -90 }, 60, 90)) assert.ok(city.onRoad(s.x, s.z));
});

test('segmentEnds: the junctions ahead and behind', () => {
  setPhase(1);
  const ends = p => city.segmentEnds(p).map(n => [n.x, n.z]);
  assert.deepEqual(ends({ x: 84, z: 100 }), [[84, 84], [84, 140]]);
  assert.deepEqual(ends({ x: -139, z: -140 }), [[-140, -140], [-84, -140]]);
  assert.deepEqual(ends({ x: 28, z: -28 }), [[28, -28]]);
  assert.deepEqual(ends({ x: 28, z: 141 }), []);
  assert.deepEqual(ends({ x: 30, z: 40 }), []);
  for (const [x, z] of points(500, 3)) {
    const found = city.segmentEnds(city.projectToRoad({ x, z }));
    assert.ok(found.length === 1 || found.length === 2, `${x}, ${z}`);
  }
});

test('a car crosses every seam of the drivable area, and is stopped at its edge', () => {
  const drive = (x0, z0, x1, z1) => {
    for (let k = 0; k <= 200; k++) {
      const v = { x: x0 + (x1 - x0) * k / 200, z: z0 + (z1 - z0) * k / 200, heading: Math.atan2(x1 - x0, z1 - z0) };
      assert.equal(collisionPenalty(v, [], [], []), 0, `stopped at ${v.x}, ${v.z}`);
    }
  };
  assert.equal(collisionPenalty({ x: 84, z: 112, heading: 0 }, [], [], []), 0, 'no wall at 109 m on the shipped map');
  setPhase(0);
  assert.ok(collisionPenalty({ x: 84, z: 112, heading: 0 }, [], [], []) > 0);
  setPhase(1);
  drive(84, 84, 84, 140); drive(-140, -140, 140, -140);
  assert.ok(collisionPenalty({ x: 84, z: 150, heading: 0 }, [], [], []) > 0);
  setPhase(2);
  drive(-84, 130, -84, 196); drive(-28, 190, -28, 215); drive(-56, 205, -56, 275); drive(60, 210, 100, 210);
  drive(130, 196, 90, 196); drive(84, 140, 84, 250); drive(130, 140, 250, 140); drive(130, -140, 250, -140); drive(130, -28, 250, -28);
  assert.equal(city.outsideCity(-56, 275), false);
  assert.equal(city.outsideCity(-20, 240), true);
});

test('setPhase refills the shared values in place and refuses unknown phases', () => {
  const kept = [NODES, city.BLOCKS, city.PLAY, city.AREAS, city.LANDMARKS, city.MAP_BOUNDS];
  setPhase(2);
  assert.deepEqual([NODES, city.BLOCKS, city.PLAY, city.AREAS, city.LANDMARKS].map(v => v.size ?? v.length), [54, 32, 6, 7, 2]);
  assert.deepEqual(city.MAP_BOUNDS, { x0: -156, x1: 264, z0: -156, z1: 288 });
  for (const bad of [3, -1, NaN, null, '7', '1', 'length']) { setPhase(2); setPhase(bad); assert.equal(city.phase(), city.PHASE); }
  assert.equal(NODES.size, 36);
  assert.deepEqual(kept, [NODES, city.BLOCKS, city.PLAY, city.AREAS, city.LANDMARKS, city.MAP_BOUNDS]);
  assert.equal(city.AREAS.length, 4);
});
