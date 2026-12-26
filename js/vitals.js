// Health that comes back by itself, and the half minute an injection keeps everything off. Pure.

export const CALM = 60;       // seconds without losing health before it starts to come back
export const MEND = 3;        // seconds for each point after that
export const IMMUNE = 30;     // seconds an injection lasts

export function createVitals() {
  let calm = 0, part = 0, last = null, immune = 0;
  return {
    get immune() { return immune > 0; },
    get left() { return Math.ceil(immune); },
    get mending() { return calm >= CALM && last < 100; },
    inject() { immune = IMMUNE; },
    /** Knocked out, arrested or another save: nothing carries over. */
    reset() { calm = part = immune = 0; last = null; },
    /** Whatever took the health, any loss starts the minute again. -> the points to give back now, 0 or 1. */
    update(dt, health) {
      immune = Math.max(0, immune - dt);
      if (last !== null && health < last) calm = part = 0;
      last = health;
      if (health <= 0 || health >= 100) { part = 0; if (health <= 0) calm = 0; return 0; }
      calm += dt;
      if (calm < CALM) return 0;
      part += dt / MEND;
      if (part < 1) return 0;
      part = 0; last = Math.min(100, health + 1);
      return last - health;
    },
  };
}
