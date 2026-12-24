import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createColliderGrid } from '../js/collider-grid.js';
import { isHarborWall } from '../js/harbor-plan.js';
import { isParkWall } from '../js/park-plan.js';
import { STREET_SOLIDS } from '../js/street-solids.js';
import { loadTruth, coverage } from './lib/footprints.mjs';

const source = readFileSync(new URL('../js/game.js', import.meta.url), 'utf8');
const footprints = JSON.parse(readFileSync(new URL('../assets/city/colliders.json', import.meta.url), 'utf8'));

// The movement block is pure geometry, so it runs without a browser. fetch is
// stubbed to hand buildColliders the generated footprint file.
function movementHarness() {
  const body = source.match(/\/\/ ---- movement ----\n[\s\S]*?const EYE = 1\.7;/);
  assert.ok(body, 'movement block not found in game.js');
  const context = {
    fetch: async () => ({ ok: true, json: async () => footprints }),
    console: { warn() {} },
    window: {},
    createColliderGrid, isHarborWall, isParkWall, STREET_SOLIDS,
  };
  vm.createContext(context);
  vm.runInContext(
    `${body[0]}\n;globalThis.api = { PLAYER_SPAWN, PLAYER_RADIUS, buildColliders, collide, colliders: () => colliders };`,
    context,
  );
  return context.api;
}

const inside = (x, z, c, pad = 0) =>
  Math.abs(x - c.x) < c.hx + pad && Math.abs(z - c.z) < c.hz + pad;

test('collision uses real building footprints, not the manifest bounding spheres', async () => {
  const { buildColliders, colliders } = movementHarness();
  await buildColliders();
  const walls = colliders();
  // Checked against the wall bitmap rasterised from the tiles, not against a box count.
  const share = coverage(walls, loadTruth());
  assert.ok(share >= 0.99, `colliders cover only ${(share * 100).toFixed(1)}% of the real building walls`);
  for (const c of walls) {
    assert.ok(c.hx > 0 && c.hz > 0 && c.top >= 2.5, 'footprint must be a real obstacle');
    assert.equal(c.r, undefined, 'the old circle radius must be gone');
  }
});

test('the street grid is mostly walkable', async () => {
  const { buildColliders, colliders } = movementHarness();
  await buildColliders();
  const walls = colliders();
  let free = 0;
  let total = 0;
  for (let x = -150; x <= 150; x += 3) {
    for (let z = -150; z <= 150; z += 3) {
      total++;
      if (!walls.some((c) => inside(x, z, c, 0.45))) free++;
    }
  }
  const share = free / total;
  // Every building of the 25 blocks is solid now (about a third of the map), so ~65% is open.
  assert.ok(share > 0.6, `only ${(share * 100).toFixed(1)}% of the map is walkable`);
});

test('spawn is on open street', async () => {
  const { PLAYER_SPAWN, buildColliders, collide, colliders } = movementHarness();
  await buildColliders();
  assert.ok(!colliders().some((c) => inside(PLAYER_SPAWN.x, PLAYER_SPAWN.z, c, 0.45)), 'spawn is inside a building');
  assert.deepEqual(Array.from(collide(PLAYER_SPAWN.x, PLAYER_SPAWN.z)), [PLAYER_SPAWN.x, PLAYER_SPAWN.z]);
});

test('W, A, S and D each move the player at least one metre', async () => {
  const { PLAYER_SPAWN, buildColliders, collide } = movementHarness();
  await buildColliders();
  for (const [dx, dz] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) {
    const [x, z] = collide(PLAYER_SPAWN.x + dx, PLAYER_SPAWN.z + dz);
    assert.ok(Math.hypot(x - PLAYER_SPAWN.x, z - PLAYER_SPAWN.z) > 0.99, `direction (${dx}, ${dz}) blocked`);
  }
});

test('a building face pushes the player out and leaves them outside', async () => {
  const { PLAYER_RADIUS, buildColliders, collide, colliders } = movementHarness();
  await buildColliders();
  const tower = colliders().slice().sort((a, b) => b.top - a.top)[0];
  assert.ok(tower, 'expected a tall building');
  // Step into the middle of the footprint: the solver must return us outside it.
  const [x, z] = collide(tower.x, tower.z);
  assert.ok(!inside(x, z, tower), 'player was left inside the building');
  const gap = Math.max(Math.abs(x - tower.x) - tower.hx, Math.abs(z - tower.z) - tower.hz);
  assert.ok(gap >= PLAYER_RADIUS - 1e-6, 'player was not pushed clear of the wall');
});

test('walking along a wall slides instead of stopping dead', async () => {
  const { buildColliders, collide, colliders } = movementHarness();
  await buildColliders();
  const tower = colliders().slice().sort((a, b) => b.top - a.top)[0];
  // Press into the wall while also moving sideways: the sideways axis must survive.
  const insideX = tower.x + tower.hx * 0.5;
  const target = tower.z + tower.hz + 0.9;
  const [x, z] = collide(insideX, target);
  assert.ok(!inside(x, z, tower), 'player ended up inside the wall');
  assert.ok(Math.abs(z - target) < 1.5, 'sideways movement was swallowed by the wall');
});

test('every contract objective is physically reachable', async () => {
  const { buildColliders, colliders } = movementHarness();
  await buildColliders();
  const walls = colliders();
  const { HEISTS } = await import('../js/heists.js');
  for (const heist of HEISTS) {
    heist.stages.forEach((stage, i) => {
      let reachable = 0;
      for (let a = 0; a < 360; a += 10) {
        for (let r = 0; r <= (stage.radius || 5); r += 0.5) {
          const px = stage.x + r * Math.cos((a * Math.PI) / 180);
          const pz = stage.z + r * Math.sin((a * Math.PI) / 180);
          if (!walls.some((c) => inside(px, pz, c, 0.45))) reachable++;
        }
      }
      assert.ok(reachable > 0, `${heist.id} stage ${i} "${stage.title}" cannot be reached`);
    });
  }
});
