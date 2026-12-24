// Police pursuit. The core below is pure (plain {x, z} objects, no three.js, no DOM) so it is
// unit-tested in node (tests/police.test.mjs); rendering is an injected "spawn" adapter.
//
//   stars     cruisers   (stars-1, max 4; 1 star is a patrol officer on foot)
//   spawn     60-90 m from the player on a road line of the traffic lattice, out of view when `visible` says so
//   roles     police-tactics.js: follow, cutoff, block, flank, sector (js/police-tactics.js decides)
//   chase     each cruiser re-plans every 0.5 s with roadRoute(cruiser, target) and seeks / arrives along it
//   target    the player while somebody sees him, else the last known position (search)
//   seen      police-senses.js: a cruiser or, at 1 star and up, a patrol on foot that has watched long enough
//   look      `look` {x, z}: at 0-1 stars one car drives there, waits, leaves and sets look.done
//   PIT       a moving player within PIT_DIST (2.5 m) of a cruiser loses speed and HP (1.2 s cooldown)
//   arrest    police-officers.js: the crew gets out, orders a stop and holds on until the bar is full;
//             `outcome` is 'fined' at 1 star, else 'detained' (= `busted`). Never while `hold`.
//   leave     at 0 stars (or surplus) cruisers drive away and despawn, once their crew is back in
import { verticalAt, horizontalAt, clampToRoad, roadSpots } from './city-layout.js';
import { roadRoute as defaultRoadRoute } from './heist-route.js';
import { SEARCH_AFTER } from './wanted-system.js';
import { createSenses } from './police-senses.js';
import { createOfficers } from './police-officers.js';
import { createTactics, BLIND, BLOCK_CLEAR } from './police-tactics.js';
import { rulesFor, CAR_SIGHT, NIGHT_LOSS, STREET } from './police-rules.js';
import { specOf, touchGap } from './vehicle-classes.js';

export const MAX_CRUISERS = 4;
export const SEE_DIST = 45;
export const PIT_DIST = 2.5;
export const PIT_COOLDOWN = 1.2;
export const SPAWN_MIN = 60, SPAWN_MAX = 90;
export const REPLAN_EVERY = 0.5;
const CORNER = 5;   // m/s through a turn
const SQUEEZE = 8; // m/s past a car in the next lane
const LINE_UP = 10; // m ahead at which a car aims for the middle of its street
export const CRUISER_GAP = 3.6;
const EMPTY_SECONDS = 15; // s a cruiser without a crew is left standing

// A pursuit target is a point on the road surface, never a point through a building. When the
// player is on the road or at the kerb this returns their own position; deeper inside a block
// it returns the nearest kerbside point, so the cruiser pulls up instead of driving through walls.
export const roadPoint = p => clampToRoad(p);

export const cruisersForStars = stars => (stars >= 2 ? Math.min(MAX_CRUISERS, stars - 1) : 0);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// The distances in this file are for an ordinary car. A longer or wider vehicle adds what it is more, a
// smaller one takes it off. Without a model (or on foot) nothing changes.
const ORDINARY = specOf({ model: 'NormalCar1' }), COP = { model: 'Cop' };
const longer = v => specOf(v).half - ORDINARY.half, wider = v => specOf(v).r - ORDINARY.r;
const headingOf = v => (v.hx !== undefined ? Math.atan2(v.hx, v.hz ?? 0) : v.heading ?? 0);
// The point to measure from: the centre, or for a long vehicle the nearest point of its middle line.
function coreOf(v, from) {
  const long = longer(v);
  if (long <= 0) return v;
  const h = headingOf(v), sin = Math.sin(h), cos = Math.cos(h);
  const t = Math.max(-long, Math.min(long, (from.x - v.x) * sin + (from.z - v.z) * cos));
  return { x: v.x + t * sin, z: v.z + t * cos };
}
const extra = v => wider(v) + Math.min(0, longer(v));
// Speed left after contact with a police car: heavy ones shrug it off.
const keeps = (share, v) => Math.min(0.9, share * (specOf(v).mass / ORDINARY.mass) ** 0.35);
const hurts = v => Math.round(6 * specOf(v).tough);

