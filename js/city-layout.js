// Where the streets, blocks and edges of the city are. Pure data and arithmetic: it imports
// nothing, so traffic, GPS, police, jobs, maps and the tests can all share one answer.
//
// Every street lies on a 56 m lattice and each stretch between two junctions is switched on or off.
// Junction (i, j) stands at x = -84 + 56 i, z = -84 + 56 j, so the four core lines are i, j = 0..3,
// the ring adds -1 and 4, the sea side 5 and 6. Do not use i and j as array indices elsewhere.
//
// Phases: 0 = the core, 1 = the ring round it, 2 = the sea side and the fairground. setPhase()
// refills NODES, BLOCKS, PLAY, AREAS, LANDMARKS and MAP_BOUNDS in place, so importers can keep them.
// Call it before traffic, routers or maps are made.

export const SPACING = 56, ORIGIN = -84, ROAD_HALF = 6;   // ROAD_HALF: kerb to centre line
export const PHASE = 1;                                   // the phase the game ships with
export const LINES = [-84, -28, 28, 84];                  // core lines, for old importers only
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];   // E, S, W, N in (x, z)

// A street with axis 'z' runs north-south at x = at, one with axis 'x' runs east-west at z = at.
// It starts and ends at a junction.
const V = (at, from, to) => ({ axis: 'z', at, from, to }), H = (at, from, to) => ({ axis: 'x', at, from, to });
const CORE = LINES.flatMap(L => [V(L, -84, 84), H(L, -84, 84)]);
const RING = [-140, ...LINES, 140].flatMap(L => [V(L, -140, 140), H(L, -140, 140)]);
const OUTER = [
  V(-140, 140, 196), V(-84, 140, 196), V(-28, 140, 196), V(84, 140, 252), V(140, 140, 252), V(252, 140, 252), V(252, -140, -28),
  H(196, -140, 140), H(140, 140, 252), H(252, 84, 252), H(-140, 140, 252), H(-28, 140, 252),
];
const STREETS = [CORE, RING, [...RING, ...OUTER]];

// Blocks: centre and half size to the kerb line. A copied block names the block it is built from
// (donor) and its quarter turns.
const square = (lines, kind) => lines.flatMap(x => lines.map(z => ({ id: `${x},${z}`, x, z, hx: 22, hz: 22, kind, donor: null, turn: 0 })));
const CORE_BLOCKS = square([-56, 0, 56], 'core');
const RING_BLOCKS = square([-112, -56, 0, 56, 112], 'ring').filter(b => Math.max(Math.abs(b.x), Math.abs(b.z)) === 112);
const OUTER_BLOCKS = [
  { id: 'S1', x: -112, z: 168, hx: 22, hz: 22, kind: 'copy', donor: { x: -112, z: -112 }, turn: 0 },
  { id: 'S2', x: -56, z: 168, hx: 22, hz: 22, kind: 'copy', donor: { x: 0, z: -112 }, turn: 2 },
  { id: 'S3', x: 28, z: 168, hx: 50, hz: 22, kind: 'market', donor: null, turn: 0 },
  { id: 'S4', x: 112, z: 168, hx: 22, hz: 22, kind: 'copy', donor: { x: 0, z: 112 }, turn: 0 },
  { id: 'S5', x: 112, z: 224, hx: 22, hz: 22, kind: 'copy', donor: { x: 56, z: 112 }, turn: 2 },
  { id: 'FAIR', x: 196, z: -84, hx: 50, hz: 50, kind: 'fair', donor: null, turn: 0 },
  { id: 'PORT', x: 196, z: 196, hx: 50, hz: 50, kind: 'port', donor: null, turn: 0 },
];
const ALL_BLOCKS = [CORE_BLOCKS, [...CORE_BLOCKS, ...RING_BLOCKS], [...CORE_BLOCKS, ...RING_BLOCKS, ...OUTER_BLOCKS]];

// Rectangles a car may use. They touch or overlap, so a car can cross from one to the next.
const box = (x0, x1, z0, z1) => ({ x0, x1, z0, z1 });
const RING_PLAY = box(-149, 149, -149, 149);              // wall face 150.25 less the car's 1.1 m
const QUAY_PLAY = box(147, 165.6, -133.6, -34.4);         // js/harbor-plan.js; its posts keep cars on the road
const PARK_PLAY = box(-205.4, -147, 34.6, 133.4);         // js/park-plan.js; cars get as far as its parking lot
const ALL_PLAY = [[box(-109, 109, -109, 109)], [RING_PLAY, QUAY_PLAY, PARK_PLAY], [
  RING_PLAY, box(-149, 149, 140, 202),                    // ring, south strip
  box(-149, 78, 200, 219), box(78, 258, 134, 257),        // beach, port
  box(140, 257, -149, -22), box(-59, -53, 218, 280),      // fairground, pier
]];

