import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/three.module.js';
import { VehicleFleet, bakeVehicle } from '../js/vehicle-fleet.js';
import { MODELS, specOf } from '../js/vehicle-classes.js';
import { smokers } from '../js/car-wear.js';

const camera = (x = 0, z = 0) => {
  const c = new THREE.PerspectiveCamera(72, 1.6, .1, 400);
  c.position.set(x, 2, z); c.lookAt(x + 10, 1, z);
  return c;
};
function city(list, options) {
  const scene = new THREE.Scene(), fleet = new VehicleFleet(scene, options);
  const cars = list.map(([model, x, z, extra]) => {
    const holder = new THREE.Group();
    holder.position.set(x, 0, z); scene.add(holder);
    const source = { id: model + x, model, x, z, health: 100, speed: 0, ...extra?.source };
    return { holder, source, entry: fleet.add(holder, model, { source, kind: extra?.kind ?? 'traffic' }) };
  });
  return { scene, fleet, cars };
}

test('cars of one model are one draw, and nothing is drawn that is not in view', () => {
  const { fleet } = city([['Taxi', 12, 0], ['Taxi', 20, 0], ['Taxi', 28, 1], ['SUV', 15, 4], ['SUV', -40, 0]]);
  fleet.update(1 / 60); fleet.draw(camera());
  const s = fleet.stats();
  assert.deepEqual([s.near, s.far, s.wheels, s.draws], [4, 0, 16, 3], 'two models and one kind of wheel');
});

test('far cars share a silhouette, and a car in between does not flip back and forth', () => {
  const { fleet, cars } = city([['Taxi', 60, 0], ['NormalCar1', 70, 0], ['SportsCar', 80, 0]]);
  fleet.draw(camera());
  assert.deepEqual([fleet.stats().far, fleet.stats().draws], [3, 1]);
  cars[0].holder.position.x = 44; fleet.draw(camera()); assert.equal(fleet.stats().near, 1);
  cars[0].holder.position.x = 48; fleet.draw(camera()); assert.equal(fleet.stats().near, 1, 'on the way out it keeps its shape a little longer');
  cars[0].holder.position.x = 53; fleet.draw(camera()); assert.equal(fleet.stats().near, 0);
});

test('hidden and removed holders are gone, a changed owner keeps the car', () => {
  const { fleet, scene, cars } = city([['Taxi', 12, 0], ['SUV', 15, 4]]);
  cars[0].holder.visible = false; fleet.draw(camera());
  assert.equal(fleet.stats().near, 1);
  scene.remove(cars[1].holder); fleet.update(1 / 60);
  assert.equal(fleet.entries.length, 1);
  const mine = { model: 'Taxi', playerDriving: true, health: 100 }, colour = cars[0].entry.colour.getHex();
  cars[0].source.dent = [.4, 0, 0, 0];
  const entry = fleet.own(cars[0].holder, mine, 'parked');
  assert.equal(entry, cars[0].entry); assert.equal(entry.colour.getHex(), colour);
  assert.deepEqual(mine.dent, [.4, 0, 0, 0], 'a stolen car keeps its dents');
  const back = { model: 'Taxi', hx: 1, hz: 0, v: 0 };
  assert.equal(fleet.own(cars[0].holder, back, 'traffic').source, back);
  assert.equal(back.dent, undefined, 'back in traffic it is whole');
});

test('wheels follow the ground covered; an unknown model is drawn as a sedan', () => {
  const { fleet, cars } = city([['Taxi', 12, 0], ['Rocket', 20, 0]]);
  assert.equal(cars[1].entry.model, 'NormalCar1');
  fleet.update(1 / 60); fleet.draw(camera());
  for (let i = 0; i < 60; i++) { cars[0].holder.position.x += 5 / 60; fleet.update(1 / 60); }
  assert.ok(Math.abs(cars[0].entry.pose.spin * specOf({ model: 'Taxi' }).R - 5) < .01);
  cars[0].holder.position.x += 40; fleet.update(1 / 60);
  assert.equal(cars[0].entry.v, 0, 'put on another street it does not lurch');
});

test('lamps: brakes, reversing, indicators, all off in a parked car, dark after a hit', () => {
  const { fleet, cars: [t, p, d] } = city([['Taxi', 12, 0, { source: { v: 5, a: -2 } }], ['SUV', 15, 4, { kind: 'parked' }], ['SportsCar', 20, 0, { kind: 'parked', source: { playerDriving: true, speed: -2, steering: 0 } }]]);
  fleet.update(.1);
  assert.deepEqual([t.entry.on, t.entry.brake, t.entry.tail], [true, 1, 1]);
  assert.deepEqual([p.entry.on, p.entry.brake, p.entry.tail], [false, 0, 0]);
  assert.equal(d.entry.tail, 2, 'reversing lamp');
  Object.assign(d.source, { speed: 6, steering: .9 });
  let lit = 0;
  for (let i = 0; i < 120; i++) { fleet.update(1 / 60); lit += d.entry.left; assert.equal(d.entry.right, 0); }
  assert.ok(lit > 30 && lit < 90, 'it blinks');
  d.source.dent = [1, 0, 0, 0]; d.source.health = 40; fleet.update(.1);
  assert.equal(d.entry.dent[0], 1);
  d.source.health = 100; fleet.update(.1);
  assert.deepEqual(d.source.dent, [0, 0, 0, 0], 'a repair takes the dents out');
});

test('only what changed is written again', () => {
  const { fleet, cars } = city([['Taxi', 12, 0]]), view = camera();
  fleet.update(1 / 60); fleet.draw(view);
  const { mesh, data } = cars[0].entry.batch, was = [mesh.instanceMatrix.version, data.version];
  fleet.draw(view);
  assert.deepEqual([mesh.instanceMatrix.version, data.version], was);
  cars[0].holder.position.x += .5; fleet.draw(view);
  assert.deepEqual([mesh.instanceMatrix.version, data.version], [was[0] + 1, was[1]]);
});

test('all thirteen models can be shown in a room', () => {
  for (const model of Object.keys(MODELS)) {
    const mesh = bakeVehicle(model), { L } = specOf({ model });
    mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox;
    assert.ok(Math.abs(max.x - min.x - L) < L * .08 && min.y > -.02, model);
    mesh.geometry.dispose();
  }
});

test('the three worst-placed wrecks smoke, nearest first', () => {
  const cars = [5, 40, 20, 10, 300].map((x, i) => ({ x, z: 0, health: i === 3 ? 90 : 20 }));
  assert.deepEqual(smokers(cars, { x: 0, z: 0 }).map(s => s.car.x), [5, 20, 40]);
  assert.deepEqual(smokers(cars.slice(3, 4), { x: 0, z: 0 }), []);
});