// Places on the road 60-90 m from `player`, each with the heading that drives toward it.
export const spawnCandidates = (player, { min = SPAWN_MIN, max = SPAWN_MAX } = {}) => roadSpots(player, min, max);

export function pickSpawn(player, { random = Math.random, visible = () => false, avoid = [], min, max } = {}) {
  const all = spawnCandidates(player, { min, max }).filter(c => !avoid.some(a => dist(a, c) < 12));
  const hidden = all.filter(c => !visible(c.x, c.z));
  const pool = hidden.length ? hidden : all.sort((a, b) => b.distance - a.distance).slice(0, 3);
  return pool.length ? pool[Math.floor(random() * pool.length) % pool.length] : null;
}

export function createPolice({
  roadRoute = defaultRoadRoute, random = Math.random,
  // spawn(cruiser) -> view | null. A view has sync(cruiser, t) and dispose(); omit for headless use.
  spawn = null, scene = null, THREE = null, loadModel = null, prepare = undefined,
  senses = createSenses(), officers = createOfficers({ random }), tactics = createTactics({ random }),
} = {}) {
  let views = null;
  if (!spawn && scene && THREE && loadModel) { views = createCruiserViews({ scene, THREE, loadModel, prepare }); spawn = views.spawn; }
  const cruisers = [];
  let nextId = 1, spawnTimer = 0, unseen = 99, lastKnown = null, time = 0, lastSeen = false;
  const observers = [], eyes = [];
  // Cruisers and nearby patrols as observers. The cruiser entries are reused between frames.
  function watchers(player, patrols) {
    observers.length = 0;
    for (const c of cruisers) {
      if (c.mode !== 'chase') continue;
      const o = eyes[c.id] ||= { id: 'car-' + c.id, wide: true };
      o.x = c.x; o.z = c.z; o.yaw = c.heading; observers.push(o);
    }
    for (const p of patrols) if (dist(p, player) < 50) observers.push(p);
    for (const o of officers.list) if (o.kind === 'crew' && o.state !== 'down') observers.push(o);
    return observers;
  }
  // Calm and unarmed there is nothing to look for, and no wall test runs at all.
  function sight(dt, { stars, player, losBlocked, night, crowd, armed, patrols, look }) {
    if (!stars && !armed && !look) { senses.clear(); return false; }
    const rules = rulesFor(stars), light = 1 - NIGHT_LOSS * night;
    const seen = senses.update(dt, watchers(player, patrols), player, {
      rangeOf: o => (o.wide ? SEE_DIST : player.driving ? CAR_SIGHT : rules.sight) * light, crowd, lock: rules.lock, losBlocked,
    });
    return seen && stars > 0;
  }

  function plan(c, target) {
    // Plan to the road surface. The old route's final waypoint was the raw player position,
    // so a cruiser on the last leg would cut through sidewalks, courtyards and buildings.
    const destination = roadPoint(target);
    const route = roadRoute({ x: c.x, z: c.z }, destination);
    c.route = route; c.routeIdx = Math.min(1, route.length - 1);
  }
  function steer(c, target, dt, ctx) {
    const { stars, playerSpeed, playerMoving, onFoot, obstacles = [] } = ctx;
    const chasing = c.mode === 'chase' && !c.look && (!c.role || c.role === 'follow');
    let goal = target;
    if (c.mode === 'chase' && c.route?.length) {
      while (c.routeIdx < c.route.length - 1 && dist(c, c.route[c.routeIdx]) < 3) c.routeIdx++;
      goal = c.route[c.routeIdx];
    } else if (c.mode === 'leave') goal = roadPoint(target);
    let dx = goal.x - c.x, dz = goal.z - c.z;
    const d = Math.hypot(dx, dz);
    // Distance left along the planned route, not just to the next waypoint. Without this a
    // cruiser arrives at the last corner at full speed and brakes too late to avoid the player.
    let remaining = d;
    if (c.mode === 'chase' && c.route?.length) {
      for (let i = c.routeIdx; i < c.route.length - 1; i++) remaining += dist(c.route[i], c.route[i + 1]);
    }
    // Along a street, back to its line within a few metres: between the lanes there is room to pass traffic.
    if (Math.abs(dx) > LINE_UP && Math.abs(dz) < 7) dx = Math.sign(dx) * LINE_UP;
    else if (Math.abs(dz) > LINE_UP && Math.abs(dx) < 7) dz = Math.sign(dz) * LINE_UP;
    const want = Math.atan2(dx, dz); // heading 0 = +z, pi/2 = +x (vehicle-system convention)
    const err = wrap(want - c.heading);
    const turn = Math.sign(err) * Math.min(Math.abs(err), (1.4 + Math.min(c.speed, 12) * 0.08) * dt * 2.2);
    c.heading = wrap(c.heading + turn);
    let vmax = c.mode === 'leave' ? 12 : c.look ? 10 : c.role === 'sector' && !c.rush ? 9 : Math.min(20, 12 + 1.6 * stars);
    // A bus or truck could never leave them behind: they stay a little slower than it can go.
    if (ctx.playerTop) vmax = Math.min(vmax, ctx.playerTop * 0.85);
    // Nobody takes a corner at full speed.
    const next = c.mode === 'chase' && c.route?.[c.routeIdx + 1];
    if (next && d < 14 && Math.abs(wrap(Math.atan2(next.x - goal.x, next.z - goal.z) - want)) > 0.8) vmax = Math.min(vmax, CORNER);
    let vt = vmax * Math.max(0.25, Math.cos(Math.min(Math.abs(err), 1.4)));
    if (c.mode === 'chase') {
      // Arrive instead of ramming: a follower keeps the gap of the star level behind a car that
      // drives, pulls up short of a parked one and never drives into a pedestrian. The others only
      // have a place to get to.
      const stop = c.look ? 3 : !chasing ? 1 : onFoot ? 4.5 : (playerMoving ? 6 : 3.5) + ctx.playerLong;
      let arrive = vmax * Math.max(0, Math.min(1, (remaining - stop) / 16));
      if (chasing && playerMoving && !onFoot) {
        const gap = rulesFor(stars).gap + 0.4 * playerSpeed + 8 * (c.extra || 0) + ctx.playerLong;
        arrive = Math.max(0, playerSpeed + (remaining - gap) * 0.5);
      }
      if (chasing && onFoot && remaining < 14) arrive = Math.min(arrive, 4);
      vt = Math.min(vt, arrive);
    }
    if (officers.crewOf(c)) vt = 0; // its people are out: it waits for them
    // Traffic and parked cars are solid. Look ahead along the chassis and brake to a following
    // gap instead of driving through them; same-direction traffic may keep rolling.
    const sin = Math.sin(c.heading), cos = Math.cos(c.heading);
    let ahead = false;
    for (const o of obstacles) {
      const ox = o.x - c.x, oz = o.z - c.z;
      const forward = ox * sin + oz * cos;
      if (forward <= 0 || forward > 26) continue;
      const lateral = Math.abs(ox * cos - oz * sin);
      const oh = headingOf(o), along = Math.sin(oh) * sin + Math.cos(oh) * cos, long = longer(o);
      const more = long * Math.abs(along) + wider(o), wide = long * Math.sqrt(Math.max(0, 1 - along * along)) + wider(o);
      if (lateral > 2.5 + wide) { if (forward < 12 + more && lateral < 4.5 + wide && c.mode === 'chase') vt = Math.min(vt, SQUEEZE); continue; }
      const sameWay = along > 0.25;
      const os = sameWay ? Math.abs(o.speed ?? o.v ?? 0) : 0;
      vt = Math.min(vt, Math.max(0, os + Math.max(0, forward - 4.5 - more) * 1.3));
      ahead ||= forward < 7 + more;
    }
    // Nose to nose with a car that waits for this one in turn: ease over to the middle of the street.
    c.held = ahead && c.speed < 0.5 && c.mode === 'chase' && remaining > 8 && !officers.crewOf(c) ? (c.held || 0) + dt : 0;
    if (c.held > 1.5) {
      const alongX = Math.abs(sin) > Math.abs(cos), line = alongX ? horizontalAt(c.x, c.z) : verticalAt(c.x, c.z);
      const off = (line - (alongX ? c.z : c.x)) || 0, step = Math.sign(off) * Math.min(Math.abs(off), 1.5 * dt);
      if (alongX) c.z += step; else c.x += step;
    }
    c.speed += Math.sign(vt - c.speed) * Math.min(Math.abs(vt - c.speed), (vt > c.speed ? 7 : 13) * dt);
    // The last metres of a block: slide into the lane and turn across it.
    if (c.role === 'block' && c.goal && dist(c, c.goal) < 4 && (c.across || ctx.playerAway(c) > BLOCK_CLEAR)) {
      const k = Math.min(1, dt * 3), turned = wrap(c.goal.across - c.heading);
      c.speed = 0; c.x += (c.goal.x - c.x) * k; c.z += (c.goal.z - c.z) * k;
      c.heading = wrap(c.heading + Math.sign(turned) * Math.min(Math.abs(turned), 3 * dt));
      c.across = true;
      return;
    }
    c.across = false;
    c.x += sin * c.speed * dt;
    c.z += cos * c.speed * dt;
    const onRoad = roadPoint(c);
    c.x = onRoad.x; c.z = onRoad.z;
  }
  function despawn(c) { c.view?.dispose?.(); c.view = null; const i = cruisers.indexOf(c); if (i >= 0) cruisers.splice(i, 1); }

  function keepOnRoad(c) {
    const q = roadPoint(c);
    c.x = q.x; c.z = q.z;
  }
  function pushOut(c, x, z, minimum) {
    let dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz);
    if (d >= minimum) return;
    if (d < 1e-4) { dx = -Math.sin(c.heading); dz = -Math.cos(c.heading); d = 1; }
    c.x = x + dx / d * minimum; c.z = z + dz / d * minimum;
    c.speed *= 0.5;
    keepOnRoad(c);
  }

  function update(dt, { stars = 0, player, visible = () => false, losBlocked = null, obstacles = [],
    night = 0, crowd = 0, armed = false, patrols = [], look = null, suspect = null, strict = false, hold = false } = {}) {
    dt = Math.max(0, Math.min(Number(dt) || 0, 0.1));
    time += dt;
    const result = { seen: false, busted: false, outcome: null, arrest: 0, pit: [], stun: [], say: [], count: cruisers.length, state: 'clear' };
    if (!player) return result;
    if (look && stars >= 2) look.done = true; // the real chase has taken over
    const looking = look && !look.done ? look : null;
    const want = Math.max(cruisersForStars(stars), looking ? 1 : 0);
    spawnTimer = Math.max(0, spawnTimer - dt);

    // Count and spawn.
    for (const c of cruisers) c.look = c.mode === 'chase' ? looking : null;
    const chasers = cruisers.filter(c => c.mode === 'chase');
    if (chasers.length < want && spawnTimer <= 0 && cruisers.length < MAX_CRUISERS) {
      const s = pickSpawn(player, { random, visible, avoid: cruisers });
      if (s) {
        const c = { id: nextId++, x: s.x, z: s.z, heading: s.heading, speed: 6, mode: 'chase', route: null, routeIdx: 0,
          replan: random() * REPLAN_EVERY, pitCooldown: 0, age: 0, leaveFor: 0, view: null, look: looking };
        c.view = spawn ? spawn(c) : null;
        cruisers.push(c); spawnTimer = 1.5;
        if (!lastKnown) lastKnown = { x: player.x, z: player.z };
      }
    } else if (chasers.length > want) {
      chasers.sort((a, b) => dist(b, player) - dist(a, player));
      for (const c of chasers.slice(0, chasers.length - want)) c.mode = 'leave';
    }
    for (const c of cruisers) if (c.crew <= 0) c.mode = 'leave'; // nobody left to drive it

    result.seen = sight(dt, { stars, player, losBlocked, night, crowd, armed, patrols, look: looking });
    // A hunt starts from where the player was, even before anybody has had a proper look.
    if (!stars) { lastKnown = null; unseen = 99; }
    else if (result.seen || !lastKnown) { if (!lastKnown) unseen = 0; lastKnown = { x: player.x, z: player.z }; }
    if (result.seen) unseen = 0; else unseen += dt;
    lastSeen = result.seen;
    const searching = unseen >= SEARCH_AFTER;
    // Out of everybody's sight, the cars only know the last place; they do not follow by magic.
    const target = lastKnown && unseen >= BLIND ? lastKnown : { x: player.x, z: player.z };
    result.state = stars === 0 ? 'clear' : searching ? 'search' : 'pursuit';

    const playerSpeed = Math.abs(player.speed || 0);
    const heading = player.driving && player.heading !== undefined ? player.heading + (player.speed < 0 ? Math.PI : 0) : undefined;
    tactics.update(dt, cruisers.filter(c => c.mode === 'chase' && !c.look), { stars, player, heading, speed: playerSpeed, unseen, lastKnown });
    const ctx = { stars, playerSpeed, playerMoving: playerSpeed > 2, playerTop: player.driving ? player.top : 0, playerLong: player.driving ? Math.max(0, longer(player)) : 0, onFoot: !player.driving, obstacles, playerAway: c => dist(c, player) };
    for (const c of [...cruisers]) {
      c.age += dt; c.pitCooldown = Math.max(0, c.pitCooldown - dt);
      c.parked = c.speed < 1 ? (c.parked || 0) + dt : 0;
      if (c.mode === 'leave') {
        if (officers.crewOf(c)) { c.speed = 0; continue; } // they get in first
        c.leaveFor += dt;
        if (c.crew <= 0) { // stands empty for a while, then somebody fetches it and makes room for the next crew
          c.speed = 0;
          if (c.leaveFor > EMPTY_SECONDS) { c.crew = 1; c.leaveFor = 0; }
          else if (dist(c, player) > 100 || (c.leaveFor > 8 && !visible(c.x, c.z) && dist(c, player) > 30)) despawn(c);
          continue;
        }
        // Drive away from the player along the road we are on, then vanish once far or hidden.
        if (!c.away) c.away = { x: c.x + (c.x - player.x) * 4, z: c.z + (c.z - player.z) * 4 };
        steer(c, c.away, dt, ctx);
        if (dist(c, player) > 100 || (c.leaveFor > 8 && !visible(c.x, c.z)) || c.leaveFor > 20) despawn(c);
        continue;
      }
      c.replan -= dt;
      const goal = c.look || (stars && c.role && c.role !== 'follow' && c.goal) || target;
      if ((c.replan <= 0 && !officers.crewOf(c)) || !c.route) { c.replan = REPLAN_EVERY; plan(c, goal); }
      steer(c, goal, dt, ctx);
      // The look car stays a while at the scene (or gives up on the way) and then leaves.
      if (c.look) {
        c.look.age = (c.look.age || 0) + dt;
        if (dist(c, roadPoint(c.look)) < 8 && c.speed < 1) c.look.wait = (c.look.wait || 0) + dt;
        if (c.look.wait >= 8 || c.look.age >= 40) c.look.done = true;
      }
    }
    // Keep cruisers from stacking on one point. The old code moved `a` and then used the
    // mutated `a` to push `b`, so the pair correction was asymmetric and could leave them
    // overlapping (or shove one through a kerb). Use the original pair normal for both.
    for (let i = 0; i < cruisers.length; i++) for (let j = i + 1; j < cruisers.length; j++) {
      const a = cruisers[i], b = cruisers[j];
      let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= CRUISER_GAP) continue;
      if (d < 1e-4) { dx = Math.sin(a.id); dz = Math.cos(a.id); d = 1; }
      const nx = dx / d, nz = dz / d, push = (CRUISER_GAP - d) / 2;
      a.x -= nx * push; a.z -= nz * push;
      b.x += nx * push; b.z += nz * push;
      keepOnRoad(a); keepOnRoad(b);
    }

    // PIT: contact only counts while someone is moving, so a parked player is arrested, not rammed.
    const say = [];
    for (const c of cruisers) {
      if (c.mode !== 'chase' || c.look || !player.driving) continue;
      if (c.across) {
        // A parked block is a thing to steer round: running into it costs most of the speed, once.
        const at = coreOf(player, c), dx = at.x - c.x, dz = at.z - c.z, sin = Math.sin(c.heading), cos = Math.cos(c.heading);
        if (!c.told && dist(c, player) < 45) { c.told = true; say.push({ type: 'block' }); }
        if (Math.abs(dx * sin + dz * cos) < 3.4 + extra(player) && Math.abs(dx * cos - dz * sin) < 3 + extra(player) && playerSpeed > 2) {
          c.pitCooldown = PIT_COOLDOWN; c.across = c.told = false; tactics.release(c);
          result.pit.push({ cruiser: c, slow: keeps(0.35, player), damage: hurts(player), block: true });
        }
        continue;
      }
      if (c.role !== 'block') c.told = false;
      if (c.pitCooldown > 0 || (c.role && c.role !== 'follow')) continue; // only the car on your tail rams
      if (dist(c, coreOf(player, c)) <= PIT_DIST + extra(player) && (playerSpeed > 2 || c.speed > 3)) {
        c.pitCooldown = PIT_COOLDOWN;
        result.pit.push({ cruiser: c, slow: keeps(0.5, player), damage: hurts(player) });
      }
    }

    // The people: they get out, walk, arrest and get back in.
    const crew = officers.update(dt, { stars, rules: rulesFor(stars), player, seen: result.seen, lastKnown, patrols, suspect,
      vis: senses.vis, losBlocked, cruisers, cars: obstacles, visible, strict, hold });
    result.arrest = crew.arrest; result.outcome = crew.outcome; result.busted = crew.outcome === 'detained';
    result.stun = crew.stun; result.say = say.length ? [...say, ...crew.say] : crew.say;

    // Contact resolution is a last line of defence: the chaser yields, never the player or
    // traffic. This prevents cruisers visibly overlapping cars they are following.
    for (const c of cruisers) {
      for (const o of obstacles) {
        const near = 6 + Math.max(0, longer(o));
        if (Math.abs(c.x - o.x) > near || Math.abs(c.z - o.z) > near) continue;
        const h = headingOf(o), sin = Math.sin(h), cos = Math.cos(h);
        // Side by side in two lanes is not a collision.
        if (Math.abs(Math.cos(c.heading - h)) > 0.9 && Math.abs((c.x - o.x) * cos - (c.z - o.z) * sin) > touchGap(COP, o) + 0.42) continue;
        const at = coreOf(o, c);
        pushOut(c, at.x, at.z, 3.3 + extra(o));
      }
      if (c.across) continue; // a block is met above
      const at = player.driving ? coreOf(player, c) : player;
      pushOut(c, at.x, at.z, player.driving ? 3.4 + extra(player) : 1.7);
    }

    for (const c of cruisers) c.view?.sync?.(c, time);
    result.count = cruisers.length;
    return result;
  }

  function clear() { for (const c of [...cruisers]) despawn(c); spawnTimer = 0; unseen = 99; lastKnown = null; lastSeen = false; officers.clear(); senses.clear(); tactics.clear(); }
  function make(x, z, heading, speed) {
    const c = { id: nextId++, x, z, heading, speed, mode: 'chase', route: null, routeIdx: 0, replan: 0, pitCooldown: 0, age: 0, leaveFor: 0, view: null };
    c.view = spawn ? spawn(c) : null; cruisers.push(c); return c;
  }
  /** A hunt taken up again (Continue): the cars are there at once, a street away, never on top of the player. */
  function regroup(player, stars, visible = () => false) {
    clear();
    for (let i = cruisersForStars(stars); i > 0; i--) {
      const s = pickSpawn(player, { random, visible, avoid: cruisers, min: STREET[0], max: STREET[1] });
      if (s) make(s.x, s.z, s.heading, 0).replan = random() * REPLAN_EVERY;
    }
    lastKnown = { x: player.x, z: player.z };
  }
  return {
    update, clear, views, regroup,
    init: () => (views ? views.init() : Promise.resolve()),
    get cruisers() { return cruisers; },
    get count() { return cruisers.length; },
    get unseenFor() { return unseen; },
    /** Somebody has hold of the player. The saves read this. */
    get arresting() { return officers.arrest > 0; },
    officers,
    vis: id => senses.vis(id),
    get seen() { return lastSeen; },
    get lastKnown() { return lastKnown; },
    // Debug and tests: place a cruiser without going through the spawner.
    add: (x, z, heading = 0) => make(x, z, heading, 0),
  };
}

