// Traffic with every vehicle class: speeds by street, lengths, long bodies, crashes, lamps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TrafficSim, signalsOf } from '../js/traffic-sim.js';
import { STREET, CROWDED, BUSY, streetType, streetAt, limitOf, limitAt } from '../js/street-type.js';
import { LOTS } from '../js/park-plan.js';
import { DECK, CLASSES, driverOf, specOf } from '../js/vehicle-classes.js';
import { NODES, step, onRoad } from '../js/city-layout.js';
import { onTrafficLane, createCarRecycler } from '../js/car-recycle.js';
import { createTickets } from '../js/traffic-tickets.js';
import { corners, overlap } from './lib/car-boxes.mjs';

const DT = 1 / 30;
const node = (i, j) => NODES.get(`${i},${j}`);
const p95 = list => list.sort((a, b) => a - b)[Math.floor(list.length * 0.95)];
// One car of a model on the street that starts at junction (i, j) heading d, s metres along it.
function alone(model, [i, j, d] = [0, 2, 0], s = 5, v = 5) {
  const sim = new TrafficSim({ seed: 11, count: 1, deck: [model] }), car = sim.cars[0];
  const { x, z } = node(i, j), end = step(node(i, j), d);
  const lane = sim.freeLane((a, b, piece) => piece.from.x === x && piece.from.z === z && piece.to === end);
  Object.assign(car, { piece: lane.piece, s, v, prev: null }); sim.plan(car); sim.place();
  return { sim, car };
}

test('streets: the ring is fast, homes are slow, crowded streets slower still', () => {
  const kinds = {};
  for (const n of NODES.values()) for (const d of [0, 1]) if (step(n, d)) (kinds[streetType({ from: n, to: step(n, d) })] ||= []).push({ from: n, to: step(n, d) });
  assert.deepEqual([kinds.ring.length, kinds.homes.length, kinds.centre.length], [20, 8, 32]);
  assert.ok(STREET.parking < STREET.homes && STREET.homes < STREET.centre && STREET.centre < STREET.ring);
  const crowded = kinds.centre.filter(e => limitOf(e) < STREET.centre);
  assert.equal(crowded.length, 4);
  for (const e of crowded) assert.equal(limitOf(e), STREET.centre * BUSY);
  CROWDED.push({ x0: 110, x1: 114, z0: -30, z1: -26 });
  assert.equal(limitOf({ from: node(3, 1), to: node(4, 1) }), STREET.homes * BUSY);
  CROWDED.pop();
});

test('the ticket limit follows the street, in a junction the faster one', () => {
  assert.deepEqual([[140, 0], [0, 28], [112, 28], [-120, -84], [137, 28], [84, 0], [56, 56], [-112, 20]].map(p => streetAt(...p)),
    ['ring', 'centre', 'homes', 'homes', 'ring', 'centre', 'centre', 'homes']);
  assert.ok(limitAt(140, 0) > limitAt(0, 28) && limitAt(0, 28) > limitAt(112, 28));
  for (const { x0, x1, z0, z1 } of LOTS) assert.equal(streetAt((x0 + x1) / 2, (z0 + z1) / 2), 'parking');
  assert.equal(streetAt(-150, 50), 'ring');
  assert.ok(limitAt(-158, 50) < limitAt(112, 28));
  // traffic itself never gets a speeding ticket
  for (const model of DECK) for (let id = 0; id < 40; id++) {
    const { top, pace } = driverOf(model, id);
    assert.ok(Math.min(top, STREET.ring * pace) < 20 && STREET.homes * pace < 13 && STREET.centre * pace < 16);
  }
  const frame = { speed: 15, driving: true, heat: 0, player: { x: 0, z: 0 }, officer: { holder: { position: { x: 9, z: 0 } } } };
  assert.equal(createTickets().update(1.2, frame), null);
  assert.equal(createTickets().update(1.2, { ...frame, limit: 13 }).rule, 'speeding');
});

