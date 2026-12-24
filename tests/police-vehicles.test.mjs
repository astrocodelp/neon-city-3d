// The hunt with vehicles that are longer, heavier or smaller than a car: contact, blocks, room and the arrest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPolice } from '../js/police-system.js';
import { roadRoute } from '../js/heist-route.js';
import { specOf } from '../js/vehicle-classes.js';

const make = () => createPolice({ roadRoute, random: (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(7) });
const at = (model, extra = {}) => ({ x: 28, z: 0, heading: 0, speed: 12, driving: true, health: 100, model, ...extra });
/** One cruiser `gap` metres behind the middle of the player: the contact it makes, if any. */
const ram = (model, gap) => { const p = make(); p.add(28, -gap, 0).speed = 8; return p.update(.02, { stars: 2, player: at(model) }).pit[0]; };

test('a heavy vehicle loses little speed to a police car, a motorcycle a lot', () => {
  const [plain, sedan, bike, truck, bus] = [undefined, 'NormalCar1', 'Bike', 'BoxTruck', 'CityBus'].map(model => ram(model, 1.4));
  for (const hit of [plain, sedan]) assert.deepEqual([hit.slow, hit.damage], [.5, 6]);
  assert.ok(bike.slow < .3 && bike.damage === 9, JSON.stringify([bike.slow, bike.damage]));
  assert.ok(truck.slow > .85 && truck.slow <= .9 && truck.damage === 3);
  assert.ok(bus.slow === .9 && bus.damage === 3);
});

test('contact is measured from the body, not from the middle of a bus', () => {
  assert.equal(ram('NormalCar1', 3.6), undefined);
  assert.ok(ram('CityBus', 3.6), 'its tail is 4.3 m behind its middle');
  assert.equal(ram('Bike', 2.4), undefined, 'a motorcycle is short');
});

test('a police car across the lane stops a truck less than a car', () => {
  const block = model => {
    const p = createPolice({ random: () => .5, tactics: { update() {}, clear() {}, release() {} } }), c = p.add(28, 4.2, Math.PI / 2);
    Object.assign(c, { role: 'block', goal: { x: 28, z: 4.2, across: Math.PI / 2 }, across: true });
    return p.update(.02, { stars: 3, player: at(model) }).pit[0];
  };
  assert.equal(block('NormalCar1'), undefined, 'a car is not there yet');
  const truck = block('BoxTruck');
  assert.ok(truck?.block && truck.slow > .6 && truck.damage === 3, JSON.stringify(truck?.slow));
});

/** The least distance from the middle of a police car to the body of `o` while it drives at it. */
function closest(o) {
  const p = make(), c = p.add(25, -45, 0), { L, W } = specOf(o), sin = Math.sin(o.heading), cos = Math.cos(o.heading);
  let least = Infinity;
  for (let t = 0; t < 12; t += .05) {
    p.update(.05, { stars: 2, player: { x: 28, z: 60, speed: 0, driving: true, heading: 0, health: 100 }, obstacles: [o] });
    const dx = c.x - o.x, dz = c.z - o.z, f = Math.abs(dx * sin + dz * cos) - L / 2, s = Math.abs(dx * cos - dz * sin) - W / 2;
    least = Math.min(least, Math.hypot(Math.max(f, 0), Math.max(s, 0)));
  }
  return least;
}
test('police cars stop behind a bus or a truck and never stand in it', () => {
  for (const model of ['CityBus', 'BoxTruck', 'FireTruck', 'SUV', 'Compact', 'Bike', 'NormalCar1'])
    for (const [x, heading] of [[25, 0], [27.5, 0], [26, Math.PI / 2]])
      assert.ok(closest({ x, z: -8, heading, speed: 0, model }) > .85, `${model} ${x} ${heading}: ${closest({ x, z: -8, heading, speed: 0, model }).toFixed(2)}`);
});

test('an arrest at the wheel works in every kind, and no officer stands inside it', () => {
  for (const model of ['NormalCar1', 'Compact', 'Bike', 'BoxTruck', 'CityBus', 'FireTruck']) {
    const p = make(), player = at(model, { speed: 0, x: 30.5 }), { L, W } = specOf(player);
    p.add(25, -9, 0);
    let outcome = null;
    for (let t = 0; t < 90 && !outcome; t += .05) {
      outcome = p.update(.05, { stars: 2, player }).outcome;
      for (const o of p.officers.list) assert.ok(Math.abs(o.x - player.x) > W / 2 - .05 || Math.abs(o.z - player.z) > L / 2 - .05, `${model}: officer at ${o.x - player.x}, ${o.z}`);
    }
    assert.equal(outcome, 'detained', model);
  }
});
