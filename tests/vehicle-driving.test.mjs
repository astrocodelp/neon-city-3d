// Every class on the real streets: round the blocks, away from the police, and what the rest of the
// game asks about its size (doors, camera, near misses, garage).
import test from 'node:test';
import assert from 'node:assert/strict';
import { driver, getaway, modelOf } from './lib/test-driver.mjs';
import { CLASSES, NONE, interactionRadius } from '../js/vehicle-classes.js';
import { collisionPenalty } from '../js/vehicle-system.js';
import { safeExit, takeTraffic, vehicleAt } from '../js/vehicle-access.js';
import { createChaseCamera } from '../js/chase-camera.js';
import { createDriveAssist } from '../js/drive-assist.js';
import { NEAR, carGap } from '../js/fx/flow.js';
import { UPGRADES, createEconomy } from '../js/garage.js';

const names = Object.keys(CLASSES), car = (cls, over = {}) => ({ ...(cls && { model: modelOf(cls) }), x: 0, z: 0, heading: 0, speed: 0, ...over });
// Corners given as [x, z]; every junction between them becomes a point of the route.
const route = corners => corners.slice(1).reduce((path, [x, z]) => {
  const a = path.at(-1), n = Math.hypot(x - a.x, z - a.z) / 56;
  for (let k = 1; k <= n; k++) path.push({ x: a.x + (x - a.x) * k / n, z: a.z + (z - a.z) * k / n });
  return path;
}, [{ x: corners[0][0], z: corners[0][1] }]);
const ROUTES = {
  'the ring, right turns': [[-140, -140], [140, -140], [140, 140], [-140, 140], [-140, -84]],
  'the ring, left turns': [[-140, -140], [-140, 140], [140, 140], [140, -140], [-84, -140]],
  'every junction': [[-140, -140], [-84, -140], [-84, -84], [-28, -84], [-28, -28], [28, -28], [28, 28], [84, 28], [84, 84], [140, 84], [140, 140]],
};

test('every class drives its route with the steering help and touches nothing', () => {
  for (const cls of [null, ...names]) for (const [name, corners] of Object.entries(ROUTES)) {
    const run = driver(cls, route(corners)), end = run.path.at(-1);
    let time = 0;
    while (time < 150 && (run.left > 2 || Math.hypot(run.v.x - end.x, run.v.z - end.z) > 8)) { run.tick(1 / 60); time += 1 / 60; }
    assert.ok(time < 150, `${cls}: ${name}, stuck at ${run.v.x.toFixed(0)}, ${run.v.z.toFixed(0)}`);
    assert.equal(run.hits.length, 0, `${cls}: ${name}`);
  }
});

test('every class can shake off the police, at three stars and at five', () => {
  for (const cls of [null, ...names]) for (const stars of [3, 5]) for (let seed = 1; seed <= 6; seed++) {
    const end = getaway(cls, stars, seed);
    assert.ok(end.away && !end.busted, `${cls}, ${stars} stars, round ${seed}: ${JSON.stringify(end)}`);
  }
});

test('the help steers round a right-hand corner and leaves a car facing the other way alone', () => {
  const path = [{ x: 0, z: 0 }, { x: 0, z: 3 }, { x: -80, z: 3 }], at = heading => createDriveAssist().update({ car: car(null, { x: -3, heading, speed: 9 }), path, throttle: true, dt: 1 / 60 });
  assert.ok(at(0).steer < -.9);
  assert.equal(at(Math.PI / 2 + .3).steer, 0);
});

test('a heavy vehicle brakes for a corner at a lower speed', () => {
  const path = [{ x: 0, z: 0 }, { x: 0, z: 12 }, { x: 80, z: 12 }];
  const slow = cls => createDriveAssist().update({ car: car(cls, { x: -3, speed: 9.5 }), path, throttle: true, dt: 1 / 60 }).slow;
  assert.deepEqual([slow(null), slow('sedan'), slow('bus')], [false, false, true]);
});

test('a long vehicle can be entered from its ends, and its driver gets out beside it', () => {
  for (const cls of names.filter(n => n !== 'police')) { // a police car stays locked
    const { L, W } = CLASSES[cls], v = car(cls), parked = [v];
    for (const [x, z] of [[0, L / 2 + .8], [0, -L / 2 - .8], [W / 2 + .8, 0]]) assert.equal(vehicleAt({ x, z }, parked, []).target, v, `${cls} from ${x}, ${z}`);
    assert.equal(vehicleAt({ x: 0, z: L / 2 + 4 }, parked, []).target, null, cls);
    // Standing side by side: nobody may step out into the other one.
    const other = car('sedan', { x: W / 2 + 1.6 }), spot = safeExit(other, [[-(W / 2 + 1.6), 0]], [], [other, v], [], []);
    assert.equal(spot, null, cls);
  }
  assert.equal(vehicleAt({ x: 0, z: 3.9 }, [car(null)], []).target?.x, 0);
  assert.equal(vehicleAt({ x: 0, z: 4.1 }, [car(null)], []).target, null);
  assert.equal(vehicleAt({ x: 0, z: 1 }, [car('bus', { speed: 4 })], []).reason, 'Wait for the bus to stop');
  const lane = { id: 3, model: modelOf('truck'), x: 0, z: 0, hx: 0, hz: 1, v: 0 }, parked = [];
  assert.equal(takeTraffic({ sim: { cars: [lane] }, cars: [{ holder: {} }] }, lane, parked).interactionRadius, interactionRadius(lane));
});

test('the camera stands further back behind a long vehicle and where it always stood behind a car', () => {
  const view = v => createChaseCamera().update(v, 1 / 60, { aspect: 16 / 9, clear: () => true });
  assert.deepEqual(view(car('sedan')), view(car(null)));
  assert.deepEqual([view(car(null)).z, view(car(null)).y], [-7, 4.2]);
  for (const cls of ['ambulance', 'truck', 'fire', 'bus']) {
    const { L, H } = CLASSES[cls], { y, z } = view(car(cls));
    assert.ok(-z - L / 2 > 4.5 && y > H + .8, `${cls}: ${z}, ${y}`);
  }
  assert.ok(view(car('motorcycle')).z > -7);
});

test('a near miss is measured from the bodies: in every pair they touch at the same gap', () => {
  for (const a of [null, ...names]) for (const b of [null, ...names]) for (const along of [0, 1.5, 4]) for (let x = 1; x < 4; x += .23) {
    const v = car(a), other = { ...car(b, { x, z: along }), hx: 0, hz: 1, v: 5 };
    assert.equal(carGap(v, other) < NEAR.min, collisionPenalty(v, [], [], [other]) > 0, `${a}, ${b}, ${x}, ${along}`);
  }
});

test('upgrades add to the top speed of the class', () => {
  const wallet = { money: 100000 }, economy = createEconomy(), top = v => { economy.applyTo(v); return v.maxSpeed; };
  assert.deepEqual([top(car(null)), top(car('bus')), top(car('sports'))], [NONE.top, CLASSES.bus.top, CLASSES.sports.top]);
  economy.buy(wallet, 'maxSpeed');
  const more = UPGRADES.maxSpeed.tiers[0].value - NONE.top;
  assert.deepEqual([top(car(null)), top(car('bus'))], [NONE.top + more, CLASSES.bus.top + more]);
});
