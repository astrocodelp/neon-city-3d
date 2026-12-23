import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAIN, NEAR, carGap, createFlow } from '../js/fx/flow.js';
import { collisionPenalty, createVehicleSystem } from '../js/vehicle-system.js';

const DT = 1 / 60;
const rig = () => {
  const log = [];
  const flow = createFlow({ emit: (name, detail) => log.push([name, detail]) });
  const names = () => log.map(([name]) => name);
  const wait = (seconds, car = { x: 0, z: 0, heading: 0, speed: 0 }) => { for (let t = 0; t < seconds; t += DT) flow.update(DT, { car }); };
  // A cruiser has a heading and a speed, as js/police-system.js makes them; traffic has hx, hz, v.
  // Meet a car head-on, `side` metres beside its middle line.
  const pass = ({ side = 2.5, speed = 15, v = 10, police = false, other = police ? { heading: Math.PI, speed: v } : { hx: 0, hz: -1, v } } = {}) => {
    Object.assign(other, { x: side, z: 20 });
    const car = { x: 0, z: 0, heading: 0, speed };
    for (let t = 0; t < 2.5; t += DT) {
      car.z += speed * DT; other.z -= v * DT;
      flow.update(DT, police ? { car, police: [other] } : { car, cars: [other] });
    }
    return other;
  };
  const slide = seconds => { for (let t = 0; t < seconds; t += DT) flow.update(DT, { car: { x: 0, z: 0, heading: 0, speed: 15, slide: 1 } }); };
  return { flow, log, names, wait, pass, slide };
};

test('the gap is the one collisions use', () => {
  const car = { x: 0, z: 0, heading: 0.3 };
  for (const side of [2, 2.1, 2.3, 2.6]) {
    const other = { x: side, z: 1, hx: 0, hz: 1 };
    assert.equal(carGap(car, other) < NEAR.min, collisionPenalty(car, [], [], [other]) > 0);
  }
});

test('a close pass counts once, a wide, slow or touching one does not', () => {
  const near = rig(); near.pass();
  assert.deepEqual(near.names(), ['flow:near']);
  assert.ok(Math.abs(near.log[0][1].gap - 2.5) < 0.01);
  assert.equal(near.log[0][1].police, false);
  for (const way of [{ side: 3.2 }, { side: 2 }, { speed: 8 }, { speed: 13, v: -6 }]) {
    const other = rig(); other.pass(way);
    assert.deepEqual(other.names(), [], JSON.stringify(way));
  }
});

test('a knock during the pass cancels it, and the same car waits five seconds', () => {
  const { flow, names, wait } = rig();
  const car = { x: 0, z: 0, heading: 0, speed: 15 }, other = { x: 2.5, z: 0, hx: 0, hz: -1, v: 10 };
  flow.update(DT, { car, cars: [other] });
  flow.touch();
  other.z = -6; flow.update(DT, { car, cars: [other] });
  assert.deepEqual(names(), []);
  const go = () => { other.z = 0; flow.update(DT, { car, cars: [other] }); other.z = -6; flow.update(DT, { car, cars: [other] }); };
  go(); go();
  assert.deepEqual(names(), ['flow:near']);
  wait(NEAR.again + 0.1); go();
  assert.equal(names().filter(name => name === 'flow:near').length, 2);
});

test('a cruiser is worth double', () => {
  const { flow, log, pass } = rig();
  pass({ police: true });
  assert.equal(log[0][1].police, true);
  assert.equal(flow.state.points, CHAIN.near * 2);
});

test('one step pays nothing; two pay when the chain runs out', () => {
  const one = rig(); one.pass(); one.wait(5);
  assert.deepEqual(one.names(), ['flow:near']);
  const two = rig(); two.pass(); two.pass(); two.wait(5);
  assert.deepEqual(two.log.at(-1), ['flow:bank', { pay: 12, steps: 2 }]);
  assert.deepEqual(two.flow.state, { points: 0, mult: 0, left: 0, steps: 0 });
});

test('no chain pays more than $60', () => {
  const { log, pass, slide, wait } = rig();
  for (let i = 0; i < 12; i++) { slide(3); pass({ police: true }); }
  wait(5);
  const banks = log.filter(([name]) => name === 'flow:bank');
  assert.equal(banks.length, 1);
  assert.equal(banks[0][1].pay, 60);
  assert.equal(CHAIN.maxPay, 60);
});

test('a slide shorter than 0.7 s is no step, a longer one is one', () => {
  const { flow, log, slide, wait } = rig();
  slide(0.5); wait(0.1);
  assert.equal(flow.state.steps, 0);
  slide(1.5); wait(0.1);
  assert.equal(flow.state.steps, 1);
  assert.ok(Math.abs(flow.state.points - 1.5 * CHAIN.slidePerSecond) < 0.2);
  assert.equal(log.at(-1)[0], 'flow:slide');
  assert.ok(Math.abs(log.at(-1)[1].seconds - 1.5) < 0.05);
});

test('a crash or leaving the car loses a chain, and says so only when there was one', () => {
  for (const end of [flow => flow.crash(), flow => flow.update(DT, { car: null })]) {
    const { flow, names, pass, wait } = rig();
    pass(); end(flow);
    assert.ok(!names().includes('flow:lost'), 'one step had nothing to lose');
    pass(); pass(); end(flow); wait(5);
    assert.equal(names().filter(name => name === 'flow:lost').length, 1);
    assert.ok(!names().includes('flow:bank'));
  }
});

test('sliding round in circles for ten minutes pays far less than street jobs', () => {
  const car = { x: 0, z: 0, heading: 0, speed: 20 }, system = createVehicleSystem();
  let money = 0;
  const flow = createFlow({ emit: (name, detail) => { if (name === 'flow:bank') money += detail.pay; } });
  system.enter(car, car);
  for (let t = 0; t < 600; t += DT) {
    const slide = t % 2.8 < 1.3 && flow.state.points * flow.state.mult < CHAIN.maxPay;
    const move = system.step({ forward: true, brake: slide, left: slide }, DT);
    car.x += move.dx; car.z += move.dz;
    flow.update(DT, { car });
  }
  assert.ok(money > 0 && money <= CHAIN.purse + 600 * CHAIN.refill, `$${money}`);
});
