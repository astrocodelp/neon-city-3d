// Officers on foot: the crew of a cruiser gets out, walks over, orders a stop, runs after the player
// and makes the arrest; a patrol close by helps. Pure: walls, paths and models come in as functions.
//
//   exit -> chase -> arrest            the nearest one; the others cover him from the sides
//   chase -> search -> return -> board once nobody sees the player, or the player drove off
//   investigate                        no stars yet: the officer who noticed a drawn weapon
//
// A patrol is a pedestrian who is borrowed (`view.duty`) and walks home afterwards (street-life.js).
import { onRoad } from './city-layout.js';
import { setGait } from './street-life.js';
import { ORDER_SECONDS, STUN_WARNING, between } from './police-rules.js';
import { specOf } from './vehicle-classes.js';

export const MAX_OFFICERS = 4;
const CREW = 2;                                  // people in one cruiser
const CONTACT = 2.2, CONTACT_CAR = 2.8, BREAK = 3.5;   // m between an officer and the player, or the car's middle
const ORDER_AT = 7;                              // m at which the order is given
const PATROL_RANGE = 34;                         // m from which a patrol joins in
const TIRED_AFTER = 10, TIRED_FOR = 5, TIRED_RUN = 4.4;
const NAV_RANGE = 45, NAV_EVERY = 0.25;          // path requests: how far, and how often for all officers
const SPACE = 1.05;                              // m between two officers

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const headingOf = c => (c.hx !== undefined ? Math.atan2(c.hx, c.hz ?? 0) : c.heading || 0);

/** The arrest bar, 0..1. It fills while an officer has hold of the player and drains once that breaks. */
export function createArrest() {
  let value = 0, draining = false;
  return {
    get value() { return value; },
    clear() { value = 0; draining = false; },
    update(dt, { contact, lost, covers = 0, driving = false, moving = false, armed = false, weak = false, need, stars, strict = false }) {
      let outcome = null, broke = false;
      if (contact) {
        draining = false;
        value += dt / need * (1 + 0.25 * Math.min(2, covers)) / (driving ? 1.3 : 1) * (moving || armed ? 0.5 : 1) * (weak ? 1.5 : 1);
        if (value >= 1) { outcome = stars < 2 && !strict ? 'fined' : 'detained'; value = 0; }
      } else if (lost && value > 0 && !draining) { draining = true; broke = value > 0.1; }
      if (draining && (value = Math.max(0, value - dt)) === 0) draining = false;
      return { value, outcome, broke };
    },
  };
}

// A car is a box nobody walks through. Whoever touches it goes round the shorter end,
// and somebody wedged between two of them (`tight`) turns sideways and squeezes through.
// How much longer (from the middle to an end) and wider (to a side) than an ordinary car it is.
const longer = car => { const { cls, L } = specOf(car); return cls ? L / 2 - 2.35 : 0; };
const wider = car => specOf(car).W / 2 - 0.92;
function aroundCar(x, z, goal, car, step, tight = 0) {
  const h = headingOf(car), sin = Math.sin(h), cos = Math.cos(h), L = 2.55 + longer(car) - tight, W = 1.3 + wider(car) - tight;
  const dx = x - car.x, dz = z - car.z, along = dx * sin + dz * cos, side = dx * cos - dz * sin;
  if (Math.abs(along) >= L || Math.abs(side) >= W) return null;
  const gx = goal.x - car.x, gz = goal.z - car.z, ga = gx * sin + gz * cos, gs = gx * cos - gz * sin;
  let a = along, s = side;
  if (L - Math.abs(along) < W - Math.abs(side)) {
    a = Math.sign(along) * L;
    if (Math.sign(ga) !== Math.sign(along) || Math.abs(ga) < L) s += Math.sign(gs - side || 1) * step;
  } else {
    s = Math.sign(side || 1) * W;
    const across = Math.sign(gs) !== Math.sign(s) && Math.abs(gs) > 0.4;
    const end = across ? (Math.abs(L - along) + Math.abs(L - ga) <= Math.abs(L + along) + Math.abs(L + ga) ? 1 : -1) : Math.sign(ga - along);
    if (across || Math.abs(ga - along) > step) a += end * step;
  }
  return [car.x + a * sin + s * cos, car.z + a * cos - s * sin];
}

