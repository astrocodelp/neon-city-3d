import test from 'node:test';
import assert from 'node:assert/strict';
import { captureWorld, resumePlan, matchCar } from '../js/save-world.js';

const spawn = { x: 0, z: 26 };
const camera = { position: { x: -12.34, z: 41.78 }, rotation: { y: 1.5708 } };
const car = (id, extra = {}) => ({ id, model: 'SUV', x: 1.26, z: 2, heading: 0, ...extra });

test('on foot the camera is saved, with owned cars and the last driven one', () => {
  const cars = [car('car-0'), car('car-2'), car('owned-city', { playerOwned: true })];
  const world = captureWorld({ camera, cars, lastCarId: 'car-2' });
  assert.deepEqual([world.x, world.z, world.yaw, world.seat, world.stolen], [-12.3, 41.8, 1.571, null, false]);
  assert.deepEqual(world.cars.map(c => c.id), ['car-2', 'owned-city']);
});

test('driving saves the car, facing the way it points', () => {
  const vehicle = car('traffic-3', { heading: Math.PI / 2 });
  const world = captureWorld({ camera, driving: { vehicle, stolen: true }, cars: [vehicle] });
  assert.deepEqual([world.x, world.z, world.yaw, world.seat, world.stolen], [1.3, 2, -1.571, 'traffic-3', true]);
  assert.equal(world.cars.length, 1);
});

test('indoors the spot outside the door is saved', () => {
  const world = captureWorld({ camera, place: 'Prism Casino', outside: { position: { x: 5, z: 6 }, rotation: { y: 3 } } });
  assert.deepEqual([world.x, world.z, world.yaw, world.place], [5, 6, 3, 'Prism Casino']);
});

test('at most 8 cars, the seat first', () => {
  const owned = Array.from({ length: 10 }, (_, i) => car('owned-' + i, { playerOwned: true }));
  const vehicle = car('car-1');
  const world = captureWorld({ camera, driving: { vehicle }, cars: [...owned, vehicle] });
  assert.equal(world.cars.length, 8);
  assert.equal(world.cars[0].id, 'car-1');
});

test('a plan puts a driver back with their stars', () => {
  const vehicle = car('car-2');
  const world = captureWorld({ camera, driving: { vehicle, stolen: true }, cars: [vehicle] });
  const plan = resumePlan({ world, wanted: { heat: 45 }, droppedJob: 'Night courier' }, { spawn });
  assert.deepEqual(plan.seat, { id: 'car-2', model: 'SUV' });
  assert.deepEqual([plan.x, plan.z, plan.stolen, plan.heat, plan.droppedJob], [1.3, 2, true, 45, 'Night courier']);
  assert.deepEqual(plan.known, { place: true, wanted: true });
  assert.deepEqual(plan.raw, { world, wanted: { heat: 45 }, droppedJob: 'Night courier' });
});

test('a missing, broken or far position gives the spawn and no seat', () => {
  for (const world of [undefined, null, { x: 1 }, { x: NaN, z: 2, yaw: 0 }, { x: 401, z: 0, yaw: 0, seat: 'car-1' },
    { x: 0, z: 0, yaw: 'east', cars: 'none' }]) {
    const plan = resumePlan({ world }, { spawn });
    assert.deepEqual([plan.x, plan.z, plan.yaw, plan.seat, plan.known.place], [0, 26, 0, null, false]);
  }
  assert.equal(resumePlan({ world: { x: 300, z: -300, yaw: 1 } }, { spawn }).known.place, true);
});

test('an old save has no known position or stars', () => {
  const plan = resumePlan({ version: 1, state: {} }, { spawn });
  assert.deepEqual(plan.known, { place: false, wanted: false });
  assert.deepEqual([plan.heat, plan.cars, plan.raw, plan.droppedJob], [0, [], {}, null]);
  assert.equal(resumePlan(null, { spawn }).known.wanted, false);
});

test('matchCar takes the same car, then for the seat a free one', () => {
  const list = [car('owned-city', { playerOwned: true }), car('car-0', { playerDriving: true }), car('car-8'),
    car('car-3', { model: 'SportsCar' }), car('car-4')];
  assert.equal(matchCar(list, { id: 'car-8' }).id, 'car-8');
  assert.equal(matchCar(list, { id: 'traffic-1', model: 'SUV' }), null);
  assert.equal(matchCar(list, { id: 'traffic-1', model: 'SUV' }, { seat: true }).id, 'car-4');
  assert.equal(matchCar(list, { id: 'traffic-1', model: 'Taxi' }, { seat: true }).id, 'car-3');
  assert.equal(matchCar(list.slice(0, 3), { id: 'traffic-1', model: 'SUV' }, { seat: true }), null);
  assert.equal(matchCar(list, null, { seat: true }), null);
});
