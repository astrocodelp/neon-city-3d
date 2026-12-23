import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTAINERS, CONTAINER, HUT, POSTS, PARAPETS, QUAY, harborColliders } from '../js/harbor-plan.js';
import { edgeColliders } from '../js/ring-edge-plan.js';
import { edgePenalty, outsideCity, MAP_BOUNDS } from '../js/city-layout.js';
import { router } from '../js/heist-route.js';
import { collisionPenalty } from '../js/vehicle-system.js';
import { districtAt } from '../js/districts.js';
import { gameColliders, insideBox } from './lib/footprints.mjs';

const walls = gameColliders().concat(edgeColliders());

test('you can walk from the street onto the quay, and to both ends of it', () => {
  const walk = router(walls), start = { x: 75.4, z: -62.5 };
  for (const [x, z] of [[158, -84], [156, -56], [158.5, -96], [158, -120], [158, -45]]) {
    const got = walk.route ? walk.route(start, { x, z }) : walk(start, { x, z }), path = got.path ?? got;
    assert.ok(path?.length > 1 && !got.partial, `no way to ${x}, ${z}`);
    assert.equal(districtAt(x, z).name, 'The Harbor');
    assert.equal(edgePenalty(x, z), 0, 'a game saved here must load here');
  }
});

test('nobody walks off the quay into the water', () => {
  // flood the deck in half metres with the radius of a person
  const radius = 0.45, solid = (x, z) => walls.some(c => insideBox(x, z, c, radius)), seen = new Set(), todo = [[158, -84]];
  while (todo.length) {
    const [x, z] = todo.pop(), key = x + ',' + z;
    if (seen.has(key) || solid(x, z) || x < 152 || x > 240 || z < -170 || z > 0) continue;
    seen.add(key);
    assert.ok(!(x > QUAY.x1 && z < QUAY.z1 - 0.5) && z > QUAY.z0, `in the water at ${key}`);
    for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) todo.push([x + dx, z + dz]);
  }
  assert.ok(seen.size > 2000, 'most of the deck is open');
});

test('a car stops at the quay, wherever it tries', () => {
  for (let z = -133; z <= -35; z += 0.25) assert.ok(collisionPenalty({ x: 150.8, z, heading: Math.PI / 2 }, walls, [], []) > 0, `open at ${z}`);
});

test('nothing on the quay stands in anything else, and it is all on the map', () => {
  const stacks = CONTAINERS.filter(c => c[3] === 0).map(([x, z, turned]) => ({ x, z, hx: (turned ? CONTAINER.long : CONTAINER.wide) / 2, hz: (turned ? CONTAINER.wide : CONTAINER.long) / 2 }));
  const all = [...stacks, HUT];
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= a.hx + b.hx - 0.01 || Math.abs(a.z - b.z) >= a.hz + b.hz - 0.01, `${a.x}, ${a.z} and ${b.x}, ${b.z}`);
  for (const c of CONTAINERS.filter(c => c[3] > 0)) assert.ok(CONTAINERS.some(b => b[0] === c[0] && b[1] === c[1] && b[3] === c[3] - 1), 'a container floats');
  for (const z of POSTS) assert.ok(!PARAPETS.some(([a, b]) => z > a && z < b));
  for (const c of harborColliders().slice(0, 20)) assert.ok(!outsideCity(c.x, c.z));
  assert.ok(MAP_BOUNDS.x1 > QUAY.x1);
});
