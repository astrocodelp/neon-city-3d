// Street-life simulation for Neon City: no three.js in here, so it runs (and is tested) in node.
//
// Cars drive on the right on the 4 x 4 road grid (road centre lines at x/z = -84, -28, 28, 84,
// roads 12 m wide, lanes 3 m from the centre line). Every junction with 3 or 4 roads has a
// traffic light (north-south and east-west take turns, with yellow and all-red). Cars follow the
// car ahead with the Intelligent Driver Model, slow down for turns, stop at red lights and for
// the player, and never enter a junction whose exit is full. Only right turns and straight on are
// allowed where there is cross traffic (so paths through a junction never cross); left turns are
// made only at the 4 outer corners, where nothing crosses.
//
// Pedestrians walk baked loops around each block's sidewalk (js/ped-paths.js), keep a gap to the
// person ahead and stop for the player.

export const LINES = [-84, -28, 28, 84];
export const ROAD_HALF = 6;      // half road width (kerb to centre line)
export const LANE = 3;           // lane centre from the road centre line
export const CAR_LEN = 4.8;
export const CAR_WID = 2.4;
export const V_MAX = 11;         // about 40 km/h
// Stop line: a white bar across each approach lane, STOP_LINE metres from the junction centre
// (the kerb corner is at ROAD_HALF). Cars stop with their nose STOP_GAP behind its near edge, and
// the signal pole stands on the right-hand sidewalk level with the line.
export const STOP_LINE = ROAD_HALF + 1.0;
export const STOP_LINE_W = 0.4;
export const STOP_GAP = 0.3;
export const POLE_KERB = 0.7;    // pole distance in from the kerb, on the sidewalk
const V_RIGHT = 4.5, V_LEFT = 6.5;
const A_MAX = 2.0, B_COMF = 3.0, B_MAX = 8.0, S0 = 2.5, T_HEAD = 1.2;
const GREEN = 12, YELLOW = 3, ALL_RED = 3;
const CYCLE = 2 * (GREEN + YELLOW + ALL_RED);

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // E, S, W, N in (x, z)
const right = d => (d + 1) % 4;   // heading after a right turn (seen from above, +z is south)
const left = d => (d + 3) % 4;

export function rng(seed) {      // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- road network ----------
function nodeAt(i, j) { return (i >= 0 && i < 4 && j >= 0 && j < 4) ? { i, j, x: LINES[i], z: LINES[j] } : null; }
function step(n, d) { return nodeAt(n.i + DIRS[d][0], n.j + DIRS[d][1]); }
// Roads per junction never change (one side is missing per outer index), so no lookups per call.
const DEG = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => (i > 0) + (i < 3) + (j > 0) + (j < 3)));
function degree(n) { return DEG[n.i][n.j]; }
const laneOff = d => [DIRS[right(d)][0] * LANE, DIRS[right(d)][1] * LANE];

function edgePiece(n, d) {        // from junction n heading d, kerb-of-box to kerb-of-box
  const m = step(n, d), [ox, oz] = laneOff(d), [dx, dz] = DIRS[d];
  const x0 = n.x + dx * ROAD_HALF + ox, z0 = n.z + dz * ROAD_HALF + oz;
  const len = Math.hypot(m.x - n.x, m.z - n.z) - 2 * ROAD_HALF;
  return { kind: 'edge', id: `${n.i},${n.j},${d}`, from: n, to: m, d, len,
    at(s) { return { x: x0 + dx * s, z: z0 + dz * s, hx: dx, hz: dz }; } };
}

function turnPiece(n, dIn, dOut) {
  const [ix, iz] = DIRS[dIn], [ox, oz] = laneOff(dIn), [qx, qz] = laneOff(dOut), [ex, ez] = DIRS[dOut];
  const E = [n.x - ix * ROAD_HALF + ox, n.z - iz * ROAD_HALF + oz];
  const X = [n.x + ex * ROAD_HALF + qx, n.z + ez * ROAD_HALF + qz];
  const id = `T${n.i},${n.j},${dIn},${dOut}`;
  if (dIn === dOut) {
    const len = 2 * ROAD_HALF;
    return { kind: 'turn', id, node: n, dIn, dOut, len, vmax: V_MAX,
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
  if (!out.length && step(n, left(dIn))) out.push(left(dIn)); // outer corners only
  return out;
}

function allEdges() {
  const edges = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let d = 0; d < 4; d++) { const n = nodeAt(i, j); if (step(n, d)) edges.push([n, d]); }
  return edges;
}

// ---------- traffic lights ----------
// Where every signal stands: one per approach that has a real road arriving, at a junction with 3
// or 4 roads (the only ones Lights controls). d is the heading of the cars it faces.
export function signalLayout() {
  const out = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const n = nodeAt(i, j);
    if (degree(n) < 3) continue;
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
  constructor(rand) { this.offset = {}; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) this.offset[`${i},${j}`] = rand() * CYCLE; }
  // 'G', 'Y' or 'R' for a car arriving at junction n heading d (d even = east-west)
  state(n, d, t) {
    if (degree(n) < 3) return 'G';
    const p = ((t + this.offset[`${n.i},${n.j}`]) % CYCLE + CYCLE) % CYCLE;
    const half = GREEN + YELLOW + ALL_RED;
    const mine = (d % 2 === 1) ? 0 : 1;           // north-south first, then east-west
    const q = p - mine * half;
    if (q < 0 || q >= half) return 'R';
    return q < GREEN ? 'G' : q < GREEN + YELLOW ? 'Y' : 'R';
  }
}

