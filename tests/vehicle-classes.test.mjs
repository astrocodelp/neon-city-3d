import test from 'node:test';
import assert from 'node:assert/strict';
import { CLASSES, DECK, MODELS, NONE, axisPoint, discs, driverOf, exitOffsets, impactShare, interactionRadius, nounOf, specOf, touchGap } from '../js/vehicle-classes.js';

const of = cls => ({ model: Object.keys(MODELS).find(m => MODELS[m].cls === cls), x: 0, z: 0, heading: 0 });
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} against ${b}`);

test('all eleven classes have a model, a noun and finite numbers', () => {
  assert.equal(Object.keys(CLASSES).length, 11);
  assert.deepEqual(new Set(Object.values(MODELS).map(m => m.cls)), new Set(Object.keys(CLASSES)));
  for (const s of [NONE, ...Object.values(CLASSES)]) {
    for (const [key, value] of [...Object.entries(s), ...Object.entries(s.traffic)]) {
      if (['cls', 'discs', 'traffic'].includes(key)) continue;
      assert.ok(Number.isFinite(value) && value >= 0, `${s.cls} ${key}: ${value}`);
    }
  }
  for (const model of ['NormalCar1', 'NormalCar2', 'SUV', 'SportsCar', 'SportsCar2', 'Taxi', 'Cop']) assert.ok(MODELS[model], model);
});

test('no two classes drive the same, and they are in the order one expects', () => {
  const rows = Object.values(CLASSES).map(s => [s.accel, s.top, s.brake, s.grip, s.steer, s.mass].join());
  assert.equal(new Set(rows).size, rows.length);
  const { sports, sedan, truck, bus, compact } = CLASSES;
  for (const key of ['accel', 'top', 'brake', 'grip']) {
    assert.ok(sports[key] > sedan[key] && sedan[key] > truck[key] && truck[key] > bus[key], key);
  }
  const stop = s => Math.min(20, s.top) ** 2 / 2 / s.brake;
  assert.ok(stop(bus) > stop(sedan) && stop(sedan) > stop(sports));
  assert.ok(bus.L > truck.L && truck.L > sedan.L && sedan.L > compact.L);
});

test('the discs follow the body: ends exact, sides to a quarter metre', () => {
  for (const s of Object.values(CLASSES)) {
    assert.equal(s.discs.length, s.n);
    near(s.half + s.r, s.L / 2, .04, `${s.cls} length`);
    const spacing = 2 * s.half / (s.n - 1);
    assert.ok(spacing <= 1.7 * s.r, `${s.cls} spacing ${spacing}`);
    near(Math.sqrt(s.r ** 2 - (spacing / 2) ** 2), s.W / 2, .25, `${s.cls} waist`);
    assert.ok(s.laneW > s.W && s.wb < s.L);
  }
});

test('an unknown vehicle keeps the numbers from before the classes', () => {
  for (const v of [undefined, null, {}, { model: 'Hovercraft' }, { model: 'constructor' }, { model: 7 }]) {
    assert.equal(specOf(v), NONE);
    assert.equal(nounOf(v), 'car');
    assert.equal(interactionRadius(v), 4);
  }
  assert.deepEqual([NONE.accel, NONE.top, NONE.brake, NONE.reverse, NONE.coast, NONE.steer, NONE.grip, NONE.tight], [12, 25, 30, 9, 1.25, 10, 1, 0]);
  assert.deepEqual([...discs({})], [-1.25, 0, 1.25]);
  assert.equal(touchGap({}, {}), 2.18);
  const plain = { x: 0, z: 0, heading: 0 };
  assert.deepEqual(exitOffsets(plain).map(([x, z]) => Math.hypot(x, z)), [2.7, 2.7, 4, 4]);
});

test('reach, doors and contact grow with the vehicle', () => {
  const reach = { bus: 6.2, truck: 5.6, fire: 5.8, ambulance: 4.85 };
  for (const cls of Object.keys(CLASSES)) near(interactionRadius(of(cls)), reach[cls] ?? 4, 1e-9, cls);
  near(touchGap(of('sedan'), of('taxi')), 2.18, 0, 'two saloons');
  near(touchGap(of('bus'), of('motorcycle')), 1.68, 1e-9, 'bus and bike');
  near(exitOffsets(of('sedan'))[1][0], 2.7, 1e-9, 'sedan door');
  for (const cls of Object.keys(CLASSES)) {
    const [[left], , [, back]] = exitOffsets(of(cls)), s = CLASSES[cls];
    assert.ok(-left > s.W / 2 + 1 && -back > s.L / 2 + 1, cls);
    assert.ok(interactionRadius(of(cls)) > -left, `${cls}: one can get back in where one got out`);
    assert.ok(interactionRadius(of(cls)) >= -back - .05, `${cls}: from behind too`);
  }
});

test('the nearest point stays on the middle line, for a heading and for traffic', () => {
  const out = {};
  assert.equal(axisPoint(of('bus'), 3, 9, out), out);
  assert.deepEqual(out, { x: 0, z: 3.05 });
  axisPoint({ model: 'CityBus', x: 10, z: 5, hx: 1, hz: 0 }, 11, 0, out);
  assert.deepEqual(out, { x: 11, z: 5 });
});

test('weight decides who keeps going', () => {
  const table = { motorcycle: [0, .16], compact: [.34, .5], sports: [.41, .57], sedan: [.42, .58], taxi: [.44, .6], police: [.48, .64],
    suv: [.54, .7], ambulance: [.67, .83], truck: [.82, .98], bus: [.84, 1], fire: [.87, 1.03] };
  for (const [cls, [keep, push]] of Object.entries(table)) {
    const got = impactShare(CLASSES[cls].mass, 1400);
    near(got.keep, keep, .006, cls + ' keeps'); near(got.push, push, .006, cls + ' pushes');
  }
  for (const a of Object.values(CLASSES)) for (const b of Object.values(CLASSES)) {
    const { keep, push } = impactShare(a.mass, b.mass);
    assert.ok(keep >= -.16 && push >= keep, `${a.cls} into ${b.cls}: the one in front leaves first`);
    assert.ok(a.mass * keep + b.mass * push <= a.mass * 1.0001 || keep === -.16, 'no momentum is made');
  }
});

test('traffic: every class in 20 cars, seven in 8, and drivers that differ', () => {
  assert.equal(DECK.length, 32);
  const classes = n => new Set(DECK.slice(0, n).map(m => MODELS[m].cls)).size;
  assert.deepEqual([classes(8), classes(20)], [7, 11]);
  for (const model of ['Cop', 'Taxi', 'NormalCar2', 'SUV', 'SportsCar2']) assert.ok(DECK.indexOf(model) < 20 && DECK.includes(model), model);
  const paces = Array.from({ length: 20 }, (_, id) => driverOf('SportsCar', id).pace);
  assert.ok(new Set(paces).size === 20 && Math.min(...paces) >= 1.05 && Math.max(...paces) <= 1.21);
  const old = driverOf(undefined, 3);
  assert.deepEqual([old.cls, old.len, old.laneW, old.acc, old.pace], [null, 4.8, 2.4, 2, 1]);
});
