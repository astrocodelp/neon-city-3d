import test from 'node:test';
import assert from 'node:assert/strict';
import { createGps, project, ahead, polylineLength, REROUTE_OFF, REROUTE_OFF_DRIVE, REROUTE_CHIME_EVERY } from '../js/gps.js';
import { layChevrons } from '../js/route-chevrons.js';
import { router } from '../js/heist-route.js';
import { gameColliders } from './lib/footprints.mjs';

const line = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }];

test('project and ahead follow the polyline', () => {
  const p = project(line, { x: 4, z: 2 });
  assert.equal(p.seg, 0); assert.deepEqual(p.point, { x: 4, z: 0 }); assert.equal(p.dist, 2);
  assert.deepEqual(ahead(line, { x: 12, z: 6 }), [{ x: 10, z: 6 }, { x: 10, z: 10 }]);
  assert.equal(polylineLength(line), 20);
});

function fakeRouter() {
  const calls = [];
  const fn = (s, e) => { calls.push(s); return fn.empty ? [] : [{ ...s }, { x: e.x, z: s.z }, { ...e }]; };
  fn.calls = calls;
  return fn;
}

test('reroutes on a new goal, when >3 m off the line and every 0.5 s, not every metre', () => {
  const walk = fakeRouter(), gps = createGps({ walk, drive: walk });
  const guide = { target: { x: 20, z: 20 } };
  assert.equal(gps.update({ x: 0, z: 0 }, guide, false, 0), 'new');
  assert.equal(gps.update({ x: 1, z: 0.5 }, guide, false, 0.1), '');
  assert.equal(gps.update({ x: 2, z: 1 }, guide, false, 0.2), '');
  assert.equal(gps.update({ x: 2, z: 1 }, guide, false, 0.7), 'refresh');
  assert.equal(gps.update({ x: 5, z: 1 + REROUTE_OFF + 0.5 }, guide, false, 0.8), 'reroute');
  assert.equal(walk.calls.length, 3);
  assert.equal(gps.update({ x: 5, z: 5 }, { target: { x: -20, z: 0 } }, false, 0.85), 'new');
});

test('driving in a lane does not reroute; straying chimes at most once every few seconds', () => {
  const walls = gameColliders();
  const drive = (lat) => {
    const gps = createGps({ walk: router(walls), drive: router(walls, true) });
    const counts = {}, chimes = [];
    // 140 m down road x=28 at 15 m/s, 60 fps, `lat` metres off the centre line.
    for (let f = 0, z = 56; z > -84; f++, z -= 15 / 60) {
      const r = gps.update({ x: 28 + lat, z }, { target: { x: 28, z: -84 } }, true, f / 60);
      if (r) counts[r] = (counts[r] || 0) + 1;
      if (r === 'reroute') chimes.push(f / 60);
    }
    return { counts, chimes };
  };
  for (const lat of [3, 3.3, 4, 5]) {
    const { counts } = drive(lat);
    assert.equal(counts.reroute, undefined, `${lat} m off the centre line is still in a lane`);
    assert.ok(counts.refresh <= 20, `${lat} m: ${counts.refresh} refreshes in 9.3 s`);
  }
  assert.ok(REROUTE_OFF_DRIVE > 6);
  const { chimes } = drive(REROUTE_OFF_DRIVE + 2);
  for (let i = 1; i < chimes.length; i++) assert.ok(chimes[i] - chimes[i - 1] >= REROUTE_CHIME_EVERY - 1e-9);
  assert.ok(chimes.length <= 3, `${chimes.length} chimes in 9.3 s`);
});

test('an empty route keeps the last one and flags lost; inside a venue clears the route', () => {
  const walk = fakeRouter(), gps = createGps({ walk, drive: walk });
  const guide = { target: { x: 20, z: 20 } };
  gps.update({ x: 0, z: 0 }, guide, false, 0);
  const before = gps.path;
  walk.empty = true;
  gps.update({ x: 0, z: 9 }, guide, false, 0.1);
  assert.equal(gps.path, before); assert.equal(gps.lost, true);
  // while lost, straying further does not reroute every frame
  const n = walk.calls.length;
  gps.update({ x: 0, z: 10 }, guide, false, 0.2);
  assert.equal(walk.calls.length, n);
  gps.update({ x: 0, z: 0 }, { target: { x: 1, z: 1 }, inside: true }, false, 1);
  assert.deepEqual(gps.path, []); assert.equal(gps.key, null);
});

test('distance and compass follow the real route to the target, including its approach point', () => {
  const walls = gameColliders(), gps = createGps({ walk: router(walls), drive: router(walls, true) });
  const stage = { x: 14, z: -38, approach: { x: 14, z: -37 } };
  const player = { x: 0, z: 26 };
  gps.update(player, { target: stage }, false, 0);
  const pts = gps.ahead(player);
  assert.deepEqual(pts.at(-1), { x: 14, z: -38 });
  assert.ok(gps.remaining(player) >= Math.hypot(14, 64) - 1e-6);
  const turn = gps.nextTurn(player);
  assert.ok(Math.hypot(turn.x - player.x, turn.z - player.z) > 3);
});

test('chevrons are laid every 4 m along the route within 40 m', () => {
  const pts = [{ x: 0, z: 0 }, { x: 0, z: -100 }];
  const list = layChevrons(pts, 0);
  assert.ok(list.length >= 9 && list.length <= 10, String(list.length));
  for (let i = 1; i < list.length; i++) assert.ok(Math.abs(Math.abs(list[i].z - list[i - 1].z) - 4) < 1e-9);
  assert.ok(list.every(c => -c.z <= 40 && Math.abs(c.yaw) < 1e-9));
  assert.deepEqual(layChevrons([], 0), []);
});
