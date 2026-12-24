import test from 'node:test';
import assert from 'node:assert/strict';
import { contactOf, crashDamage, dent, driveStep, roomFor, stepShoves } from '../js/vehicle-contact.js';
import { blockedPose, collisionPenalty, createVehicleSystem } from '../js/vehicle-system.js';
import { CLASSES, MODELS, impactShare, specOf } from '../js/vehicle-classes.js';

const DT = 1 / 60;
const modelOf = cls => Object.keys(MODELS).find(m => MODELS[m].cls === cls);
const make = (cls, x, z, heading = 0, speed = 0) => ({ ...(cls && { model: modelOf(cls) }), x, z, heading, speed });

// The driver, parked cars and walls, stepped the way the game does it.
function street(v, { parked = [], walls = [], traffic = [], bump } = {}) {
  const hits = [], system = createVehicleSystem({ onCollision: info => hits.push(info) }), list = [v, ...parked];
  assert.ok(system.enter(v, v).ok);
  const tick = (input = {}, dt = DT) => {
    stepShoves(list, dt, roomFor(walls, list, traffic));
    driveStep(system, input, dt, { walls, parked: list, traffic, bump });
  };
  return { v, hits, system, tick, run(input, seconds) { for (let t = 0; t < seconds; t += DT) tick(input); } };
}

test('a car without a class still bounces off a parked car, and that car stays', () => {
  const v = make(null, 0, 0, 0, 15), other = make('sedan', 0, 5.2), { tick, hits } = street(v, { parked: [other] });
  while (!hits.length) tick({});
  assert.ok(Math.abs(v.speed + .16 * 15) < .3 && other.z === 5.2 && !other.push);
});

test('every class keeps the share of speed its weight gives it, and the other car leaves with the rest', () => {
  for (const cls of Object.keys(CLASSES)) {
    const start = CLASSES[cls].L / 2 + 3, v = make(cls, 0, -start, 0, 15), other = make('sedan', 0, 0);
    const { hits, tick } = street(v, { parked: [other] });
    let before = v.speed;
    for (let i = 0; i < 200 && !hits.length; i++) { before = v.speed; tick({ forward: true }); }
    const { keep, push } = impactShare(specOf(v).mass, 1400);
    assert.equal(hits[0].type, 'vehicle-collision');
    assert.deepEqual([hits[0].zone, hits[0].car === other, hits[0].vehicle === v], ['front', true, true], cls);
    assert.ok(Math.abs(v.speed - keep * before) < .4, `${cls}: ${v.speed} of ${before}`);
    assert.ok(Math.abs(other.push.vz - push * before) < .4 && Math.abs(other.push.vx) < .01, cls);
    assert.ok(hits[0].impact > 14 && hits[0].impact <= before + .4);
    assert.ok(!blockedPose(v, [], [other], []), `${cls} does not stand inside it`);
  }
});

test('a shoved car rolls out within about six metres', () => {
  for (const cls of ['sedan', 'sports', 'truck']) {
    const s = CLASSES[cls], v = make(cls, 0, -s.L / 2 - 3, 0, s.top), other = make('sedan', 0, 0), { hits, tick } = street(v, { parked: [other] });
    while (!hits.length) tick({});
    v.speed = 0; v.z -= 20;
    for (let i = 0; i < 400; i++) tick({ brake: true });
    assert.ok(other.z > 1 && other.z < 6.8 && !other.push, `${cls}: ${other.z}`);
  }
});

test('a truck pushes a parked compact along; a motorcycle hardly moves a truck', () => {
  const truck = make('truck', 0, -7, 0, 15), compact = make('compact', 0, 0), a = street(truck, { parked: [compact] });
  a.run({ forward: true }, 1);
  assert.ok(truck.speed > 12 && compact.z > 10, `${truck.speed}, ${compact.z}`);
  assert.ok(a.hits.length <= 1, 'one crash, not one for every frame of pushing');
  const bike = make('motorcycle', 0, -7, 0, 15), heavy = make('truck', 0, 0), b = street(bike, { parked: [heavy] });
  b.run({}, 1);
  assert.ok(heavy.z < .5 && bike.speed < 1, `${heavy.z}, ${bike.speed}`);
});

test('a wall, or a car that has no room, stops every class', () => {
  const walls = [{ x: 0, z: 20, hx: 40, hz: 2 }];
  for (const cls of Object.keys(CLASSES)) {
    const alone = make(cls, 0, 8, 0, 15), a = street(alone, { walls });
    a.run({ forward: true }, .8);
    assert.ok(a.hits.length && Math.min(...a.hits.map(h => h.impact)) > 3, cls);
    const jam = make('sedan', 0, 15.6), v = make(cls, 0, 0, 0, 15), b = street(v, { walls, parked: [jam] });
    while (!b.hits.length) b.tick({ forward: true });
    assert.ok(v.speed < 0, `${cls} bounces off a car that stands against a wall`);
    b.run({ forward: true }, 2);
    assert.ok(jam.z < 15.7 && v.z < jam.z, `${cls} does not push through`);
  }
});

