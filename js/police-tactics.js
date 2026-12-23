// What each police car does while the hunt is on, so they do not all drive at the player. Pure: the
// streets come from city-layout.js, the cars are plain objects and police-system.js drives them.
//
//   follow  the nearest car; stays behind at the gap of the star level
//   cutoff  3 stars: another car heads for a junction ahead of the player
//   block   4 stars: it parks across one lane instead; at least half the road stays open
//   flank   3 stars, player slow or on foot: comes from another side
//   sector  nobody sees the player: one checks the last seen place, the others the streets round it
import { DIRS, NODES, ORIGIN, SPACING, clampToRoad, nodeAt, step } from './city-layout.js';

export const BLIND = 1.5;                    // s unseen before the cars stop chasing and start looking
const RETHINK = 1, KEEP = 4;                 // s between two decisions, and how long a role lasts
const RUNNING = 6;                           // m/s above which a driver is worth cutting off
const BLOCK_AHEAD = 35, BLOCK_BACK = 14;     // m: never parked closer than this, and this far before the junction
const BLOCK_LANE = 2.5, BLOCK_REST = 12;     // m from the centre line; s before another car may block
export const BLOCK_CLEAR = 28;               // m: a car never turns across the lane closer to the player than this
const HEAD_START = 3;                        // s a block has to be there before the player
const WAIT_ASIDE = 3.5;                      // m from the centre line, on the side the driver is not using
const LOOK_FOR = 3;                          // s a searching car stays at a junction

const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z); // the length by road on a grid
const key = p => p.x + ',' + p.z;
/** 0 E, 1 S, 2 W, 3 N: the street direction closest to a heading (0 = +z). */
export const axisOf = heading => {
  const x = Math.sin(heading), z = Math.cos(heading);
  return Math.abs(x) > Math.abs(z) ? (x > 0 ? 0 : 2) : z > 0 ? 1 : 3;
};
const headingOf = d => Math.atan2(DIRS[d][0], DIRS[d][1]);

// The first junction in front of somebody driving in direction d, or null off the road.
function junctionAhead(p, d) {
  const [dx, dz] = DIRS[d], lattice = v => (v - ORIGIN) / SPACING;
  const along = lattice(dx ? p.x : p.z), sign = dx || dz;
  const next = sign > 0 ? Math.floor(along + 0.05) + 1 : Math.ceil(along - 0.05) - 1;
  const across = Math.round(lattice(dx ? p.z : p.x));
  if (Math.abs((dx ? p.z : p.x) - (ORIGIN + SPACING * across)) > 8) return null;
  return dx ? nodeAt(next, across) : nodeAt(across, next);
}

// On his street and not in front of him: getting ahead would mean pushing past him.
function onTail(player, car, d) {
  const [px, pz] = DIRS[d], ox = car.x - player.x, oz = car.z - player.z;
  return Math.abs(ox * pz - oz * px) < 8 && ox * px + oz * pz < 8;
}

/**
 * A junction ahead of the driver that this car reaches first, or null. `block` asks for a place to
 * park across the lane just before it. `taken` holds keys of junctions another car has already.
 */
export function pickCutoff(player, car, { heading, speed, taken = new Set(), block = false }) {
  const d = axisOf(heading), first = junctionAhead(player, d);
  if (!first) return null;
  if (onTail(player, car, d)) return null;
  const ahead = [first];
  for (let node = first, k = 0; k < 2 && node; k++) { node = step(node, d); if (node) ahead.push(node); }
  for (const turn of [(d + 3) % 4, (d + 1) % 4]) { const side = step(first, turn); if (side) ahead.push(side); }
  for (const node of ahead) {
    if (taken.has(key(node))) continue;
    const straight = node.x === first.x ? d % 2 === 1 || node === first : d % 2 === 0;
    const [dx, dz] = DIRS[d], [rx, rz] = DIRS[(d + 1) % 4];
    // A car cutting in waits over on the far side of the junction, out of the driver's lane.
    let goal = { x: node.x - rx * WAIT_ASIDE, z: node.z - rz * WAIT_ASIDE };
    if (block) {
      if (!straight) continue; // only a road the player is already on can be blocked in time
      goal = { x: node.x - dx * BLOCK_BACK + rx * BLOCK_LANE, z: node.z - dz * BLOCK_BACK + rz * BLOCK_LANE };
      if ((goal.x - player.x) * dx + (goal.z - player.z) * dz < BLOCK_AHEAD) continue;
    }
    if (manhattan(car, goal) / 16 > manhattan(player, goal) / Math.max(speed, 8) + (block ? -HEAD_START : 2)) continue;
    return { ...goal, node: key(node), dir: d, across: headingOf(d) + Math.PI / 2 };
  }
  return null;
}

