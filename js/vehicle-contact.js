// One vehicle runs into another: what was hit, how hard, on which side, and who gives way.
// Pure, so the crash rules are tested without the game. Walls stay in js/wall-slide.js.
import { impactShare, specOf, touchGap } from './vehicle-classes.js';
import { collisionPenalty } from './vehicle-system.js';
import { wallSlide } from './wall-slide.js';

const DRAG = 3, RUB = 2, REST = .15; // a shoved car loses speed by both and stands below REST m/s
const EPS = 1e-6;
const facing = c => (c.hx === undefined ? [Math.sin(c.heading), Math.cos(c.heading)] : [c.hx, c.hz]);

// Which side of a vehicle the point (x, z) is on.
function zoneAt(vehicle, x, z) {
  const [sin, cos] = facing(vehicle), { L, W } = specOf(vehicle), dx = x - vehicle.x, dz = z - vehicle.z;
  const along = (dx * sin + dz * cos) / L, left = (dx * cos - dz * sin) / W;
  return Math.abs(along) >= Math.abs(left) ? (along > 0 ? 'front' : 'rear') : left > 0 ? 'left' : 'right';
}

/** The vehicle `v` overlaps most, or null when it is a wall that is in the way. (nx, nz) points from
 *  `v` to it, `zone` is the side of `v`, `theirs` the side of the other one. */
export function contactOf(v, parked, traffic) {
  let best = null;
  const sin = Math.sin(v.heading), cos = Math.cos(v.heading), { r, discs } = specOf(v);
  for (const group of [parked, traffic]) for (const c of group) {
    if (c === v || Math.abs(c.x - v.x) > 9 || Math.abs(c.z - v.z) > 9) continue;
    const [hx, hz] = facing(c), { half } = specOf(c), touch = touchGap(v, c);
    for (const d of discs) {
      const x = v.x + d * sin, z = v.z + d * cos;
      const t = Math.max(-half, Math.min(half, (x - c.x) * hx + (z - c.z) * hz));
      const ox = c.x + t * hx - x, oz = c.z + t * hz - z, gap = Math.hypot(ox, oz), depth = touch - gap;
      if (depth <= 0 || (best && depth <= best.depth)) continue;
      const nx = gap > EPS ? ox / gap : sin, nz = gap > EPS ? oz / gap : cos;
      best = { car: c, nx, nz, depth, kind: group === parked ? 'parked' : 'traffic', px: x + nx * r, pz: z + nz * r };
    }
  }
  if (!best) return null;
  const { px, pz, ...hit } = best;
  return { ...hit, zone: zoneAt(v, px, pz), theirs: zoneAt(hit.car, px, pz) };
}

/** Sets a standing vehicle moving. */
export function shove(car, vx, vz) { car.push = { vx, vz }; }

/** Moves what was shoved until it stands. free(car, was) says whether it may be where it is now;
 *  `was` is its place before. Returns true while something moves. */
export function stepShoves(cars, dt, free) {
  let moving = false;
  for (const car of cars) {
    const { push } = car;
    if (!push) continue;
    const speed = Math.hypot(push.vx, push.vz), next = Math.max(0, speed * Math.exp(-DRAG * dt) - RUB * dt);
    if (car.playerDriving || speed < REST) { delete car.push; continue; }
    const was = { x: car.x, z: car.z };
    car.x += push.vx * dt; car.z += push.vz * dt;
    if (!free(car, was)) { Object.assign(car, was); delete car.push; continue; }
    push.vx *= next / speed; push.vz *= next / speed;
    moving = true;
  }
  return moving;
}

// A pushed car may leave an overlap but never go deeper into one: not with a wall, a car or the driver.
export const roomFor = (walls, parked, traffic) => {
  const others = parked.filter(c => !c.playerDriving), driver = parked.filter(c => c.playerDriving);
  const cost = car => [collisionPenalty(car, walls, others, traffic), collisionPenalty(car, [], driver, [])];
  return (car, was) => {
    const { x, z } = car, after = cost(car);
    if (!after[0] && !after[1]) return true;
    Object.assign(car, was);
    const before = cost(car);
    Object.assign(car, { x, z });
    return after.every((penalty, i) => penalty <= before[i] + EPS);
  };
};

