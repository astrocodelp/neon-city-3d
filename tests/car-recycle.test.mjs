// Abandoned cars must leave the lanes, unseen, without breaking jobs or the sim/render lockstep.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TrafficSim } from '../js/traffic-sim.js';
import { takeTraffic } from '../js/vehicle-access.js';
import { createCarRecycler, onTrafficLane } from '../js/car-recycle.js';
import { CAR_SPAWNS } from '../js/car-spawns.js';
import { DEALERSHIP } from '../js/commerce.js';

const FAR = { x: 1000, z: 1000 };
function city({ seed = 3, steal = 0 } = {}) {
  const sim = new TrafficSim({ seed }), traffic = { sim, cars: sim.cars.map(c => ({ holder: { id: c.id }, yaw: 0 })) };
  const vehicles = [];
  for (let i = 0; i < 400; i++) sim.update(0.05);
  for (let k = 0; k < steal; k++) { const car = sim.cars[k * 4]; car.v = 0; takeTraffic(traffic, car, vehicles); }
  return { sim, traffic, vehicles, recycler: createCarRecycler({ vehicles, traffic }) };
}
const lockstep = ({ sim, traffic }) => assert.deepEqual(traffic.cars.map(c => c.holder.id), sim.cars.map(c => c.id));

test('stolen cars go back to the traffic pool once the player cannot see them', () => {
  const c = city({ steal: 3 });
  const near = { x: c.vehicles[0].x, z: c.vehicles[0].z };
  assert.equal(c.recycler.update(1, { player: near, inView: () => true }).length, 0, 'nothing in view moves');
  assert.equal(c.recycler.update(0.5, { player: FAR }).length, 0, 'once a second only');
  assert.equal(c.recycler.update(0.5, { player: FAR }).length, 3);
  assert.equal(c.vehicles.length, 0);
  assert.equal(c.sim.cars.length, 20);
  lockstep(c);
});

test('cars near the player, driven or needed by a steal job stay', () => {
  const c = city({ steal: 3 });
  const [a, b, d] = c.vehicles;
  a.playerDriving = true;
  c.recycler.update(1, { player: { x: b.x, z: b.z }, keep: v => v === d });
  assert.ok(c.vehicles.includes(a) && c.vehicles.includes(b) && c.vehicles.includes(d));
});

test('a returning car is never placed near the player, in view, or on top of another', () => {
  const c = city({ steal: 1 });
  const player = { x: -c.vehicles[0].x, z: -c.vehicles[0].z };
  if (Math.hypot(player.x - c.vehicles[0].x, player.z - c.vehicles[0].z) <= 60) player.x += 130;
  const before = c.sim.cars.map(o => ({ x: o.x, z: o.z }));
  assert.equal(c.recycler.update(1, { player, inView: x => x > 0 && c.vehicles[0].x <= 0 }).length, 1);
  const back = c.sim.cars.at(-1);
  assert.ok(Math.hypot(back.x - player.x, back.z - player.z) > 60);
  assert.ok(before.every(o => Math.hypot(o.x - back.x, o.z - back.z) >= 10));
});

test('spawn and owned cars go home, keep their slot and lose damage', () => {
  const c = city();
  const spawn = CAR_SPAWNS[1];
  const stray = { id: 'car-0', x: -25, z: 0, heading: 1, speed: 4, occupied: true, health: 20, destroyed: true, maxSpeed: 40, grip: 2, armor: 1 };
  const moved = { id: 'car-1', ...spawn, x: 31, z: 10, speed: 0, health: 100 };
  const owned = { id: 'owned-city', dealerId: 'city', playerOwned: true, x: 25, z: -40, heading: 2, speed: 0, health: 30, maxSpeed: 30 };
  c.vehicles.push(stray, moved, owned);
  assert.equal(c.recycler.update(1, { player: FAR }).length, 3);
  assert.deepEqual(c.vehicles, [stray, moved, owned]);
  assert.deepEqual([stray.x, stray.z, stray.heading, stray.occupied, stray.health, stray.destroyed], [CAR_SPAWNS[0].x, CAR_SPAWNS[0].z, CAR_SPAWNS[0].heading, false, 100, false]);
  assert.deepEqual([stray.maxSpeed, stray.grip, stray.armor], [undefined, undefined, undefined]);
  assert.equal(moved.occupied, spawn.occupied);
  assert.deepEqual([owned.x, owned.z, owned.health, owned.maxSpeed], [DEALERSHIP.city.x, DEALERSHIP.city.z, 100, 30]);
  assert.equal(c.recycler.update(1, { player: FAR }).length, 0, 'a car already home is left alone');
});

test('cars parked off the lanes are left where they are', () => {
  const c = city();
  const car = { id: 'car-0', x: 50, z: 50, heading: 0 };
  c.vehicles.push(car);
  assert.equal(onTrafficLane(50, 50), false);
  assert.equal(c.recycler.update(1, { player: FAR }).length, 0);
  assert.equal(car.x, 50);
});

test('refill keeps traffic flowing: no jam after cars are abandoned and recycled', () => {
  const stuck = recycle => {
    const c = city({ steal: 3 });
    for (let i = 0; i < 4800; i++) { if (recycle && i === 20) c.recycler.update(1, { player: FAR }); c.sim.update(0.05, null, c.vehicles); }
    const at = c.sim.cars.map(o => ({ x: o.x, z: o.z }));
    for (let i = 0; i < 1200; i++) c.sim.update(0.05, null, c.vehicles);
    return c.sim.cars.filter((o, k) => Math.hypot(o.x - at[k].x, o.z - at[k].z) < 3).length;
  };
  assert.ok(stuck(false) >= 3, 'without recycling the lanes jam');
  assert.equal(stuck(true), 0);
});

test('no parked spawn or delivery bay stands in a traffic lane', () => {
  for (const s of [...CAR_SPAWNS, ...Object.values(DEALERSHIP)]) assert.equal(onTrafficLane(s.x, s.z), false, `${s.x}, ${s.z}`);
});