// Rendering adapter: Cop.glb clones from a small pool (no allocation after init, max 4 draw groups)
// and a red/blue light bar that alternates at 4 Hz. THREE and the loader are injected so node tests
// never touch WebGL. `loadModel(url)` resolves to a glTF-like { scene }.
export function createCruiserViews({ scene, THREE, loadModel, url = 'assets/models/Vehicles/Cop.glb', prepare = () => {}, size = MAX_CRUISERS }) {
  const pool = [];
  let ready = null;
  const barGeo = new THREE.BoxGeometry(0.5, 0.16, 0.34);
  const red = new THREE.MeshBasicMaterial({ color: 0xff1d3a, toneMapped: false });
  const blue = new THREE.MeshBasicMaterial({ color: 0x2a6bff, toneMapped: false });
  function init() {
    ready = ready || Promise.resolve(loadModel(url)).then(gltf => {
      for (let i = 0; i < size; i++) {
        const body = gltf.scene.clone(true); prepare(body);
        body.rotation.y = 0; body.position.y = 0; // models face +x, like the traffic cars
        const holder = new THREE.Group();
        const r = new THREE.Mesh(barGeo, red), b = new THREE.Mesh(barGeo, blue);
        r.position.set(-1.2, 1.6, -0.3); b.position.set(-1.2, 1.6, 0.3);
        holder.add(body, r, b);
        holder.visible = false; holder.name = 'police_cruiser';
        scene.add(holder);
        pool.push({ holder, r, b, used: false });
      }
    }).catch(e => { console.warn('police cruiser model failed', e); });
    return ready;
  }
  function spawn(c) {
    const slot = pool.find(p => !p.used);
    if (!slot) return null;
    slot.used = true; slot.holder.visible = true;
    const view = {
      sync(car, t) {
        slot.holder.position.set(car.x, 0, car.z);
        slot.holder.rotation.y = car.heading - Math.PI / 2;
        const on = Math.floor(t * 4) % 2 === 0;
        slot.r.visible = on && !car.look; slot.b.visible = !on && !car.look;
      },
      dispose() { slot.used = false; slot.holder.visible = false; },
    };
    view.sync(c, 0);
    return view;
  }
  return { init, spawn, pool };
}