test('every class in traffic: no crash, no jam, on the road, slow at home and fast on the ring', () => {
  const speeds = {}, sports = [], bus = []; let sum = 0, steps = 0;
  for (const seed of [1, 2, 3, 7, 11]) {
    const sim = new TrafficSim({ seed, count: 20, deck: DECK }), still = sim.cars.map(() => 0);
    assert.equal(new Set(sim.cars.map(c => c.cls)).size, 11);
    for (let f = 0; f < 120 / DT; f++) {
      const red = sim.cars.map(c => (c.piece.kind === 'edge' && sim.toLine(c) > 0 && sim.lights.state(c.piece.to, c.piece.d, sim.t) === 'R' ? c.piece : null));
      sim.update(DT);
      sim.cars.forEach((c, i) => {
        sum += c.v; steps++; still[i] = c.v < 0.3 ? still[i] + DT : 0;
        assert.ok(still[i] < 90, `${c.model} stands for 90 s`);
        assert.ok(!red[i] || (c.piece === red[i] && sim.toLine(c) > -0.05), `${c.model} ran a red light`);
        if (f % 15 || c.piece.kind !== 'edge' || c.v < 1) return;
        const type = streetType(c.piece); (speeds[type] ||= []).push(c.v);
        if (type === 'ring' && c.cls === 'sports') sports.push(c.v);
        if (type === 'ring' && c.cls === 'bus') bus.push(c.v);
      });
      if (f % 3) continue;
      const boxes = sim.cars.map(c => corners(c));
      sim.cars.forEach((c, i) => {
        for (const [x, z] of boxes[i]) assert.ok(onRoad(x, z, 1e-3), `${c.model} left the road at ${x.toFixed(1)}, ${z.toFixed(1)}`);
        for (let j = 0; j < i; j++) assert.ok(!overlap(boxes[i], boxes[j]), `${c.model} and ${sim.cars[j].model} touch, seed ${seed}, ${sim.t.toFixed(1)} s`);
      });
    }
  }
  assert.ok(sum / steps >= 3.3, `average ${(sum / steps).toFixed(2)} m/s`);
  const { homes, centre, ring } = Object.fromEntries(Object.entries(speeds).map(([k, v]) => [k, p95(v)]));
  assert.ok(homes < centre && centre < ring, `homes ${homes}, centre ${centre}, ring ${ring}`);
  assert.ok(p95(sports) > p95(bus) + 1, `sports ${p95(sports)}, bus ${p95(bus)}`);
});

test('two drivers of one model do not drive alike', () => {
  const paces = Array.from({ length: 8 }, (_, id) => driverOf('NormalCar1', id).pace);
  assert.ok(new Set(paces.map(p => p.toFixed(3))).size === 8 && Math.max(...paces) - Math.min(...paces) > 0.08);
});

test('bus, truck and fire engine take every turn of the city without touching a kerb', () => {
  for (const model of ['CityBus', 'BoxTruck', 'FireTruck', 'Ambulance']) {
    let turns = 0;
    for (const n of NODES.values()) for (let d = 0; d < 4; d++) {
      if (!step(n, d)) continue;
      const { sim, car } = alone(model, [n.i, n.j, d], 30), seen = new Set();
      for (let k = 0; k < 12; k++) { sim.plan(car); seen.add(car.turn); }   // the exits it may choose
      for (const turn of seen) {
        Object.assign(car, { s: 30, turn, piece: car.piece }); turns++;
        const start = car.piece;
        car.next = null; while (car.next?.d !== turn.dOut || car.turn !== turn) sim.plan(car);
        car.s = 30;
        for (let s = 30; s < start.len + turn.len + 10; s += 0.5) {
          if (s < start.len) { car.piece = start; car.s = s; car.prev = null; }
          else if (s < start.len + turn.len) { car.piece = turn; car.s = s - start.len; car.prev = start; }
          else { car.piece = car.next; car.s = s - start.len - turn.len; car.prev = turn; }
          sim.place();
          for (const [x, z] of corners(car)) assert.ok(onRoad(x, z, 1e-3), `${model} at ${n.i},${n.j}: ${x.toFixed(2)}, ${z.toFixed(2)}`);
        }
        car.piece = start; car.prev = null;
      }
    }
    assert.ok(turns >= 180, `${turns} turns`);
  }
});

