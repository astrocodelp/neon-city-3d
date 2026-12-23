// Draws Riverside Park (js/park-plan.js): grass, paths, the lake and the river, the basketball court,
// trees, lamps and the parking lot. Four draw calls: everything painted, everything lit, the name
// over the gate, the water. The light of the lamps is worked out once, for every corner of the
// painted mesh, so the park is lit at night on every setting and costs no light in any shader.
import * as THREE from './three.module.js';
import { createBoard, createKit } from './prop-kit.js';
import { shineMaterial } from './ring-dress.js';
import { WATER_Y } from './harbor-plan.js';
import {
  BAYS, BENCHES, COURT, DECK, GATE, KNEE, KNEE_WALLS, LAKE, LAKE_PATH, LOT_POSTS, LOT_WALLS, LOTS, PARK, PARK_LAMPS, TREES, WALK, parkOpen,
} from './park-plan.js';

const TOP = 0.4;                                          // as high as the pavements
const STONE = 0x7b7f83, COPING = 0xa09f98, DARK = 0x1d242a, STEEL = 0x66727c, WOOD = 0x8a5f3c, PLANK = 0x9a7048, WHITE = 0xe4e6e2;
const GRAVEL = 0xb3a586, SHORE = 0x9b917a, ASPHALT = 0x3b4047, GREEN = 0x24483a, AMBER = 0xffc27a, WINDOW = 0xffd9a0;
const wave = n => { const v = Math.sin(n * 91.7 + 1.3) * 43758.5453; return v - Math.floor(v); };   // the same park every time
const tint = new THREE.Color(), other = new THREE.Color();

/** Corners with their own colours, for the ground and the leaves. The kit paints a part in one colour. */
function createCloth() {
  const position = [], normal = [], color = [];
  const corner = ([x, y, z], [a, b, c], { r, g, b: blue }) => { position.push(x, y, z); normal.push(a, b, c); color.push(r, g, blue); };
  return {
    position, normal, color,
    /** Four corners against the clock, seen from the front; paint is one colour or a function of (x, z). */
    quad(corners, up, paint) {
      const inks = corners.map(([x, , z]) => (typeof paint === 'function' ? paint(x, z) : paint).clone());
      for (const i of [0, 1, 2, 0, 2, 3]) corner(corners[i], up, inks[i]);
    },
    /** One triangle, darker at its foot. */
    blade(a, b, top, up, foot, end) { corner(a, up, foot); corner(b, up, foot); corner(top, up, end); },
  };
}
const UP = [0, 1, 0];
const ink = hex => new THREE.Color(hex);

function flat(cloth, paint, x0, x1, z0, z1, y, step = 2) {
  const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const [a, b, c, d] = [x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx, z0 + (z1 - z0) * j / nz, z0 + (z1 - z0) * (j + 1) / nz];
    cloth.quad([[a, y, d], [b, y, d], [b, y, c], [a, y, c]], UP, paint);
  }
}
/** A strip between two ellipses, or between two arcs of circles. Heights may differ. */
function band(cloth, paint, x, z, [ax, az], [bx, bz], y0, y1, { from = 0, to = Math.PI * 2, parts = 72 } = {}) {
  for (let i = 0; i < parts; i++) {
    const s = from + (to - from) * i / parts, t = from + (to - from) * (i + 1) / parts;
    const at = (a, rx, rz, y) => [x + rx * Math.cos(a), y, z + rz * Math.sin(a)], m = (s + t) / 2, rise = y0 - y1, run = Math.max(0.01, (bx - ax + bz - az) / 2);
    const lean = Math.hypot(rise, run), up = [Math.cos(m) * rise / lean, run / lean, Math.sin(m) * rise / lean];
    cloth.quad([at(t, ax, az, y0), at(t, bx, bz, y1), at(s, bx, bz, y1), at(s, ax, az, y0)], up, paint);
  }
}

const lakeDistance = (x, z, more = 0) => Math.hypot((x - LAKE.x) / (LAKE.rx + more), (z - LAKE.z) / (LAKE.rz + more));
const light = ink(0x6f9a45), deep = ink(0x35652f);
function grassAt(x, z) {
  const patch = 0.5 + 0.25 * Math.sin(x * 0.31 + Math.sin(z * 0.17) * 2) + 0.25 * Math.sin(z * 0.23 - x * 0.11);
  tint.copy(deep).lerp(light, patch * 0.75 + 0.25 * wave(x * 3.1 + z * 7.7));
  let shade = 1;
  for (const [tx, tz, high] of TREES) shade = Math.min(shade, 1 - 0.45 * Math.exp(-((x - tx) ** 2 + (z - tz) ** 2) / high));
  return tint.multiplyScalar(shade);
}

