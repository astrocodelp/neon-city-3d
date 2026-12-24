// Where the vehicles of every kind stand: the parked ones, the dealer's, and what happens to them in a save.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR_SPAWNS, FIRST_NEW, carModel } from '../js/car-spawns.js';
import { DELIVERY, FRONTS } from '../js/places-plan.js';
import { DEALERSHIP, readCommerce, transact } from '../js/commerce.js';
import { MODELS, factsOf, specOf } from '../js/vehicle-classes.js';
import { onTrafficLane, createCarRecycler } from '../js/car-recycle.js';
import { NODES, onRoad } from '../js/city-layout.js';
import { crateSolids } from '../js/place-fronts.js';
import { doors } from '../js/interiors.js';
import { HEISTS } from '../js/heists.js';
import { PLACES, standOf } from '../js/outer-places.js';
import { JOB_PROPS } from '../js/job-props-plan.js';
import { PED_LOOPS } from '../js/ped-paths.js';
import { OUTER_PED_LOOPS } from '../js/ped-paths-outer.js';
import { blockedPose, collisionPenalty } from '../js/vehicle-system.js';
import { captureWorld, makeRoom, matchCar, resumePlan } from '../js/save-world.js';
import { gameColliders } from './lib/footprints.mjs';

const walls = [...gameColliders(), ...crateSolids()];
const parked = CAR_SPAWNS.map((s, i) => ({ ...s, id: 'car-' + i, model: carModel(i) }));
const sold = Object.entries(DEALERSHIP).map(([key, d]) => ({ id: 'owned-' + key, model: d.model, x: d.x, z: d.z, heading: d.heading }));
const bays = Object.values(FRONTS).flatMap(f => f.bays.map(([x, z]) => ({ model: 'SUV', x, z, heading: f.axis === 'x' ? 0 : Math.PI / 2 })));
const dealt = sold.filter(v => ['Compact', 'Bike', 'BoxTruck'].includes(v.model));
const fresh = [...parked.slice(FIRST_NEW), ...dealt];
/** Free ground between the body of `v` and a point; negative inside. */
function gapTo(v, p) {
  const { L, W } = specOf(v), sin = Math.sin(v.heading), cos = Math.cos(v.heading), dx = p.x - v.x, dz = p.z - v.z;
  const f = Math.abs(dx * sin + dz * cos) - L / 2, s = Math.abs(dx * cos - dz * sin) - W / 2;
  return Math.hypot(Math.max(f, 0), Math.max(s, 0)) + Math.min(0, Math.max(f, s));
}
const junction = v => Math.min(...[...NODES.values()].map(n => Math.max(Math.abs(n.x - v.x), Math.abs(n.z - v.z))));

test('the old parked cars keep their model, and one of each new kind stands in the city', () => {
  assert.equal(FIRST_NEW, 13);
  assert.deepEqual(parked.slice(0, 6).map(c => c.model), ['NormalCar1', 'SUV', 'SportsCar', 'NormalCar1', 'SUV', 'SportsCar']);
  assert.deepEqual(parked.slice(FIRST_NEW).map(c => c.model), ['Bike', 'Compact', 'BoxTruck', 'Taxi', 'CityBus']);
  for (const v of [...parked, ...sold]) assert.ok(Object.hasOwn(MODELS, v.model), v.id);
});

test('no new vehicle touches a wall, a crate, a painted bay or another one', () => {
  for (const v of fresh) {
    assert.equal(collisionPenalty(v, walls, [...parked, ...sold].filter(o => o.id !== v.id), []), 0, v.id);
    assert.equal(collisionPenalty(v, [], bays, []), 0, v.id + ' in a bay');
  }
});

test('traffic passes them, a bus too, and nobody finds the way to a door or a contract blocked', () => {
  const spots = [...doors, ...doors.map(d => d.approach).filter(Boolean), ...HEISTS.flatMap(h => h.stages.filter(s => !s.room)),
    ...PLACES.map(standOf), ...JOB_PROPS, ...Object.values(FRONTS).map(f => ({ x: f.loading[0], z: f.loading[1] }))];
  for (const v of fresh) {
    assert.ok(onRoad(v.x, v.z), v.id + ' is on the road');
    assert.equal(onTrafficLane(v.x, v.z, v), false, v.id);
    assert.ok(junction(v) - specOf(v).L / 2 > 11, v.id + ' keeps the junction free');
    // The middle of the near lane is 3 m from the middle of the street. A bus in it is 2.7 m wide with its mirrors.
    const alongX = Math.abs(Math.sin(v.heading)) > .5, across = alongX ? v.z : v.x;
    const middle = Math.round((across / 28 - 1) / 2) * 56 + 28, body = Math.abs(across - middle) - specOf(v).W / 2;
    assert.ok(body > 3 + 2.7 / 2 - .06, `${v.id}: ${body.toFixed(2)}`);
    for (const s of spots) assert.ok(gapTo(v, s) > 2.4, `${v.id} at ${s.x}, ${s.z}: ${gapTo(v, s).toFixed(1)}`);
  }
});

