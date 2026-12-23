// Bakes one walking loop round each of the 16 ring blocks for js/ped-paths-outer.js. The same plan
// as tools/gen_ped_paths.py (inner blocks), which cannot read the compressed tiles: rasterise what
// stands between 0.55 and 2.2 m, pick the distance from the kerb with a small dynamic programme,
// then check every finished segment again.
//   node tools/gen_outer_loops.mjs > js/ped-paths-outer.js
import { readdirSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { BLOCKS, setPhase } from '../js/city-layout.js';

const DIR = new URL('../assets/city/', import.meta.url).pathname;
const RES = 0.25, ORG = -160, N = 1280;
const HALF = 22, STEP = 0.5, CLEAR = 0.4, PREFER = 1.4;    // metres; PREFER = wished distance from the kerb
const INSETS = Array.from({ length: 33 }, (_, i) => 0.3 + i / 10);

// ---------- what stands on the pavement ----------
const grid = new Uint8Array(N * N);
function raster(a, b, c) {
  if (Math.max(a[1], b[1], c[1]) <= 0.55 || Math.min(a[1], b[1], c[1]) >= 2.2) return;
  const flat = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]), long = Math.max(flat(a, b), flat(b, c), flat(c, a));
  if (long > 60) return;                                   // the sky and the ground, not a wall
  const k = Math.floor(long / (RES / 4)) + 1;
  for (let u = 0; u <= k; u++) for (let v = 0; u + v <= k; v++) {
    const ix = Math.floor((a[0] + (b[0] - a[0]) * u / k + (c[0] - a[0]) * v / k - ORG) / RES);
    const iz = Math.floor((a[2] + (b[2] - a[2]) * u / k + (c[2] - a[2]) * v / k - ORG) / RES);
    if (ix >= 0 && iz >= 0 && ix < N && iz < N) grid[ix * N + iz] = 1;
  }
}
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const file of readdirSync(DIR).filter(f => /^tile_.*\.glb$/.test(f)).sort()) {
  for (const node of (await io.read(DIR + file)).getRoot().listNodes()) {
    if (!node.getMesh()) continue;
    const M = node.getWorldMatrix(), v = [];
    for (const primitive of node.getMesh().listPrimitives()) {
      const pos = primitive.getAttribute('POSITION'), index = primitive.getIndices(), t = [];
      for (let i = 0; i < index.getCount(); i++) {
        pos.getElement(index.getScalar(i), v);
        t.push([0, 1, 2].map(k => M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k]));
        if (t.length === 3) raster(...t.splice(0));
      }
    }
  }
}
const cell = v => Math.floor((v - ORG) / RES);
function blocked([x, z], r = CLEAR) {
  r -= 1e-6;                                               // an edge on the grid line is not inside
  for (let i = cell(x - r); i <= cell(x + r); i++) for (let k = cell(z - r); k <= cell(z + r); k++) if (grid[i * N + k]) return true;
  return false;
}
function free(a, b) {
  const n = Math.max(2, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02));
  for (let s = 0; s <= n; s++) if (blocked([a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n], CLEAR - 0.1)) return false;
  return true;
}

// ---------- the plan ----------
// Sides clockwise from above: north, east, south, west. t runs along the side, d is in from the kerb.
const spot = (b, side, t, d) => [[b.x + t, b.z - HALF + d], [b.x + HALF - d, b.z + t], [b.x - t, b.z + HALF - d], [b.x - HALF + d, b.z - t]][side];
function planSide(b, side) {
  const ts = []; for (let t = -HALF + 3.5; t <= HALF - 3.5 + 1e-6; t += STEP) ts.push(t);
  const cost = ts.map(() => INSETS.map(() => Infinity)), back = ts.map(() => INSETS.map(() => 0));
  ts.forEach((t, i) => INSETS.forEach((d, k) => {
    const here = spot(b, side, t, d);
    if (blocked(here)) return;
    if (!i) { cost[0][k] = Math.abs(d - PREFER); return; }
    for (let j = Math.max(0, k - 5); j <= Math.min(INSETS.length - 1, k + 5); j++) {
      const c = cost[i - 1][j] + 0.3 * Math.abs(j - k);
      if (c < cost[i][k] && free(spot(b, side, ts[i - 1], INSETS[j]), here)) { cost[i][k] = c; back[i][k] = j; }
    }
    cost[i][k] += Math.abs(d - PREFER);
  }));
  let k = cost.at(-1).indexOf(Math.min(...cost.at(-1)));
  if (cost.at(-1)[k] === Infinity) throw Error(`no free pavement at block ${b.id}, side ${side}`);
  const path = [];
  for (let i = ts.length - 1; i >= 0; i--) { path.unshift(spot(b, side, ts[i], INSETS[k])); k = back[i][k]; }
  return path;
}
// Lamps and lights stand on the corners, so go through a free point there when needed.
function corner(b, side, a, c) {
  if (free(a, c)) return [];
  const sx = side < 2 ? 1 : -1, sz = side === 0 || side === 3 ? -1 : 1;
  let best = null, cost = Infinity;
  for (const dx of INSETS) for (const dz of INSETS) {
    const p = [b.x + sx * (HALF - dx), b.z + sz * (HALF - dz)], here = Math.abs(dx - PREFER) + Math.abs(dz - PREFER);
    if (here < cost && free(a, p) && free(p, c)) { best = p; cost = here; }
  }
  if (!best) throw Error(`no free corner at block ${b.id} after side ${side}`);
  return [best];
}
const round = n => Math.round(n * 100) / 100 + 0;
setPhase(1);
const loops = BLOCKS.filter(b => b.kind === 'ring').map((b, n) => {
  const sides = [0, 1, 2, 3].map(side => planSide(b, side));
  const all = sides.flatMap((s, i) => [...s, ...corner(b, i, s.at(-1), sides[(i + 1) % 4][0])]).map(p => p.map(round));
  const pts = all.filter((p, i) => {                       // drop points on a straight line
    const a = all.at(i - 1), c = all[(i + 1) % all.length];
    return Math.abs((p[0] - a[0]) * (c[1] - p[1]) - (p[1] - a[1]) * (c[0] - p[0])) > 1e-6;
  });
  pts.forEach((p, i) => { if (!free(p, pts[(i + 1) % pts.length])) throw Error(`block ${b.id}: segment ${i} hits something`); });
  return { dir: n % 2 ? -1 : 1, block: b.id, pts: pts.flat() };
});
console.log(`// Generated by tools/gen_outer_loops.mjs from the city tiles. Do not edit by hand.
// One closed walk round each block of the ring, in the form of js/ped-paths.js.
export const OUTER_PED_LOOPS = ${JSON.stringify(loops)};`);