function ground(cloth) {
  const lot = LOTS[0], west = lot.x0 - 0.5, half = (LOTS[0].z0 + LOTS[0].z1) / 2;
  const cell = (x0, x1, z0, z1) => {
    const corners = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]];
    if (corners.some(([x, z]) => lakeDistance(x, z, 3) < 1) && x1 - x0 > 1.5) {   // small cells along the shore
      const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
      for (const [a, b] of [[x0, x], [x, x1]]) for (const [c, d] of [[z0, z], [z, z1]]) cell(a, b, c, d);
    } else if (corners.every(([x, z]) => lakeDistance(x, z) >= 1)) cloth.quad([[x0, TOP, z1], [x1, TOP, z1], [x1, TOP, z0], [x0, TOP, z0]], UP, grassAt);
  };
  for (const [x0, x1, n] of [[PARK.x0, west, 21], [west, PARK.x1, 7]]) for (let i = 0; i < n; i++) for (let z = PARK.z0; z < PARK.z1; z += 2) {
    if (x0 === west && Math.abs(z + 1 - half) < (lot.z1 - lot.z0) / 2) continue;
    cell(x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n, z, z + 2);
  }
  const gravel = ink(GRAVEL);
  flat(cloth, gravel, WALK.x0, WALK.x1, WALK.z0, WALK.z1, TOP + 0.03);
  flat(cloth, gravel, PARK.x0 + 0.6, -199, 75, 93, TOP + 0.024);                 // the place at the river
  flat(cloth, gravel, COURT.x - 1.2, COURT.x + 1.2, COURT.z + COURT.l / 2 + 1, WALK.z0, TOP + 0.03, 2.4);
  flat(cloth, gravel, -167, west, 56.8, 59, TOP + 0.03);
  band(cloth, gravel, LAKE.x, LAKE.z, LAKE_PATH.inner, LAKE_PATH.outer, TOP + 0.036, TOP + 0.036);
  // the shore: up from the grass, over a stone edge and down to the water
  const shore = ink(SHORE), stone = ink(COPING), wet = ink(0x4c4a40), r = d => [LAKE.rx + d, LAKE.rz + d];
  // it stops where the deck begins and ends, and lies low under the planks
  for (const [from, to, parts, low] of [[-1.235, 4.377, 76, 0], [-1.906, -1.235, 8, 0.24]]) {
    const arc = { from, to, parts };
    band(cloth, shore, LAKE.x, LAKE.z, r(0.8), r(2.1), TOP + 0.2 - low, TOP - 0.02, arc);
    band(cloth, stone, LAKE.x, LAKE.z, r(0.2), r(0.8), TOP + 0.24 - low, TOP + 0.2 - low, arc);
    band(cloth, wet, LAKE.x, LAKE.z, r(0.2), r(-0.5), TOP + 0.24 - low, -0.1, arc);
  }
}

function lot(k, cloth) {
  const { x0, x1, z0, z1 } = LOTS[0];
  flat(cloth, (x, z) => tint.setHex(ASPHALT).multiplyScalar(0.85 + 0.3 * wave(x * 1.7 + z)), x0 - 0.3, x1 + 0.5, z0 - 0.2, z1 + 0.1, 0.014);
  const white = ink(0xd5d8d4), near = BAYS.x + BAYS.long / 2, far = BAYS.x - BAYS.long / 2;
  const edges = new Set(BAYS.z.flatMap(z => [z - BAYS.wide / 2, z + BAYS.wide / 2]).map(z => z.toFixed(1)));
  for (const z of edges) flat(cloth, white, far, near, z - 0.06, +z + 0.06, 0.028, 1.7);
  for (const z of BAYS.z) k.box(0xc9c4b4, far + 0.55, 0.09, z, 0.24, 0.16, 1.9);
  for (const [a, b, c, d] of LOT_WALLS.slice(0, 3)) k.box(STONE, (a + b) / 2, 0.52, (c + d) / 2, b - a, 1.04, d - c).box(COPING, (a + b) / 2, 1.1, (c + d) / 2, b - a + 0.14, 0.12, d - c + 0.14);
  for (const z of LOT_POSTS) k.tube(DARK, -165, 0.6, z, 0.1, 1.2, null, { sides: 8 }).light(AMBER, -165, 1.2, z, 0.2, 0.08, 0.2);
  k.box(0x2f5a34, (x0 + x1) / 2, 0.75, 35.05, x1 - x0 + 0.6, 1.5, 1.55);          // the hedge
  // two blue boards with a P, for drivers coming from either side
  for (const z of [43.4, 68.6]) {
    k.tube(STEEL, -150.75, 1.9, z, 0.05, 3.2, null, { sides: 6 });
    for (const s of [-1, 1]) {
      const x = -150.75, face = z + s * 0.05;
      k.box(0x1f5fae, x, 3.1, z + s * 0.02, 1, 1, 0.04).light(WHITE, x - s * 0.2, 3.1, face, 0.14, 0.7, 0.03);
      for (const y of [3.39, 3.08]) k.light(WHITE, x, y, face, 0.4, 0.12, 0.03);
      k.light(WHITE, x + s * 0.2, 3.235, face, 0.13, 0.4, 0.03);
    }
  }
}

