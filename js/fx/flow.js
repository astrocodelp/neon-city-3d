// Driving close and sideways pays a little: near misses and slides make a chain, and a chain of two
// or more pays once when it runs out. A crash loses it. Pure; js/fx/feel.js draws it.
import { discs, specOf, touchGap } from '../vehicle-classes.js';

export const NEAR = { min: 2.18, max: 2.75, speed: 12, relative: 10, again: 5 }; // min is where cars touch
export const CHAIN = { window: 4, near: 3, slidePerSecond: 3, maxMult: 4, maxPay: 60,
  purse: 120, refill: 1 }; // dollars a second: circling in one spot must stay far below a street job
const SLIDING = { slide: 0.6, speed: 9, step: 0.7 };
const FAR = 8, PASSED = 4; // metres

// Traffic carries its direction (hx, hz, v), a cruiser its heading and speed.
const facing = c => (c.hx === undefined ? [Math.sin(c.heading), Math.cos(c.heading)] : [c.hx, c.hz]);

// The gap as collisionPenalty() measures it, from the discs of the player's car to the other's middle
// line, in the terms of two ordinary cars: whatever the size, they touch at NEAR.min.
export function carGap(v, c) {
  const [hx, hz] = facing(c), { half } = specOf(c);
  let gap = Infinity;
  for (const d of discs(v)) {
    const x = v.x + d * Math.sin(v.heading) - c.x, z = v.z + d * Math.cos(v.heading) - c.z;
    const t = Math.max(-half, Math.min(half, x * hx + z * hz));
    gap = Math.min(gap, Math.hypot(x - t * hx, z - t * hz));
  }
  return gap + (NEAR.min - touchGap(v, c));
}

// cars are { x, z, hx, hz, v }, police { x, z, heading, speed }. Parked cars are never passed in: they are not a risk taken.
export function createFlow({ emit = () => {} } = {}) {
  const state = { points: 0, mult: 0, left: 0, steps: 0 };
  let clock = 0, crashes = 0, sliding = 0, driving = false, purse = CHAIN.purse;
  let passes = new WeakMap();
  const clear = () => { state.points = state.mult = state.left = state.steps = 0; };
  function step(points) {
    state.points += points; state.steps++; state.mult = Math.min(CHAIN.maxMult, state.steps);
    state.left = CHAIN.window;
  }
  function lose() {
    crashes++; sliding = 0;
    const chain = state.steps > 1; // one step would have paid nothing, so nothing is lost
    clear();
    if (chain) emit('flow:lost');
  }
  function pass(car, c, isPolice) {
    let seen = passes.get(c);
    const far = Math.hypot(c.x - car.x, c.z - car.z) > FAR;
    if (far && !seen?.close && !seen?.hit) return;
    if (!seen) passes.set(c, seen = { close: 0, hit: false, last: -Infinity, crashes });
    if (seen.crashes !== crashes) { seen.crashes = crashes; seen.close = 0; seen.hit = true; } // touched something beside it
    const gap = far ? FAR : carGap(car, c);
    if (gap < NEAR.min) { seen.close = 0; seen.hit = true; }
    else if (gap <= NEAR.max && !seen.hit) {
      const [hx, hz] = facing(c), v = c.v ?? c.speed ?? 0;
      const relative = Math.hypot(Math.sin(car.heading) * car.speed - hx * v, Math.cos(car.heading) * car.speed - hz * v);
      if (Math.abs(car.speed) >= NEAR.speed && relative >= NEAR.relative) seen.close = Math.min(seen.close || gap, gap);
    } else if (gap > PASSED) {
      const { close } = seen;
      seen.close = 0; seen.hit = false;
      if (!close || clock - seen.last < NEAR.again) return;
      seen.last = clock;
      step(CHAIN.near * (isPolice ? 2 : 1));
      emit('flow:near', { police: isPolice, gap: close, x: c.x, z: c.z });
    }
  }
  function slide(car, dt) {
    if (car.slide > SLIDING.slide && car.speed > SLIDING.speed) {
      const before = sliding;
      sliding += dt;
      if (sliding < SLIDING.step) return;
      if (before < SLIDING.step) step(CHAIN.slidePerSecond * sliding);
      else { state.points += CHAIN.slidePerSecond * dt; state.left = CHAIN.window; }
    } else if (sliding) {
      const seconds = sliding;
      sliding = 0;
      if (seconds >= SLIDING.step) emit('flow:slide', { seconds });
    }
  }
  return {
    state,
    get sliding() { return sliding; },
    update(dt, { car = null, cars = [], police = [] } = {}) {
      clock += dt;
      purse = Math.min(CHAIN.purse, purse + CHAIN.refill * dt);
      if (!car) { if (driving) { driving = false; lose(); passes = new WeakMap(); } return; }
      driving = true;
      for (const c of cars) pass(car, c, false);
      for (const c of police) pass(car, c, true);
      slide(car, dt);
      if (!state.left) return;
      state.left = Math.max(0, state.left - dt);
      if (state.left) return;
      const { steps, mult, points } = state, pay = Math.min(CHAIN.maxPay, Math.round(points * mult), Math.floor(purse));
      clear();
      if (steps < 2 || pay < 1) return;
      purse -= pay;
      emit('flow:bank', { pay, steps });
    },
    crash: lose,
    touch() { crashes++; }, // a light knock keeps the chain, but nothing beside you counts as missed
  };
}