test('a car behind a parked truck gets round it, a bus waits longer or passes, nobody touches it', () => {
  for (const model of ['Compact', 'SUV', 'SportsCar', 'Bike', 'BoxTruck', 'CityBus']) for (const parked of ['BoxTruck', 'NormalCar1', 'Bike']) {
    const { sim, car } = alone(model), start = car.piece, it = { model: parked, x: -54, z: 31, heading: Math.PI / 2, speed: 0 };
    let passed = 0;
    for (let f = 0; f < 60 / DT && !passed; f++) {
      sim.update(DT, null, [it]);
      assert.ok(!overlap(corners(car), corners(it)), `${model} touched the ${parked}`);
      for (const [x, z] of corners(car)) assert.ok(onRoad(x, z, 1e-3), `${model} left the road at ${x.toFixed(2)}, ${z.toFixed(2)}`);
      if (car.piece !== start) passed = sim.t;
    }
    assert.ok(passed, `${model} never got round the ${parked}`);
    if (model === 'CityBus') assert.ok(passed > 12);
  }
});

test('long ones are parked further from the lane, and a bus passes a truck at its kerb', () => {
  assert.equal(onTrafficLane(0, 22.5), false);
  assert.equal(onTrafficLane(0, 22.5, { model: 'NormalCar1' }), false);
  assert.equal(onTrafficLane(0, 22.8, { model: 'Bike' }), false);
  assert.equal(onTrafficLane(0, 22.8, { model: 'BoxTruck' }), true);
  const { sim, car } = alone('CityBus', [0, 2, 0], 5, 8), start = car.piece, truck = { model: 'BoxTruck', x: -54, z: 28 + 5.7, heading: Math.PI / 2, speed: 0 };
  sim.lights.state = () => 'G';
  let slowest = Infinity;
  while (car.piece === start && car.x < -44) { sim.update(DT, null, [truck]); slowest = Math.min(slowest, car.v); assert.ok(!overlap(corners(car), corners(truck))); }
  assert.ok(slowest > 4, `the bus slowed to ${slowest.toFixed(1)}`);
});

test('an abandoned bus goes back into traffic with room around it', () => {
  const sim = new TrafficSim({ seed: 3, count: 20, deck: DECK }), traffic = { sim, cars: sim.cars.map(c => ({ holder: { id: c.id } })) };
  for (let f = 0; f < 600; f++) sim.update(DT);
  const bus = { id: 'traffic-77', model: 'CityBus', x: 0, z: 31, heading: Math.PI / 2, holder: {} }, vehicles = [bus];
  createCarRecycler({ vehicles, traffic }).update(1, { player: { x: 1000, z: 1000 } });
  const back = sim.cars.at(-1);
  assert.deepEqual([vehicles.length, back.model, back.cls, back.len], [0, 'CityBus', 'bus', CLASSES.bus.L]);
  for (const o of sim.cars) if (o !== back) assert.ok(Math.hypot(o.x - back.x, o.z - back.z) >= 5 + (o.len + back.len) / 2);
  const boxes = () => sim.cars.map(c => corners(c));
  for (let f = 0; f < 600; f++) { sim.update(DT); const b = boxes(); for (let i = 0; i < 20; i++) assert.ok(!overlap(b[20], b[i])); }
});