// District boxes outside the core. Where two meet, the first one wins.
const RING_AREAS = [
  { name: 'Skyline Row', ...box(-146, 146, -146, -90), danger: 2, theme: 'Offices, towers', line: 'Glass towers and long sightlines.' },
  { name: 'Foundry Row', ...box(-146, 146, 90, 146), danger: 3, theme: 'Workshops, containers', line: 'Low roofs, loud nights.' },
  { name: 'Westgate', ...box(-146, -90, -90, 90), danger: 1, theme: 'Homes', line: 'Quiet blocks. People notice things here.' },
  { name: 'Eastgate', ...box(90, 146, -90, 90), danger: 2, theme: 'Homes, late shops', line: 'The last shops before the edge.' },
];
const OUTER_AREAS = [
  { name: 'Glass Shore', ...box(-146, 78, 146, 282), danger: 2, theme: 'Hotels, beach, pier', line: 'Follow the boards to the lighthouse.' },
  { name: 'Cinder Docks', ...box(78, 258, 134, 258), danger: 4, theme: 'Port, containers', line: 'A good place to lose someone.' },
  { name: 'Orbit Fairground', ...box(146, 258, -146, -22), danger: 2, theme: 'Rides, booths', line: 'The wheel never stops.' },
];
const ALL_AREAS = [[], RING_AREAS, [...RING_AREAS, ...OUTER_AREAS]];
const ALL_LANDMARKS = [[], [
  { id: 'quay', name: 'Harbor quay', x: 158, z: -84, height: 26, letter: 'Q' },
  { id: 'park', name: 'Riverside Park', x: -175, z: 84, height: 8, letter: 'T' },
  { id: 'ring-run', name: 'Ring Run start', x: 140, z: 0, height: 7, letter: 'G' },
], [
  { id: 'wheel', name: 'Orbit Wheel', x: 196, z: -84, height: 51, letter: 'W' },
  { id: 'pier', name: 'Glass Shore pier', x: -56, z: 276, height: 22, letter: 'P' },
]];
const ALL_BOUNDS = [box(-112, 112, -112, 112), box(-212, 176, -156, 156), box(-156, 264, -156, 288)];

// ---------- the current phase ----------
export const NODES = new Map();      // 'i,j' -> { i, j, x, z, degree }, ordered by i, then j
export const BLOCKS = [], PLAY = [], AREAS = [], LANDMARKS = [], MAP_BOUNDS = {};
let current = PHASE;

// Lookup tables, i and j from -1 to 6. `edges` has bit d set where a street leaves the junction
// heading d. `cells` holds the block between junctions (i, j) and (i + 1, j + 1).
const LO = -1, SIDE = 8;
const edges = new Uint8Array(SIDE * SIDE), nodes = new Array(SIDE * SIDE), cells = new Array(SIDE * SIDE);
const slot = (i, j) => (i < LO || j < LO || i >= LO + SIDE || j >= LO + SIDE ? -1 : (i - LO) * SIDE + j - LO);
const lineAt = i => ORIGIN + SPACING * i;
const nearest = v => Math.round((v - ORIGIN) / SPACING);   // the lattice line closest to v
const before = v => Math.floor((v - ORIGIN) / SPACING);    // the lattice line at or below v

export function setPhase(n) {
  current = [0, 1, 2].includes(n) ? n : PHASE;   // numbers only: "1" from an address must not pass
  edges.fill(0); nodes.fill(null); cells.fill(null); NODES.clear();
  for (const s of STREETS[current]) {
    const line = before(s.at), d = s.axis === 'x' ? 0 : 1;
    for (let k = before(s.from); k < before(s.to); k++) {
      edges[d ? slot(line, k) : slot(k, line)] |= 1 << d;
      edges[d ? slot(line, k + 1) : slot(k + 1, line)] |= 1 << (d + 2);
    }
  }
  for (let i = LO; i < LO + SIDE; i++) for (let j = LO; j < LO + SIDE; j++) {
    const e = edges[slot(i, j)];
    if (!e) continue;
    const node = { i, j, x: lineAt(i), z: lineAt(j), degree: (e & 1) + (e >> 1 & 1) + (e >> 2 & 1) + (e >> 3) };
    nodes[slot(i, j)] = node; NODES.set(`${i},${j}`, node);
  }
  for (const b of ALL_BLOCKS[current]) {
    for (let i = before(b.x - b.hx); i <= before(b.x + b.hx); i++) for (let j = before(b.z - b.hz); j <= before(b.z + b.hz); j++) cells[slot(i, j)] = b;
  }
  for (const [list, all] of [[BLOCKS, ALL_BLOCKS], [PLAY, ALL_PLAY], [AREAS, ALL_AREAS], [LANDMARKS, ALL_LANDMARKS]]) list.splice(0, list.length, ...all[current]);
  Object.assign(MAP_BOUNDS, ALL_BOUNDS[current]);
}
setPhase(PHASE);

