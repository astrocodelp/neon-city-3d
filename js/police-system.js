// Police pursuit. The core below is pure (plain {x, z} objects, no three.js, no DOM) so it is
// unit-tested in node (tests/police.test.mjs); rendering is an injected "spawn" adapter.
//
//   stars     cruisers   (stars-1, max 4; 1 star is patrol officers on foot, handled by combat/street-life)
//   spawn     60-90 m from the player on a road line of the traffic lattice, out of view when `visible` says so
//   chase     each cruiser re-plans every 0.5 s with roadRoute(cruiser, target) and seeks / arrives along it
//   target    the player while seen in the last SEARCH_AFTER s, otherwise the last known position (search)
//   seen      police-senses.js: a cruiser or, at 1 star and up, a patrol on foot that has watched long enough
//   look      `look` {x, z}: at 0-1 stars one car drives there, waits, leaves and sets look.done
//   PIT       a moving player within PIT_DIST (2.5 m) of a cruiser loses speed and HP (1.2 s cooldown)
//   busted    >= 2 stars and stopped within 6 m of a cruiser (or 12 m of one that has parked and sees you)
//             for `bustTime` s (never while `hold`), or >= 3 stars and on foot within 4 m at low HP
//   leave     at 0 stars (or surplus) cruisers drive away and despawn
import { LINES, ROAD_HALF } from './traffic-sim.js';
import { roadRoute as defaultRoadRoute } from './heist-route.js';
import { SEARCH_AFTER } from './wanted-system.js';
import { createSenses } from './police-senses.js';
import { rulesFor, CAR_SIGHT, NIGHT_LOSS, REACH_DIST, REACH_AFTER } from './police-rules.js';

export const MAX_CRUISERS = 4;
export const SEE_DIST = 45;
export const PIT_DIST = 2.5;
export const PIT_COOLDOWN = 1.2;
export const BUST_STOP_SPEED = 1;
export const BUST_STOP_DIST = 6;
export const BUST_STOP_TIME = 2;
export const BUST_FOOT_DIST = 4;
export const BUST_LOW_HP = 30;
export const SPAWN_MIN = 60, SPAWN_MAX = 90;
export const REPLAN_EVERY = 0.5;
export const CRUISER_GAP = 3.6;
const WORLD_LIMIT = 96;
const ROAD_END = 90;
const CRUISER_INSET = 0.9;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A pursuit target is a point on the road surface, never a point through a building. When the
// player is on the road or at the kerb this returns their own position; deeper inside a block
// it returns the nearest kerbside point, so the cruiser pulls up instead of driving through walls.
export function roadPoint(p, inset = CRUISER_INSET) {
  const limit = Math.max(0.5, ROAD_HALF - inset), along = v => clamp(v, -ROAD_END, ROAD_END);
  let best = null;
  for (const L of LINES) {
    const candidates = [
      { x: L + clamp(p.x - L, -limit, limit), z: along(p.z) },
      { x: along(p.x), z: L + clamp(p.z - L, -limit, limit) },
    ];
    for (const q of candidates) {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (!best || d < best.d) best = { ...q, d };
    }
  }
  return best || { x: p.x, z: p.z };
}

export const cruisersForStars = stars => (stars >= 2 ? Math.min(MAX_CRUISERS, stars - 1) : 0);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// Points on the road lattice 60-90 m from `player`, each with the heading that drives toward it.
export function spawnCandidates(player, { min = SPAWN_MIN, max = SPAWN_MAX, lines = LINES } = {}) {
  const out = [];
  const steps = [0, 0.25, 0.5, 0.75, 1].map(f => min + (max - min) * f);
  for (const L of lines) {
    for (const axis of ['x', 'z']) {
      const across = axis === 'x' ? L - player.x : L - player.z; // offset from the road centre line
      const along = axis === 'x' ? player.z : player.x;
      for (const d of steps) {
        if (d <= Math.abs(across)) continue;
        const run = Math.sqrt(d * d - across * across);
        for (const sign of [-1, 1]) {
          const t = along + sign * run;
          if (Math.abs(t) > WORLD_LIMIT) continue;
          const p = axis === 'x' ? { x: L, z: t } : { x: t, z: L };
          const toward = -sign; // drive back toward the player along the road
          const heading = axis === 'x' ? (toward > 0 ? 0 : Math.PI) : (toward > 0 ? Math.PI / 2 : -Math.PI / 2);
          out.push({ ...p, heading, distance: dist(p, player) });
        }
      }
    }
  }
  return out;
}

export function pickSpawn(player, { random = Math.random, visible = () => false, avoid = [] } = {}) {
  const all = spawnCandidates(player).filter(c => !avoid.some(a => dist(a, c) < 12));
  const hidden = all.filter(c => !visible(c.x, c.z));
  const pool = hidden.length ? hidden : all.sort((a, b) => b.distance - a.distance).slice(0, 3);
  return pool.length ? pool[Math.floor(random() * pool.length) % pool.length] : null;
}

