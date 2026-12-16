// Collider data checked against the city geometry (footprints-truth.json), not against itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { PED_LOOPS } from '../js/ped-paths.js';
import { HEISTS } from '../js/heists.js';
import { doors } from '../js/interiors.js';
import { LINES, ROAD_HALF } from '../js/traffic-sim.js';
import { colliderFile, gameColliders, loadTruth, insideBox, faceGap, coverage } from './lib/footprints.mjs';

const data = colliderFile();
const walls = gameColliders();
const truth = loadTruth();

test('colliders.json is the v2 generated file and names its source tiles', () => {
  assert.equal(data.version, 2);
  assert.match(data.generator, /tools\/gen_colliders\.py/);
  const tiles = readdirSync(new URL('../assets/city/', import.meta.url)).filter(f => /^tile_.*\.glb$/.test(f)).sort();
  assert.deepEqual([...data.sourceTiles].sort(), tiles);
  const manifest = JSON.parse(readFileSync(new URL('../assets/city/city-manifest.json', import.meta.url), 'utf8'));
  const { min, max } = manifest.world;
  for (const c of data.cells) {
    assert.ok(c.x - c.hx >= min[0] && c.x + c.hx <= max[0] && c.z - c.hz >= min[2] && c.z + c.hz <= max[2], 'box outside the world');
  }
});

test('colliders cover at least 99% of the building walls in the tile geometry', () => {
  assert.ok(truth.cells.length > 10000, 'truth bitmap looks empty');
  const share = coverage(walls, truth);
  assert.ok(share >= 0.99, `only ${(share * 100).toFixed(2)}% of truth cells are covered`);
});

test('every building of all 25 blocks is solid', () => {
  // Each block holds four buildings, one per quadrant around its centre (x, z = -112..112 step 56).
  for (let bx = -112; bx <= 112; bx += 56) for (let bz = -112; bz <= 112; bz += 56) {
    for (const [dx, dz] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) {
      assert.ok(walls.some(c => insideBox(bx + dx, bz + dz, c)), `building at (${bx + dx}, ${bz + dz}) has no collider`);
    }
  }
});

test('sidewalks stay free: no pedestrian loop point lies in a collider grown by 0.35 m', () => {
  const bad = [];
  for (const loop of PED_LOOPS) for (let i = 0; i < loop.pts.length; i += 2) {
    const x = loop.pts[i], z = loop.pts[i + 1];
    if (walls.some(c => insideBox(x, z, c, 0.35))) bad.push([x, z]);
  }
  assert.deepEqual(bad, []);
});

test('roads stay free along every traffic lane', () => {
  for (const L of LINES) for (let t = LINES[0]; t <= LINES[3]; t += 1) {
    for (const off of [-ROAD_HALF + 0.5, 0, ROAD_HALF - 0.5]) {
      for (const [x, z] of [[L + off, t], [t, L + off]]) assert.ok(!walls.some(c => insideBox(x, z, c)), `road (${x}, ${z}) blocked`);
    }
  }
});

test('doors and contract stages are on open ground, doors face a building', () => {
  const points = [...doors.map(d => ({ ...d, what: 'door ' + d.name })),
    ...HEISTS.flatMap(h => h.stages.map((s, i) => ({ ...s, what: `${h.id} stage ${i}` })))];
  for (const p of points) {
    // Some rings sit right against a facade (the GPS then uses their street-side approach point).
    assert.ok(!walls.some(c => insideBox(p.x, p.z, c, 0.2)), `${p.what} is inside a collider`);
    assert.ok(!truth.hit(p.x, p.z), `${p.what} is on a building wall`);
  }
  for (const d of doors) {
    const gap = Math.min(...walls.map(c => faceGap(d.x, d.z, c)));
    assert.ok(gap < 5, `door ${d.name} is ${gap.toFixed(1)} m from the nearest facade`);
  }
});
