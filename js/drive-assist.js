// Steering help for touch: hold the stick up and the car follows the drawn route. Pure.
// It never stops for lights or keeps the limit: that stays the driver's job.
import { isBike, leanFor } from './motorcycle.js';
import { specOf } from './vehicle-classes.js';

export const LANE = 3; // the lane centre js/traffic-sim.js drives on, right of the road's line

const WHEEL = 0.12;          // more player steer than this wins at once
const WAIT = 0.4, BLEND = 0.3; // seconds of neutral wheel before help returns, and its fade in
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export function pointAt(path, metres) {
  let left = Math.max(0, metres);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d > 0 && left <= d) return { x: a.x + (b.x - a.x) * left / d, z: a.z + (b.z - a.z) * left / d };
    left -= d;
  }
  return { x: path.at(-1).x, z: path.at(-1).z };
}

// The route is the middle of the road: without this shift the car meets traffic head-on.
export function lanePoint(path, metres) {
  const p = pointAt(path, metres), q = pointAt(path, metres + 1), o = pointAt(path, Math.max(0, metres - 1));
  const h = Math.atan2(q.x - o.x, q.z - o.z);
  return { x: p.x - Math.cos(h) * LANE, z: p.z + Math.sin(h) * LANE, h };
}

const length = path => path.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z) : 0), 0);

export function createDriveAssist() {
  let neutral = WAIT + BLEND; // a car just entered is helped at once
  return {
    // steer: the player's own, + is left. -> { steer, slow }; slow means off the gas and brake.
    update({ car, path, steer = 0, throttle = false, brake = false, dt = 0 }) {
      const own = { steer, slow: false };
      if (Math.abs(steer) >= WHEEL) { neutral = 0; return own; }
      neutral += dt;
      const blend = clamp((neutral - WAIT) / BLEND, 0, 1);
      if (!blend || brake || car.speed < -0.5 || !(throttle || car.speed > 2)) return own;
      if (!path || path.length < 2 || length(path) < 8) return own;
      if (Math.hypot(path[0].x - car.x, path[0].z - car.z) > 7) return own;
      const { L, grip } = specOf(car);
      const look = clamp(5 + 0.5 * car.speed, 7, 16) + Math.max(0, L - 4.8) / 2; // its middle is further from its nose
      const goal = lanePoint(path, look);
      const off = wrap(Math.atan2(goal.x - car.x, goal.z - car.z) - car.heading);
      if (Math.abs(off) >= 1.9) return own; // the route goes the other way; round a corner it is up to a right angle off
      // A corner 0.9 s ahead: at speed the car would run wide, so lift and brake.
      const far = lanePoint(path, look + car.speed * 0.9);
      // A motorcycle has to lean over first: at speed it is told how far.
      return {
        steer: clamp(isBike(car) && car.speed > 12 ? leanFor(car, off, look) : off * 1.8, -1, 1) * blend + steer * (1 - blend),
        slow: car.speed > 10 * Math.min(1, grip) && Math.abs(wrap(far.h - car.heading)) > 0.5,
      };
    },
  };
}