export function createOfficers({ random = Math.random, max = MAX_OFFICERS, views = null, collide = (x, z) => [x, z] } = {}) {
  const list = [], arrest = createArrest();
  const out = { arrest: 0, outcome: null, stun: [], say: [] };
  let walk = null, navWait = 0;
  let ordered = false, orderLeft = 0, still = 0, unseen = 99, onWheels = false, stunFor = 0, stunner = null, lead = null;

  const crewOf = c => list.filter(o => o.car === c && o.state !== 'down').length;
  const say = (type, extra) => out.say.push({ type, ...extra });
  const enter = (o, state) => { if (o.state !== state) { o.state = state; o.t = 0; o.path = null; } };
  const freeId = () => { for (let i = 0; i < max; i++) if (!list.some(o => o.id === 'cop-' + i)) return 'cop-' + i; return null; };

  // Where a crew member stands beside the car: 0 is the driver's door, on the left.
  function door(c, seat, reach) {
    const side = seat ? -1 : 1, h = c.heading;
    return { x: c.x + side * Math.cos(h) * reach + 0.3 * Math.sin(h), z: c.z - side * Math.sin(h) * reach + 0.3 * Math.cos(h) };
  }
  function officer(extra) {
    return { x: 0, z: 0, yaw: 0, state: 'chase', t: 0, path: null, step: 0, pathAge: 0, pathGoal: null, look: 0, direct: true, detour: 0,
      ran: 0, tired: 0, waited: 0, stuckFor: 0, from: null, fails: 0, spots: null, car: null, patrol: null, view: null, pace: 0, sign: null, ...extra };
  }

  function getOut(c, n, place) {
    for (let k = 0; k < n; k++) {
      const id = freeId();
      if (!id) return;
      let seat = list.some(o => o.car === c && o.seat === 0) ? 1 : 0;
      const free = i => { const q = door(c, i, 1.7), [x, z] = collide(q.x, q.z); return Math.hypot(x - q.x, z - q.z) < 0.3; };
      if (!free(seat) && free(1 - seat)) seat = 1 - seat; // a wall on this side: out through the other door
      const at = door(c, seat, 0.6);
      const o = officer({ id, kind: 'crew', car: c, cruiserId: c.id, seat, ...at, yaw: c.heading, state: 'exit', t: -0.5 * k, place });
      o.view = views?.spawn(o) || null;
      list.push(o);
    }
  }
  function remove(o) { const i = list.indexOf(o); if (i >= 0) list.splice(i, 1); if (o.kind === 'crew') { if (o.view) views?.free(o.view); } if (lead === o) lead = null; }
  function release(o) {
    const v = o.view;
    if (v) {
      v.duty = false;
      // One who was hit keeps the intent react() gave him and fights back; the rest walk home.
      if (!v.provoked && !v.incapacitated) { v.intent = 'return'; v.remaining = 0; }
    }
    remove(o);
  }
  function borrow(p, state) {
    const o = officer({ id: p.id, kind: 'patrol', patrol: p, view: p.view || null, x: p.x, z: p.z, yaw: p.yaw || 0, state });
    if (o.view) { o.view.duty = true; o.view.intent = 'duty'; }
    list.push(o);
    return o;
  }
  const fit = p => !p.view || !(p.view.provoked || p.view.incapacitated || p.view.ticketing || p.view.duty);

  function turn(o, yaw, dt) { const d = wrap(yaw - o.yaw); o.yaw = wrap(o.yaw + Math.sign(d) * Math.min(Math.abs(d), 9 * dt)); }
  const face = (o, p, dt) => turn(o, Math.atan2(p.x - o.x, p.z - o.z), dt);

  // One step towards `goal`, straight when the way is clear, else along a path round the houses.
  // Returns true once there.
  function go(o, goal, speed, dt, ctx, stop = 0.4) {
    const d = dist(o, goal);
    if (d <= stop) { o.stuckFor = 0; o.fails = 0; o.from = null; return true; }
    o.detour -= dt; o.pathAge += dt;
    if ((o.look -= dt) <= 0) { o.look = 0.2; o.direct = o.detour <= 0 && !ctx.losBlocked?.(o, goal); }
    let to = goal;
    if (!o.direct && walk) {
      if ((!o.path || o.pathAge > 1.5 || dist(o.pathGoal, goal) > 4) && navWait <= 0 && d < NAV_RANGE) {
        navWait = NAV_EVERY;
        o.path = walk({ x: o.x, z: o.z }, { x: goal.x, z: goal.z }); o.step = 1; o.pathAge = 0; o.pathGoal = { x: goal.x, z: goal.z };
      }
      if (o.path) {
        while (o.step < o.path.length - 1 && dist(o, o.path[o.step]) < 0.8) o.step++;
        to = o.path[Math.min(o.step, o.path.length - 1)] || goal;
      }
    }
    const len = dist(o, to) || 1, step = Math.min(len, speed * dt);
    let x = o.x + (to.x - o.x) / len * step, z = o.z + (to.z - o.z) / len * step;
    // Look before stepping off the kerb, but not for ever.
    if (o.waited < 1.5 && !onRoad(o.x, o.z) && onRoad(x, z) && ctx.cars.some(c => Math.abs(c.speed ?? c.v ?? 0) > 3 && dist(c, o) < 8)) {
      o.waited += dt; return false;
    }
    if (onRoad(x, z)) o.waited = 0;
    for (const other of list) {
      if (other === o || other.state === 'down') continue;
      const gap = Math.hypot(x - other.x, z - other.z);
      if (gap >= SPACE) continue;
      if (gap > 1e-3) { x += (x - other.x) / gap * Math.min(SPACE - gap, 3 * dt); z += (z - other.z) / gap * Math.min(SPACE - gap, 3 * dt); }
      else x += (o.id < other.id ? -1 : 1) * 3 * dt;
    }
    [x, z] = clearOfCars(o, x, z, to, step, ctx);
    [x, z] = collide(...nudge(o, x, z, step + 3 * dt)); // a car that rolls or turns pushes him, it does not throw him
    const moved = Math.hypot(x - o.x, z - o.z);
    turn(o, moved > 1e-4 ? Math.atan2(x - o.x, z - o.z) : Math.atan2(to.x - o.x, to.z - o.z), dt);
    o.x = x; o.z = z; o.pace = Math.min(speed, moved / Math.max(dt, 1e-4));
    // Getting nowhere: go round, and give up where the player cannot see it.
    o.from ||= { x, z }; o.stuckFor += dt;
    if (Math.hypot(x - o.from.x, z - o.from.z) > 0.6) { o.from = { x, z }; o.stuckFor = 0; o.fails = 0; }
    else if (o.stuckFor > 1.5) { o.stuckFor = 0; o.fails++; o.detour = 3; o.look = 0; o.path = null; }
    return false;
  }
  // At most `most` metres from where he stands.
  function nudge(o, x, z, most) {
    const d = Math.hypot(x - o.x, z - o.z);
    return d <= most ? [x, z] : [o.x + (x - o.x) / d * most, o.z + (z - o.z) / d * most];
  }
  function clearOfCars(o, x, z, to, step, ctx) {
    for (const c of ctx.solid) {
      const near = 4 + Math.max(0, longer(c));
      if (Math.abs(c.x - x) > near || Math.abs(c.z - z) > near) continue;
      const p = aroundCar(x, z, to, c, step, 0.3 * Math.min(3, o.fails));
      if (p) [x, z] = p;
    }
    return [x, z];
  }

  // Places worth a look round `from`, the place itself first.
  function spotsAround(from) {
    const spots = [{ x: from.x, z: from.z }], start = random() * Math.PI * 2;
    for (let i = 0; i < 3; i++) {
      const a = start + i * 2.1, r = between(random, 6, 12), [x, z] = collide(from.x + Math.cos(a) * r, from.z + Math.sin(a) * r);
      spots.push({ x, z });
    }
    return spots;
  }

  /** ctx: see js/police-system.js. `suspect` { id, approach }: the officer with an eye on a calm player. */
  function update(dt, ctx) {
    out.stun.length = out.say.length = 0; out.outcome = null; out.arrest = arrest.value;
    const { stars = 0, rules, player, seen = false, lastKnown = null, patrols = [], suspect = null, vis = () => 1,
      cruisers = [], cars = [], visible = () => false, strict = false, hold = false } = ctx;
    if (!stars) { ordered = false; orderLeft = 0; stunFor = 0; stunner = null; }
    const speed = Math.abs(player.speed || 0), driving = !!player.driving;
    still = speed < 1 ? still + dt : 0;
    if (seen) { unseen = 0; onWheels = driving; } else unseen += dt;
    if (!list.length && !stars && !suspect && !cruisers.some(c => c.look)) { arrest.clear(); out.arrest = 0; return out; }
    navWait -= dt;
    ctx = { ...ctx, cars, solid: [...cruisers, ...cars, ...(driving && player.heading !== undefined ? [player] : [])] };

    // Who can no longer serve.
    for (const o of [...list]) {
      if (o.kind === 'patrol') {
        if (o.view?.provoked || o.view?.incapacitated || o.view?.ticketing || !patrols.includes(o.patrol)) release(o);
        else { o.x = o.patrol.x; o.z = o.patrol.z; }
      } else if (o.view?.incapacitated) {
        if (o.state !== 'down') { enter(o, 'down'); o.car.crew = (o.car.crew ?? CREW) - 1; }
      } else if (o.view?.provoked) { o.view.provoked = false; o.view.intent = 'duty'; enter(o, 'stumble'); }
    }

    // Who joins in: patrols close by, then crews of cruisers that have pulled up.
    const limit = Math.min(rules.foot, max), away = driving && speed > 6;
    const onDuty = () => list.filter(o => o.state !== 'down' && o.state !== 'return' && o.state !== 'board').length;
    if (stars) {
      const share = stars >= 2 ? Math.ceil(limit / 2) : limit; // leave room for the people in the cars
      if (!driving || speed < 4) {
        const near = patrols.filter(p => fit(p) && dist(p, player) < PATROL_RANGE && vis(p.id) > 0).sort((a, b) => dist(a, player) - dist(b, player));
        for (const p of near) {
          if (onDuty() >= limit || list.filter(o => o.kind === 'patrol').length >= share) break;
          borrow(p, 'chase');
          unseen = 0; // he has half an eye on the player: time to make sure before he gives up
        }
      }
    } else if (suspect && !list.some(o => o.id === suspect.id)) {
      const p = patrols.find(q => q.id === suspect.id);
      if (p && fit(p)) borrow(p, 'investigate');
    } else if (suspect) {
      // One who got out to look round stops looking and turns to him.
      const o = list.find(q => q.id === suspect.id);
      if (o.state === 'search') enter(o, 'investigate');
    }
    for (const c of cruisers) {
      if (c.mode !== 'chase' || c.speed > 1.5 || (c.crew ?? CREW) <= 0 || crewOf(c)) continue;
      const d = dist(c, player), stood = (c.parked || 0) >= 3;
      const reach = driving ? still >= 1 && (d < 11 || (stood && d < 22)) : d < 16 || (stood && d < 30);
      if (stars && seen && reach && onDuty() < limit) getOut(c, Math.min(c.crew ?? CREW, limit - onDuty()), null);
      else if (c.look && c.look.wait > 0 && onDuty() < limit) getOut(c, 1, c.look);
    }

    // The nearest one goes for the player and keeps the job unless somebody is clearly closer.
    const able = list.filter(o => ['chase', 'cover', 'arrest', 'order'].includes(o.state));
    let nearest = null;
    for (const o of able) if (!nearest || dist(o, player) < dist(nearest, player)) nearest = o;
    if (!able.includes(lead) || (nearest && dist(nearest, player) < dist(lead, player) - 2)) lead = nearest;

    if (stars && !ordered && able.some(o => dist(o, player) < ORDER_AT && vis(o.id) > 0)) {
      ordered = true; orderLeft = ORDER_SECONDS; say('order', { inCar: driving });
    }
    // Whoever runs from the order has answered it.
    if (orderLeft > 0) orderLeft = speed > (driving ? 3 : 2) ? 0 : Math.max(0, orderLeft - dt);

    let contact = false, close = false, covers = 0;
    for (const o of [...list]) {
      o.t += dt; o.pace = 0; o.sign = null;
      const d = dist(o, player), eyes = vis(o.id) > 0;
      const giveUp = !stars || (away && d > 14) || (!driving && d > 40) || unseen > (onWheels ? 5 : 10);
      if (stars && !giveUp && ['investigate', 'search', 'return'].includes(o.state) && seen) { o.place = null; enter(o, 'chase'); }

      if (o.state === 'down') {
        // Stays where he fell until nobody is looking, but not so long that no new crew can come.
        if ((o.t > 10 && !visible(o.x, o.z)) || o.t > 30) { remove(o); continue; }
      } else if (o.state === 'exit') {
        if (o.t > 0) {
          const at = door(o.car, o.seat, 0.6 + 1.1 * Math.min(1, o.t / 0.7)), [x, z] = collide(...nudge(o, at.x, at.z, 4 * dt));
          o.x = x; o.z = z; o.pace = 1.6; turn(o, Math.atan2(at.x - o.car.x, at.z - o.car.z), dt);
          if (o.t >= 0.7) enter(o, o.place && !(stars && seen) ? 'search' : 'chase');
        }
      } else if (o.state === 'investigate') {
        if (!suspect || suspect.id !== o.id) { if (o.kind === 'patrol') { release(o); continue; } enter(o, 'search'); }
        else {
          o.sign = '?';
          if (eyes || !o.last) o.last = { x: player.x, z: player.z };
          if (!suspect.approach || go(o, o.last, 2.4, dt, ctx, eyes ? 8 : 1)) face(o, o.last, dt);
        }
      } else if (o.state === 'stumble') {
        face(o, player, dt);
        if (o.t > 1) enter(o, 'chase');
      } else if (o.state === 'search') {
        // A look car's officer walks round the place he was sent to; the others round where they lost you.
        const done = o.place ? !o.car.look : giveUp;
        if (done || (!o.place && !lastKnown)) enter(o, 'return');
        else {
          o.sign = '?';
          o.spots ||= spotsAround(o.place || lastKnown);
          if (!o.spots.length) { if (o.t > 3) o.spots = null; }
          else if (go(o, o.spots[0], o.place ? 2.4 : 3.6, dt, ctx, 1)) { turn(o, o.yaw + 1.4 * dt, dt); if ((o.pause = (o.pause || 0) + dt) > 2) { o.pause = 0; o.spots.shift(); o.path = null; } }
          else if (o.fails > 1) { o.spots.shift(); o.fails = 0; }
        }
      } else if (o.state === 'return') {
        if (o.kind === 'patrol') { release(o); continue; }
        const at = door(o.car, o.seat, 1.7);
        if (go(o, at, Math.min(rules.run, 4.6), dt, ctx, 0.5)) enter(o, 'board');
        else if (o.t > 6 && ((!visible(o.x, o.z) && !visible(o.car.x, o.car.z)) || o.t > 25)) { remove(o); continue; }
      } else if (o.state === 'board') {
        const at = door(o.car, o.seat, 1.7 - 1.1 * Math.min(1, o.t / 0.6));
        o.x += (at.x - o.x) * Math.min(1, 12 * dt); o.z += (at.z - o.z) * Math.min(1, 12 * dt);
        o.pace = 1.6; face(o, o.car, dt);
        if (o.t >= 0.6) { remove(o); continue; }
      } else if (giveUp) enter(o, 'return');
      else if (unseen > 2) { o.spots = null; enter(o, 'search'); }
      else {
        // On the player: walk up first, run only after somebody who runs.
        const target = seen || !lastKnown ? player : lastKnown;
        if (o.tired > 0) o.tired -= dt; else if (o.ran > TIRED_AFTER) { o.ran = 0; o.tired = TIRED_FOR; }
        lead ||= o;
        const run = o.tired > 0 ? Math.min(TIRED_RUN, rules.run) : rules.run;
        const calmly = speed < 2 && d < 20;
        const hurry = calmly ? 3 : run;
        const reach = driving ? CONTACT_CAR : CONTACT;
        if (orderLeft > 0 && d < ORDER_AT + 1) { enter(o, 'order'); if (o === lead) o.sign = '!'; face(o, player, dt); }
        else if (o === lead) {
          const holdOn = d < BREAK && eyes && ordered;
          enter(o, holdOn ? 'arrest' : 'chase');
          // He keeps up with somebody walking off, and loses somebody who sprints.
          const pace = !holdOn ? hurry : speed < 5 ? Math.max(1.5, Math.min(run, speed + 0.4)) : 3;
          const goal = driving && player.heading !== undefined && d < 9 ? window(o, player) : target;
          if (go(o, goal, pace, dt, ctx, driving ? 0.35 : 1.5) || d < 1.5) face(o, player, dt);
          if (pace > 3.5) o.ran += dt;
          if (d < BREAK) close = true;
          if (d <= reach && speed < (driving ? 3 : 5) && eyes && ordered && orderLeft <= 0 && !hold) contact = true;
        } else {
          enter(o, 'cover');
          const base = Math.atan2(lead.x - player.x, lead.z - player.z), n = able.indexOf(o) % 2 ? 1 : -1;
          const [x, z] = collide(target.x + Math.sin(base + n * 0.87) * 5, target.z + Math.cos(base + n * 0.87) * 5);
          if (go(o, { x, z }, hurry, dt, ctx, 0.7)) face(o, player, dt);
          if (d < 7 && eyes) covers++;
        }
      }
      if (o.fails > 2 && !visible(o.x, o.z)) { if (o.kind === 'patrol') release(o); else remove(o); continue; }
      put(o, dt);
    }

    const a = arrest.update(dt, {
      contact, lost: !close || (driving && speed > 3), covers, driving, moving: speed > (driving ? 1 : 2), armed: !!player.armed,
      weak: (player.health ?? 100) < 30, need: rules.arrest, stars, strict,
    });
    if (a.broke) { say('free'); if (lead) enter(lead, 'stumble'); }
    if (!stars) arrest.clear();
    out.arrest = stars ? a.value : 0; out.outcome = stars ? a.outcome : null;

    // Pulses: on foot only, from an officer with a clear line, charged where the player can see it.
    const pulse = rules.stun, armedOn = o => o.state !== 'down' && ['chase', 'cover', 'arrest', 'order'].includes(o.state) && dist(o, player) < 10 && vis(o.id) > 0;
    if (!stars || !pulse || !ordered || driving || player.yields || hold) { stunFor = 0; stunner = null; } // never a pulse before the order
    else if (stunner) {
      stunner.sign = '!';
      if ((stunFor += dt) >= pulse.every) {
        if (list.includes(stunner) && armedOn(stunner)) out.stun.push({ hp: pulse.hp, floor: pulse.floor });
        stunFor = 0; stunner = null;
      }
    } else if (list.some(armedOn) && (stunFor += dt) >= pulse.every - STUN_WARNING) { stunner = list.find(armedOn); say('charge'); }

    views?.draw?.(list, dt);
    return out;
  }

  // The side window an officer stands at, on his side of the player's car.
  function window(o, car) {
    const h = car.heading, cos = Math.cos(h), sin = Math.sin(h), side = (o.x - car.x) * cos - (o.z - car.z) * sin >= 0 ? 1 : -1, out = side * (1.65 + wider(car));
    return { x: car.x + cos * out, z: car.z - sin * out };
  }
  function put(o, dt) {
    if (o.patrol) { o.patrol.x = o.x; o.patrol.z = o.z; o.patrol.yaw = o.yaw; }
    const v = o.view;
    if (!v || o.state === 'down') return;
    v.holder.position.x = o.x; v.holder.position.z = o.z; v.holder.rotation.y = v.yaw = o.yaw;
    setGait(v, o.pace, o.pace > 0.3, dt);
    if (o.kind === 'crew') v.mixer?.update(dt); // a patrol's mixer runs with the crowd
  }
  function clear() {
    for (const o of [...list]) { if (o.kind === 'patrol') release(o); else remove(o); }
    arrest.clear(); ordered = false; orderLeft = still = stunFor = 0; unseen = 99; stunner = lead = null;
    out.arrest = 0; out.outcome = null; out.stun.length = out.say.length = 0;
    views?.draw?.(list, 0);
  }

  return {
    update, clear, list, crewOf,
    /** The next hand on the player needs a new order first: something worse has happened. */
    warn() { ordered = false; orderLeft = 0; },
    /** walk(from, to) -> points, the walking router of js/heist-route.js. */
    setNav(fn) { walk = fn; },
    get arrest() { return arrest.value; },
    /** An officer has just told the player to stop. */
    get ordering() { return orderLeft > 0; },
  };
}
