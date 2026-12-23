// Street-life simulation for Neon City: no three.js in here, so it runs (and is tested) in node.
//
// Cars drive on the right on the streets of js/city-layout.js (roads 12 m wide, lanes 3 m from the
// centre line). Every junction with 3 or 4 roads has a traffic light (north-south and east-west
// take turns, with yellow and all-red). Cars follow the car ahead with the Intelligent Driver
// Model, slow down for turns, stop at red lights and for the player, and never enter a junction
// whose exit is full. Only right turns and straight on are allowed where there is cross traffic
// (so paths through a junction never cross); left turns are made only at corners with no other way
// out, where nothing crosses.
//
// How fast a car goes is up to the street (js/street-type.js), its class and its driver
// (js/vehicle-classes.js): slow between homes, in crowded streets and in junctions, fast on the
// ring. A car whose model is not known drives as every car once did.
//
// A car that has waited a while behind a standing vehicle drives round
// it, so one badly parked car cannot stop a street for ever.
//
// Pedestrians walk baked loops around each block's sidewalk (js/ped-paths.js), keep a gap to the
// person ahead and stop for the player.

import { LINES, ROAD_HALF, DIRS, NODES, step } from './city-layout.js';
import { limitOf, streetType, JUNCTION, RING_THROUGH, STREET } from './street-type.js';
import { driverOf, specOf, axisPoint } from './vehicle-classes.js';

export { LINES, ROAD_HALF };
export const LANE = 3;           // lane centre from the road centre line
export const CAR_LEN = 4.8;
export const CAR_WID = 2.4;
export const V_MAX = 11;         // about 40 km/h: the top speed of a car without a known model
// Stop line: a white bar across each approach lane, STOP_LINE metres from the junction centre
// (the kerb corner is at ROAD_HALF). Cars stop with their nose STOP_GAP behind its near edge, and
// the signal pole stands on the right-hand sidewalk level with the line.
export const STOP_LINE = ROAD_HALF + 1.0;
export const STOP_LINE_W = 0.4;
export const STOP_GAP = 0.3;
export const POLE_KERB = 0.7;    // pole distance in from the kerb, on the sidewalk
const V_RIGHT = 4.5, V_LEFT = 6.5;
const B_COMF = 3.0, B_MAX = 8.0, S0 = 2.5;
const GREEN = 12, YELLOW = 3, ALL_RED = 3;
const PATIENCE = 6, PATIENCE_HEAVY = 12, PASS_SPEED = 3.5, PASS_SLOPE = 0.55; // seconds behind a standing vehicle, then round it
const NEAR = 100;                // metres round `near` that fill with cars and people first
const CYCLE = 2 * (GREEN + YELLOW + ALL_RED);

const right = d => (d + 1) % 4;   // heading after a right turn (seen from above, +z is south)
const left = d => (d + 3) % 4;