test('traffic gives way only when it says so', () => {
  const lane = () => ({ model: 'NormalCar1', x: 0, z: 0, hx: 0, hz: 1, v: 5 });
  const calm = lane(), v = make('sedan', 0, -8, 0, 15), a = street(v, { traffic: [calm] });
  while (!a.hits.length) a.tick({});
  assert.ok(v.speed < 0, 'on rails: like a wall');
  const calls = [], soft = lane(), w = make('sedan', 0, -8, 0, 15);
  const b = street(w, { traffic: [soft], bump: (car, along, across) => { calls.push([along, across]); car.v += along; return car === soft; } });
  let before = 0;
  while (!b.hits.length) { before = w.speed; b.tick({ forward: true }); }
  assert.ok(Math.abs(calls[0][0] - (before - 5) * .58) < .2 && Math.abs(calls[0][1]) < .01, `${calls[0]}`);
  assert.ok(w.speed > 8 && w.speed < soft.v, 'slower than the one it pushed');
  assert.ok(b.hits[0].impact < before - 4.5, 'the speed between them counts, not the speed over the ground');
  const right = [], side = { ...lane(), v: 0 }; // hit from its left, so it goes to its right
  const c = street(make('sedan', 8, 0, -Math.PI / 2, 12), { traffic: [side], bump: (...hit) => right.push(hit) });
  while (!c.hits.length) c.tick({});
  assert.ok(right[0][2] > 3 && Math.abs(right[0][1]) < .5);
});

test('it names the side that was hit, on both', () => {
  const v = make('sedan', 0, 0), at = (x, z, heading = 0) => { const { zone, theirs, kind } = contactOf(v, [make('sedan', x, z, heading)], []); return [zone, theirs, kind]; };
  assert.deepEqual(at(0, 4), ['front', 'rear', 'parked']);
  assert.deepEqual(at(0, 4, Math.PI), ['front', 'front', 'parked']);
  assert.deepEqual(at(0, -4), ['rear', 'front', 'parked']);
  assert.deepEqual(at(2, 0), ['left', 'right', 'parked']); // heading +z, so +x is on the left
  assert.deepEqual(at(-2, 0), ['right', 'left', 'parked']);
  assert.equal(contactOf(v, [v, make('sedan', 0, 5)], []), null);
});

test('two hundred crashes: nobody ends in a wall or deeper in a car', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, names = Object.keys(CLASSES);
  const walls = [{ x: 0, z: 14, hx: 40, hz: 2 }, { x: 0, z: -40, hx: 40, hz: 2 }, { x: 22, z: 0, hx: 2, hz: 40 }, { x: -22, z: 0, hx: 2, hz: 40 }];
  for (let i = 0; i < 200; i++) {
    const v = make(names[i % 11], rnd() * 8 - 4, -22, rnd() * .8 - .4, 8 + rnd() * 14);
    const parked = [0, 1, 2].map(k => make(names[Math.floor(rnd() * 11)], rnd() * 3 - 1.5, -8 + k * 7.5, rnd() * .4 - .2));
    if (parked.some(c => blockedPose(c, walls, parked, []))) continue;
    const { run } = street(v, { walls, parked });
    run({ forward: true, steer: rnd() - .5 }, 3);
    run({ back: true }, 1);
    for (const c of [v, ...parked]) assert.ok(collisionPenalty(c, walls, [v, ...parked], []) < .1, `round ${i}, ${c.model}`);
  }
});

test('a bus gets out of any overlap it starts in', () => {
  const walls = [{ x: 3.4, z: 0, hx: 2, hz: 12 }];
  for (const [x, z, heading] of [[0, 0, 0], [.4, 2, .2], [-1, 0, -.3], [.2, 0, Math.PI]]) {
    const bus = make('bus', x, z, heading), near = [make('sedan', -3, 3), make('sedan', 0, -8)], { run } = street(bus, { walls, parked: near });
    let far = 0;
    for (const input of [{ forward: true, right: true }, { back: true, left: true }, { forward: true, left: true }, { back: true }, { forward: true }, { forward: true }]) {
      run(input, 2.5); far = Math.max(far, Math.hypot(bus.x - x, bus.z - z));
    }
    assert.ok(far > 8, `from ${x}, ${z}, ${heading}: ${far}`);
  }
});

test('dents add up on the side that was hit, and a heavy vehicle takes less damage', () => {
  const car = make('sedan', 0, 0), truck = make('truck', 0, 0);
  dent(car, 'front', 2.9); assert.equal(car.dent, undefined);
  dent(car, 'front', 14); dent(truck, 'front', 14);
  assert.deepEqual(car.dent, [.5, 0, 0, 0]);
  assert.ok(Math.abs(truck.dent[0] - .275) < 1e-9);
  for (let i = 0; i < 4; i++) dent(car, 'left', 30);
  assert.deepEqual(car.dent, [.5, 0, 1, 0]);
  assert.deepEqual([crashDamage({}, 13), crashDamage(car, 13), crashDamage(truck, 13), crashDamage(car, 2)], [10, 10, 5.5, 0]);
  assert.equal(crashDamage(make('motorcycle', 0, 0), 13), 15);
});
