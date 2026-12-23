import { signalLayout } from './traffic-sim.js';

export const SPEED_LIMIT = 16;   // m/s, where the caller does not know the street
export const STOP_SECONDS = 6;
let signals = null;       // built on first use: the city phase is set after the imports
const RULES = {speeding: {label: 'Speeding', fine: 45}, signal: {label: 'Running a red light', fine: 65},
  collision: {label: 'Reckless collision', fine: 75}};

export function crossedRedSignal(before, after, sim) {
  if (!before || !sim?.lights) return false;
  signals ??= signalLayout();
  for (const signal of signals) {
    const {line} = signal;
    if (Math.abs(after.x - line.x) > 12 || Math.abs(after.z - line.z) > 12) continue;
    const [ax, az] = line.along;
    const nx = az, nz = -ax;
    const oldOffset = (before.x - line.x) * nx + (before.z - line.z) * nz;
    const newOffset = (after.x - line.x) * nx + (after.z - line.z) * nz;
    // The line tangent points to the driver's right. This normal points in the direction of travel.
    if (oldOffset >= 0 || newOffset < 0) continue;
    const t = -oldOffset / (newOffset - oldOffset);
    const x = before.x + (after.x - before.x) * t;
    const z = before.z + (after.z - before.z) * t;
    const side = (x - line.x) * ax + (z - line.z) * az;
    if (Math.abs(side) <= line.length / 2 && sim.lights.state(signal.node, signal.d, sim.t) === 'R') return true;
  }
  return false;
}

export function readTickets(data) {
  return (Array.isArray(data) ? data : []).filter(entry => entry && Object.hasOwn(RULES, entry.rule) &&
    Number.isInteger(entry.day) && entry.day > 0 && Number.isInteger(entry.fine) && entry.fine >= 0)
    .slice(-20).map(({rule, day, fine}) => ({rule, day, fine: Math.min(fine, RULES[rule].fine)}));
}

export function ticketLabel(rule) { return RULES[rule]?.label ?? 'Traffic citation'; }

export function createTickets() {
  let pending = null, over = 0, cooldown = 0;
  function clear() {
    if (pending) pending.officer.ticketing = false;
    pending = null;
    over = 0;
  }
  return {
    clear,
    get pending() { return pending; },
    update(dt, {speed, driving, heat, violation, officer, player, limit = SPEED_LIMIT}) {
      cooldown = Math.max(0, cooldown - dt);
      if (heat >= 10) { clear(); return null; }
      if (pending) {
        const pos = pending.officer.holder.position;
        if (pending.officer.incapacitated) { clear(); return null; }
        // Standing still is doing as told: only driving on runs the clock out, and after a few seconds
        // the ticket is written even if the officer could not get to the car.
        const stopped = Math.abs(speed) < 1;
        pending.stopped = stopped ? pending.stopped + dt : 0;
        if (!stopped) pending.left -= dt;
        if (stopped && (pending.stopped >= STOP_SECONDS || Math.hypot(pos.x - player.x, pos.z - player.z) < 6)) {
          const rule = pending.rule;
          clear();
          cooldown = 8;
          return {type: 'ticket', rule, ...RULES[rule]};
        }
        if (pending.left <= 0) {
          clear();
          cooldown = 8;
          return {type: 'evaded'};
        }
        return null;
      }
      if (cooldown || !driving) { over = 0; return null; }
      over = Math.abs(speed) > limit ? over + dt : 0;
      const rule = violation ?? (over >= 1.1 ? 'speeding' : null);
      if (!rule || !officer) return null;
      pending = {officer, rule, left: 18, stopped: 0};
      officer.ticketing = true;
      return {type: 'pull-over', rule, ...RULES[rule]};
    },
  };
}