// ---------- cars ----------
export class TrafficSim {
  constructor({ seed = 1, count = 20 } = {}) {
    this.rand = rng(seed); this.t = 0; this.lights = new Lights(this.rand); this.cars = [];
    const edges = allEdges();
    for (let k = edges.length - 1; k > 0; k--) { const r = Math.floor(this.rand() * (k + 1)); [edges[k], edges[r]] = [edges[r], edges[k]]; }
    for (let k = 0; k < Math.min(count, edges.length); k++) {
      const [n, d] = edges[k];
      const car = { id: k, piece: edgePiece(n, d), s: 4 + this.rand() * 30, v: 4 + this.rand() * 5, vPref: V_MAX * (0.85 + 0.15 * this.rand()), a: 0, committed: false };
      this.plan(car); this.cars.push(car);
    }
    this.place();
  }
  plan(car) { // choose the turn at the end of the current edge, and the edge after it
    const e = car.piece, ex = allowedExits(e.to, e.d);
    const dOut = ex[Math.floor(this.rand() * ex.length)];
    car.turn = turnPiece(e.to, e.d, dOut); car.next = edgePiece(e.to, dOut); car.committed = false;
  }
  // Puts a recycled car back on a stretch of lane that passes clear(x, z) (js/car-recycle.js).
  // Returns the new car, or null when no stretch passes.
  respawn({ id, model }, clear) {
    const edges = allEdges(), first = Math.floor(this.rand() * edges.length);
    for (let k = 0; k < edges.length; k++) {
      const [n, d] = edges[(first + k) % edges.length], piece = edgePiece(n, d);
      for (const s of [6, 18, 30]) {
        const p = piece.at(s);
        if (!clear(p.x, p.z)) continue;
        const car = { id, model, occupied: true, piece, s, v: 0, vPref: V_MAX * (0.85 + 0.15 * this.rand()), a: 0, committed: false };
        this.plan(car); this.cars.push(car); this.place();
        return car;
      }
    }
    return null;
  }
  route(car) { return car.piece.kind === 'edge' ? [car.piece, car.turn, car.next] : [car.piece, car.next]; }
  // distance from car to the rear-relevant centre of the nearest thing ahead on its route
  leaderGap(car, player, vehicles = []) {
    const route = this.route(car); let best = Infinity, bestV = 0;
    for (const o of this.cars) {
      if (o === car) continue;
      let acc = -car.s;
      for (const p of route) {
        if (o.piece === p || o.piece.id === p.id) { const g = acc + o.s; if (g > 0 && g < best) { best = g; bestV = o.v; } break; }
        // a car still turning into my exit lane counts as already at that lane's start
        if (p.kind === 'edge' && p !== car.piece && o.piece.kind === 'turn' && o.next.id === p.id && o.piece.id !== route[route.indexOf(p) - 1]?.id) {
          const g = acc - (o.piece.len - o.s); if (g > -CAR_LEN && g < best) { best = Math.max(g, 0.01); bestV = o.v; } break;
        }
        acc += p.len;
      }
    }
    // Player cars no longer have a route. Keep following traffic behind them
    // even after the player steps out and walks away.
    for (const vehicle of vehicles) {
      if (Math.hypot(car.x-vehicle.x, car.z-vehicle.z) > 32) continue;
      let acc = -car.s;
      ahead: for (const p of route) {
        for (let s = p === car.piece ? car.s : 0; s <= p.len; s++) {
          const gap = acc+s;
          if (gap > 30 || gap >= best) break ahead;
          const q = p.at(s);
          if (Math.hypot(q.x-vehicle.x, q.z-vehicle.z) < CAR_WID) {
            best = gap; bestV = 0; break ahead;
          }
        }
        acc += p.len;
      }
    }
    // The player standing in the lane ahead. A hit needs at most 30 m of route and 1.9 m off it,
    // so anyone further than 32 m in a straight line cannot match; skip the sampling.
    if (player && Math.hypot(car.x - player.x, car.z - player.z) <= 32) {
      let acc = -car.s;
      outer: for (const p of route) {
        for (let s = Math.max(0, car.s * (p === car.piece)); s <= p.len; s += 1) {
          const g = acc + s; if (g > 30) break outer; if (g <= 0) continue;
          const q = p.at(s); if (Math.hypot(q.x - player.x, q.z - player.z) < 1.9) { if (g + CAR_LEN / 2 < best) { best = g + CAR_LEN / 2; bestV = 0; } break outer; }
        }
        acc += p.len;
      }
    }
    return { gap: best - CAR_LEN, v: bestV };
  }
  stopLineGap(car) { // distance to where the car must stop, or Infinity
    if (car.piece.kind !== 'edge' || car.committed) return Infinity;
    // nose to the near edge of the stop line (the edge piece starts at the junction box, ROAD_HALF out)
    const toLine = car.piece.len - car.s - CAR_LEN / 2 - (STOP_LINE + STOP_LINE_W / 2 - ROAD_HALF);
    const st = this.lights.state(car.piece.to, car.piece.d, this.t);
    let stop = st === 'R' || (st === 'Y' && toLine > car.v * car.v / (2 * 4.0));
    // do not enter the junction when the exit lane has no room
    if (!stop) for (const o of this.cars) if (o !== car && ((o.piece.id === car.next.id && o.s < CAR_LEN + S0 + 1.5) || (o.piece.kind === 'turn' && o.next.id === car.next.id && o.piece.id !== car.turn.id))) { stop = true; break; }
    if (!stop) { if (toLine < 3) car.committed = true; return Infinity; }
    return toLine;
  }
  idm(v, v0, gap, dv) {
    const ss = S0 + Math.max(0, v * T_HEAD + v * dv / (2 * Math.sqrt(A_MAX * B_COMF)));
    return A_MAX * (1 - Math.pow(v / v0, 4) - Math.pow(ss / Math.max(gap, 0.1), 2));
  }
  update(dt, player = null, vehicles = []) {
    this.t += dt;
    const acc = this.cars.map(car => {
      let v0 = car.vPref;
      if (car.piece.kind === 'edge') v0 = Math.min(v0, Math.sqrt(car.turn.vmax ** 2 + 2 * B_COMF * 0.8 * Math.max(0, car.piece.len - car.s)));
      else v0 = Math.min(v0, car.piece.vmax);
      v0 = Math.max(v0, 0.5);
      let a = A_MAX * (1 - Math.pow(car.v / v0, 4));
      const L = this.leaderGap(car, player, vehicles); if (L.gap < 80) a = Math.min(a, this.idm(car.v, v0, L.gap, car.v - L.v));
      const sl = this.stopLineGap(car); if (sl < 80) a = Math.min(a, this.idm(car.v, v0, sl + S0 - STOP_GAP, car.v));
      return Math.max(-B_MAX, Math.min(A_MAX, a));
    });
    this.cars.forEach((car, k) => {
      car.a = acc[k];
      const v1 = Math.max(0, car.v + car.a * dt);
      car.s += (car.v + v1) / 2 * dt; car.v = v1;
      while (car.s >= car.piece.len) {
        car.s -= car.piece.len;
        if (car.piece.kind === 'edge') car.piece = car.turn; else { car.piece = car.next; this.plan(car); }
      }
    });
    this.place();
  }
  place() { for (const c of this.cars) { const p = c.piece.at(c.s); c.x = p.x; c.z = p.z; c.hx = p.hx; c.hz = p.hz; } }
}

// ---------- pedestrians ----------
export const WALK_CLIP_SPEED = 2.05; // m/s the walk clip covers at timeScale 1 (measured from the foot)
export const RUN_CLIP_SPEED = 5.4;   // the same for the run clip
export const RUN_PHASE = 0.27;       // the run clip is this far of a cycle ahead of the walk, so the same foot leads

export class PedSim {
  constructor(loops, { seed = 2, count = 24 } = {}) {
    this.rand = rng(seed);
    this.loops = loops.map(l => {
      const P = []; for (let i = 0; i < l.pts.length; i += 2) P.push([l.pts[i], l.pts[i + 1]]);
      const cum = [0]; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
      return { P, cum, len: cum[P.length], dir: l.dir };
    });
    this.peds = [];
    const per = Math.ceil(count / this.loops.length);
    const order = this.loops.map((_, i) => i);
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
  place() { for (const p of this.peds) { const q = this.at(this.loops[p.loop], p.s); p.x = q.x; p.z = q.z; p.hx = q.hx; p.hz = q.hz; } }
}