export function rng(seed) {      // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- road network ----------
const laneOff = d => [DIRS[right(d)][0] * LANE, DIRS[right(d)][1] * LANE];

function edgePiece(n, d) {        // from junction n heading d, kerb-of-box to kerb-of-box
  const m = step(n, d), [ox, oz] = laneOff(d), [dx, dz] = DIRS[d];
  const x0 = n.x + dx * ROAD_HALF + ox, z0 = n.z + dz * ROAD_HALF + oz;
  const len = Math.hypot(m.x - n.x, m.z - n.z) - 2 * ROAD_HALF;
  return { kind: 'edge', id: `${n.i},${n.j},${d}`, from: n, to: m, d, len, limit: limitOf({ from: n, to: m }),
    at(s) { return { x: x0 + dx * s, z: z0 + dz * s, hx: dx, hz: dz }; } };
}

function turnPiece(n, dIn, dOut) {
  const [ix, iz] = DIRS[dIn], [ox, oz] = laneOff(dIn), [qx, qz] = laneOff(dOut), [ex, ez] = DIRS[dOut];
  const E = [n.x - ix * ROAD_HALF + ox, n.z - iz * ROAD_HALF + oz];
  const X = [n.x + ex * ROAD_HALF + qx, n.z + ez * ROAD_HALF + qz];
  const id = `T${n.i},${n.j},${dIn},${dOut}`;
  if (dIn === dOut) {
    const len = 2 * ROAD_HALF;
    const before = { from: step(n, (dIn + 2) % 4) ?? n, to: n }, after = { from: n, to: step(n, dOut) };
    const limit = streetType(before) === 'ring' && streetType(after) === 'ring' ? RING_THROUGH : Math.min(JUNCTION, limitOf(before), limitOf(after));
    return { kind: 'turn', id, node: n, dIn, dOut, len, vmax: V_MAX, limit,
      at(s) { return { x: E[0] + ix * s, z: E[1] + iz * s, hx: ix, hz: iz }; } };
  }
  // quarter circle whose centre is the corner that E and X share
  const r = dOut === right(dIn) ? ROAD_HALF - LANE : ROAD_HALF + LANE;
  const cx = E[0] + ex * r, cz = E[1] + ez * r;
  const a0 = Math.atan2(E[1] - cz, E[0] - cx), a1 = Math.atan2(X[1] - cz, X[0] - cx);
  let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  const len = Math.abs(da) * r, sg = Math.sign(da);
  return { kind: 'turn', id, node: n, dIn, dOut, len, vmax: dOut === right(dIn) ? V_RIGHT : V_LEFT,
    at(s) { const a = a0 + da * (s / len); return { x: cx + r * Math.cos(a), z: cz + r * Math.sin(a), hx: -Math.sin(a) * sg, hz: Math.cos(a) * sg }; } };
}

function allowedExits(n, dIn) {
  const out = [];
  if (step(n, dIn)) out.push(dIn);
  if (step(n, right(dIn))) out.push(right(dIn));
  if (!out.length && step(n, left(dIn))) out.push(left(dIn)); // corners only
  return out;
}

function allEdges() {
  const edges = [];
  for (const n of NODES.values()) for (let d = 0; d < 4; d++) if (step(n, d)) edges.push([n, d]);
  return edges;
}

// ---------- traffic lights ----------
// Where every signal stands: one per approach that has a real road arriving, at a junction with 3
// or 4 roads (the only ones Lights controls). d is the heading of the cars it faces.
export function signalLayout() {
  const out = [];
  for (const n of NODES.values()) {
    if (n.degree < 3) continue;
    const { i, j } = n;
    for (let d = 0; d < 4; d++) {
      if (!step(n, (d + 2) % 4)) continue;            // no road arrives heading d
      const [dx, dz] = DIRS[d], [rx, rz] = DIRS[right(d)];
      const back = STOP_LINE + STOP_LINE_W / 2, side = ROAD_HALF + POLE_KERB;
      out.push({ i, j, d, node: { i, j, x: n.x, z: n.z },
        x: n.x - dx * back + rx * side, z: n.z - dz * back + rz * side,
        // the stop line spans the approach lane, from the centre line to the kerb
        line: { x: n.x - dx * STOP_LINE + rx * ROAD_HALF / 2, z: n.z - dz * STOP_LINE + rz * ROAD_HALF / 2,
          along: [rx, rz], length: ROAD_HALF, width: STOP_LINE_W } });
    }
  }
  return out;
}
export class Lights {
  constructor(rand) { this.offset = {}; for (const id of NODES.keys()) this.offset[id] = rand() * CYCLE; }
  // 'G', 'Y' or 'R' for a car arriving at junction n heading d (d even = east-west)
  state(n, d, t) {
    if (n.degree < 3) return 'G';
    const p = ((t + this.offset[`${n.i},${n.j}`]) % CYCLE + CYCLE) % CYCLE;
    const half = GREEN + YELLOW + ALL_RED;
    const mine = (d % 2 === 1) ? 0 : 1;           // north-south first, then east-west
    const q = p - mine * half;
    if (q < 0 || q >= half) return 'R';
    return q < GREEN ? 'G' : q < GREEN + YELLOW ? 'Y' : 'R';
  }
}

// ---------- cars ----------
// How fast this driver wants to go on a piece of road that is free.
function wanted(car, piece) {
  if (!car.cls) return piece.kind === 'edge' ? car.vPref : Math.min(car.vPref, piece.vmax);
  // bends have no limit of their own: vmax is what the curve allows
  return piece.limit ? Math.min(car.top, piece.limit * car.pace) : piece.vmax * car.turnK;
}
// Slow enough now to arrive at the next piece, `left` metres ahead, with speed v.
const HEAVY = 7;                 // metres: longer ones think twice before they drive round something
const spot = { x: 0, z: 0 };
const easing = (v, left) => Math.sqrt(v * v + 2 * B_COMF * 0.8 * Math.max(0, left));
// The same place `lat` metres to the right, its nose turned by the slope of the way there.
function beside({ x, z, hx, hz }, lat, slope = 0) {
  const k = Math.hypot(1, slope);
  return { x: x - hz * lat, z: z + hx * lat, hx: (hx - hz * slope) / k, hz: (hz + hx * slope) / k };
}
export class TrafficSim {
  // near: { x, z } to put the first cars round, so a big city does not start with empty streets.
  // deck: model names, dealt out in turn. Without one every car drives like a car of no known model.
  constructor({ seed = 1, count = 20, near = null, deck = null } = {}) {
    this.rand = rng(seed); this.t = 0; this.lights = new Lights(this.rand); this.cars = [];
    let edges = allEdges();
    for (let k = edges.length - 1; k > 0; k--) { const r = Math.floor(this.rand() * (k + 1)); [edges[k], edges[r]] = [edges[r], edges[k]]; }
    if (near) {
      const close = ([n, d]) => Math.hypot(n.x + DIRS[d][0] * 28 - near.x, n.z + DIRS[d][1] * 28 - near.z) < NEAR;
      edges = [...edges.filter(close), ...edges.filter(e => !close(e))];
    }
    for (let k = 0; k < Math.min(count, edges.length); k++) {
      const [n, d] = edges[k];
      const car = { id: k, piece: edgePiece(n, d), s: 4 + this.rand() * 30, v: 4 + this.rand() * 5, vPref: V_MAX * (0.85 + 0.15 * this.rand()), a: 0, committed: false };
      this.drive(car, deck?.[k % deck.length]); this.plan(car); this.cars.push(car);
    }
    this.place();
  }
  // Gives a car its class and its driver. vPref stays the speed in a street of the centre.
  drive(car, model) {
    if (model) car.model = model;
    Object.assign(car, driverOf(car.model, car.id));
    if (car.cls) car.vPref = Math.min(car.top, STREET.centre * car.pace);
  }
  plan(car) { // choose the turn at the end of the current edge, and the edge after it
    const e = car.piece, ex = allowedExits(e.to, e.d);
    const dOut = ex[Math.floor(this.rand() * ex.length)];
    car.turn = turnPiece(e.to, e.d, dOut); car.next = edgePiece(e.to, dOut); car.committed = false;
  }
  // The first stretch of lane, from a random street on, that passes clear(x, z, piece).
  freeLane(clear) {
    const edges = allEdges(), first = Math.floor(this.rand() * edges.length);
    for (let k = 0; k < edges.length; k++) {
      const [n, d] = edges[(first + k) % edges.length], piece = edgePiece(n, d);
      for (const s of [6, 18, 30]) {
        const p = piece.at(s);
        if (clear(p.x, p.z, piece)) return { piece, s };
      }
    }
    return null;
  }
  // May a car of this length be put at (x, z) on a lane with speed v? Whoever comes must have the room
  // to slow down, and nobody may be on that lane against the traffic, on the way round something.
  open(car, len, v, x, z, piece) {
    return this.cars.every(o => o === car || (o.pass?.oncoming !== piece.id &&
      Math.hypot(o.x - x, o.z - z) >= 5.2 + (len + o.len) / 2 + Math.max(0, o.v - v) ** 2 / (2 * B_COMF)));
  }
  // Puts a recycled car back on a stretch of lane that passes clear(x, z) (js/car-recycle.js).
  // Returns the new car, or null when no stretch passes.
  respawn({ id, model }, clear) {
    const { L } = specOf({ model }), lane = this.freeLane((x, z, piece) => clear(x, z) && this.open(null, L, 0, x, z, piece));
    if (!lane) return null;
    const car = { id, model, occupied: true, ...lane, v: 0, vPref: V_MAX * (0.85 + 0.15 * this.rand()), a: 0, committed: false };
    this.drive(car); this.plan(car); this.cars.push(car); this.place();
    return car;
  }
  // Moves a car to another street (js/crowd-focus.js). Not one in a junction: others count on it there.
  relocate(car, clear) {
    if (car.piece.kind !== 'edge' || car.committed) return false;
    const lane = this.freeLane((x, z, piece) => this.open(car, car.len, car.vPref * 0.6, x, z, piece) && clear(x, z));
    if (!lane) return false;
    Object.assign(car, lane, { v: car.vPref * 0.6, a: 0, waited: 0, pass: null, lat: 0, slope: 0 });
    this.plan(car); this.place([car]);
    return true;
  }
  route(car) { return car.piece.kind === 'edge' ? [car.piece, car.turn, car.next] : [car.piece, car.next]; }
  // Free road between the nose of the car and the tail of the nearest thing ahead on its route.
  // It keeps more distance to a standing vehicle: enough to steer round it later.
  leaderGap(car, player, vehicles = []) {
    const route = this.route(car), reach = Math.max(30, 12 + car.v * car.v / 7); let best = Infinity, bestV = 0; car.behind = null;
    const at = (p, s) => (p === car.piece && car.lat ? beside(p.at(s), car.lat) : p.at(s));
    for (const o of this.cars) {
      if (o === car) continue;
      let acc = -car.s; const half = (car.len + o.len) / 2;
      for (const p of route) {
        if (o.piece === p || o.piece.id === p.id) { const g = acc + o.s; if (g > 0 && g - half < best) { best = g - half; bestV = o.v; } break; }
        // a car still turning into my exit lane counts as already at that lane's start
        if (p.kind === 'edge' && p !== car.piece && o.piece.kind === 'turn' && o.next.id === p.id && o.piece.id !== route[route.indexOf(p) - 1]?.id) {
          const g = acc - (o.piece.len - o.s); if (g > -half && g - half < best) { best = Math.max(g, 0.01) - half; bestV = o.v; } break;
        }
        // one that comes the other way in my lane, round a standing vehicle
        if (o.pass?.oncoming === p.id) { const g = acc + p.len - o.s; if (g > 0 && g - half < best) { best = g - half; bestV = 0; } }
        acc += p.len;
      }
    }
    // Player cars no longer have a route. Keep following traffic behind them
    // even after the player steps out and walks away.
    for (const vehicle of vehicles) {
      if (Math.hypot(car.x-vehicle.x, car.z-vehicle.z) > reach + 6 || car.pass?.vehicle === vehicle) continue;
      const it = specOf(vehicle), old = !car.cls && !it.cls;
      // two of the old cars: 2.4 m from the middle. Others: both half widths from the middle line.
      const near = old ? CAR_WID : (car.laneW + it.laneW) / 2 - 0.01, back = old ? CAR_LEN : car.len / 2 + CAR_LEN / 2;
      let acc = -car.s;
      ahead: for (const p of route) {
        for (let s = p === car.piece ? car.s : 0; s <= p.len; s++) {
          const gap = acc+s;
          if (gap > reach || gap - back >= best + (old ? 0 : 4.5)) break ahead;
          const q = at(p, s), to = old ? vehicle : axisPoint(vehicle, q.x, q.z, spot);
          if (Math.hypot(q.x-to.x, q.z-to.z) < near) {
            let free = gap - back;
            if (!old) { // from here to its tail, seen along the lane
              const hx = Math.sin(vehicle.heading), hz = Math.cos(vehicle.heading), turn = Math.abs(hx * q.hx + hz * q.hz);
              free += (vehicle.x - q.x) * q.hx + (vehicle.z - q.z) * q.hz - it.L / 2 * turn - it.W / 2 * Math.sqrt(Math.max(0, 1 - turn * turn));
            }
            if (free < best) { best = free; bestV = 0; car.behind = vehicle; }
            break ahead;
          }
        }
        acc += p.len;
      }
    }
    // The player standing in the lane ahead. A hit needs at most `reach` metres of route and 1.9 m off
    // it, so anyone further away in a straight line cannot match; skip the sampling.
    if (player && Math.hypot(car.x - player.x, car.z - player.z) <= reach + 2) {
      let acc = -car.s;
      outer: for (const p of route) {
        for (let s = Math.max(0, car.s * (p === car.piece)); s <= p.len; s += 1) {
          const g = acc + s; if (g > reach) break outer; if (g <= 0) continue;
          const q = at(p, s); if (Math.hypot(q.x - player.x, q.z - player.z) < 1.9) { if (g - car.len / 2 < best) { best = g - car.len / 2; bestV = 0; car.behind = null; } break outer; }
        }
        acc += p.len;
      }
    }
    return { gap: best, v: bestV };
  }
  stopLineGap(car) { // distance to where the car must stop, or Infinity
    if (car.piece.kind !== 'edge' || car.committed) return Infinity;
    // nose to the near edge of the stop line (the edge piece starts at the junction box, ROAD_HALF out)
    const toLine = car.piece.len - car.s - car.len / 2 - (STOP_LINE + STOP_LINE_W / 2 - ROAD_HALF);
    const st = this.lights.state(car.piece.to, car.piece.d, this.t);
    let stop = st === 'R' || (st === 'Y' && toLine > car.v * car.v / (2 * 4.0));
    // do not enter the junction when the exit lane has no room
    if (!stop) for (const o of this.cars) if (o !== car && ((o.piece.id === car.next.id && o.s < o.len / 2 + car.len + car.gap - 0.9) || (o.piece.kind === 'turn' && o.next.id === car.next.id && o.piece.id !== car.turn.id))) { stop = true; break; }
    if (!stop && car.cls) stop = this.junctionFull(car);
    if (!stop) { if (toLine < 3) car.committed = true; return Infinity; }
    return toLine;
  }
  // Would the car stand in the junction, or meet someone who is still crossing it? Long and slow
  // vehicles need longer to clear it than the pause between two greens.
  junctionFull(car) {
    const { to: node, d } = car.piece;
    let tail = Infinity, need = car.len + car.gap - 0.9;
    for (const o of this.cars) {
      if (o === car) continue;
      const turning = o.piece.kind === 'turn', path = turning ? o.piece : o.s < o.len / 2 + 1 ? o.prev : null;
      if (node.degree > 2 && path?.node === node && path.dIn % 2 !== d % 2) return true;
      if (turning && o.piece.id === car.turn.id) need += o.len + o.gap;
      else if (o.piece.id === car.next.id) tail = Math.min(tail, o.s - o.len / 2 + o.v * o.v / (2 * B_COMF));
    }
    return tail < need;
  }
  // How to get round the standing vehicle ahead: { vehicle, x, z, s, lat, oncoming }, lat in metres to
  // the right of the lane. Null when there is no room, something comes, or the junction is too close.
  wayRound(car, vehicle, vehicles) {
    const { piece } = car;
    if (piece.kind !== 'edge') return null;
    const o = piece.at(0), along = v => (v.x - o.x) * o.hx + (v.z - o.z) * o.hz, across = v => (v.z - o.z) * o.hx - (v.x - o.x) * o.hz;
    // half its width as seen from the lane, my own half width and a hand's breadth
    const mine = car.laneW / 2, ahead = 4.2 + car.len;
    const room = v => { const { L, laneW } = specOf(v), turn = Math.abs(Math.sin(v.heading ?? 0) * o.hx + Math.cos(v.heading ?? 0) * o.hz); return mine + 0.2 + laneW / 2 * turn + L / 2 * Math.sqrt(Math.max(0, 1 - turn * turn)); };
    const s = along(vehicle), u = across(vehicle), left = Math.min(0, u - room(vehicle)), right = Math.max(0, u + room(vehicle));
    const lat = right <= 3 - mine ? right : left;
    if (s > piece.len - ahead || lat < (car.len > HEAVY ? -4 : mine - 8.7)) return null;
    for (const v of vehicles) if (v !== vehicle && along(v) > car.s - Math.max(0, car.len - CAR_LEN) / 2 && along(v) < s + ahead && Math.abs(across(v) - lat) < room(v)) return null;
    let oncoming = null;
    if (lat < -0.9) {
      oncoming = `${piece.to.i},${piece.to.j},${(piece.d + 2) % 4}`;
      if (this.cars.some(c => (c.piece.id === oncoming && piece.len - c.s > car.s - (car.len + c.len) / 2) || (c.piece.kind === 'turn' && c.next.id === oncoming))) return null;
    }
    return { vehicle, x: vehicle.x, z: vehicle.z, s, lat, oncoming };
  }
  // Counts the wait behind a standing vehicle, starts and ends the way round it, and eases sideways.
  passing(car, vehicles, dt) {
    const { pass } = car;
    if (pass) {
      if (car.piece.kind !== 'edge' || car.s > pass.s + (car.len + specOf(pass.vehicle).L) / 2 + 1.5 || Math.hypot(pass.vehicle.x - pass.x, pass.vehicle.z - pass.z) > 1) car.pass = null;
    } else if (car.behind && car.v < 0.3 && Math.abs(car.behind.speed || 0) < 0.5) {
      car.waited = (car.waited || 0) + dt;
      const patience = car.len > HEAVY ? PATIENCE_HEAVY : PATIENCE;
      if (car.waited > patience) { car.pass = this.wayRound(car, car.behind, vehicles); car.waited = car.pass ? 0 : patience - 1; }
    } else if (car.v > 1) car.waited = 0;
    const from = car.lat || 0, step = PASS_SLOPE * car.v * dt, to = car.pass?.lat ?? 0;
    car.lat = from + Math.max(-step, Math.min(step, to - from));
    car.slope = car.v > 0.05 ? (car.lat - from) / (car.v * dt) : car.slope || 0;
  }
  idm({ v, acc, headway, gap: near }, v0, gap, dv) {
    const ss = near + Math.max(0, v * headway + v * dv / (2 * Math.sqrt(acc * B_COMF)));
    return acc * (1 - Math.pow(v / v0, 4) - Math.pow(ss / Math.max(gap, 0.1), 2));
  }
  update(dt, player = null, vehicles = []) {
    this.t += dt;
    const acc = this.cars.map(car => {
      const { piece } = car, left = piece.len - car.s;
      let v0 = wanted(car, piece);
      if (piece.kind === 'edge') v0 = Math.min(v0, easing(car.cls ? wanted(car, car.turn) : car.turn.vmax, left));
      else if (car.cls) v0 = Math.min(v0, easing(wanted(car, car.next), left));
      if (car.pass) v0 = Math.min(v0, PASS_SPEED);
      v0 = Math.max(v0, 0.5);
      let a = car.acc * (1 - Math.pow(car.v / v0, 4));
      const L = this.leaderGap(car, player, vehicles); if (L.gap < 80) a = Math.min(a, this.idm(car, v0, L.gap, car.v - L.v));
      const sl = this.stopLineGap(car); if (sl < 80) a = Math.min(a, this.idm(car, v0, sl + car.gap - STOP_GAP, car.v));
      return Math.max(-B_MAX, Math.min(car.acc, a));
    });
    this.cars.forEach((car, k) => {
      car.a = acc[k];
      const v1 = Math.max(0, car.v + car.a * dt);
      car.s += (car.v + v1) / 2 * dt; car.v = v1;
      this.passing(car, vehicles, dt);
      while (car.s >= car.piece.len) {
        car.s -= car.piece.len;
        if (car.piece.kind === 'edge') car.piece = car.turn; else { car.piece = car.next; this.plan(car); }
      }
    });
    this.place();
  }
  place(cars = this.cars) { for (const c of cars) { const p = c.lat || c.slope ? beside(c.piece.at(c.s), c.lat, c.slope) : c.piece.at(c.s); c.x = p.x; c.z = p.z; c.hx = p.hx; c.hz = p.hz; } }
}

// ---------- pedestrians ----------
export const WALK_CLIP_SPEED = 2.05; // m/s the walk clip covers at timeScale 1 (measured from the foot)
export const RUN_CLIP_SPEED = 5.4;   // the same for the run clip
export const RUN_PHASE = 0.27;       // the run clip is this far of a cycle ahead of the walk, so the same foot leads

export class PedSim {
  constructor(loops, { seed = 2, count = 24, near = null } = {}) {
    this.rand = rng(seed);
    this.loops = loops.map(l => {
      const P = []; for (let i = 0; i < l.pts.length; i += 2) P.push([l.pts[i], l.pts[i + 1]]);
      const cum = [0]; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
      return { P, cum, len: cum[P.length], dir: l.dir };
    });
    this.peds = [];
    let order = this.loops.map((_, i) => i);
    const close = i => { const [a, b] = [this.loops[i].P[0], this.at(this.loops[i], this.loops[i].len / 2)]; return Math.hypot((a[0] + b.x) / 2 - near.x, (a[1] + b.z) / 2 - near.z) < NEAR; };
    if (near && order.some(close)) order = order.filter(close);
    const per = Math.ceil(count / order.length);
    for (let k = order.length - 1; k > 0; k--) { const r = Math.floor(this.rand() * (k + 1)); [order[k], order[r]] = [order[r], order[k]]; }
    for (let n = 0; n < count; n++) {
      const li = order[n % order.length], L = this.loops[li], slot = Math.floor(n / order.length);
      const s = (L.len * (slot / per + this.rand() * 0.5 / per)) % L.len;
      this.peds.push({ id: n, loop: li, s, v: 0, vPref: 1.15 + this.rand() * 0.45 });
    }
    this.place();
  }
  at(L, s) {
    s = ((s % L.len) + L.len) % L.len;
    let i = 0; while (i < L.P.length - 1 && L.cum[i + 1] <= s) i++;
    const a = L.P[i], b = L.P[(i + 1) % L.P.length], seg = L.cum[i + 1] - L.cum[i], f = seg ? (s - L.cum[i]) / seg : 0;
    return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, hx: (b[0] - a[0]) / (seg || 1) * L.dir, hz: (b[1] - a[1]) / (seg || 1) * L.dir };
  }
  // Moves a walker to a place that passes clear(x, z), 3 m from the others on that loop.
  relocate(ped, clear) {
    const n = this.loops.length, first = Math.floor(this.rand() * n), shift = this.rand() * 6;
    for (let k = 0; k < n; k++) {
      const loop = (first + k) % n, L = this.loops[loop];
      for (let s = shift; s < L.len; s += 6) {
        const p = this.at(L, s);
        if (!clear(p.x, p.z) || this.peds.some(o => o !== ped && o.loop === loop && Math.hypot(o.x - p.x, o.z - p.z) < 3)) continue;
        Object.assign(ped, { loop, s, v: ped.vPref });
        this.place([ped]);
        return true;
      }
    }
    return false;
  }
  update(dt, player = null) {
    for (const p of this.peds) {
      const L = this.loops[p.loop]; let gap = Infinity;
      for (const o of this.peds) if (o !== p && o.loop === p.loop) {
        const g = ((((o.s - p.s) * L.dir) % L.len) + L.len) % L.len; if (g > 0 && g < gap) gap = g;
      }
      // probes reach 2.4 m with a 0.7 m radius, so nobody 3.3 m away can match
      if (player && Math.hypot(p.x - player.x, p.z - player.z) < 3.3) for (let s = 0.3; s <= 2.5; s += 0.3) { const q = this.at(L, p.s + s * L.dir); if (Math.hypot(q.x - player.x, q.z - player.z) < 0.7) { gap = Math.min(gap, s); break; } }
      const want = p.resting || gap < 1.4 ? 0 : gap < 3 ? p.vPref * (gap - 1.4) / 1.6 : p.vPref;
      p.v += Math.max(-3 * dt, Math.min(1.5 * dt, want - p.v));
      p.s = (((p.s + p.v * dt * L.dir) % L.len) + L.len) % L.len;
    }
    this.place();
  }
  place(peds = this.peds) { for (const p of peds) { const q = this.at(this.loops[p.loop], p.s); p.x = q.x; p.z = q.z; p.hx = q.hx; p.hz = q.hz; } }
}