/** The junctions round a place, the nearest first and then its neighbours in a random order. */
export function searchSectors(from, { random = Math.random, reach = 1 } = {}) {
  let base = null;
  for (const node of NODES.values()) if (!base || manhattan(node, from) < manhattan(base, from)) base = node;
  if (!base) return [];
  const seen = new Set([key(base)]);
  let ring = [base];
  const out = [];
  for (let r = 0; r < reach; r++) {
    const next = [];
    for (const node of ring) for (let d = 0; d < 4; d++) {
      const to = step(node, d);
      if (to && !seen.has(key(to))) { seen.add(key(to)); next.push(to); }
    }
    for (let i = next.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)) % (i + 1); [next[i], next[j]] = [next[j], next[i]]; }
    out.push(...next);
    ring = next;
  }
  return [base, ...out].map(n => ({ x: n.x, z: n.z }));
}

export function createTactics({ random = Math.random } = {}) {
  let wait = 0, hunting = false, rest = 0, velocity = null, was = null;
  const visited = new Set();

  function give(c, role, goal = null) {
    if (c.role !== role || !goal || !c.goal || key(goal) !== key(c.goal)) c.roleFor = 0;
    c.role = role; c.goal = goal; c.waited = 0;
  }
  const free = () => new Set([...visited]);

  // Nobody sees the player: spread out from where he was last seen.
  function search(dt, cars, lastKnown) {
    if (!hunting) {
      hunting = true; visited.clear();
      // Where he was heading counts: the first car looks a moment further on.
      const on = velocity ? clampToRoad({ x: lastKnown.x + velocity.x * 1.5, z: lastKnown.z + velocity.z * 1.5 }) : lastKnown;
      const order = [...cars].sort((a, b) => manhattan(a, lastKnown) - manhattan(b, lastKnown));
      for (const [i, c] of order.entries()) { give(c, 'sector', i ? null : { x: on.x, z: on.z }); c.rush = true; }
    }
    const taken = free();
    for (const c of cars) if (c.role === 'sector' && c.goal) taken.add(key(c.goal));
    for (const c of cars) {
      if (c.role !== 'sector') { give(c, 'sector'); c.rush = true; } // full speed to the first place, then slowly
      if (c.goal && Math.hypot(c.goal.x - c.x, c.goal.z - c.z) < 8) c.waited += dt;
      if (c.goal && c.waited < LOOK_FOR && c.roleFor < 14) continue;
      if (c.goal) { visited.add(key(c.goal)); c.rush = false; }
      let next = null;
      for (let reach = 1; reach <= 2 && !next; reach++) next = searchSectors(lastKnown, { random, reach }).find(p => !visited.has(key(p)) && !taken.has(key(p)));
      if (!next) { visited.clear(); next = { x: lastKnown.x, z: lastKnown.z }; }
      taken.add(key(next)); give(c, 'sector', next);
    }
  }

  // The player is in view: one follows, the others get ahead or come from the side.
  function chase(cars, { stars, player, heading, speed }) {
    const running = player.driving && speed > RUNNING;
    const near = [...cars].sort((a, b) => manhattan(a, player) - manhattan(b, player));
    const held = cars.find(c => c.role === 'follow' && !c.extra);
    const lead = held && manhattan(held, player) < manhattan(near[0], player) + 15 ? held : near[0];
    give(lead, 'follow'); lead.extra = 0;
    const taken = new Set();
    let blockers = 0, extra = 0;
    const others = near.filter(c => c !== lead);
    // Cars with a plan that still holds keep it, and their junctions are spoken for.
    const busy = others.filter(c => {
      if (!c.goal || !['cutoff', 'block', 'flank'].includes(c.role)) return false;
      const passed = c.role !== 'flank' && heading !== undefined
        && (c.goal.x - player.x) * Math.sin(heading) + (c.goal.z - player.z) * Math.cos(heading) < -4;
      const off = c.role === 'flank' ? running || Math.hypot(c.goal.x - player.x, c.goal.z - player.z) > 70 : !running;
      const late = c.role === 'block' && (c.roleFor > 14 || (!c.across && Math.hypot(c.x - player.x, c.z - player.z) < BLOCK_CLEAR));
      if (c.role !== 'flank' && !c.across && heading !== undefined && onTail(player, c, axisOf(heading))) return false;
      return !passed && !(off && c.roleFor >= KEEP) && !late;
    });
    for (const c of busy) { if (c.goal.node) taken.add(c.goal.node); else taken.add(key(c.goal)); if (c.role === 'block') blockers++; }
    for (const c of others) {
      if (busy.includes(c)) continue;
      if (c.role === 'block') rest = BLOCK_REST;
      let plan = null, role = 'cutoff';
      if (stars >= 3 && running && heading !== undefined) {
        if (stars >= 4 && !blockers && rest <= 0) { plan = pickCutoff(player, c, { heading, speed, taken, block: true }); if (plan) { role = 'block'; blockers++; } }
        plan ||= pickCutoff(player, c, { heading, speed, taken });
      } else if (stars >= 3) {
        // The junction furthest round from the lead car: the way the player would leave.
        const away = p => Math.abs(Math.atan2(Math.sin(Math.atan2(p.x - player.x, p.z - player.z) - Math.atan2(lead.x - player.x, lead.z - player.z)),
          Math.cos(Math.atan2(p.x - player.x, p.z - player.z) - Math.atan2(lead.x - player.x, lead.z - player.z))));
        plan = searchSectors(player, { random: () => 0 }).filter(p => !taken.has(key(p)) && Math.hypot(p.x - player.x, p.z - player.z) < 60)
          .sort((a, b) => away(b) - away(a))[0] || null;
        role = 'flank';
      }
      if (plan) { taken.add(plan.node || key(plan)); give(c, role, plan); }
      else { give(c, 'follow'); c.extra = ++extra; } // a second follower hangs further back
    }
  }

  /** Writes role and goal on each car. `unseen` s since anybody saw the player. */
  function update(dt, cars, { stars, player, heading, speed, unseen, lastKnown }) {
    rest = Math.max(0, rest - dt);
    for (const c of cars) c.roleFor = (c.roleFor || 0) + dt;
    if (!stars) { hunting = false; velocity = was = null; for (const c of cars) give(c, 'follow'); return; }
    const blind = unseen >= BLIND && lastKnown;
    if (!blind) {
      if (was && dt > 0) velocity = { x: (player.x - was.x) / dt, z: (player.z - was.z) / dt };
      if (velocity && Math.hypot(velocity.x, velocity.z) > 40) velocity = null; // a teleport, not a car
      was = { x: player.x, z: player.z };
    }
    if (!cars.length) return;
    if (blind) { search(dt, cars, lastKnown); wait = 0; return; }
    const back = hunting; hunting = false;
    if (back || (wait -= dt) <= 0 || cars.some(c => !c.role)) { wait = RETHINK; chase(cars, { stars, player, heading, speed }); }
  }

  /** The block was hit or has done its job: that car follows again. */
  function release(c) { if (c.role === 'block') rest = BLOCK_REST; give(c, 'follow'); c.extra = 1; }
  function clear() { wait = 0; hunting = false; rest = 0; velocity = was = null; visited.clear(); }

  return { update, release, clear };
}
