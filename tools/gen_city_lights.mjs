// Reads the city tiles and writes assets/city/city-lights.json: where the neon, lamps and shop
// windows are (js/city-look.js turns them into light pools, wet-road reflections and halos), and
// flat, clear wall spots for the vertical neon signs and the video billboards.
//   node tools/gen_city_lights.mjs [--dry]
// Run it again after the tiles in assets/city change. Needs the devDependencies.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { replacedSign } from '../js/building-names.js';
import { signalLayout, LINES, ROAD_HALF } from '../js/traffic-sim.js';
import { edgeLights } from '../js/ring-edge-plan.js';
import { APARTMENTS } from '../js/apartments.js';
import { SHOPS } from '../js/commerce.js';

const DIR = new URL('../assets/city/', import.meta.url);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const BAKED_SIGNAL = /^Traffic[ _]Signal[ _]Lamp(\.?_?\d+)?$|_Signal_-?\d+_-?\d+_Lenses(\.?_?\d+)?$/;
const WINDOW = /window/i, STOREFRONT = /storefront/i, SKYLINE = /skyline|boundary/i;

const tris = [];                 // every solid triangle, for the wall probes: [ax,ay,az,bx,...]
const cells = new Map();         // emissive triangles gathered into 5 m cells per colour
for (const file of readdirSync(DIR).filter(f => /^tile_.*\.glb$/.test(f)).sort()) {
  const doc = await io.read(new URL(file, DIR).pathname);
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || BAKED_SIGNAL.test(node.getName()) || replacedSign(node.getName().replaceAll(' ', '_'))) continue;
    const M = node.getWorldMatrix(), v = [];
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial(), name = mat.getName();
      if (SKYLINE.test(name)) continue;
      const pos = prim.getAttribute('POSITION'), index = prim.getIndices();
      const point = i => {
        pos.getElement(i, v);
        return [0, 1, 2].map(k => M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k]);
      };
      const emissive = mat.getEmissiveFactor();
      const strength = mat.getExtension('KHR_materials_emissive_strength')?.getEmissiveStrength() ?? 1;
      const glows = Math.max(...emissive) > 0.05;
      for (let i = 0; i < index.getCount(); i += 3) {
        const a = point(index.getScalar(i)), b = point(index.getScalar(i + 1)), c = point(index.getScalar(i + 2));
        tris.push([...a, ...b, ...c]);
        if (!glows) continue;
        const ab = b.map((n, k) => n - a[k]), ac = c.map((n, k) => n - a[k]);
        const cross = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
        const area = Math.hypot(...cross) / 2;
        const mid = a.map((n, k) => (n + b[k] + c[k]) / 3);
        const lamp = /^Lamp Head/.test(node.getName());
        if (WINDOW.test(name) && mid[1] > 6) continue;    // upper windows do not reach the street
        const kind = lamp && mid[1] < 8 ? 'lamp' : STOREFRONT.test(name) || WINDOW.test(name) ? 'shop' : 'neon';
        const key = [kind, emissive.map(n => Math.round(n * 4)).join(), ...mid.map(n => Math.floor(n / 5))].join('|');
        const cell = cells.get(key) ?? { kind, color: emissive, power: 0, at: [0, 0, 0] };
        const power = area * Math.min(4, strength);
        cell.power += power;
        mid.forEach((n, k) => { cell.at[k] += n * power; });
        cells.set(key, cell);
      }
    }
  }
}
const r1 = n => Math.round(n * 10) / 10, r2 = n => Math.round(n * 100) / 100;
const KINDS = ['neon', 'lamp', 'shop'];
const lights = [...cells.values()].filter(c => c.power > (c.kind === 'lamp' ? 0.2 : c.kind === 'shop' ? 2 : 4))
  .map(c => [...c.at.map(n => r1(n / c.power)), ...c.color.map(r2), r1(Math.min(24, c.power)), KINDS.indexOf(c.kind)])
  .filter(l => l[1] < 18);
lights.push(...edgeLights());                             // the lamps and neon that js/ring-edge.js adds

// ---- wall probes -------------------------------------------------------------------------
// Uniform 4 m grid over (x, z), so a short ray only meets nearby triangles.
const G = 4, grid = new Map();
tris.forEach((t, i) => {
  const x0 = Math.min(t[0], t[3], t[6]), x1 = Math.max(t[0], t[3], t[6]), z0 = Math.min(t[2], t[5], t[8]), z1 = Math.max(t[2], t[5], t[8]);
  if (x1 - x0 > 60 && z1 - z0 > 60) return;               // ground slabs
  for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++)
    for (let gz = Math.floor(z0 / G); gz <= Math.floor(z1 / G); gz++) {
      const k = gx + ',' + gz;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    }
});
// Distance along an axis-parallel horizontal ray, or Infinity.
function cast(ox, oy, oz, dx, dz, max) {
  const seen = new Set();
  let best = Infinity;
  for (let s = 0; s <= max + G; s += G / 2) for (const i of grid.get(Math.floor((ox + dx * s) / G) + ',' + Math.floor((oz + dz * s) / G)) || []) {
    if (seen.has(i)) continue;
    seen.add(i);
    const t = tris[i];
    const e1x = t[3] - t[0], e1y = t[4] - t[1], e1z = t[5] - t[2], e2x = t[6] - t[0], e2y = t[7] - t[1], e2z = t[8] - t[2];
    const px = -dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-9) continue;
    const tx = ox - t[0], ty = oy - t[1], tz = oz - t[2];
    const u = (tx * px + ty * py + tz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const w = (dx * qx + dz * qz) / det;
    if (w < 0 || u + w > 1) continue;
    const d = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (d > 0.01 && d < best) best = d;
  }
  return best <= max ? best : Infinity;
}
const doors = [[0, 22], [10, 22], [10, 35], [-22.6, 10], [-22.6, -10], [-36, 10], [-22.6, 15], [5.5, -92],
  ...Object.values(APARTMENTS).map(a => [a.x, a.z]), ...Object.values(SHOPS).map(s => [s.x, s.z])];