function edges(k) {
  const { x0, x1, z0, z1 } = PARK, mid = (z0 + z1) / 2, across = (x0 + x1) / 2;
  for (const [a, b] of KNEE_WALLS) k.box(STONE, KNEE.x, 0.52, (a + b) / 2, 0.5, 1.04, b - a).box(COPING, KNEE.x, 1.1, (a + b) / 2, 0.66, 0.14, b - a + 0.1);
  k.box(COPING, x1 - 0.05, 0.12, GATE.z, 0.5, 0.62, 13);                          // the step at the gate
  k.box(STONE, x0 - 0.1, -0.2, mid, 0.5, 1.2, z1 - z0).box(COPING, x0 - 0.05, TOP + 0.08, mid, 0.7, 0.18, z1 - z0);
  for (const z of [z0 - 0.1, z1 + 0.1]) k.box(STONE, across, -0.2, z, x1 - x0, 1.2, 0.3);
  const rail = (x, z, w, d) => {
    const long = Math.max(w, d), n = Math.round(long / 2.5);
    k.box(WOOD, x, 1.42, z, w || 0.16, 0.09, d || 0.16).box(STEEL, x, 1, z, w || 0.05, 0.05, d || 0.05).box(STEEL, x, 0.72, z, w || 0.05, 0.05, d || 0.05);
    for (let i = 0; i <= n; i++) k.box(DARK, x + (w ? i / n * w - w / 2 : 0), 0.9, z + (d ? i / n * d - d / 2 : 0), 0.09, 1.05, 0.09);
  };
  rail(x0, mid, 0, z1 - z0);
  for (const z of [z0, z1]) rail((x0 + (z === z0 ? -165 : x1)) / 2, z, (z === z0 ? -165 : x1) - x0, 0);
  // the gate: two pillars on the ends of the wall, a beam with the name
  for (const z of [77, 91]) {
    k.box(STONE, -150.9, 2.3, z, 1, 4.6, 1).box(COPING, -150.9, 4.7, z, 1.3, 0.22, 1.3).box(COPING, -150.9, 0.3, z, 1.2, 0.6, 1.2);
    k.box(DARK, -150.9, 5.05, z, 0.5, 0.5, 0.5).light(AMBER, -150.9, 5.05, z, 0.56, 0.34, 0.34).light(AMBER, -150.9, 5.05, z, 0.34, 0.34, 0.56).box(DARK, -150.9, 5.36, z, 0.7, 0.12, 0.7);
  }
  k.box(GREEN, -150.9, 4.2, GATE.z, 0.3, 0.24, 13).box(GREEN, -150.9, 5.5, GATE.z, 0.3, 0.16, 9.4).box(GREEN, -150.9, 4.85, GATE.z, 0.16, 1.2, 8.8);
  for (const s of [-1, 1]) k.box(GREEN, -150.9, 4.85, GATE.z + s * 5.4, 0.18, 0.18, 2.3, [s * 0.5, 0, 0]).box(DARK, -150.9, 4.85, GATE.z + s * 4.6, 0.3, 1.5, 0.16);
}

