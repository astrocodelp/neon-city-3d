// Keeps the streets round the player busy. The city is far bigger than the crowd, so twice a second
// a few cars and people that are far away and out of sight move to a place near the player that is
// out of sight too. No three.js: game.js wires it, node tests drive it with plain objects.

import { specOf } from './vehicle-classes.js';

const TRIES = 12;                // places looked at per move: each may cost a line-of-sight walk
const CARS = 2, PEOPLE = 3;      // most moves per tick
const BUSY = 0.55;               // this share of the people near the player is enough: each one costs draw calls
const longer = v => Math.max(0, specOf(v).L - 4.8) / 2; // half of what it is longer than an ordinary car
const STUCK = 20;                // seconds of standing behind a parked vehicle before a car may go

// Distances in metres. People further than `hide` are not drawn, so pedMax may touch it.
export function createCrowdFocus({ interval = 0.5, carFar = 130, carMin = 60, carMax = 115 } = {}) {
  let wait = 0;
  const away = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  // Distance first, then the view cone and the walls: hidden(x, z) is the costly part.
  function place(player, min, max, hidden, extra) {
    let tries = 0;
    return (x, z) => {
      const d = Math.hypot(x - player.x, z - player.z);
      return d >= min && d <= max && tries < TRIES && extra(x, z) && (tries++, hidden(x, z));
    };
  }

  // ctx: { player, hidden(x, z), traffic, peds: { sim } or null, vehicles, hide, keepCar(car), keepPed(i), moved(kind, i) }.
  // keepCar and keepPed protect whoever the game still needs. Returns how many moved.
  function update(dt, { player, hidden, traffic, peds, vehicles = [], hide = 45, keepCar = () => false, keepPed = () => false, moved = () => {} }) {
    const done = { cars: 0, peds: 0 };
    wait += dt;
    if (wait < interval) return done;
    const passed = wait; wait = 0;
    for (const [i, car] of (traffic?.sim?.cars ?? []).entries()) {
      // `waited` starts again at every try to pass, so the standing time is counted here
      car.stuck = car.v < 0.3 && car.behind ? (car.stuck || 0) + passed : 0;
      if (done.cars >= CARS || (away(car, player) < carFar && car.stuck < STUCK) || keepCar(car) || !hidden(car.x, car.z)) continue;
      const free = (x, z) => vehicles.every(v => Math.hypot(v.x - x, v.z - z) >= 10 + longer(v) + longer(car));
      if (traffic.sim.relocate(car, place(player, carMin, carMax, hidden, free))) { car.stuck = 0; done.cars++; moved('car', i); }
    }
    const people = peds?.sim?.peds ?? [];
    const room = people.length * BUSY - people.filter(p => away(p, player) < hide).length;
    for (const [i, ped] of people.entries()) {
      if (done.peds >= Math.min(PEOPLE, room)) break;
      if (away(ped, player) < hide + 20 || keepPed(i) || !hidden(ped.x, ped.z)) continue;
      if (peds.sim.relocate(ped, place(player, hide * 0.6, hide, hidden, () => true))) { done.peds++; moved('ped', i); }
    }
    return done;
  }

  return { update };
}