export function phase() { return current; }

/** Every street of a phase as { axis, at, from, to }. Shared list: do not change it. */
export function streets(n = current) { return STREETS[n]; }

// ---------- table lookups: safe to call once per grid cell or per person and frame ----------
export function nodeAt(i, j) { return nodes[slot(i, j)] || null; }

/** True when a street leaves junction (i, j) heading d. */
export function hasEdge(i, j, d) { return (edges[slot(i, j)] >> d & 1) === 1; }

/** The next junction from node heading d, or null when no street leaves that way. */
export function step(node, d) { return hasEdge(node.i, node.j, d) ? nodeAt(node.i + DIRS[d][0], node.j + DIRS[d][1]) : null; }

// Is the street on lattice line `line`, heading d (0 east-west, 1 north-south), there at `v` along
// it? Its ends reach `reach` metres past the last junction.
function runsAt(d, line, v, reach) {
  const k = before(v);
  if (d ? hasEdge(line, k, 1) : hasEdge(k, line, 0)) return true;
  const n = nearest(v), i = d ? line : n, j = d ? n : line;
  return Math.abs(v - lineAt(n)) <= reach && (hasEdge(i, j, d) || hasEdge(i, j, d + 2));
}

/** The x of the north-south street whose asphalt covers the point, else undefined. */
export function verticalAt(x, z) {
  const i = nearest(x), line = lineAt(i);
  return Math.abs(x - line) <= ROAD_HALF && runsAt(1, i, z, ROAD_HALF) ? line : undefined;
}
/** The z of the east-west street whose asphalt covers the point, else undefined. */
export function horizontalAt(x, z) {
  const j = nearest(z), line = lineAt(j);
  return Math.abs(z - line) <= ROAD_HALF && runsAt(0, j, x, ROAD_HALF) ? line : undefined;
}

/** True within ROAD_HALF + pad of a street. pad must stay under 22 m, half a block. */
export function onRoad(x, z, pad = 0) {
  const r = ROAD_HALF + pad, i = nearest(x), j = nearest(z);
  return (Math.abs(x - lineAt(i)) < r && runsAt(1, i, z, r)) || (Math.abs(z - lineAt(j)) < r && runsAt(0, j, x, r));
}

/** The 4 m of road just outside a junction box, where people cross. */
export function nearCrossing(x, z) {
  const i = nearest(x), j = nearest(z), dx = Math.abs(x - lineAt(i)), dz = Math.abs(z - lineAt(j)), r = ROAD_HALF + 4;
  return dx <= r && dz <= r && (dx >= ROAD_HALF || dz >= ROAD_HALF) && nodeAt(i, j) !== null;
}

/**
 * Has the street with this axis and line a block, so a pavement, on one side (-1 or 1, along x for
 * a north-south street) within 12 m of `other` along it? The axis is the street's own, as in streets().
 */
export function hasPavement(axis, line, side, other) {
  const across = before(line) - (side < 0 ? 1 : 0), k = before(other), past = other - lineAt(k);
  const cell = n => Boolean(axis === 'z' ? cells[slot(across, n)] : cells[slot(n, across)]);
  // kerbs are ROAD_HALF from the line, so 12 m reaches the next block only close to a junction
  return cell(k) || (past <= ROAD_HALF && cell(k - 1)) || (past >= SPACING - ROAD_HALF && cell(k + 1));
}

/** The block whose kerb line surrounds the point, or null. */
export function blockAt(x, z) {
  const b = cells[slot(before(x), before(z))];
  return b && Math.abs(x - b.x) <= b.hx && Math.abs(z - b.z) <= b.hz ? b : null;
}