function court(k, cloth) {
  const { x, z, w, l, hoops, rim } = COURT, half = w / 2, end = l / 2, y = TOP + 0.05;
  const field = ink(0xb0603a), edge = ink(0x27586e), white = ink(0xe9e7df), W = 0.12;
  flat(cloth, edge, x - half - 1, x + half + 1, z - end - 1, z + end + 1, y - 0.014);
  flat(cloth, field, x - half, x + half, z - end, z + end, y);
  const line = (a, b, c, d) => flat(cloth, white, Math.min(a, b) - W / 2, Math.max(a, b) + W / 2, Math.min(c, d) - W / 2, Math.max(c, d) + W / 2, y + 0.028);
  const arc = (cz, r, from = 0, to = Math.PI * 2) => band(cloth, white, x, cz, [r - W / 2, r - W / 2], [r + W / 2, r + W / 2], y + 0.028, y + 0.028, { from, to, parts: 28 });
  for (const s of [-1, 1]) {
    line(x + s * half, x + s * half, z - end, z + end);
    line(x - half, x + half, z + s * end, z + s * end);
    const base = z + s * end, free = base - s * 5.8, basket = base - s * 1.4;
    flat(cloth, edge, x - 2.45, x + 2.45, Math.min(base, free), Math.max(base, free), y + 0.014);
    for (const e of [-1, 1]) line(x + e * 2.45, x + e * 2.45, base, free), line(x + e * 6.5, x + e * 6.5, base, basket);
    line(x - 2.45, x + 2.45, free, free);
    arc(free, 1.8);
    arc(basket, 6.5, s < 0 ? 0 : Math.PI, s < 0 ? Math.PI : Math.PI * 2);
  }
  line(x - half, x + half, z, z);
  arc(z, 1.8);
  for (const pole of hoops) {
    const s = pole < z ? 1 : -1, board = pole + s * 0.95, at = board + s * 0.38, high = TOP + rim;
    k.box(0x2b4f8f, x, TOP + 0.6, pole, 0.5, 1.2, 0.5).tube(STEEL, x, TOP + 1.85, pole, 0.1, 3.7, null, { sides: 8 });
    k.box(STEEL, x, high + 0.55, pole + s * 0.45, 0.12, 0.12, 0.95).box(STEEL, x, high + 0.1, pole + s * 0.45, 0.1, 0.1, 1.1, [-s * 0.5, 0, 0]);
    k.box(WHITE, x, high + 0.42, board, 1.8, 1.05, 0.05);
    for (const [bx, by, bw, bh] of [[0, 0.95, 1.8, 0.06], [0, -0.1, 1.8, 0.06], [-0.88, 0.42, 0.06, 1.05], [0.88, 0.42, 0.06, 1.05], [0, 0.58, 0.6, 0.05], [0, 0.13, 0.6, 0.05], [-0.28, 0.36, 0.05, 0.45], [0.28, 0.36, 0.05, 0.45]]) {
      k.box(0xc2452b, x + bx, high + by, board, bw, bh, 0.08);
    }
    k.form(0xe2672b, new THREE.TorusGeometry(0.24, 0.022, 5, 16), x, high, at, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      for (const lean of [-0.35, 0.35]) k.box(0xf2f2ec, x + Math.cos(a + lean * 0.5) * 0.19, high - 0.2, at + Math.sin(a + lean * 0.5) * 0.19, 0.012, 0.42, 0.012, [Math.sin(a) * 0.22, 0, lean]);
    }
  }
}

