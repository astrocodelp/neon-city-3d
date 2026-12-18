import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPolice, roadPoint } from '../js/police-system.js';
import { roadRoute } from '../js/heist-route.js';
import { LINES, ROAD_HALF } from '../js/traffic-sim.js';

const rngFrom = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const onRoad = (x, z) => LINES.some(L =>
  (Math.abs(x - L) <= ROAD_HALF + 0.01 && Math.abs(z) <= 90.01) ||
  (Math.abs(z - L) <= ROAD_HALF + 0.01 && Math.abs(x) <= 90.01));

test('roadPoint keeps a kerbside target exact and pulls an off-road target to the kerb', () => {
  const kerb = { x: 4, z: 23.6 };
  assert.ok(Math.hypot(roadPoint(kerb).x - kerb.x, roadPoint(kerb).z - kerb.z) < 1e-9);
  const inside = roadPoint({ x: 0, z: 0 });
  assert.equal(onRoad(inside.x, inside.z), true);
  assert.ok(Math.hypot(inside.x, inside.z) > 20, 'a courtyard target is not driven to directly');
});

test('cruisers stop behind a vehicle instead of driving through it', () => {
  const police = createPolice({ roadRoute, random: rngFrom(4) });
  const cruiser = police.add(28, 40, Math.PI);
  const obstacle = { x: 28, z: 20, heading: Math.PI, speed: 0 };
  const player = { x: 28, z: 0, speed: 0, driving: true, health: 100 };
  let minGap = Infinity;
  for (let t = 0; t < 20; t += 0.05) {
    police.update(0.05, { stars: 2, player, obstacles: [obstacle] });
    minGap = Math.min(minGap, Math.hypot(cruiser.x - obstacle.x, cruiser.z - obstacle.z));
  }
  assert.ok(minGap >= 3.2, `cruiser kept a ${minGap.toFixed(2)} m gap`);
  assert.ok(cruiser.z > obstacle.z, 'did not pass the obstacle');
});

test('a cruiser pulls up short of a pedestrian instead of running them down', () => {
  const police = createPolice({ roadRoute, random: rngFrom(4) });
  const cruiser = police.add(28, 80, Math.PI);
  const player = { x: 4, z: 23.6, speed: 0, driving: false, health: 100 };
  let minDistance = Infinity;
  for (let t = 0; t < 20; t += 0.05) {
    police.update(0.05, { stars: 3, player });
    minDistance = Math.min(minDistance, Math.hypot(cruiser.x - player.x, cruiser.z - player.z));
  }
  assert.ok(minDistance >= 4, `closest approach was ${minDistance.toFixed(2)} m`);
  assert.equal(onRoad(cruiser.x, cruiser.z), true);
});

test('multiple cruisers stay on roads, out of buildings and out of each other', () => {
  const walls = JSON.parse(readFileSync(new URL('../assets/city/colliders.json', import.meta.url), 'utf8')).cells
    .filter(c => c.top >= 2.5 && c.hx >= 0.4 && c.hz >= 0.4);
  const police = createPolice({ roadRoute, random: rngFrom(9) });
  const player = { x: 28, z: 0, speed: 0, driving: false, health: 100 };
  let closestPair = Infinity;
  for (let t = 0; t < 45; t += 0.05) {
    player.x = 28 + Math.sin(t * 0.3) * 20;
    player.z = Math.cos(t * 0.3) * 20;
    police.update(0.05, { stars: 5, player });
    for (const c of police.cruisers) {
      assert.equal(onRoad(c.x, c.z), true, `cruiser left the road at ${c.x.toFixed(1)},${c.z.toFixed(1)}`);
      assert.equal(walls.some(w => Math.abs(c.x - w.x) < w.hx + 1 && Math.abs(c.z - w.z) < w.hz + 1), false,
        'cruiser drove through a building');
    }
    for (let i = 0; i < police.cruisers.length; i++) {
      for (let j = i + 1; j < police.cruisers.length; j++) {
        const a = police.cruisers[i], b = police.cruisers[j];
        closestPair = Math.min(closestPair, Math.hypot(a.x - b.x, a.z - b.z));
      }
    }
  }
  assert.equal(police.count, 4);
  assert.ok(closestPair > 3, `cruisers came within ${closestPair.toFixed(2)} m of each other`);
});