const DENT = { from: 3, over: 22, most: .5 };
const ZONES = ['front', 'rear', 'left', 'right'];
/** Remembers where a vehicle was hit: car.dent = [front, rear, left, right], 0 to 1. Not saved. */
export function dent(car, zone, impact) {
  const i = ZONES.indexOf(zone), more = Math.min(DENT.most, (impact - DENT.from) / DENT.over) * specOf(car).tough;
  if (i < 0 || !(more > 0)) return;
  car.dent ||= [0, 0, 0, 0];
  car.dent[i] = Math.min(1, car.dent[i] + more);
}

/** Health points a crash costs this vehicle, before armour. */
export const crashDamage = (vehicle, impact) => Math.max(0, impact - 3) * specOf(vehicle).tough;

// Weight decides who keeps the speed. `v` still overlaps `hit.car`; true when that one made way.
function giveWay(system, v, hit, world) {
  const { car, nx, nz } = hit, [hx, hz] = facing(car), { mass } = specOf(v);
  const ahead = Math.sin(v.heading) * nx + Math.cos(v.heading) * nz;
  const theirs = hit.kind === 'traffic' ? (car.v || 0) * (hx * nx + hz * nz) : car.push ? car.push.vx * nx + car.push.vz * nz : 0;
  // Nothing closing in: a parked car is only touched, by a tail that swings round. It is moved aside.
  const closing = Math.max(0, v.speed * ahead - theirs);
  const { keep, push } = impactShare(mass, specOf(car).mass), gain = closing * push;
  const impact = Math.min(Math.abs(v.speed), closing); // as before: never more than one's own speed
  if (hit.kind === 'traffic') {
    if (!closing || !world.bump?.(car, gain * (hx * nx + hz * nz), gain * (hz * -nx + hx * nz))) return false;
  } else {
    // It moves by what it was driven into, if that place is free.
    const was = { x: car.x, z: car.z };
    car.x += nx * (hit.depth + .002); car.z += nz * (hit.depth + .002);
    if (!roomFor(world.walls, world.parked, world.traffic)(car, was)) { Object.assign(car, was); return false; }
    shove(car, nx * (theirs + gain), nz * (theirs + gain));
  }
  dent(car, hit.theirs, impact);
  system.collision(impact, { ...hit, speed: v.speed - closing * (1 - keep) * ahead });
  return true;
}

/** One frame of driving: steps, walls, other vehicles. `bump(car, along, across)` asks a traffic car to
 *  give way with that much extra speed ahead and to its right; it answers true when it does. */
export function driveStep(system, input, dt, world) {
  const { driving } = system, v = driving?.vehicle, { walls, parked, traffic } = world;
  if (!v) return;
  const penalty = () => collisionPenalty(v, walls, parked, traffic), { cls } = specOf(v);
  // Escaping a spawn overlap is allowed: without this, one bumper touch made every direction "blocked"
  // and the car could not be driven at all. A long vehicle flush in a wall cannot turn out of it, so
  // going along it at the same depth is fine too.
  const fits = (now, was) => now <= 1e-9 || now < was - EPS || (!!cls && was > 1e-9 && now <= was + EPS);
  for (let time = dt; time > EPS; time -= 1 / 60) {
    const heading = v.heading, was = penalty(), step = Math.min(time, 1 / 60);
    const move = system.step(input, step);
    v.x += move.dx; v.z += move.dz;
    if (fits(penalty(), was)) continue;
    const { heading: turned } = v, back = () => { v.x -= move.dx; v.z -= move.dz; v.heading = heading; };
    back();
    // Move the car itself to test: a copy would collide with the original, which is in `parked`.
    const free = (x, z, h) => {
      const old = [v.x, v.z, v.heading];
      v.x = x; v.z = z; v.heading = h;
      const clear = penalty() <= 1e-9;
      [v.x, v.z, v.heading] = old;
      return clear;
    };
    const slide = wallSlide(v, move, free);
    if (slide) { v.x += slide.dx; v.z += slide.dz; system.scrape(slide, step, free); continue; }
    v.x += move.dx; v.z += move.dz; v.heading = turned;
    // A car without a class bounces off everything, as it always did.
    const hit = cls ? contactOf(v, parked, traffic) : null;
    if (hit && giveWay(system, v, hit, world)) {
      if (hit.kind === 'parked' && fits(penalty(), was)) continue; // it made room: keep rolling behind it
      back();
      break;
    }
    back();
    if (hit) dent(hit.car, hit.theirs, Math.abs(v.speed));
    system.collision(Math.abs(v.speed), hit);
    break;
  }
}