function furniture(k) {
  for (const [x, z, turn] of BENCHES) {
    const s = Math.sin(turn);                              // they all look along x
    for (const d of [-0.18, 0, 0.18]) k.box(PLANK, x + d, TOP + 0.46, z, 0.15, 0.05, 1.9);
    for (const y of [0.68, 0.86]) k.box(PLANK, x - s * (0.27 + (y - 0.68) * 0.3), TOP + y, z, 0.05, 0.14, 1.9);
    for (const e of [-0.75, 0.75]) k.box(DARK, x, TOP + 0.22, z + e, 0.5, 0.44, 0.07).box(DARK, x - s * 0.28, TOP + 0.68, z + e, 0.06, 0.5, 0.07);
  }
  PARK_LAMPS.forEach(([x, y, z], i) => {
    if (i < 8) {
      k.tube(DARK, x, TOP + 0.3, z, 0.13, 0.6, null, { sides: 8, top: 0.08 }).tube(DARK, x, y / 2 + 0.1, z, 0.055, y - 0.2, null, { sides: 8 });
      k.tube(DARK, x, y - 0.12, z, 0.1, 0.1, null, { sides: 8, top: 0.2 }).tube(AMBER, x, y + 0.12, z, 0.15, 0.36, null, { sides: 8, top: 0.21, bright: true }).tube(DARK, x, y + 0.36, z, 0.3, 0.16, null, { sides: 8, top: 0.05 });
    } else {
      const s = x < COURT.x ? 1 : -1;
      k.tube(STEEL, x, y / 2, z, 0.09, y, null, { sides: 8 }).box(STEEL, x + s * 0.3, y, z, 0.8, 0.1, 0.1);
      for (const e of [-0.4, 0.4]) k.box(DARK, x + s * 0.6, y + 0.04, z + e, 0.5, 0.18, 0.6, [0, 0, -s * 0.35]).light(0xe6f1ff, x + s * 0.63, y - 0.06, z + e, 0.42, 0.06, 0.52, [0, 0, -s * 0.35]);
    }
  });
  // the deck over the end of the lake, with a boat tied to it
  const { x0, x1, z0, z1 } = DECK;
  for (let x = x0 + 0.2; x < x1; x += 0.4) k.box(Math.round(x * 5) % 3 ? PLANK : 0x8d6440, x, TOP + 0.06, (z0 + z1 + 1.6) / 2, 0.36, 0.08, z1 - z0 + 1.6);
  for (let x = x0; x <= x1 + 0.01; x += 2.5) k.box(WOOD, x, 0.7, z1 + 1.2, 0.14, 1.6, 0.14);
  k.box(WOOD, (x0 + x1) / 2, 1.42, z1 + 1.2, x1 - x0 + 0.3, 0.09, 0.18).box(WOOD, (x0 + x1) / 2, 0.98, z1 + 1.2, x1 - x0, 0.06, 0.06);
  const bx = -176.4, bz = 95.5, turn = [0, 0.5, 0], c = Math.cos(0.5), s = Math.sin(0.5);
  k.box(0x3d6f86, bx, 0.36, bz, 1.25, 0.34, 3, turn).box(0x2c4350, bx, 0.52, bz, 1, 0.05, 2.7, turn).box(0x3d6f86, bx + s * 1.6, 0.4, bz + c * 1.6, 0.88, 0.34, 0.88, [0, 0.5 + Math.PI / 4, 0]);
  for (const e of [-0.7, 0.5]) k.box(PLANK, bx + s * e, 0.58, bz + c * e, 1.15, 0.05, 0.3, turn);
}

/** Leaves: pairs of small faces around a ball, all lit from outside the crown. */
function crown(cloth, x, y, z, r, high, hex, seed, leaves, size = 0.75) {
  for (let i = 0; i < leaves; i++) {
    const v = 1 - 2 * (i + 0.5) / leaves, a = i * 2.39996 + seed, flatR = Math.sqrt(1 - v * v), out = 0.86 + 0.26 * wave(seed + i * 1.7);
    const n = [Math.cos(a) * flatR, v, Math.sin(a) * flatR], p = [x + n[0] * r * out, y + v * high * out, z + n[2] * r * out];
    const turn = wave(seed * 3 + i) * Math.PI, tilt = wave(seed + i * 2.3) - 0.5, s = size * (0.7 + 0.6 * wave(i + seed * 5));
    // two directions across the leaf, leaned a little away from the ball
    const u = [-Math.sin(a) * Math.cos(turn) - n[0] * v * Math.sin(turn), flatR * Math.sin(turn) + tilt * 0.6, Math.cos(a) * Math.cos(turn) - n[2] * v * Math.sin(turn)];
    const w = [n[1] * u[2] - n[2] * u[1] + n[0] * tilt, n[2] * u[0] - n[0] * u[2] + n[1] * tilt, n[0] * u[1] - n[1] * u[0] + n[2] * tilt];
    const at = (f, g) => [0, 1, 2].map(q => p[q] + (u[q] * f + w[q] * g) * s);
    const corners = [at(-0.6, 0), at(0, -0.45), at(0.7, 0), at(0, 0.45)];
    const shade = other.setHex(hex).multiplyScalar(0.5 + 0.32 * (v + 1) + 0.3 * (wave(i * 7 + seed) - 0.5));
    cloth.quad(corners, n, shade); cloth.quad([...corners].reverse(), n, shade);
  }
}
const LEAF = [0x5f9440, 0x4a8547, 0x7ea04a];
function tree(k, cloth, [x, z, high, kind], i) {
  const hex = kind === 2 ? 0x86a552 : LEAF[i % 3], core = tint.setHex(hex).multiplyScalar(0.38).getHex();
  k.tube(0x5a4535, x, TOP + high * 0.24, z, 0.25, high * 0.5, null, { sides: 7, top: 0.15 }).tube(0x5a4535, x, TOP + 0.12, z, 0.4, 0.3, null, { sides: 7, top: 0.24 });
  const blobs = kind === 1 ? [[0, 0.46, 0, 1.5, 1.5], [0.1, 0.64, 0.1, 1.45, 1.6], [0, 0.84, 0, 0.95, 1.3]]
    : kind === 2 ? [[0, 0.68, 0, 2.3, 1.5], [1.3, 0.5, 0.4, 1.1, 2], [-1.2, 0.48, 0.7, 1.1, 2.1], [0.1, 0.5, -1.5, 1.1, 2]]
      : [[0, 0.74, 0, 1.9, 1.6], [1.4, 0.58, 0.4, 1.4, 1.15], [-1.2, 0.6, 0.9, 1.45, 1.2], [-0.2, 0.56, -1.5, 1.35, 1.1]];
  blobs.forEach(([dx, dy, dz, r, h], n) => {
    const a = i * 1.9, c = Math.cos(a), s = Math.sin(a), bx = x + dx * c - dz * s, bz = z + dx * s + dz * c, by = TOP + dy * high;
    k.form(core, new THREE.IcosahedronGeometry(1, 1).scale(r * 0.84, h * 0.84, r * 0.84), bx, by, bz);
    crown(cloth, bx, by, bz, r, h, hex, i * 13 + n * 5, Math.round(26 * r * h) + 18);
  });
  if (kind) return;
  for (const s of [-1, 1]) k.tube(0x5a4535, x + s * 0.45, TOP + high * 0.46, z + s * 0.2, 0.1, high * 0.3, [0, 0, -s * 0.6], { sides: 5, top: 0.05 });
}