test('people on the pavement walk past the new vehicles, not through them', () => {
  for (const v of fresh) for (const { pts } of [...PED_LOOPS, ...OUTER_PED_LOOPS]) for (let i = 0; i < pts.length; i += 2) {
    const [ax, az, bx, bz] = [pts[i], pts[i + 1], pts[(i + 2) % pts.length], pts[(i + 3) % pts.length]];
    for (let t = 0; t <= 1; t += .02) assert.ok(gapTo(v, { x: ax + (bx - ax) * t, z: az + (bz - az) * t }) > .3, v.id);
  }
});

test('the dealer says what makes each of the six different', () => {
  assert.deepEqual(Object.values(DEALERSHIP).map(d => [d.model, d.speed]).slice(3), [['Compact', 23], ['Bike', 31], ['BoxTruck', 19]]);
  assert.equal(factsOf(DEALERSHIP.dart), '1,050 kg · quick steering');
  assert.equal(factsOf(DEALERSHIP.volt), '220 kg · very quick steering');
  assert.equal(factsOf(DEALERSHIP.hauler), '7,500 kg · wide turns');
  assert.equal(new Set(Object.values(DEALERSHIP).map(factsOf)).size, 6);
  for (const [id, d] of Object.entries(DEALERSHIP)) assert.deepEqual([d.x, d.z, d.heading], [DELIVERY[id].x, DELIVERY[id].z, DELIVERY[id].heading]);
});

test('all six cars and the one at the wheel fit in a save and come back', () => {
  const cars = [...parked, ...sold.map(v => ({ ...v, playerOwned: true }))].map(c => ({ ...c })), truck = cars.find(c => c.id === 'car-15');
  Object.assign(truck, { x: 30, z: 60, heading: 0 });
  const world = JSON.parse(JSON.stringify(captureWorld({ camera: { position: { x: 0, z: 0 }, rotation: { y: 0 } }, driving: { vehicle: truck, stolen: true }, cars, lastCarId: 'car-13' })));
  assert.deepEqual(world.cars.map(c => c.id).sort(), ['car-13', 'car-15', ...sold.map(v => v.id)].sort());
  const plan = resumePlan({ world }, { spawn: { x: 0, z: 26 } });
  assert.equal(plan.seat.id, 'car-15');
  assert.equal(matchCar(cars, plan.seat, { seat: true }), truck);
});

test('a new save in an old game: what it does not know is left out, the seat is another car', () => {
  const old = parked.slice(0, FIRST_NEW);
  assert.equal(matchCar(old, { id: 'car-17', model: 'CityBus' }), null);
  assert.equal(matchCar(old, { id: 'car-17', model: 'CityBus' }, { seat: true }), old[0]);
  assert.deepEqual(readCommerce({ garage: ['city', 'spaceship', 'hauler'] }).garage, ['city', 'hauler']);
});

test('an old save with a car on a new spot: the new vehicle moves along its kerb', () => {
  for (const spot of parked.slice(FIRST_NEW)) {
    const cars = parked.map(c => ({ ...c })), v = cars.find(c => c.id === spot.id);
    const blocked = c => onTrafficLane(c.x, c.z, c) || blockedPose(c, walls, cars, []);
    assert.equal(makeRoom(v, blocked), false, v.id + ' stays when nothing is in its way');
    Object.assign(cars[0], { x: spot.x, z: spot.z, heading: spot.heading });
    assert.equal(makeRoom(v, blocked), true, v.id);
    assert.equal(blockedPose(v, walls, cars, []), false);
    const step = Math.hypot(v.x - spot.x, v.z - spot.z);
    assert.ok(step >= 6 && step <= 18.01 && onRoad(v.x, v.z), `${v.id} moved ${step}`);
    assert.ok(junction(v) - specOf(v).L / 2 > 7, v.id + ' is not in the junction');
    for (const d of doors) assert.ok(gapTo(v, d) > 2.4, v.id + ' and ' + d.file);
  }
  const stuck = { x: 1, z: 2, heading: 0 };
  assert.equal(makeRoom(stuck, () => true), false);
  assert.deepEqual([stuck.x, stuck.z], [1, 2]);
});

test('after an arrest a bus never ends up on the spot of a small car', () => {
  const bus = { ...parked[17], x: 0, z: 0 }, thief = { ...parked[0], x: parked[17].x, z: parked[17].z };
  const vehicles = [bus, thief, ...parked.slice(1, 17).map(c => ({ ...c }))], recycler = createCarRecycler({ vehicles, traffic: {} });
  assert.equal(recycler.impound(bus, { x: 0, z: 0 }), false, 'the only kerb for a bus is taken');
  vehicles.splice(1, 1);
  assert.equal(recycler.impound(bus, { x: 0, z: 0 }), true);
  assert.deepEqual([bus.x, bus.z], [parked[17].x, parked[17].z]);
});

test('the dealer sells them, and says where the truck stands', () => {
  const commerce = readCommerce(), player = { money: 3000, health: 100 };
  const buy = id => transact({ commerce, player, kind: 'vehicle', id, save: () => true });
  assert.equal(buy('volt').message, 'Meridian Volt purchased. Collect it at the kerb outside.');
  assert.equal(buy('hauler').message, 'Meridian Hauler purchased. Collect it at the kerb round the corner.');
  assert.deepEqual([commerce.garage, player.money], [['volt', 'hauler'], 1000]);
});
