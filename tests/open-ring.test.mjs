// The ring streets are open: no tower or its collider stands on a road. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { streets, NODES, BLOCKS, outsideCity } from '../js/city-layout.js';
import { harborColliders } from '../js/harbor-plan.js';
import { LOT_ENTRANCES } from '../js/park-plan.js';
import { gameColliders } from './lib/footprints.mjs';
import { router, roadRoute, onRoad } from '../js/heist-route.js';
import { collisionPenalty } from '../js/vehicle-system.js';
import { CAR_SPAWNS } from '../js/car-spawns.js';
import { generateJob, validateJob } from '../js/jobs.js';

const CITY = new URL('../assets/city/', import.meta.url), walls = gameColliders();
const { cells } = JSON.parse(readFileSync(new URL('colliders.json', CITY)));
const gltf = file => { const b = readFileSync(new URL(file, CITY)); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))); };

test('a car drives every street of the ring both ways without a wall', () => {
  for (const s of streets(1)) for (const lane of [-3, 3]) for (let t = s.from; t <= s.to; t += 0.5) {
    const v = s.axis === 'z' ? { x: s.at + lane, z: t, heading: 0 } : { x: t, z: s.at + lane, heading: Math.PI / 2 };
    assert.equal(collisionPenalty(v, walls, [], []), 0, `wall at ${v.x}, ${v.z}`);
  }
});

test('the wall round the city is closed, and is the end of the drivable ground', () => {
  const closed = walls.concat(harborColliders());         // on the quay a parapet and posts stop the cars
  for (let t = -140; t <= 140; t += 0.5) for (const [x, z, heading] of [[t, -151, 0], [t, 151, 0], [-151, t, 1.57], [151, t, 1.57]]) {
    // the two ways into the parking lot are open on purpose; tests/park.test.mjs proves that the lot itself is closed
    if (x === -151 && LOT_ENTRANCES.some(([a, b]) => z > a && z < b)) continue;
    assert.ok(collisionPenalty({ x, z, heading }, closed, [], []) > 0, `open at ${x}, ${z}`);
  }
});

test('every skyline mesh moved once, and the tool leaves a finished city alone', () => {
  let moved = 0;
  for (const file of readdirSync(CITY).filter(f => /^tile_.*\.glb$/.test(f))) {
    const json = gltf(file), sky = (json.nodes ?? []).filter(n => /NC4 Skyline/.test(n.name || ''));
    if (sky.length || file === 'tile_0_0.glb') assert.equal(json.asset.extras?.ncSkylineShift, -56, file);
    for (const n of sky) { moved++; assert.ok(n.translation[2] < -150, `${file} ${n.name} at z ${n.translation[2]}`); }
  }
  assert.equal(moved, 17);
  assert.match(execFileSync('node', [fileURLToPath(new URL('../tools/open-ring.mjs', import.meta.url))], { encoding: 'utf8' }), /open already/);
});

test('39 far towers have a collider, none of them near a street', () => {
  const towers = cells.filter(c => c.z < -155);
  assert.equal(towers.length, 39);
  for (const c of cells) for (const s of streets(1)) {
    const across = Math.abs((s.axis === 'z' ? c.x : c.z) - s.at) - (s.axis === 'z' ? c.hx : c.hz);
    const along = s.axis === 'z' ? c.z : c.x, half = s.axis === 'z' ? c.hz : c.hx;
    if (along + half > s.from && along - half < s.to && c.top > 2.5 && c.hx > 0.4 && c.hz > 0.4) assert.ok(across >= 6, `${c.x}, ${c.z} stands on a street`);
  }
});

test('the GPS reaches the ring on foot and by car, and prefers the pavement', () => {
  const walk = router(walls), drive = router(walls, true), start = { x: 0, z: 26 };
  for (const [x, z] of [[84, 100], [-133, 0], [118, 133], [-118, -133], [0, -133]]) {
    for (const [name, r] of [['walk', walk], ['drive', drive]]) {
      const got = r.route ? r.route(start, { x, z }) : r(start, { x, z }), path = got.path ?? got;
      assert.ok(path?.length > 1 && !got.partial, `${name} to ${x}, ${z}`);
      const end = path.at(-1);
      assert.ok(Math.hypot(end.x - x, end.z - z) < 4, `${name} ends ${end.x}, ${end.z}`);
    }
  }
  const pts = roadRoute({ x: -140, z: -100 }, { x: 140, z: 100 });
  for (const p of pts.slice(1, -1)) assert.ok(onRoad(p.x, p.z), `${p.x}, ${p.z}`);
});

test('on foot the north gap still leads out between the towers, where a secret waits', () => {
  const path = router(walls)({ x: 28, z: -140 }, { x: 31, z: -186 });
  assert.ok(!path.partial && outsideCity(path.at(-1).x, path.at(-1).z));
});

test('tile addresses carry the version, or an old cache keeps the towers on the road', () => {
  assert.match(readFileSync(new URL('../js/world.js', import.meta.url), 'utf8'), /versioned\('assets\/city\/tile_'/);
});

test('parked cars stand free on all four sides of the ring', () => {
  const ring = CAR_SPAWNS.filter(c => Math.max(Math.abs(c.x), Math.abs(c.z)) > 130); // the ring street is at 140
  assert.equal(ring.length, 4);
  for (const c of ring) assert.equal(collisionPenalty(c, walls, CAR_SPAWNS.filter(o => o !== c), []), 0, `${c.x}, ${c.z}`);
});

test('jobs send the player to the ring too, and every place they use passes the job check', () => {
  assert.equal(BLOCKS.length, 25); assert.equal(NODES.size, 36);
  const outer = new Set();
  for (let seed = 1; seed <= 400; seed++) {
    const job = generateJob(seed, { origin: { x: 60, z: 60 } });
    assert.deepEqual(validateJob(job), []);
    for (const s of job.stages) if (Math.max(Math.abs(s.x), Math.abs(s.z)) > 100) outer.add(job.template);
  }
  assert.ok(outer.size >= 2, [...outer].join());
});
