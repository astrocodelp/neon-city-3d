// Police pursuit. The core below is pure (plain {x, z} objects, no three.js, no DOM) so it is
// unit-tested in node (tests/police.test.mjs); rendering is an injected "spawn" adapter.
//
//   stars     cruisers   (stars-1, max 4; 1 star is patrol officers on foot, handled by combat/street-life)
//   spawn     60-90 m from the player on a road line of the traffic lattice, out of view when `visible` says so
//   chase     each cruiser re-plans every 0.5 s with roadRoute(cruiser, target) and seeks / arrives along it
//   target    the player while seen in the last SEARCH_AFTER s, otherwise the last known position (search)
//   seen      a cruiser within SEE_DIST (45 m) and not blocked by `losBlocked` -> result.seen
//   PIT       a moving player within PIT_DIST (2.5 m) of a cruiser loses speed and HP (1.2 s cooldown)
//   busted    >= 2 stars and stopped within 6 m of a cruiser for 2 s, or >= 3 stars and on foot within 4 m at low HP
//   leave     at 0 stars (or surplus) cruisers drive away and despawn
import { LINES } from './traffic-sim.js';
import { roadRoute as defaultRoadRoute } from './heist-route.js';
import { SEARCH_AFTER } from './wanted-system.js';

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
const WORLD_LIMIT = 96;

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
} = {}) {
  let views = null;
  if (!spawn && scene && THREE && loadModel) { views = createCruiserViews({ scene, THREE, loadModel, prepare }); spawn = views.spawn; }
  const cruisers = [];
  let nextId = 1, spawnTimer = 0, unseen = 99, lastKnown = null, stoppedFor = 0, time = 0, lastSeen = false;

  function plan(c, target) {
    const route = roadRoute({ x: c.x, z: c.z }, target);
    c.route = route; c.routeIdx = Math.min(1, route.length - 1);
  }
  function steer(c, target, dt, { stars, playerSpeed, playerMoving, onFoot }) {
    let goal = target;
    if (c.mode === 'chase' && c.route?.length) {
      while (c.routeIdx < c.route.length - 1 && dist(c, c.route[c.routeIdx]) < 3) c.routeIdx++;
      goal = c.route[c.routeIdx];
    }
    const final = c.mode === 'leave' ? false : goal === c.route?.[c.route.length - 1] || !c.route?.length;
    // The last leg leaves the road and drives straight at the target.
    if (final) goal = target;
    const dx = goal.x - c.x, dz = goal.z - c.z, d = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz); // heading 0 = +z, pi/2 = +x (vehicle-system convention)
    const err = wrap(want - c.heading);
    const turn = Math.sign(err) * Math.min(Math.abs(err), (1.4 + Math.min(c.speed, 12) * 0.08) * dt * 2.2);
    c.heading = wrap(c.heading + turn);
    const vmax = Math.min(25, (c.mode === 'leave' ? 14 : 14 + 2.2 * stars));
    let vt = vmax * Math.max(0.3, Math.cos(Math.min(Math.abs(err), 1.4)));
    if (c.mode === 'chase' && final) {
      // Arrive: stop 3.5 m from a stopped target, but keep contact speed on a moving one.
      const arrive = vmax * Math.max(0, Math.min(1, (d - 3.5) / 18));
      vt = Math.min(vt, Math.max(arrive, playerMoving && !onFoot ? Math.min(vmax, playerSpeed * 1.1) : 0));
    }
    c.speed += Math.sign(vt - c.speed) * Math.min(Math.abs(vt - c.speed), (vt > c.speed ? 9 : 16) * dt);
    c.x += Math.sin(c.heading) * c.speed * dt;
    c.z += Math.cos(c.heading) * c.speed * dt;
  }
  function despawn(c) { c.view?.dispose?.(); c.view = null; const i = cruisers.indexOf(c); if (i >= 0) cruisers.splice(i, 1); }

  function update(dt, { stars = 0, player, visible = () => false, losBlocked = null } = {}) {
    dt = Math.max(0, Math.min(Number(dt) || 0, 0.1));
    time += dt;
    const result = { seen: false, busted: false, pit: [], count: cruisers.length, state: 'clear' };
    if (!player) return result;
    const want = cruisersForStars(stars);
    spawnTimer = Math.max(0, spawnTimer - dt);

    // Count and spawn.
    const chasers = cruisers.filter(c => c.mode === 'chase');
    if (chasers.length < want && spawnTimer <= 0) {
      const s = pickSpawn(player, { random, visible, avoid: cruisers });
      if (s) {
        const c = { id: nextId++, x: s.x, z: s.z, heading: s.heading, speed: 6, mode: 'chase', route: null, routeIdx: 0,
          replan: random() * REPLAN_EVERY, pitCooldown: 0, age: 0, leaveFor: 0, view: null };
        c.view = spawn ? spawn(c) : null;
        cruisers.push(c); spawnTimer = 1.5;
        if (!lastKnown) lastKnown = { x: player.x, z: player.z };
      }
    } else if (chasers.length > want) {
      chasers.sort((a, b) => dist(b, player) - dist(a, player));
      for (const c of chasers.slice(0, chasers.length - want)) c.mode = 'leave';
    }

    // Sighting: line of sight is distance < SEE_DIST, optionally blocked by a collider ray.
    for (const c of cruisers) {
      if (c.mode !== 'chase') continue;
      if (dist(c, player) < SEE_DIST && !(losBlocked && losBlocked(c, player))) { result.seen = true; break; }
    }
    if (result.seen) { unseen = 0; lastKnown = { x: player.x, z: player.z }; } else unseen += dt;
    lastSeen = result.seen;
    const searching = unseen >= SEARCH_AFTER;
    const target = searching && lastKnown ? lastKnown : { x: player.x, z: player.z };
    result.state = stars === 0 ? 'clear' : searching ? 'search' : 'pursuit';

    const playerSpeed = Math.abs(player.speed || 0);
    const ctx = { stars, playerSpeed, playerMoving: playerSpeed > 2, onFoot: !player.driving };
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
      if (c.replan <= 0 || !c.route) { c.replan = REPLAN_EVERY; plan(c, target); }
      steer(c, target, dt, ctx);
    }
    // Keep cruisers from stacking on one point.
    for (let i = 0; i < cruisers.length; i++) for (let j = i + 1; j < cruisers.length; j++) {
      const a = cruisers[i], b = cruisers[j], d = dist(a, b);
      if (d < 3.4 && d > 1e-3) { const push = (3.4 - d) / 2 / d; a.x += (a.x - b.x) * push; a.z += (a.z - b.z) * push; b.x -= (a.x - b.x) * push; b.z -= (a.z - b.z) * push; }
    }

    // PIT: contact only counts while someone is moving, so a parked player is arrested, not rammed.
    for (const c of cruisers) {
      if (c.mode !== 'chase' || c.pitCooldown > 0 || !player.driving) continue;
      if (dist(c, player) <= PIT_DIST && (playerSpeed > 2 || c.speed > 3)) {
        c.pitCooldown = PIT_COOLDOWN;
        result.pit.push({ cruiser: c, slow: 0.5, damage: 6 });
      }
    }

    // Busted.
    if (stars >= 2) { // 2 stars on foot would otherwise never end: a parked cruiser keeps the player seen forever
      const nearest = Math.min(Infinity, ...cruisers.filter(c => c.mode === 'chase').map(c => dist(c, player)));
      if (playerSpeed < BUST_STOP_SPEED && nearest <= BUST_STOP_DIST) stoppedFor += dt; else stoppedFor = 0;
      const onFootLowHp = stars >= 3 && !player.driving && nearest <= BUST_FOOT_DIST && (player.health ?? 100) <= BUST_LOW_HP;
      if (stoppedFor >= BUST_STOP_TIME || onFootLowHp) result.busted = true;
    } else stoppedFor = 0;

    for (const c of cruisers) c.view?.sync?.(c, time);
    result.count = cruisers.length;
    return result;
  }

  function clear() { for (const c of [...cruisers]) despawn(c); spawnTimer = 0; unseen = 99; lastKnown = null; stoppedFor = 0; }
  return {
    update, clear, views,
    init: () => (views ? views.init() : Promise.resolve()),
    get cruisers() { return cruisers; },
    get count() { return cruisers.length; },
    get unseenFor() { return unseen; },
    get stoppedFor() { return stoppedFor; },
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
        slot.r.visible = on; slot.b.visible = !on;
      },
      dispose() { slot.used = false; slot.holder.visible = false; },
    };
    view.sync(c, 0);
    return view;
  }
  return { init, spawn, pool };
}