function plants(k, cloth) {
  TREES.forEach((t, i) => tree(k, cloth, t, i));
  // bushes against the walls, leaves over the hedge
  const bushes = [[-152.2, 92.6], [-152, 100], [-152.4, 112], [-152.1, 125], [-152.4, 132.4], [-166.6, 47], [-166.7, 50.6], [-166.5, 74.6], [-170, 132.6], [-186, 132.8], [-204.6, 104], [-204.6, 121], [-204.4, 57], [-204.6, 38], [-185, 35.4], [-176, 35.3]];
  bushes.forEach(([x, z], i) => crown(cloth, x, TOP + 0.35, z, 0.8 + 0.3 * wave(i), 0.65, LEAF[(i + 1) % 3], i * 7, 44, 0.55));
  for (let x = -164; x < -151; x += 1.1) crown(cloth, x, 1.35, 35.05, 0.72, 0.4, 0x4f8640, x, 26, 0.42);
  // flowers at the gate and round the court, tufts of grass everywhere else
  const PETALS = [0xe8b23c, 0xd9566b, 0xf0e8f4, 0x9a6bd0];
  for (const [cx, cz] of [[-153.4, 79.4], [-153.4, 88.8], [-185.6, 58], [-198, 74]]) {
    k.tube(0x4a3626, cx, TOP + 0.05, cz, 1.05, 0.12, null, { sides: 14 }).tube(COPING, cx, TOP + 0.04, cz, 1.2, 0.08, null, { sides: 14 });
    for (let i = 0; i < 34; i++) {
      const a = i * 2.4, r = 0.95 * Math.sqrt(i / 34), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = 0.22 + 0.14 * wave(i);
      k.box(0x3f7a38, x, TOP + h / 2 + 0.05, z, 0.03, h, 0.03).box(PETALS[(i + Math.round(cz)) % 4], x, TOP + h + 0.08, z, 0.12, 0.07, 0.12, [0, i, 0]);
    }
  }
  const root = ink(0x3f7033), tip = ink(0x6f9a45);
  for (let i = 0; i < 700; i++) {
    const x = PARK.x0 + 1 + 54 * wave(i * 1.31), z = PARK.z0 + 1 + 98 * wave(i * 2.17), ring = Math.hypot((x - LAKE.x) / 18.7, (z - LAKE.z) / 21.9);
    if (ring < 1.12 || (z > 81 && z < 87) || (x > -167.4 && z < 77.5) || (Math.abs(x - COURT.x) < 9 && Math.abs(z - COURT.z) < 25) || (x < -198 && z > 74 && z < 94)) continue;
    for (let j = 0; j < 3; j++) {
      const n = i * 3 + j, h = 0.12 + 0.14 * wave(n * 5), a = wave(n * 9) * 6.3, c = Math.cos(a), s = Math.sin(a), px = x + c * 0.06, pz = z + s * 0.06;
      // a blade each way, dark at the root; it shows both faces
      for (const e of [-1, 1]) cloth.blade([px - s * 0.022 * e, TOP, pz + c * 0.022 * e], [px + s * 0.022 * e, TOP, pz - c * 0.022 * e], [px + c * h * 0.4, TOP + h, pz + s * h * 0.4], UP, root, tip);
    }
  }
  // reeds, stones and lily pads at the lake
  for (let i = 0; i < 70; i++) {
    const a = 0.5 + (i % 5) * 1.18 + wave(i) * 0.4, d = -0.5 - wave(i * 3) * 0.9, x = LAKE.x + (LAKE.rx + d) * Math.cos(a), z = LAKE.z + (LAKE.rz + d) * Math.sin(a), h = 0.9 + 0.7 * wave(i * 7);
    if (z < 93) continue;
    k.box(0x6d8a3c, x, 0.2 + h / 2, z, 0.035, h, 0.035, [0.12 * (wave(i * 2) - 0.5), 0, 0.2 * (wave(i * 5) - 0.5)]);
    if (i % 3 === 0) k.tube(0x5b3a22, x, 0.2 + h, z, 0.045, 0.22, null, { sides: 5 });
  }
  for (let i = 0; i < 26; i++) {
    const a = i * 0.2417 + wave(i) * 0.12, r = 0.2 + 0.22 * wave(i * 3), x = LAKE.x + (LAKE.rx + 0.7) * Math.cos(a), z = LAKE.z + (LAKE.rz + 0.7) * Math.sin(a);
    if (z > 93) k.form(i % 2 ? 0x8b8b84 : 0x716f68, new THREE.IcosahedronGeometry(r, 0), x, TOP + 0.18, z, [i, i * 2, 0]);
  }
  for (let i = 0; i < 22; i++) {
    const a = wave(i * 3) * 6.3, r = 0.5 + 0.35 * wave(i * 5), x = -190 + Math.cos(a) * 4 * r - 2, z = 115 + Math.sin(a) * 5 * r;
    k.tube(0x3f7f45, x, 0.225, z, 0.26 + 0.14 * wave(i), 0.02, null, { sides: 9 });
    if (i % 4 === 0) k.form(0xf3c6d8, new THREE.IcosahedronGeometry(0.1, 0), x, 0.31, z);
  }
  // three ducks
  for (const [x, z, a] of [[-180, 104, 0.6], [-181.2, 105.4, 0.9], [-178.9, 106, 0.4]]) {
    const c = Math.cos(a), s = Math.sin(a);
    k.form(0x8c6b48, new THREE.IcosahedronGeometry(0.2, 1).scale(1.5, 0.8, 1), x, 0.28, z, [0, -a, 0]).form(0x2c6b48, new THREE.IcosahedronGeometry(0.09, 1), x + c * 0.27, 0.5, z + s * 0.27).box(0xe0a030, x + c * 0.38, 0.48, z + s * 0.38, 0.12, 0.03, 0.07, [0, -a, 0]);
  }
}