test('a car that is hit rolls on, slides aside within its lane, stands with its hazards on and drives on', () => {
  const { sim, car } = alone('NormalCar1', [0, 2, 0], 8, 0), from = car.s;
  assert.equal(sim.bump(car, 6, 3), true);
  assert.ok(car.v > 4);
  sim.update(DT);
  assert.deepEqual(signalsOf(car), { hazard: true, right: false, left: false, brake: true });
  for (let f = 0; f < 60; f++) sim.update(DT);
  assert.ok(car.s > from + 1 && car.v < 0.01);
  assert.ok(car.lat > 0.3 && car.lat <= 1);
  for (let f = 0; f < 150; f++) sim.update(DT);
  assert.ok(car.v > 2 && Math.abs(car.lat) < 0.1 && !signalsOf(car).hazard);
  assert.equal(sim.bump({}, 6, 0), false, 'not in traffic any more');
});

test('a car that is hit is never pushed into the one ahead or over the stop line', () => {
  const { sim, car } = alone('Taxi', [0, 2, 0], 20, 0), ahead = { model: 'BoxTruck', x: car.x + 11.5, z: car.z, heading: Math.PI / 2, speed: 0 };
  sim.update(DT, null, [ahead]);
  sim.bump(car, 20, 0);
  for (let f = 0; f < 60; f++) { sim.update(DT, null, [ahead]); assert.ok(!overlap(corners(car), corners(ahead))); }
  const red = alone('SUV', [0, 2, 0], 30, 0);
  red.sim.lights.state = () => 'R';
  red.sim.bump(red.car, 25, 0);
  for (let f = 0; f < 300; f++) red.sim.update(DT);
  assert.equal(red.car.piece.kind, 'edge');
  assert.ok(red.sim.toLine(red.car) > -0.1);
});

test('lamps: the indicator from 25 m before a turn to its end, brake lamps when slowing or standing', () => {
  const { sim, car } = alone('Compact'), out = {};
  sim.lights.state = () => 'G';
  while (car.turn.dOut !== 1) sim.plan(car);   // right, heading east
  assert.equal(signalsOf(car, out), out);
  assert.deepEqual(sim.signalsOf(car), out);
  assert.equal(sim.signalsOf(car), sim.signalsOf(car));
  assert.equal(out.right, false);
  let first = 0, braked = false;
  while (car.piece.kind === 'edge') { sim.update(DT); signalsOf(car, out); if (out.right && !first) first = car.piece.len - car.s; braked ||= out.brake; assert.equal(out.left, false); }
  assert.ok(first > 23 && first <= 25 && braked);
  while (car.piece.kind === 'turn') { assert.equal(signalsOf(car, out).right, true); sim.update(DT); }
  assert.equal(signalsOf(car, out).right, false);
});

test('a car is not put in front of one that cannot stop any more', () => {
  const { sim, car } = alone('SportsCar', [-1, -1, 0], 5, 19);
  assert.equal(sim.open(null, 4.7, 0, car.x + 25, car.z, car.piece), false);
  assert.equal(sim.open(null, 4.7, 18, car.x + 25, car.z, car.piece), true);
  assert.ok(specOf(car).traffic.top >= 19);
});

test('a car keeps behind one that turns off another way until its tail is out of the lane', () => {
  for (const model of ['Compact', 'BoxTruck', 'CityBus']) {
    const { sim, car } = alone('SportsCar', [0, 2, 0], 12, 9), slow = { id: 1, piece: car.piece, s: 30, v: 1, a: 0, committed: true };
    sim.lights.state = () => 'G';
    sim.drive(slow, model); sim.cars.push(slow);
    do sim.plan(slow); while (slow.turn.dOut !== 1);
    do sim.plan(car); while (car.turn.dOut !== 0);
    slow.committed = true; slow.top = 1.5; sim.place();
    let through = false;
    for (let f = 0; f < 40 / DT && !through; f++) {
      sim.update(DT); through = car.prev?.kind === 'turn';
      assert.ok(!overlap(corners(car), corners(slow)), `touched the ${model}`);
    }
    assert.ok(through, `stuck behind the ${model}`);
  }
});
