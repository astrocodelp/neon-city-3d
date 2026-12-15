import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../js/game.js', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../assets/city/city-manifest.json', import.meta.url), 'utf8'));
function movementHarness() {
  const body = source.match(/\/\/ ---- movement ----\n[\s\S]*?const EYE = 1\.7;/);
  assert.ok(body);
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${body[0]}\n;globalThis.api = { PLAYER_SPAWN, buildColliders, collide, colliders: () => colliders };`, context);
  context.api.buildColliders(manifest);
  return context.api;
}
test('flat road and sidewalk pieces are not movement walls', () => {
  const { colliders } = movementHarness();
  const walls = colliders();
  assert.ok(walls.length > 0);
  for (const p of manifest.pieces) {
    if (!/^NC\d+_Block/.test(p.n) || p.r < 1.5 || p.y > 5) continue;
    assert.ok(!walls.some(c => c.name === p.n), `${p.n} became a wall`);
  }
});
test('spawn is not inside or touching a solid collider', () => {
  const { PLAYER_SPAWN, collide, colliders } = movementHarness();
  for (const c of colliders()) {
    const clearance = Math.hypot(PLAYER_SPAWN.x - c.x, PLAYER_SPAWN.z - c.z) - c.r - 0.5;
    assert.ok(clearance >= 0, `spawn trapped by ${c.name}`);
  }
  assert.deepEqual(Array.from(collide(PLAYER_SPAWN.x, PLAYER_SPAWN.z)), [PLAYER_SPAWN.x, PLAYER_SPAWN.z]);
});
test('W, A, S and D each move the player at least one metre', () => {
  const { PLAYER_SPAWN, collide } = movementHarness();
  for (const [dx, dz] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) {
    const [x, z] = collide(PLAYER_SPAWN.x + dx, PLAYER_SPAWN.z + dz);
    assert.ok(Math.hypot(x - PLAYER_SPAWN.x, z - PLAYER_SPAWN.z) > 0.99,
      `direction (${dx}, ${dz}) blocked`);
  }
});
test('solid buildings remain collision-checked', () => {
  const { collide, colliders } = movementHarness();
  const tower = colliders().find(c => c.r >= 15);
  assert.ok(tower);
  const [x] = collide(tower.x + tower.r, tower.z);
  assert.ok(x >= tower.x + tower.r + 0.5 - 1e-6);
});