/** The other side of the river, where the haze begins. */
function farBank(k) {
  k.box(0x35503a, -352, 0.5, 10, 40, 1.6, 440).box(0x5a5d58, -331.8, 0.3, 10, 0.8, 1.4, 440);
  for (let i = 0; i < 34; i++) {
    const z = -204 + i * 12.8 + wave(i) * 5, x = -338 - wave(i * 3) * 10;
    if (i % 3 === 1) {
      const w = 7 + wave(i) * 4, h = 5 + Math.floor(wave(i * 5) * 3) * 3;
      k.box([0x8d7f74, 0x6f7f88, 0x94867a][i % 9 % 3], x - 4, 1 + h / 2, z, 8, h, w).box(0x4a3a36, x - 4, 1.2 + h, z, 8.6, 0.5, w + 0.6);
      for (let y = 3; y < h; y += 3) for (let e = -w / 2 + 1.2; e < w / 2 - 0.6; e += 2) if (wave(i + y + e) > 0.35) k.light(WINDOW, x + 0.03, y, z + e, 0.05, 1.2, 1);
    } else {
      const r = 3 + wave(i * 7) * 2;
      k.form([0x3f6b3c, 0x4d7a44][i % 2], new THREE.IcosahedronGeometry(1, 1).scale(r, r * 1.1, r), x, 1 + r * 1.2, z).form(0x3a6238, new THREE.IcosahedronGeometry(1, 1).scale(r * 0.8, r * 0.8, r * 0.9), x + 2, 1 + r * 0.8, z + r);
    }
  }
}