export function createPolice({
  roadRoute = defaultRoadRoute, random = Math.random,
  // spawn(cruiser) -> view | null. A view has sync(cruiser, t) and dispose(); omit for headless use.
  spawn = null, scene = null, THREE = null, loadModel = null, prepare = undefined,
  senses = createSenses(),
} = {}) {
  let views = null;
  if (!spawn && scene && THREE && loadModel) { views = createCruiserViews({ scene, THREE, loadModel, prepare }); spawn = views.spawn; }
  const cruisers = [];
  let nextId = 1, spawnTimer = 0, unseen = 99, lastKnown = null, stoppedFor = 0, time = 0, lastSeen = false;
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
    let goal = target;
    if (c.mode === 'chase' && c.route?.length) {
      while (c.routeIdx < c.route.length - 1 && dist(c, c.route[c.routeIdx]) < 3) c.routeIdx++;
      goal = c.route[c.routeIdx];
    } else if (c.mode === 'leave') goal = roadPoint(target);
    const dx = goal.x - c.x, dz = goal.z - c.z, d = Math.hypot(dx, dz);
    // Distance left along the planned route, not just to the next waypoint. Without this a
    // cruiser arrives at the last corner at full speed and brakes too late to avoid the player.
    let remaining = d;
    if (c.mode === 'chase' && c.route?.length) {
      for (let i = c.routeIdx; i < c.route.length - 1; i++) remaining += dist(c.route[i], c.route[i + 1]);
    }
    const want = Math.atan2(dx, dz); // heading 0 = +z, pi/2 = +x (vehicle-system convention)
    const err = wrap(want - c.heading);
    const turn = Math.sign(err) * Math.min(Math.abs(err), (1.4 + Math.min(c.speed, 12) * 0.08) * dt * 2.2);
    c.heading = wrap(c.heading + turn);
    const vmax = c.mode === 'leave' ? 12 : c.look ? 10 : Math.min(20, 12 + 1.6 * stars);
    let vt = vmax * Math.max(0.25, Math.cos(Math.min(Math.abs(err), 1.4)));
    if (c.mode === 'chase') {
      // Arrive instead of ramming: a cruiser pulls up behind a moving car, stops short of a
      // parked one, and never drives into a pedestrian. The close-in bust/PIT rules still
      // apply when the player closes the last metres themselves.
      const stop = c.look ? 3 : onFoot ? 4.5 : playerMoving ? 6 : 3.5; // a look car goes to a place, not to the player
      let arrive = vmax * Math.max(0, Math.min(1, (remaining - stop) / 16));
      if (playerMoving && !onFoot && !c.look) arrive = Math.min(arrive, Math.max(0, playerSpeed + Math.max(0, remaining - stop) * 0.35));
      if (onFoot && remaining < 14 && !c.look) arrive = Math.min(arrive, 4);
      vt = Math.min(vt, arrive);
    }
    // Traffic and parked cars are solid. Look ahead along the chassis and brake to a following
    // gap instead of driving through them; same-direction traffic may keep rolling.
    const sin = Math.sin(c.heading), cos = Math.cos(c.heading);
    for (const o of obstacles) {
      const ox = o.x - c.x, oz = o.z - c.z;
      const forward = ox * sin + oz * cos;
      if (forward <= 0 || forward > 26) continue;
      const lateral = Math.abs(ox * cos - oz * sin);
      if (lateral > 2.5) continue;
      const oh = o.hx !== undefined ? Math.atan2(o.hx, o.hz ?? 0) : (o.heading ?? 0);
      const sameWay = Math.sin(oh) * sin + Math.cos(oh) * cos > 0.25;
      const os = sameWay ? Math.abs(o.speed ?? o.v ?? 0) : 0;
      vt = Math.min(vt, Math.max(0, os + Math.max(0, forward - 4.5) * 1.3));
    }
    c.speed += Math.sign(vt - c.speed) * Math.min(Math.abs(vt - c.speed), (vt > c.speed ? 7 : 13) * dt);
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
    night = 0, crowd = 0, armed = false, patrols = [], look = null, hold = false, bustTime = BUST_STOP_TIME } = {}) {
    dt = Math.max(0, Math.min(Number(dt) || 0, 0.1));
    time += dt;
    const result = { seen: false, busted: false, arrest: 0, pit: [], count: cruisers.length, state: 'clear' };
    if (!player) return result;
    if (look && stars >= 2) look.done = true; // the real chase has taken over
    const looking = look && !look.done ? look : null;
    const want = Math.max(cruisersForStars(stars), looking ? 1 : 0);
    spawnTimer = Math.max(0, spawnTimer - dt);

    // Count and spawn.
    for (const c of cruisers) c.look = c.mode === 'chase' ? looking : null;
    const chasers = cruisers.filter(c => c.mode === 'chase');
    if (chasers.length < want && spawnTimer <= 0) {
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

    result.seen = sight(dt, { stars, player, losBlocked, night, crowd, armed, patrols, look: looking });
    // A hunt starts from where the player was, even before anybody has had a proper look.
    if (!stars) { lastKnown = null; unseen = 99; }
    else if (result.seen || !lastKnown) lastKnown = { x: player.x, z: player.z };
    if (result.seen) unseen = 0; else unseen += dt;
    lastSeen = result.seen;
    const searching = unseen >= SEARCH_AFTER;
    const target = searching && lastKnown ? lastKnown : { x: player.x, z: player.z };
    result.state = stars === 0 ? 'clear' : searching ? 'search' : 'pursuit';

    const playerSpeed = Math.abs(player.speed || 0);
    const ctx = { stars, playerSpeed, playerMoving: playerSpeed > 2, onFoot: !player.driving, obstacles };
    for (const c of [...cruisers]) {
      c.age += dt; c.pitCooldown = Math.max(0, c.pitCooldown - dt);
      if (c.mode === 'leave') {
        c.leaveFor += dt;
        // Drive away from the player along the road we are on, then vanish once far or hidden.
        if (!c.away) c.away = { x: c.x + (c.x - player.x) * 4, z: c.z + (c.z - player.z) * 4 };
        steer(c, c.away, dt, ctx);
        if (dist(c, player) > 100 || (c.leaveFor > 8 && !visible(c.x, c.z)) || c.leaveFor > 20) despawn(c);
        continue;
      }
      c.replan -= dt;
      const goal = c.look || target;
      if (c.replan <= 0 || !c.route) { c.replan = REPLAN_EVERY; plan(c, goal); }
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
    for (const c of cruisers) {
      if (c.mode !== 'chase' || c.look || c.pitCooldown > 0 || !player.driving) continue;
      if (dist(c, player) <= PIT_DIST && (playerSpeed > 2 || c.speed > 3)) {
        c.pitCooldown = PIT_COOLDOWN;
        result.pit.push({ cruiser: c, slow: 0.5, damage: 6 });
      }
    }

    // Busted.
    if (stars >= 2) { // 2 stars on foot would otherwise never end: a parked cruiser keeps the player seen forever
      const chasing = cruisers.filter(c => c.mode === 'chase');
      for (const c of chasing) c.parked = c.speed < 1 ? (c.parked || 0) + dt : 0;
      const nearest = Math.min(Infinity, ...chasing.map(c => dist(c, player)));
      // A road car cannot always get close. Its crew gets out and walks the last metres.
      // Once they are at it, a cruiser that rolls a little closer does not start the count again.
      const reached = nearest <= BUST_STOP_DIST || chasing.some(c => (stoppedFor > 0 || c.parked >= REACH_AFTER)
        && dist(c, player) <= REACH_DIST && senses.vis('car-' + c.id) > 0);
      if (!hold && playerSpeed < BUST_STOP_SPEED && reached) stoppedFor += dt; else stoppedFor = 0;
      const onFootLowHp = stars >= 3 && !player.driving && nearest <= BUST_FOOT_DIST && (player.health ?? 100) <= BUST_LOW_HP;
      if (stoppedFor >= bustTime || onFootLowHp) result.busted = true;
      result.arrest = Math.min(1, stoppedFor / bustTime);
    } else stoppedFor = 0;

    // Contact resolution is a last line of defence: the chaser yields, never the player or
    // traffic. This prevents cruisers visibly overlapping cars they are following.
    for (const c of cruisers) {
      for (const o of obstacles) {
        if (Math.abs(c.x - o.x) < 6 && Math.abs(c.z - o.z) < 6) pushOut(c, o.x, o.z, 3.3);
      }
      pushOut(c, player.x, player.z, player.driving ? 3.4 : 1.7);
    }

    for (const c of cruisers) c.view?.sync?.(c, time);
    result.count = cruisers.length;
    return result;
  }

  function clear() { for (const c of [...cruisers]) despawn(c); spawnTimer = 0; unseen = 99; lastKnown = null; lastSeen = false; stoppedFor = 0; senses.clear(); }
  return {
    update, clear, views,
    init: () => (views ? views.init() : Promise.resolve()),
    get cruisers() { return cruisers; },
    get count() { return cruisers.length; },
    get unseenFor() { return unseen; },
    get stoppedFor() { return stoppedFor; },
    get arresting() { return stoppedFor > 0; },
    vis: id => senses.vis(id),
    get seen() { return lastSeen; },
    get lastKnown() { return lastKnown; },
    // Debug and tests: place a cruiser without going through the spawner.
    add(x, z, heading = 0) {
      const c = { id: nextId++, x, z, heading, speed: 0, mode: 'chase', route: null, routeIdx: 0, replan: 0, pitCooldown: 0, age: 0, leaveFor: 0, view: null };
      c.view = spawn ? spawn(c) : null; cruisers.push(c); return c;
    },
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
