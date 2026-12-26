import test from 'node:test';
import assert from 'node:assert/strict';
import { LEAN, fallDamage, spareWalker, throwsRider, tipOver, tumbleAt } from '../js/motorcycle.js';
import { createVehicleSystem } from '../js/vehicle-system.js';
import { dropFromTraffic } from '../js/vehicle-access.js';

const DT = 1 / 60;
const ride = speed => {
  const bike = { model: 'Bike', x: 0, z: 0, heading: 0, speed, health: 100 }, system = createVehicleSystem();
  assert.ok(system.enter(bike, bike).ok);
  return { bike, hold(input, seconds, at = speed) { for (let t = 0; t < seconds - 1e-9; t += DT) { bike.speed = at; system.step(input, DT); } return bike; } };
};

test('it leans first and turns after, to the side it is steered to', () => {
  const early = ride(20).hold({ left: true }, .05), late = ride(20).hold({ left: true }, 1);
  assert.ok(early.lean > 0 && early.lean < LEAN / 3 && early.turnNow < late.turnNow / 3);
  assert.ok(late.lean > LEAN * .95 && late.turnNow > 0);
  assert.ok(ride(20).hold({ right: true }, 1).turnNow < 0);
});

test('the faster it goes the wider it turns, and it stands up again by itself', () => {
  const at = v => v / ride(v).hold({ left: true }, 2).turnNow;
  assert.ok(at(5) < 5 && at(15) > 11 && at(30) > 2 * at(18), `${at(5)} ${at(15)} ${at(30)}`);
  const r = ride(15); r.hold({ left: true }, 1);
  assert.ok(Math.abs(r.hold({}, 1.2).lean) < .01 && Math.abs(r.bike.turnNow) < .01);
});

test('it brakes worse while it leans', () => {
  const stop = lean => { const r = ride(20); if (lean) r.hold({ left: true }, 1); const from = r.bike.speed; r.bike.speed = 20; for (let i = 0; i < 20; i++) r.hold({ left: lean, brake: true, assisted: true }, DT, r.bike.speed); return from - r.bike.speed; };
  assert.ok(stop(false) > stop(true) + 1);
});

test('a touch never throws the rider, a hard crash always, between them it depends', () => {
  const luck = n => ({ random: () => n });
  assert.equal(throwsRider(5, luck(0)), false);
  assert.equal(throwsRider(14.1, luck(.999)), true);
  assert.deepEqual([throwsRider(10, luck(.3)), throwsRider(10, luck(.7))], [true, false]);
  assert.equal(throwsRider(10, { scrape: true, ...luck(.3) }), false, 'along a wall it is easier to stay on');
  assert.ok(fallDamage(7) < fallDamage(20) && fallDamage(90) === 22);
});

test('a bike without its rider lies there, slides on and is picked up again', () => {
  const car = { id: 7, model: 'Bike', x: 1, z: 2, hx: 0, hz: 1, v: 12 }, traffic = { sim: { cars: [car] }, cars: [{ holder: {} }] }, parked = [];
  const bike = dropFromTraffic(traffic, car, parked);
  assert.ok(!traffic.sim.cars.length && !traffic.cars.length && parked[0] === bike && bike.occupied === false);
  tipOver(bike, 0, 12, -1);
  assert.deepEqual([bike.fallen, bike.push], [-1, { vx: 0, vz: 12 }]);
  delete bike.push;
  const system = createVehicleSystem();
  assert.equal(system.enter(bike, bike).stolen, false);
  assert.equal('fallen' in bike, false);
});

test('the player lies a moment and gets up', () => {
  assert.ok(tumbleAt(0) === 0 && tumbleAt(.5) === 1 && tumbleAt(1.5) < 1 && tumbleAt(2) === null);
});

test('the fallen rider is a far walker nobody needs or sees', () => {
  const at = (x, over) => ({ route: {}, holder: { position: { x, z: 0 } }, ...over });
  const people = [at(10), at(60), at(80, { police: true }), at(90, { intent: 'run' }), at(95, { dead: true }), at(70, { seen: true })];
  assert.equal(spareWalker(people, { x: 0, z: 0 }, p => p.seen), people[1]);
  assert.equal(spareWalker(people.slice(0, 1), { x: 0, z: 0 }, () => false), null);
});