/** One mesh with the lake and the river. */
function waterGeometry() {
  const position = [], index = [], plane = (x0, x1, z0, z1, y) => {
    const n = position.length / 3;
    position.push(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0);
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  plane(-229, PARK.x0 - 0.1, PARK.z0 - 0.2, PARK.z1 + 0.2, WATER_Y);
  plane(-333, -229, -210, 230, WATER_Y);
  const n = position.length / 3, parts = 48;
  position.push(LAKE.x, 0.2, LAKE.z);
  for (let i = 0; i <= parts; i++) { const a = i / parts * Math.PI * 2; position.push(LAKE.x + (LAKE.rx + 0.1) * Math.cos(a), 0.2, LAKE.z + (LAKE.rz + 0.1) * Math.sin(a)); }
  for (let i = 1; i <= parts; i++) index.push(n, n + i + 1, n + i);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setIndex(index);
  return geometry;
}

/** The light that falls from the lamps on every corner, as an attribute. Pure: exported for the tests. */
export function lampLight(position, normal, lamps = PARK_LAMPS) {
  const out = new Float32Array(position.length);
  for (let i = 0; i < position.length; i += 3) for (const [x, y, z, r, g, b, power] of lamps) {
    const dx = x - position[i], dy = y - position[i + 1], dz = z - position[i + 2], d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 900) continue;
    const facing = Math.max(0, (dx * normal[i] + dy * normal[i + 1] + dz * normal[i + 2]) / Math.sqrt(d2 + 0.01));
    const s = power * (0.25 + 0.75 * facing) / (1 + d2 * 0.035) * (1 - d2 / 900);
    out[i] += r * s; out[i + 1] += g * s; out[i + 2] += b * s;
  }
  return out;
}

function paintMaterial() {
  // city-shaders.js and city-look.js read the name: a ground of its own, and lit after dark like a window
  const material = new THREE.MeshStandardMaterial({ name: 'NC4 Park Concrete, window light', vertexColors: true, roughness: 0.82, metalness: 0, emissive: 0xffffff, emissiveIntensity: 1.7 });
  material.userData.ncExtendKey = 'park-lamps';
  material.userData.ncExtend = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 lampLight;\nvarying vec3 vLampLight;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLampLight = lampLight;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLampLight;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vLampLight * (diffuseColor.rgb + 0.008);');
  };
  return material;
}

/** The park in one group, or null in a phase that has something else here. */
export function createPark(scene) {
  if (!parkOpen()) return null;
  const kit = createKit(), cloth = createCloth();
  ground(cloth);
  lot(kit, cloth);
  edges(kit);
  court(kit, cloth);
  furniture(kit);
  plants(kit, cloth);
  farBank(kit);
  const group = kit.build('park', paintMaterial(), shineMaterial());
  // the ground and the leaves join the painted mesh
  const painted = group.getObjectByName('park lit').geometry;
  for (const name of ['position', 'normal', 'color']) {
    const own = painted.attributes[name].array, all = new Float32Array(own.length + cloth[name].length);
    all.set(own); all.set(cloth[name], own.length);
    painted.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  painted.setAttribute('lampLight', new THREE.BufferAttribute(lampLight(painted.attributes.position.array, painted.attributes.normal.array), 3));
  const board = createBoard(8.4, 0.95, { color: '#ffe3ad', back: '#24483a' });
  board.set('RIVERSIDE PARK');
  const back = board.mesh.geometry.clone().rotateY(Math.PI).translate(0, 0, -0.22);     // the same words for people on their way out
  const front = board.mesh.geometry, both = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) both.setAttribute(name, new THREE.Float32BufferAttribute([...front.attributes[name].array, ...back.attributes[name].array], size));
  both.setIndex([...front.index.array, ...[...front.index.array].map(i => i + 4)]);
  front.dispose(); back.dispose();
  board.mesh.geometry = both;
  board.mesh.rotation.y = Math.PI / 2;
  board.mesh.position.set(-150.79, 4.85, GATE.z);
  const water = new THREE.Mesh(waterGeometry(), new THREE.MeshStandardMaterial({
    name: 'NC4 Park Water', color: 0x0f3a42, roughness: 0.16, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -40,
  }));
  water.name = 'park water';
  group.add(board.mesh, water);
  group.userData.cityTile = true;                          // city-look.js: static, painted like the city
  group.updateMatrixWorld(true);
  scene.add(group);
  const bounds = new THREE.Box3().setFromObject(group), seen = new THREE.Frustum(), view = new THREE.Matrix4();
  return {
    group,
    // Only from the western half and only when it is in the picture. The haze hides the rest before that.
    update(camera) {
      const { x, z } = camera.position;
      group.visible = x < -24;
      if (!group.visible) return;
      camera.updateMatrixWorld();
      seen.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      group.visible = seen.intersectsBox(bounds);
      board.mesh.visible = Math.hypot(x - GATE.x, z - GATE.z) < 90;
    },
  };
}