/** Passages between the buildings: more than 4.5 m in from the kerb. */
export function inAlley(x, z) {
  const b = blockAt(x, z);
  return b !== null && Math.abs(x - b.x) < b.hx - 4.5 && Math.abs(z - b.z) < b.hz - 4.5;
}

/** 0 where a car may drive, else the metres back to the nearest such place. */
export function edgePenalty(x, z) {
  let best = Infinity;
  for (const r of PLAY) best = Math.min(best, Math.max(0, r.x0 - x, x - r.x1, r.z0 - z, z - r.z1));
  return best;
}

/** The only "am I off the map" test. */
export function outsideCity(x, z) { return edgePenalty(x, z) > 2; }

// ---------- searches: a loop over the streets, so call them on a decision, not per grid cell ----------
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// The nearest street point, up to `width` from the centre line and `past` beyond the end junctions.
function closest(p, width, past) {
  let best = null, bx = 0, bz = 0, d = Infinity;
  for (const s of STREETS[current]) {
    const across = s.axis === 'z' ? p.x : p.z, along = s.axis === 'z' ? p.z : p.x;
    const a = s.at + clamp(across - s.at, -width, width), b = clamp(along, s.from - past, s.to + past);
    const x = s.axis === 'z' ? a : b, z = s.axis === 'z' ? b : a, away = Math.hypot(p.x - x, p.z - z);
    if (away < d) { best = s; bx = x; bz = z; d = away; }
  }
  return { ...best, x: bx, z: bz, d };
}

/** Nearest point on a centre line: { x, z, axis, at, from, to, d }, d in metres from p. */
export function projectToRoad(p) { return closest(p, 0, 0); }

/** Nearest point of the asphalt, `inset` in from the kerb. A point already there stays put. */
export function clampToRoad(p, inset = 0.9) {
  const { x, z } = closest(p, Math.max(0.5, ROAD_HALF - inset), ROAD_HALF);
  return { x, z };
}

/** The junctions round a point on a centre line: one if it is a junction, two between, none off it. */
export function segmentEnds(q) {
  const i = before(q.x), j = before(q.z), onX = q.x === lineAt(i), onZ = q.z === lineAt(j);
  if (onX && onZ) return nodeAt(i, j) ? [nodeAt(i, j)] : [];
  if (onX && hasEdge(i, j, 1)) return [nodeAt(i, j), nodeAt(i, j + 1)];
  if (onZ && hasEdge(i, j, 0)) return [nodeAt(i, j), nodeAt(i + 1, j)];
  return [];
}

/** True when two points on centre lines can see each other along one street without a gap. */
export function sameStreet(a, b) {
  const unbroken = (d, across, u, v) => {
    const line = before(across), last = Math.max(u, v);
    if (across !== lineAt(line)) return false;
    let k = before(Math.min(u, v));
    if (u === v && u === lineAt(k)) return Boolean(d ? nodeAt(line, k) : nodeAt(k, line));
    for (; lineAt(k) < last; k++) if (!(d ? hasEdge(line, k, 1) : hasEdge(k, line, 0))) return false;
    return true;
  };
  return (a.x === b.x && unbroken(1, a.x, a.z, b.z)) || (a.z === b.z && unbroken(0, a.z, a.x, b.x));
}

/** Places to put a car min to max metres from p: { x, z, heading, distance }, heading toward p. */
export function roadSpots(p, min, max) {
  const out = [];
  for (const s of STREETS[current]) {
    const vertical = s.axis === 'z', across = s.at - (vertical ? p.x : p.z), along = vertical ? p.z : p.x;
    for (const f of [0, 0.25, 0.5, 0.75, 1]) {
      const distance = min + (max - min) * f;
      if (distance <= Math.abs(across)) continue;
      const run = Math.sqrt(distance * distance - across * across);
      for (const sign of [-1, 1]) {
        const t = along + sign * run;
        if (t < s.from || t > s.to) continue;
        const heading = vertical ? (sign < 0 ? 0 : Math.PI) : -sign * Math.PI / 2;   // 0 is +z, PI / 2 is +x
        out.push({ x: vertical ? s.at : t, z: vertical ? t : s.at, heading, distance });
      }
    }
  }
  return out;
}

/** The middle of every stretch between two junctions: { x, z, axis }. */
export function edgeMidpoints() {
  const out = [];
  for (const { axis, at, from, to } of STREETS[current]) {
    for (let t = from + SPACING / 2; t < to; t += SPACING) out.push(axis === 'z' ? { x: at, z: t, axis } : { x: t, z: at, axis });
  }
  return out;
}
