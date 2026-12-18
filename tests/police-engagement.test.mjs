import test from 'node:test';
import assert from 'node:assert/strict';
import { moveActor, react } from '../js/street-life.js';

const actor = (id, x = 0, z = 0) => ({
  id, police: true, holder: { position: { x, z }, rotation: {} },
});
const free = (x, z) => [x, z];
const player = { x: 5, z: 0 };

test('only officers assigned to the incident pursue; the rest return to patrol', () => {
  const actors = [0, 1, 2, 3].map(i => ({ ...actor('cop-' + i), engage: i === 0 }));
  for (const a of actors) {
    moveActor(a, { x: 0, z: 0 }, player, 30, 0.1, free, [], actors);
  }
  assert.equal(actors[0].intent, 'fight');
  for (const a of actors.slice(1)) assert.notEqual(a.intent, 'fight', a.id);
});

test('a directly provoked officer fights even when not assigned, then stands down', () => {
  const a = { ...actor('provoked'), engage: false };
  react(a, () => 0);
  assert.equal(a.intent, 'fight');
  moveActor(a, { x: 0, z: 0 }, player, 30, 0.1, free);
  assert.equal(a.intent, 'fight', 'being shot is not ignored just because another officer is assigned');
  for (let i = 0; i < 100; i++) moveActor(a, { x: 0, z: 0 }, player, 30, 0.1, free);
  assert.notEqual(a.intent, 'fight', 'direct provocation expires');
  assert.equal(a.provoked, false);
});

test('officers converging on one point spread out instead of stacking', () => {
  const actors = [0, 1, 2, 3].map(i => ({ ...actor('crowd-' + i), engage: true }));
  for (let i = 0; i < 40; i++) {
    for (const a of actors) moveActor(a, { x: 0, z: 0 }, player, 30, 0.05, free, [], actors);
  }
  let closest = Infinity;
  for (let i = 0; i < actors.length; i++) for (let j = i + 1; j < actors.length; j++) {
    const a = actors[i].holder.position, b = actors[j].holder.position;
    closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
  }
  assert.ok(closest > 0.5, `closest officers are ${closest.toFixed(2)} m apart`);
});