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
const B_COMF = 3.0, B_MAX = 8.0;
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

// Pieces never change, so each is made once per junction: the same piece of road is the same object.
const made = new WeakMap();
function piece(n, key, make) {
  let list = made.get(n);
  if (!list) made.set(n, list = []);
  return list[key] ||= make();
}
const edgePiece = (n, d) => piece(n, d, () => buildEdge(n, d));
const turnPiece = (n, dIn, dOut) => piece(n, 4 + dIn * 4 + dOut, () => buildTurn(n, dIn, dOut));

// `line` is a point and the direction of a straight piece: enough to rule out most of what is not on it.
function buildEdge(n, d) {        // from junction n heading d, kerb-of-box to kerb-of-box
  const m = step(n, d), [ox, oz] = laneOff(d), [dx, dz] = DIRS[d];
  const x0 = n.x + dx * ROAD_HALF + ox, z0 = n.z + dz * ROAD_HALF + oz;
  const len = Math.hypot(m.x - n.x, m.z - n.z) - 2 * ROAD_HALF;
  return { kind: 'edge', id: `${n.i},${n.j},${d}`, from: n, to: m, d, len, limit: limitOf({ from: n, to: m }), line: { x: x0, z: z0, dx, dz },
    at(s) { return { x: x0 + dx * s, z: z0 + dz * s, hx: dx, hz: dz }; } };
}

