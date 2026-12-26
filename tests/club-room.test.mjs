import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/three.module.js';
import { createClubRoom, DECK, FLOOR, PODIUMS } from '../js/club-room.js';
import { createDance } from '../js/club-dance.js';
import { ROOM_TASKS } from '../js/job-props-plan.js';

// The name on the light wall is drawn on a canvas; nothing here looks at it.
globalThis.document ??= { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
const build = quality => createClubRoom({ quality });
const boxes = room => { room.userData.solids.updateMatrixWorld(true); return room.userData.solids.children.map(m => new T.Box3().setFromObject(m)); };
const REACH = .27, free = (all, x, z) => Math.abs(x) <= 5.56 && Math.abs(z) <= 4.56 && !all.some(b => x > b.min.x - REACH && x < b.max.x + REACH && z > b.min.z - REACH && z < b.max.z + REACH);

test('the club is one mesh per material and within a phone-sized budget', () => {
  for (const [quality, most] of [['low', 60000], ['medium', 130000]]) {
    const room = build(quality), meshes = [];
    room.traverse(o => { if (o.isMesh) meshes.push(o); });
    assert.ok(meshes.length <= 20, `${meshes.length} draws`);
    const count = meshes.reduce((s, m) => s + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
    assert.ok(count < most, `${quality}: ${count} triangles`);
    for (const m of meshes) assert.ok(m.geometry.attributes.position.array.every(Number.isFinite), m.name);
  }
});

test('from the door every part of the room can be walked to: floor, bar, VIP table and both podiums', () => {
  const all = boxes(build('low')), key = (i, j) => i + ',' + j, seen = new Set([key(0, 42)]), open = [[0, 42]];
  assert.ok(free(all, 0, 4.2), 'the entrance');
  while (open.length) { const [i, j] = open.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(i + a, j + b); if (!seen.has(k) && free(all, (i + a) / 10, (j + b) / 10)) { seen.add(k); open.push([i + a, j + b]); } } }
  const near = (x, z, r) => [...seen].some(k => { const [i, j] = k.split(',').map(v => v / 10); return Math.hypot(i - x, j - z) <= r; });
  const { stand } = ROOM_TASKS.After_Dark_Nightclub;
  assert.ok(free(all, stand.x, stand.z) && near(stand.x, stand.z, .15), 'the guest list');
  for (const p of PODIUMS) assert.ok(near(p.x, p.z, 1.6));
  assert.ok(near((FLOOR.x0 + FLOOR.x1) / 2, (FLOOR.z0 + FLOOR.z1) / 2, .1) && near(-3.7, .4, .4));
  assert.ok(seen.size / 100 > 35, seen.size / 100 + ' m2');
});

test('a dance moves the arms and gives every bone back', () => {
  const model = new T.Group(), names = { Abdomen: [0, 1], Torso: [0, .2], Head: [0, .5] };
  let parent = model;
  for (const [name, at] of Object.entries(names)) { const b = new T.Bone(); b.name = name; b.position.set(at[0], at[1], 0); parent.add(b); parent = b; }
  const torso = model.getObjectByName('Torso');
  for (const [side, s] of [['L', 1], ['R', -1]]) { let up = torso; for (const [name, x, y] of [['UpperArm', .2 * s, .3], ['LowerArm', 0, -.28], ['Palm', 0, -.26]]) { const b = new T.Bone(); b.name = name + side; b.position.set(x, y, 0); up.add(b); up = b; } }
  model.position.y = DECK;
  const before = [], palm = new T.Vector3(); model.traverse(o => before.push([o, o.quaternion.clone()]));
  const dance = createDance(model, { move: 'high' });
  for (let i = 0; i < 40; i++) { dance.restore(); dance.apply(i / 30); model.getObjectByName('PalmL').getWorldPosition(palm); assert.ok(palm.y > DECK + 1.5 && Number.isFinite(palm.x), 'hands up: ' + palm.y); assert.ok(Math.abs(model.position.y - DECK) < .03); }
  dance.restore();
  for (const [o, q] of before) if (o.isBone) assert.ok(o.quaternion.angleTo(q) < 1e-4, o.name);
});
