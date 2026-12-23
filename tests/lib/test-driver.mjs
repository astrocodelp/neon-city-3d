// Somebody at the wheel for the tests: follows a list of junctions with the game's own steering help,
// crash rules and walls. The gas is down all the way; only the help brakes for corners.
import { createVehicleSystem } from '../../js/vehicle-system.js';
import { createDriveAssist } from '../../js/drive-assist.js';
import { driveStep, roomFor, stepShoves } from '../../js/vehicle-contact.js';
import { ahead, project } from '../../js/gps.js';
import { edgeColliders } from '../../js/ring-edge-plan.js';
import { MODELS, specOf } from '../../js/vehicle-classes.js';
import { createPolice } from '../../js/police-system.js';
import { STAR_THRESHOLDS, createWanted } from '../../js/wanted-system.js';
import { gameColliders } from './footprints.mjs';

export const walls = gameColliders().concat(edgeColliders());
export const modelOf = cls => Object.keys(MODELS).find(m => MODELS[m].cls === cls);

export function driver(cls, path, { parked = [] } = {}) {
  const [a, b] = path, heading = Math.atan2(b.x - a.x, b.z - a.z), hits = [];
  // In its lane, 3 m to the right of the middle.
  const v = { model: modelOf(cls), x: a.x - Math.cos(heading) * 3, z: a.z + Math.sin(heading) * 3, heading, speed: 0 };
  const system = createVehicleSystem({ onCollision: info => hits.push({ ...info, x: v.x, z: v.z }) }), assist = createDriveAssist(), list = [v, ...parked];
  system.enter(v, v);
  let from = 0;
  return {
    v, hits, path,
    get left() { return path.length - from; },
    /** One frame. `gas` false lets it roll. */
    tick(dt, { gas = true } = {}) {
      const near = walls.filter(c => Math.abs(c.x - v.x) < c.hx + 9 && Math.abs(c.z - v.z) < c.hz + 9);
      // A few legs at a time: a round trip crosses its own start.
      from += project(path.slice(from, from + 4), v).seg;
      const route = ahead(path.slice(from, from + 5), v);
      const help = assist.update({ car: v, path: route, throttle: gas, dt });
      const input = help.slow ? { steer: help.steer, brake: true, assisted: true } : { steer: help.steer, forward: gas };
      stepShoves(list, dt, roomFor(near, list, []));
      driveStep(system, input, dt, { walls: near, parked: list, traffic: [] });
    },
  };
}

const rngFrom = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const inWall = (x, z) => walls.some(w => Math.abs(x - w.x) < w.hx && Math.abs(z - w.z) < w.hz);
const hidden = (a, b) => { // the same steps js/game.js takes
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1.5));
  for (let i = 1; i < steps; i++) if (inWall(a.x + (b.x - a.x) * i / steps, a.z + (b.z - a.z) * i / steps)) return true;
  return false;
};

/** A getaway in the ring: away from the police cars and, unless `turn` says otherwise, straight on, where speed counts.
 *  -> { time, pits, away, busted, crashes } */
export function getaway(cls, stars, seed, { limit = 240, turn = -40 } = {}) {
  const random = rngFrom(seed * 7919), dt = 1 / 30, lines = [-140, -84, -28, 28, 84, 140];
  const path = [{ x: -28, z: -28 }, { x: 28, z: -28 }], car = driver(cls, path), { v } = car;
  const wanted = createWanted(), police = createPolice({ random });
  wanted.set(STAR_THRESHOLDS[stars - 1]);
  let time = 0, pits = 0, busted = false;
  const next = () => {
    const [a, b] = path.slice(-2), ways = [[56, 0], [-56, 0], [0, 56], [0, -56]].map(([x, z]) => ({ x: b.x + x, z: b.z + z }))
      .filter(p => lines.includes(p.x) && lines.includes(p.z) && !(p.x === a.x && p.z === a.z));
    const score = p => Math.min(90, ...police.cruisers.map(c => Math.hypot(c.x - p.x, c.z - p.z))) + ((p.x - b.x) * (b.x - a.x) + (p.z - b.z) * (b.z - a.z) ? 0 : turn) + random() * 10;
    path.push(ways.map(p => [score(p), p]).sort((p, q) => q[0] - p[0])[0][1]);
  };
  for (; time < limit && wanted.stars && !busted; time += dt) {
    while (car.left < 4) next();
    car.tick(dt);
    const r = police.update(dt, { stars: wanted.stars, player: { x: v.x, z: v.z, heading: v.heading, speed: v.speed, top: specOf(v).top, driving: true, health: 100 }, losBlocked: hidden });
    for (const hit of r.pit) { v.speed *= hit.slow; pits++; }
    busted = r.busted;
    wanted.update(dt, { seenByPolice: r.seen });
  }
  return { time, pits, busted, away: !wanted.stars, crashes: car.hits.length };
}