const signals = signalLayout().map(s => [s.x, s.z]);
const near = n => Math.abs(n) < 78;
// The signs along the ring were up before its signals; there a sign only has to miss the pole.
const inner = signals.filter(([x, z]) => near(x) && near(z)), poles = signals.filter(s => !inner.includes(s));
const clearOf = (list, x, z, r) => list.every(([a, b]) => Math.hypot(a - x, b - z) > r);

// Every street has two sides; walk each one and look at the walls square on.
const signs = [], screens = [];
for (const line of LINES) for (const alongX of [true, false]) for (const side of [-1, 1]) {
  const dx = alongX ? 0 : side, dz = alongX ? side : 0;
  const at = (s, out, y) => (alongX ? [s, y, line + side * out] : [line + side * out, y, s]);
  let lastSign = -Infinity, lastScreen = -Infinity;
  for (let s = -128; s <= 128; s += 1) {
    if (LINES.some(l => Math.abs(l - s) < ROAD_HALF + 5)) continue;          // junctions stay open
    const probe = (o, y) => { const p = at(s + o, ROAD_HALF, y); return cast(p[0], p[1], p[2], dx, dz, 9); };
    // Billboard: 8 x 4.5 m of wall, its centre 10 m up, with nothing standing in front.
    if (s - lastScreen > 30) for (const y of [10.5, 13]) {
      const depths = [];
      for (const o of [-4.2, -2.8, -1.4, 0, 1.4, 2.8, 4.2]) for (const h of [-2.5, -1.2, 0, 1.2, 2.5]) depths.push(probe(o, y + h));
      const near = Math.min(...depths), far = Math.max(...depths);
      const p = at(s, ROAD_HALF + near - 0.18, y);
      if (far < 9 && far - near < 0.7 && near > 2 && clearOf(inner, p[0], p[2], 9)) {
        screens.push({ x: r2(p[0]), y, z: r2(p[2]), yaw: r2(Math.atan2(-dx, -dz)), flat: r2(far - near) });
        lastScreen = s;
        break;
      }
    }
    // Blade sign: a wall that is there from 6 to 12 m, and free air for the blade itself.
    if (s - lastSign > 13) {
      const depths = [6, 7.5, 9, 10.5, 12].flatMap(y => [probe(-0.3, y), probe(0.3, y)]);
      const near = Math.min(...depths), far = Math.max(...depths);
      const p = at(s, ROAD_HALF + near, 9);
      const free = [6.2, 8, 10, 12].every(y => [0.4, 1.3].every(out => {
        const q = at(s - 1.5, ROAD_HALF + near - out, y);
        return cast(q[0], q[1], q[2], alongX ? 1 : 0, alongX ? 0 : 1, 3) === Infinity;
      }));
      if (far < 9 && far - near < 0.6 && near > 1.8 && free && clearOf(inner, p[0], p[2], 6) && clearOf(poles, p[0], p[2], 3) && clearOf(doors, p[0], p[2], 2.2)) {
        // How much taller could it be?
        let top = 12;
        while (top < 19 && Math.abs(probe(0, top + 1.5) - near) < 0.6) top += 1.5;
        signs.push([r2(p[0]), r2(p[2]), dx, dz, top]);
        lastSign = s;
      }
    }
  }
}
const out = { version: 1, generator: 'tools/gen_city_lights.mjs', lights, signs, walls: screens };
console.log(`${lights.length} lights (${KINDS.map((k, i) => lights.filter(l => l[7] === i).length + ' ' + k).join(', ')}), ${signs.length} sign spots, ${screens.length} billboard walls`);
if (!process.argv.includes('--dry')) {
  const line = list => '[\n' + list.map(x => JSON.stringify(x)).join(',\n') + '\n]';
  writeFileSync(new URL('city-lights.json', DIR), `{"version":1,"generator":"${out.generator}",\n"lights":${line(lights)},\n"signs":${line(signs)},\n"walls":${line(screens)}}\n`);
  console.log('wrote assets/city/city-lights.json', readFileSync(new URL('city-lights.json', DIR)).length, 'bytes');
} 