function buildTurn(n, dIn, dOut) {
  const [ix, iz] = DIRS[dIn], [ox, oz] = laneOff(dIn), [qx, qz] = laneOff(dOut), [ex, ez] = DIRS[dOut];
  const E = [n.x - ix * ROAD_HALF + ox, n.z - iz * ROAD_HALF + oz];
  const X = [n.x + ex * ROAD_HALF + qx, n.z + ez * ROAD_HALF + qz];
  const id = `T${n.i},${n.j},${dIn},${dOut}`;
  if (dIn === dOut) {
    const len = 2 * ROAD_HALF;
    const before = { from: step(n, (dIn + 2) % 4) ?? n, to: n }, after = { from: n, to: step(n, dOut) };
    const limit = streetType(before) === 'ring' && streetType(after) === 'ring' ? RING_THROUGH : Math.min(JUNCTION, limitOf(before), limitOf(after));
    return { kind: 'turn', id, node: n, dIn, dOut, len, vmax: V_MAX, limit, line: { x: E[0], z: E[1], dx: ix, dz: iz },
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
// Every car has all its fields from the start and in the same order: the browser reads them faster.
const newCar = ({ id, model, occupied = false, piece, s, v, vPref }) => ({
  id, model, occupied, piece, s, v, vPref, a: 0, committed: false,
  x: 0, z: 0, hx: 1, hz: 0, turn: null, next: null, prev: null,
  cls: null, len: CAR_LEN, laneW: CAR_WID, acc: 0, top: 0, pace: 1, turnK: 1, headway: 0, gap: 0, wb: 0,
  behind: null, waited: 0, pass: null, lat: 0, slope: 0, latRear: 0, sway: 0, stunned: 0, lamps: {},
});
// Slow enough now to arrive at the next piece, `left` metres ahead, with speed v.
const LONG = 5.5;                // metres: a longer body cuts the corner
const PARTED = 4.5;              // metres into a junction: two ways out of one lane are apart here
const HEAVY = 7;                 // metres: longer ones think twice before they drive round something
const spot = { x: 0.5, z: 0.5 }; // not whole numbers: the browser keeps them as another type
const easing = (v, left) => Math.sqrt(v * v + 2 * B_COMF * 0.8 * Math.max(0, left));
// A crash: how long the driver stands, how hard the car stops, how far aside it may slide in its lane.
const STUN = 3, SKID = 6, ASIDE_LEFT = -1.5, ASIDE_RIGHT = 0.9, ASIDE = 1;
const INDICATE = 25;             // metres before a turn

/** Which lamps of a traffic car are on. Pass the same `out` again to make no garbage. */
export function signalsOf(car, out = {}) {
  const turn = car.piece.kind === 'turn' ? car.piece : car.piece.len - car.s < INDICATE ? car.turn : null;
  out.hazard = car.stunned > 0;
  out.right = !out.hazard && !!turn && turn.dOut === right(turn.dIn);
  out.left = !out.hazard && ((!!turn && turn.dOut === left(turn.dIn)) || car.pass?.lat < 0);
  out.brake = car.a < -0.6 || car.v < 0.3;
  return out;
}
// Can nothing within `r` metres of (x, z) be on this piece, driven `lat` metres beside its middle?
const BOX = 6.8;                 // no path through a junction is further from its centre
function misses(p, x, z, r, lat) {
  const { line, node } = p;
  if (line) return Math.abs((z - line.z) * line.dx - (x - line.x) * line.dz - lat) >= r;
  return Math.hypot(x - node.x, z - node.z) >= BOX + Math.abs(lat) + r;
}
// The same place `lat` metres to the right, its nose turned by the slope of the way there.
function beside({ x, z, hx, hz }, lat, slope = 0) {
  const k = Math.hypot(1, slope);
  return { x: x - hz * lat, z: z + hx * lat, hx: (hx - hz * slope) / k, hz: (hz + hx * slope) / k };
}
// A place on the route of a car, as far beside the lane as the car is now.
const onRoute = (car, p, s) => (p === car.piece && car.lat ? beside(p.at(s), car.lat) : p.at(s));

export class TrafficSim {
  // near: { x, z } to put the first cars round, so a big city does not start with empty streets.
  // deck: model names, dealt out in turn. Without one every car drives like a car of no known model.
  constructor({ seed = 1, count = 20, near = null, deck = null } = {}) {
    this.rand = rng(seed); this.t = 0; this.lights = new Lights(this.rand); this.cars = []; this.standing = []; this.crashed = [];
    let edges = allEdges();
    for (let k = edges.length - 1; k > 0; k--) { const r = Math.floor(this.rand() * (k + 1)); [edges[k], edges[r]] = [edges[r], edges[k]]; }
    if (near) {
      const close = ([n, d]) => Math.hypot(n.x + DIRS[d][0] * 28 - near.x, n.z + DIRS[d][1] * 28 - near.z) < NEAR;
      edges = [...edges.filter(close), ...edges.filter(e => !close(e))];
    }
    for (let k = 0; k < Math.min(count, edges.length); k++) {
      const [n, d] = edges[k];
      const car = newCar({ id: k, piece: edgePiece(n, d), s: 4 + this.rand() * 30, v: 4 + this.rand() * 5, vPref: V_MAX * (0.85 + 0.15 * this.rand()) });
      this.drive(car, deck?.[k % deck.length]); this.plan(car); this.cars.push(car);
    }
    this.place();
  }
  // Gives a car its class and its driver. vPref stays the speed in a street of the centre.
  drive(car, model) {
    if (model) car.model = model;
    Object.assign(car, driverOf(car.model, car.id));
    car.wb = car.len > LONG ? specOf(car).wb : 0;   // a long one is drawn with both axles on its path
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
    const car = newCar({ id, model, occupied: true, ...lane, v: 0, vPref: V_MAX * (0.85 + 0.15 * this.rand()) });
    this.drive(car); this.plan(car); this.cars.push(car); this.place();
    return car;
  }
  // Moves a car to another street (js/crowd-focus.js). Not one in a junction: others count on it there.
  relocate(car, clear) {
    if (car.piece.kind !== 'edge' || car.committed) return false;
    const lane = this.freeLane((x, z, piece) => this.open(car, car.len, car.vPref * 0.6, x, z, piece) && clear(x, z));
    if (!lane) return false;
    Object.assign(car, lane, { v: car.vPref * 0.6, a: 0, waited: 0, pass: null, lat: 0, slope: 0, latRear: 0, sway: 0, stunned: 0, prev: null });
    this.plan(car); this.place([car]);
    return true;
  }
  route(car) { return car.piece.kind === 'edge' ? [car.piece, car.turn, car.next] : [car.piece, car.next]; }
  // Free road between the nose of the car and the tail of the nearest thing ahead on its route.
  // It keeps more distance to a standing vehicle: enough to steer round it later.
  leaderGap(car, player, vehicles = []) {
    const route = this.route(car), reach = Math.max(30, 12 + car.v * car.v / 7), lead = { gap: Infinity, v: 0 };
    car.behind = null;
    this.carsAhead(car, route, lead);
    this.standingAhead(car, route, reach, vehicles, lead);
    if (player) this.playerAhead(car, route, reach, player, lead);
    return lead;
  }
  // Three small functions instead of one: a rare case in one does not make the browser drop the fast
  // version of the others. Each only ever shortens the gap in `lead`.
  carsAhead(car, route, lead) {
    const [r0, r1, r2] = route; let best = lead.gap, bestV = 0;
    const mine = r0.kind === 'turn' ? r0 : r1, entered = r0.kind === 'turn' ? car.s : car.s - r0.len;
    for (const o of this.cars) {
      if (o === car) continue;
      // most are nowhere near: not on these pieces, not about to turn into one, not out of their lane
      const on = o.piece;
      // One that came out of my lane and turns off another way: its tail is still in front of me.
      const bend = on.kind === 'turn' ? on : o.prev;
      if (car.cls && bend && bend !== mine && bend.dIn === mine.dIn && bend.node === mine.node) {
        const s = on === bend ? o.s : bend.len + o.s, g = s - entered;
        if (g > 0 && s - o.len / 2 < PARTED && g - (car.len + o.len) / 2 < best) { best = g - (car.len + o.len) / 2; bestV = o.v; }
      }
      if (on !== r0 && on !== r1 && on !== r2 && !o.pass && (on.kind === 'edge' || (o.next !== r1 && o.next !== r2))) continue;
      let acc = -car.s; const half = (car.len + o.len) / 2;
      for (const p of route) {
        if (o.piece === p) { const g = acc + o.s; if (g > 0 && g - half < best) { best = g - half; bestV = o.v; } break; }
        // a car still turning into my exit lane counts as already at that lane's start
        if (p.kind === 'edge' && p !== car.piece && o.piece.kind === 'turn' && o.next === p && o.piece !== route[route.indexOf(p) - 1]) {
          const g = acc - (o.piece.len - o.s); if (g > -half && g - half < best) { best = Math.max(g, 0.01) - half; bestV = o.v; } break;
        }
        // one that comes the other way in my lane, round a standing vehicle
        if (o.pass?.oncoming === p.id) { const g = acc + p.len - o.s; if (g > 0 && g - half < best) { best = g - half; bestV = 0; } }
        acc += p.len;
      }
    }
    lead.gap = best; lead.v = bestV;
  }
  standingAhead(car, route, reach, vehicles, lead) {
    let best = lead.gap;
    // Player cars no longer have a route. Keep following traffic behind them
    // even after the player steps out and walks away.
    for (const vehicle of vehicles) {
      const dx = car.x - vehicle.x, dz = car.z - vehicle.z;
      if (dx * dx + dz * dz > (reach + 6) * (reach + 6) || car.pass?.vehicle === vehicle) continue;
      const it = specOf(vehicle), old = !car.cls && !it.cls;
      // two of the old cars: 2.4 m from the middle. Others: both half widths from the middle line.
      const near = old ? CAR_WID : (car.laneW + it.laneW) / 2 - 0.01, back = old ? CAR_LEN : car.len / 2 + CAR_LEN / 2;
      let acc = -car.s;
      ahead: for (const p of route) {
        if (misses(p, vehicle.x, vehicle.z, near + (old ? 0 : it.half), p === car.piece ? car.lat || 0 : 0)) { acc += p.len; continue; }
        let s = p === car.piece ? car.s : 0, last = p.len;
        if (p.line) { // on a straight piece only the stretch beside it can match
          const along = (vehicle.x - p.line.x) * p.line.dx + (vehicle.z - p.line.z) * p.line.dz, r = near + (old ? 0 : it.half) + 0.01;
          s += Math.max(0, Math.floor(along - r - s)); last = Math.min(last, along + r);
        }
        for (; s <= last; s++) {
          const gap = acc+s;
          if (gap > reach || gap - back >= best + (old ? 0 : 4.5)) break ahead;
          const q = onRoute(car, p, s), to = old ? vehicle : axisPoint(vehicle, q.x, q.z, spot);
          if (Math.hypot(q.x-to.x, q.z-to.z) < near) {
            let free = gap - back;
            if (!old) { // from here to its tail, seen along the lane
              const hx = Math.sin(vehicle.heading), hz = Math.cos(vehicle.heading), turn = Math.abs(hx * q.hx + hz * q.hz);
              free += (vehicle.x - q.x) * q.hx + (vehicle.z - q.z) * q.hz - it.L / 2 * turn - it.W / 2 * Math.sqrt(Math.max(0, 1 - turn * turn));
            }
            if (free < best) { best = free; car.behind = vehicle; }
            break ahead;
          }
        }
        acc += p.len;
      }
    }
    if (best < lead.gap) { lead.gap = best; lead.v = 0; }
  }
  playerAhead(car, route, reach, player, lead) {
    let best = lead.gap;
    // The player standing in the lane ahead. A hit needs at most `reach` metres of route and 1.9 m off
    // it, so anyone further away in a straight line cannot match; skip the sampling.
    if (Math.hypot(car.x - player.x, car.z - player.z) <= reach + 2) {
      let acc = -car.s;
      outer: for (const p of route) {
        if (misses(p, player.x, player.z, 1.9, p === car.piece ? car.lat || 0 : 0)) { acc += p.len; continue; }
        for (let s = Math.max(0, car.s * (p === car.piece)); s <= p.len; s += 1) {
          const g = acc + s; if (g > reach) break outer; if (g <= 0) continue;
          const q = onRoute(car, p, s); if (Math.hypot(q.x - player.x, q.z - player.z) < 1.9) { if (g - car.len / 2 < best) { best = g - car.len / 2; car.behind = null; } break outer; }
        }
        acc += p.len;
      }
    }
    if (best < lead.gap) { lead.gap = best; lead.v = 0; }
  }
  // nose to the near edge of the stop line (the edge piece starts at the junction box, ROAD_HALF out)
  toLine(car) { return car.piece.len - car.s - car.len / 2 - (STOP_LINE + STOP_LINE_W / 2 - ROAD_HALF); }
  stopLineGap(car) { // distance to where the car must stop, or Infinity
    if (car.piece.kind !== 'edge' || car.committed) return Infinity;
    const toLine = this.toLine(car);
    const st = this.lights.state(car.piece.to, car.piece.d, this.t);
    let stop = st === 'R' || (st === 'Y' && toLine > car.v * car.v / (2 * 4.0));
    // do not enter the junction when the exit lane has no room
    if (!stop) for (const o of this.cars) if (o !== car && ((o.piece === car.next && o.s < o.len / 2 + car.len + car.gap - 0.9) || (o.piece.kind === 'turn' && o.next === car.next && o.piece !== car.turn))) { stop = true; break; }
    if (!stop && car.cls && toLine < 12 + car.v * car.v / 4) stop = this.junctionFull(car);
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
      // One that has all but left it, the other way, is beside the road straight on: no reason to wait.
      const parallel = !turning && car.turn.dOut === d && path?.dOut === (d + 2) % 4 && o.s > o.len / 2 - 1.5;
      if (node.degree > 2 && path?.node === node && path.dIn % 2 !== d % 2 && !parallel) return true;
      if (turning && o.piece === car.turn) need += o.len + o.gap;
      else if (o.piece === car.next) tail = Math.min(tail, o.s - o.len / 2 + o.v * o.v / (2 * B_COMF));
    }
    return tail < need;
  }
  // How to get round the standing vehicle ahead: { vehicle, x, z, s, lat, oncoming }, lat in metres to
  // the right of the lane. Null when there is no room, something comes, or the junction is too close.
  wayRound(car, vehicle, vehicles) {
    const { piece } = car;
    if (piece.kind !== 'edge' || (car.cls && Math.abs(car.lat) > 0.1)) return null; // pushed aside: first back into the lane
    const o = piece.at(0), along = v => (v.x - o.x) * o.hx + (v.z - o.z) * o.hz, across = v => (v.z - o.z) * o.hx - (v.x - o.x) * o.hz;
    // half its width as seen from the lane, my own half width and a hand's breadth
    const mine = car.laneW / 2, ahead = 4.2 + car.len;
    const room = v => { const { L, laneW } = specOf(v), turn = Math.abs(Math.sin(v.heading ?? 0) * o.hx + Math.cos(v.heading ?? 0) * o.hz); return mine + 0.2 + laneW / 2 * turn + L / 2 * Math.sqrt(Math.max(0, 1 - turn * turn)); };
    const s = along(vehicle), u = across(vehicle), left = Math.min(0, u - room(vehicle)), right = Math.max(0, u + room(vehicle));
    const lat = right <= 3 - mine - (car.cls ? 0.3 : 0) ? right : left;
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
    if (car.stunned > 0) car.stunned -= dt;
    else if (pass) {
      if (car.piece.kind !== 'edge' || car.s > pass.s + (car.len + specOf(pass.vehicle).L) / 2 + 1.5 || Math.hypot(pass.vehicle.x - pass.x, pass.vehicle.z - pass.z) > 1) car.pass = null;
    } else if (car.behind && car.v < 0.3 && Math.abs(car.behind.speed || 0) < 0.5) {
      car.waited = (car.waited || 0) + dt;
      const patience = car.len > HEAVY ? PATIENCE_HEAVY : PATIENCE;
      if (car.waited > patience) { car.pass = this.wayRound(car, car.behind, vehicles); car.waited = car.pass ? 0 : patience - 1; }
    } else if (car.v > 1) car.waited = 0;
    if (car.sway) this.slide(car, vehicles, dt);
    const from = car.lat || 0, to = car.stunned > 0 && !car.pass ? from : car.pass?.lat ?? 0;
    // A car that was pushed aside behind a standing vehicle straightens up before it goes round it.
    const creep = !!car.cls && !!car.behind && !car.pass && from !== to;
    // Towards the kerb a known car straightens up in time, or its nose is over the pavement.
    // Back from there it goes gently, or its tail swings out.
    const most = !car.cls ? PASS_SLOPE : to > from ? Math.min(PASS_SLOPE, 0.12 + 0.5 * (to - from)) : car.pass ? PASS_SLOPE : 0.15;
    const step = most * (creep ? Math.max(car.v, 0.5) : car.v) * dt;
    car.lat = from + Math.max(-step, Math.min(step, to - from));
    car.slope = creep && car.v < 1 ? 0 : car.v > 0.05 ? (car.lat - from) / (car.v * dt) : car.slope || 0;
    if (car.wb) car.latRear = (car.latRear || 0) + (car.lat - (car.latRear || 0)) * Math.min(1, car.v * dt / car.wb);
  }
  /** The lamps of one car (js/vehicle-fleet.js). The same object is filled again each time. */
  signalsOf(car) { return signalsOf(car, car.lamps); }
  // Somebody drove into the car: `along` and `across` (to its right) are the speed that gives it. It
  // stays on its lane, so it rolls no further than the road ahead is free, slides aside a little and
  // stands for a while. False when it cannot move: then it is a wall to whoever hit it.
  bump(car, along, across) {
    if (!this.cars.includes(car)) return false;
    const others = this.standing.filter(v => !v.playerDriving), { piece } = car, was = car.v;
    // Behind a standing vehicle it keeps the room it needs to drive round it later.
    let free = this.leaderGap(car, null, others).gap; free -= car.behind ? car.gap : 0.5;
    if (piece.kind === 'edge') {
      const line = this.toLine(car);
      if (line > -1) { free = Math.min(free, line); car.committed = false; } // the light may change before the driver goes on
    }
    free = Math.max(0, free);
    const bend = piece.kind === 'edge' ? Math.sqrt(car.turn.vmax ** 2 + 2 * SKID * (piece.len - car.s)) : piece.vmax * 1.3;
    if (along > 0 && car.pass) car.v = was; // beside something: it only stops
    else if (along > 0) car.v = Math.max(was, Math.min(was + along, Math.sqrt(2 * SKID * 0.8 * free), bend));
    else car.v = Math.max(0, was + along);
    const most = Math.sqrt(2 * SKID * ASIDE);
    car.sway = car.pass ? 0 : Math.max(-most, Math.min(most, across)); // not on the way round something
    const at = car.lat || 0;
    this.slide(car, others, 0.05);
    const aside = Math.abs(car.lat - at);
    car.lat = at; car.stunned = STUN; car.waited = 0;
    if (!this.crashed.includes(car)) this.crashed.push(car);
    if (!aside) car.sway = 0;
    return Math.abs(car.v - was) > 0.3 || aside > 0.02;
  }
  // Free road up to a car that was hit in the middle of a junction. Those who cross its way have no
  // other rule for it: they entered when the junction was clear.
  crashGap(car) {
    let best = Infinity;
    for (const o of this.crashed) {
      if (o === car) continue;
      const dx = o.x - car.x, dz = o.z - car.z, ahead = dx * car.hx + dz * car.hz, side = Math.abs(dz * car.hx - dx * car.hz);
      if (ahead > 0 && ahead < 25 && side < (o.len + car.laneW) / 2) best = Math.min(best, ahead - (car.len + o.len) / 2);
    }
    return best;
  }
  // Sideways within the lane, not into anything that stands there or comes the other way.
  slide(car, vehicles, dt) {
    const from = car.lat || 0, slack = car.wb ? 0.3 : ASIDE_RIGHT;
    const to = Math.max(Math.min(ASIDE_LEFT, from), Math.min(Math.max(slack, from), from + car.sway * dt));
    car.sway = Math.sign(car.sway) * Math.max(0, Math.abs(car.sway) - SKID * dt);
    const p = car.piece.at(car.s);
    const inWay = v => {
      const dx = v.x - p.x, dz = v.z - p.z, { L, laneW } = specOf(v), side = dz * p.hx - dx * p.hz, ahead = dx * p.hx + dz * p.hz, reach = (car.len + Math.max(L, laneW)) / 2 + 0.5;
      if (v.playerDriving || ahead < -reach || ahead > reach + 3 + car.v * car.v / (2 * SKID)) return false;
      const turn = Math.abs(Math.sin(v.heading) * p.hx + Math.cos(v.heading) * p.hz), near = (car.laneW + laneW * turn + L * Math.sqrt(Math.max(0, 1 - turn * turn))) / 2 + 0.25;
      return Math.abs(side - to) < near && Math.abs(side - to) < Math.abs(side - from);
    };
    if (vehicles.some(inWay) || (car.sway < 0 && this.cars.some(o => o.pass?.oncoming === car.piece.id))) { car.sway = 0; car.lat = from; return; }
    car.lat = to;
    if (car.wb) car.latRear = (car.latRear || 0) + to - from;
  }
  idm({ v, acc, headway, gap: near }, v0, gap, dv) {
    const ss = near + Math.max(0, v * headway + v * dv / (2 * Math.sqrt(acc * B_COMF)));
    return acc * (1 - Math.pow(v / v0, 4) - Math.pow(ss / Math.max(gap, 0.1), 2));
  }
  update(dt, player = null, vehicles = []) {
    this.t += dt; this.standing = vehicles;
    // A crash matters to the others until the car has left the junction.
    if (this.crashed.length) this.crashed = this.crashed.filter(c => this.cars.includes(c) && (c.stunned > 0 || c.piece.kind === 'turn' || (c.prev && c.s < c.len / 2 + 1)));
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
      if (this.crashed.length) { const c = this.crashGap(car); if (c < 25) a = Math.min(a, this.idm(car, v0, c, car.v)); }
      if (car.stunned > 0) a = Math.min(a, -SKID);
      return Math.max(-B_MAX, Math.min(car.acc, a));
    });
    this.cars.forEach((car, k) => {
      car.a = acc[k];
      const v1 = Math.max(0, car.v + car.a * dt);
      car.s += (car.v + v1) / 2 * dt; car.v = v1;
      this.passing(car, vehicles, dt);
      while (car.s >= car.piece.len) {
        car.s -= car.piece.len; car.prev = car.piece;
        if (car.piece.kind === 'edge') car.piece = car.turn; else { car.piece = car.next; this.plan(car); }
      }
    });
    this.place();
  }
  // A place on the way of the car, s metres along its piece, also a little before or behind it.
  pointAt(car, s) {
    const { piece, prev } = car;
    if (s < 0 && prev) return prev.at(prev.len + s);
    if (s > piece.len) return (piece.kind === 'edge' ? car.turn : car.next).at(s - piece.len);
    return piece.at(s);
  }
  place(cars = this.cars) {
    for (const c of cars) {
      if (c.wb) {
        // Both axles stay on the path and the body lies on the line between them.
        const f = this.pointAt(c, c.s + c.wb / 2), b = this.pointAt(c, c.s - c.wb / 2), lf = c.lat || 0, lb = c.latRear || 0;
        const fx = f.x - f.hz * lf, fz = f.z + f.hx * lf, bx = b.x - b.hz * lb, bz = b.z + b.hx * lb, d = Math.hypot(fx - bx, fz - bz);
        c.x = (fx + bx) / 2; c.z = (fz + bz) / 2; c.hx = (fx - bx) / d; c.hz = (fz - bz) / d;
        continue;
      }
      const p = c.lat || c.slope ? beside(c.piece.at(c.s), c.lat, c.slope) : c.piece.at(c.s);
      c.x = p.x; c.z = p.z; c.hx = p.hx; c.hz = p.hz;
    }
  }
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
      return { P, cum, len: cum[P.length], dir: l.dir, max: l.max ?? Infinity };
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
      if (this.peds.filter(o => o !== ped && o.loop === loop).length >= L.max) continue;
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
