// Longer soak run with stats (not part of node --test).
// Usage: node tests/soak.mjs [seconds] [seeds] [--cars=20] [--plain | --today] [--parked] [--bumps] [--no-lights]
//   --plain   cars of no known model, as before there were classes; --today the seven cars with a model
//             file; else every class (DECK)
//   --parked  the parked cars of the city, some with long vehicles, and a few left in a lane
//   --bumps   now and then somebody runs into a car
// Fails when two cars touch, a car leaves the road, one runs a red light or stands for 90 seconds.
import { TrafficSim } from '../js/traffic-sim.js';
import { streetType } from '../js/street-type.js';
import { DECK } from '../js/vehicle-classes.js';
import { CAR_SPAWNS } from '../js/car-spawns.js';
import { onRoad } from '../js/city-layout.js';
import { corners, overlap } from './lib/car-boxes.mjs';

const words = process.argv.slice(2).filter(a => !a.startsWith('--')), flag = name => process.argv.includes('--' + name);
const secs = +(words[0] || 300), seeds = +(words[1] || 20), DT = 1 / 30;
const count = +(process.argv.find(a => a.startsWith('--cars='))?.slice(7) || 20);
const TODAY = ['Taxi', 'NormalCar1', 'NormalCar2', 'SUV', 'SportsCar', 'SportsCar2', 'Cop'];
const deck = flag('plain') ? null : flag('today') ? TODAY : DECK;
const kerb = CAR_SPAWNS.map((s, i) => ({ ...s, speed: 0, model: ['NormalCar1', 'SUV', 'SportsCar'][i % 3] }));
const extra = [['Bike', -8, 89.6, 1], ['Compact', 68, 22.4, -1], ['BoxTruck', 104, -78.3, -1], ['Taxi', 12, 78.4, -1], ['CityBus', -4, -78.2, -1]]
  .map(([model, x, z, side]) => ({ model, x, z, heading: side * Math.PI / 2, speed: 0 }));
const inLane = [['NormalCar1', -56, 31, 1], ['BoxTruck', 56, -31, -1], ['Bike', 0, 137, 1]].map(([model, x, z, side]) => ({ model, x, z, heading: side * Math.PI / 2, speed: 0 }));

const hits = new Map(), speeds = {}, classes = {}, note = (map, key) => map.set(key, (map.get(key) || 0) + 1);
let steps = 0, sum = 0, stopped = 0, hard = 0, off = 0, red = 0, longest = 0, jammed = 0, bumps = 0;
const add = (table, key, v) => (table[key] ||= []).push(v);
for (let seed = 1; seed <= seeds; seed++) {
  const sim = new TrafficSim({ seed, count, deck }), still = sim.cars.map(() => 0);
  const parked = flag('parked') ? [...kerb, ...extra] : [], later = flag('parked') ? [...inLane] : [];
  let roll = seed * 7919; const rand = () => (roll = (roll * 48271) % 2147483647) / 2147483647;
  if (flag('no-lights')) sim.lights.state = () => 'G';
  for (let f = 0; f < secs / DT; f++) {
    for (const p of later) if (sim.cars.every(c => Math.hypot(c.x - p.x, c.z - p.z) > 25)) { parked.push(p); later.splice(later.indexOf(p), 1); break; }
    // whose nose is still before the line while the light is red
    const before = sim.cars.map(c => (c.piece.kind === 'edge' && sim.toLine(c) > 0 && sim.lights.state(c.piece.to, c.piece.d, sim.t) === 'R' ? c.piece : null));
    if (flag('bumps') && f % 60 === 0) { const c = sim.cars[Math.floor(rand() * count)]; if (sim.bump(c, rand() * 24 - 6, rand() * 10 - 5)) bumps++; c.hitAt = f; }
    sim.update(DT, null, parked);
    sim.cars.forEach((c, i) => {
      steps++; sum += c.v; if (c.v < 0.1) stopped++; if (c.a < -6 && !(c.stunned > 0)) hard++;
      still[i] = c.v < 0.3 ? still[i] + DT : 0; longest = Math.max(longest, still[i]); if (still[i] > 90) jammed++;
      if (before[i] && (c.piece !== before[i] || sim.toLine(c) < -0.05) && !(f - c.hitAt < 300) && sim.t > 3) red++; // a car may start on the line;
      if (f % 15 === 0 && c.piece.kind === 'edge' && c.v > 1) { add(speeds, streetType(c.piece), c.v); add(classes, `${c.cls ?? 'plain'} ${streetType(c.piece)}`, c.v); }
    });
    if (f % 3) continue;
    const boxes = sim.cars.map(c => corners(c));
    sim.cars.forEach((c, i) => {
      if (boxes[i].some(([x, z]) => !onRoad(x, z, 1e-3))) { off++; note(hits, `off the road: ${c.cls} ${c.piece.kind}`); }
      for (let j = i + 1; j < count; j++) {
        const o = sim.cars[j];
        if (Math.hypot(c.x - o.x, c.z - o.z) < 9 && overlap(boxes[i], boxes[j])) note(hits, `${[c.cls, o.cls].sort().join('+')} ${c.piece.kind}/${o.piece.kind} seed ${seed}`);
      }
      for (const p of parked) if (Math.hypot(c.x - p.x, c.z - p.z) < 9 && overlap(boxes[i], corners(p))) note(hits, `${c.cls} at parked ${p.model} ${p.x},${p.z} ${c.piece.kind}`);
    });
  }
}
const row = list => { list.sort((a, b) => a - b); const at = q => +list[Math.floor((list.length - 1) * q)].toFixed(1); return { mean: +(list.reduce((a, b) => a + b, 0) / list.length).toFixed(1), p50: at(0.5), p95: at(0.95), max: at(1) }; };
const table = t => Object.fromEntries(Object.keys(t).sort().map(k => [k, row(t[k])]));
console.log(JSON.stringify({ secs, seeds, count, meanSpeed: +(sum / steps).toFixed(2), stoppedShare: +(stopped / steps).toFixed(3), hardBraking: +(hard / steps).toFixed(5), longestStop: +longest.toFixed(0), jammed, red, off, bumps }));
console.table(table(speeds)); if (flag('classes')) console.table(table(classes));
if (hits.size) console.log(Object.fromEntries([...hits].sort((a, b) => b[1] - a[1]).slice(0, 30)));
if (hits.size || jammed || red) process.exitCode = 1;
