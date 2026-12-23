import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicleSystem } from '../js/vehicle-system.js';

const DT = 1 / 60;
const start = (speed = 20) => {
  const car = { x: 0, z: 0, heading: 0, speed }, system = createVehicleSystem();
  system.enter(car, car);
  const run = (input, seconds) => {
    let slip = 0;
    for (let t = 0; t < seconds - 1e-9; t += DT) {
      const move = system.step(input, DT);
      car.x += move.dx; car.z += move.dz; slip = Math.max(slip, Math.abs(car.slip));
    }
    return slip;
  };
  return { car, system, run };
};

test('brake with steer slides: more turn, less braking, the nose points into the corner', () => {
  const slid = start(), braked = start();
  const slip = slid.run({ forward: true, brake: true, left: true }, 0.8);
  braked.run({ forward: true, brake: true, left: true, assisted: true }, 0.8);
  assert.ok(slid.car.slide > 0.9);
  assert.equal(braked.car.slide, 0, 'the steering help brakes without a slide');
  assert.ok(slid.car.heading > braked.car.heading * 1.3, `${slid.car.heading} against ${braked.car.heading}`);
  assert.ok(slid.car.speed > 6 && braked.car.speed < 1);
  assert.ok(slip > 0.2 && slip < 0.6, `slip ${slip}`);
  assert.ok(Math.atan2(slid.car.x, slid.car.z) < slid.car.heading, 'it travels where it was going');
});

test('straight braking, a slow car and a light touch of the wheel stay as they were', () => {
  for (const [speed, input] of [[20, { brake: true }], [8, { brake: true, left: true }], [20, { brake: true, steer: 0.3 }]]) {
    const { car, run } = start(speed);
    run(input, 0.2);
    assert.equal(car.slide, 0);
    assert.ok(Math.abs(car.speed - (speed - 6)) < 0.01, `${car.speed}`);
  }
});

test('a held slide charges a short boost that ends at 115 percent and falls back', () => {
  const { car, run } = start(25);
  run({ forward: true, brake: true, left: true }, 1);
  assert.ok(car.charge > 0.35);
  let top = 0;
  for (let i = 0; i < 90; i++) { run({ forward: true }, DT); top = Math.max(top, car.speed); }
  assert.ok(top > 25 && top <= 25 * 1.15 + 1e-9, `top ${top}`);
  run({ forward: true }, 2);
  assert.equal(car.speed, 25);
  assert.equal(car.charge, 0);
});

test('a short slide gives no boost, and boosting is no faster than holding the gas', () => {
  const short = start(25);
  short.run({ forward: true, brake: true, left: true }, 0.4);
  short.run({ forward: true }, DT);
  assert.equal(short.car.boost, 0);
  const plain = start(25), chained = start(25);
  plain.run({ forward: true }, 10);
  let metres = 0;
  for (let t = 0; t < 10; t += 2.5) {
    chained.run({ forward: true, brake: true, [t % 5 ? 'left' : 'right']: true }, 1);
    for (let i = 0; i < 90; i++) { chained.run({ forward: true }, DT); }
  }
  metres = Math.hypot(chained.car.x, chained.car.z);
  assert.ok(metres < plain.car.z, `${metres} against ${plain.car.z}`);
});

test('a crash, a hard scrape and getting out end the slide', () => {
  for (const end of [s => s.collision(12), s => s.scrape({ keep: 0.6, heading: 0.4, impact: 8 }, DT, () => true),
    (s, car) => s.exit(car, {}, () => ({ x: 3, z: 0 })), s => s.reset()]) {
    const { car, system, run } = start();
    run({ brake: true, left: true }, 0.6);
    assert.ok(car.slide > 0.9);
    end(system, car);
    assert.deepEqual([car.slide, car.slip, car.charge, car.boost], [0, 0, 0, 0]);
  }
});

test('a scrape says on which side the wall is', () => {
  const sides = [];
  for (const heading of [0.4, -0.4]) {
    const car = { x: 0, z: 0, heading: 0, speed: 20 }, system = createVehicleSystem({ onCollision: info => sides.push(info.side) });
    system.enter(car, car);
    system.scrape({ keep: 0.8, heading, impact: 7 }, DT, () => true);
  }
  assert.deepEqual(sides, [-1, 1], 'pushed to the left means a wall on the right');
});
