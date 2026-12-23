// Every contract task has a thing to work on, and it stands where nobody drives or gets stuck.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HEISTS, heistById } from '../js/heists.js';
import { atRoomTask, JOB_PROPS, propSolid, ROOM_TASKS } from '../js/job-props-plan.js';
import { onRoad } from '../js/heist-route.js';
import { clearOf } from '../js/heist-view.js';
import { gameColliders } from './lib/footprints.mjs';

const walls = gameColliders();
const gap = (x, z, c) => Math.max(Math.abs(x - c.x) - c.hx, Math.abs(z - c.z) - c.hz);

test('each task has a prop in the street or in its room', () => {
  for (const h of HEISTS) for (const [i, s] of h.stages.slice(1, 4).entries()) {
    const props = JOB_PROPS.filter(p => p.heist === h.id && p.task === i);
    if (s.room) { assert.ok(ROOM_TASKS[s.room], `${h.id} ${i}: ${s.room}`); assert.equal(props.length, 0); }
    else assert.equal(props.length, 1, `${h.id} task ${i}`);
  }
});

test('the ring is in front of the prop, clear of it, of walls and of the road', () => {
  for (const p of JOB_PROPS) {
    const ring = heistById(p.heist).stages[p.task + 1], solid = propSolid(p), a = p.turn * Math.PI / 2;
    const away = gap(ring.x, ring.z, solid);
    assert.ok(away > 0.5 && away < 2.2, `${p.id}: ${away.toFixed(2)} m from its ring`);
    assert.ok((ring.x - p.x) * Math.sin(a) + (ring.z - p.z) * Math.cos(a) > 0.5, `${p.id} faces its ring`);
    assert.equal(onRoad(ring.x, ring.z), false, `${p.id}: ring off the road`);
    for (const x of [-1, 1]) for (const z of [-1, 1]) assert.equal(onRoad(p.x + x * solid.hx, p.z + z * solid.hz), false, `${p.id}: off the road`);
    for (const w of walls) {
      const deep = Math.min(w.hx + solid.hx - Math.abs(w.x - p.x), w.hz + solid.hz - Math.abs(w.z - p.z));
      assert.ok(deep < 0.05, `${p.id} stands ${deep.toFixed(2)} m inside a wall`);
    }
  }
});

test('no task is done where its fixer waits', () => {
  for (const h of HEISTS) {
    const meet = h.stages[0];
    for (const s of h.stages.slice(1, 4)) if (!s.room) assert.ok(Math.hypot(s.x - meet.x, s.z - meet.z) > 5, `${h.id}: ${s.title}`);
  }
});

test('a room task starts at its thing, not at the door', () => {
  for (const [file, { stand }] of Object.entries(ROOM_TASKS)) {
    assert.equal(atRoomTask(file, stand.x, stand.z), true);
    assert.equal(atRoomTask(file, 0, 4.23), false, file);
  }
  assert.equal(atRoomTask('Nexus_Cafe', 0, 4), true, 'rooms without a prop have no spot');
});

test('the light column gives way to a camera standing in it', () => {
  assert.equal(clearOf({ x: 0, z: 0 }, { x: 1, z: 1 }), 0);
  assert.equal(clearOf({ x: 0, z: 0 }, { x: 0, z: 20 }), 1);
  assert.equal(clearOf({ x: 0, z: 0 }), 1);
});
