// Opens the outer ring of streets. In the split tiles the far skyline stood 56 m too far south: on
// the north ring road and on the north ends of five streets, and the colliders had it as solid
// boxes. This moves it back, builds the ten far towers that the split had lost, and puts the
// colliders and the footprint bitmap right.
//   node tools/open-ring.mjs
// Run it once. It marks what it wrote and leaves a marked file alone. Needs the devDependencies.
// tools/gen_colliders.py cannot do this: it does not read meshopt tiles.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const DIR = new URL('../assets/city/', import.meta.url);
const SHIFT = -56, SKYLINE = /NC4 Skyline/;
const path = file => new URL(file, DIR);
const readJson = file => JSON.parse(readFileSync(path(file), 'utf8'));

// [x0, x1, y0, y1, z0, z1] from the source model, already in the right place.
const TOWERS = [
  [-155.2, -140.9, 0.0, 60.3, -177.9, -158.1], [-132.8, -116.8, 0.0, 63.5, -175.5, -160.5], [-111.2, -95.6, 0.0, 58.0, -177.7, -158.3],
  [-15.1, 1.9, 0.0, 30.0, -177.8, -158.2], [10.7, 27.7, 0.0, 44.9, -177.9, -158.1], [33.7, 52.5, 0.0, 24.7, -177.5, -158.5],
  [59.2, 74.7, 0.0, 68.8, -176.8, -159.2], [-159.5, -138.8, 0.0, 74.6, -215.1, -198.9], [131.7, 149.2, 0.0, 61.9, -215.3, -198.7],
  [-157.3, -142.8, 0.0, 58.9, -255.2, -236.8],
];
const ROOFS = [
  [-87.8, -73.7, 30.0, 30.1, -176.9, -159.1], [-65.3, -48.4, 72.5, 72.7, -177.3, -158.7], [-15.1, 1.9, 30.0, 30.1, -177.8, -158.2],
  [59.2, 74.7, 68.8, 68.9, -176.8, -159.2], [85.5, 100.5, 34.2, 34.3, -176.3, -159.7], [-131.9, -114.5, 28.5, 28.7, -214.8, -199.2],
  [-38.7, -24.2, 42.0, 42.1, -215.4, -198.6], [107.9, 126.0, 58.5, 58.6, -214.6, -199.4], [-111.3, -95.2, 61.8, 62.0, -255.2, -236.8],
  [-38.2, -18.0, 34.8, 35.0, -255.6, -236.4], [34.7, 52.4, 25.2, 25.4, -253.5, -238.5], [81.0, 100.8, 39.2, 39.4, -255.8, -236.2],
];

// ---------- tiles ----------
const pad4 = (buffer, fill) => Buffer.concat([buffer, Buffer.alloc((4 - buffer.length % 4) % 4, fill)]);
function readGlb(file) {
  const b = readFileSync(path(file)), n = b.readUInt32LE(12);
  return { json: JSON.parse(b.subarray(20, 20 + n)), bin: b.subarray(28 + n) };
}
function writeGlb(file, { json, bin }) {
  const j = pad4(Buffer.from(JSON.stringify(json)), 0x20), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + j.length + bin.length, 8);
  head.writeUInt32LE(j.length, 12); head.write('JSON', 16);
  mid.writeUInt32LE(bin.length, 0); mid.write('BIN\0', 4);
  writeFileSync(path(file), Buffer.concat([head, j, mid, bin]));
}

// Gives a node its own uncompressed mesh of joined boxes, in world metres.
function setBoxes(glb, node, boxes) {
  const { json } = glb, position = [], normal = [], index = [];
  for (const [x0, x1, y0, y1, z0, z1] of boxes) for (const axis of [0, 1, 2]) for (const side of [0, 1]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, lo = [x0, y0, z0], hi = [x1, y1, z1], first = position.length / 3;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const p = []; p[axis] = side ? hi[axis] : lo[axis]; p[u] = a ? hi[u] : lo[u]; p[v] = b ? hi[v] : lo[v];
      const n = [0, 0, 0, 0]; n[axis] = side ? 127 : -127;
      position.push(...p); normal.push(...n);
    }
    index.push(...(side ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map(k => first + k));
  }
  const add = (array, accessor, view) => {
    glb.bin = pad4(glb.bin, 0);
    const bytes = Buffer.from(array.buffer);
    json.bufferViews.push({ buffer: 0, byteOffset: glb.bin.length, byteLength: bytes.length, ...view });
    glb.bin = pad4(Buffer.concat([glb.bin, bytes]), 0);
    json.accessors.push({ bufferView: json.bufferViews.length - 1, ...accessor });
    return json.accessors.length - 1;
  };
  const p32 = new Float32Array(position), on = k => p32.filter((_, i) => i % 3 === k);
  const primitive = json.meshes[node.mesh].primitives[0];
  primitive.attributes = {
    POSITION: add(p32, { type: 'VEC3', componentType: 5126, count: p32.length / 3,
      min: [0, 1, 2].map(k => Math.min(...on(k))), max: [0, 1, 2].map(k => Math.max(...on(k))) }, { target: 34962 }),
    NORMAL: add(new Int8Array(normal), { type: 'VEC3', componentType: 5120, normalized: true, count: normal.length / 4 }, { target: 34962, byteStride: 4 }),
  };
  primitive.indices = add(new Uint16Array(index), { type: 'SCALAR', componentType: 5123, count: index.length }, { target: 34963 });
  json.buffers[0].byteLength = glb.bin.length;
  delete node.scale;
}

// The asphalt of the ring came with four tiles in the middle of each side, so a corner had none.
// The square of the centre tile, which is always there, now reaches under the whole ring.
function growAsphalt(glb) {
  const { json } = glb, node = json.nodes.find(n => n.name === 'NC14_Asphalt_Surface'), half = 146;
  assert.deepEqual(node.scale, [90, 90, 90]);
  node.scale = [half, 90, half];
  const uv = new Float32Array([-73, 74, 73, 74, 73, -72, -73, -72]);        // 2 m a tile, as before
  glb.bin = pad4(glb.bin, 0);
  json.bufferViews.push({ buffer: 0, byteOffset: glb.bin.length, byteLength: uv.byteLength, target: 34962 });
  glb.bin = Buffer.concat([glb.bin, Buffer.from(uv.buffer)]);
  json.accessors.push({ bufferView: json.bufferViews.length - 1, type: 'VEC2', componentType: 5126, count: 4 });
  json.meshes[node.mesh].primitives[0].attributes.TEXCOORD_0 = json.accessors.length - 1;
  json.buffers[0].byteLength = glb.bin.length;
}

const files = readdirSync(DIR).filter(f => /^tile_.*\.glb$/.test(f)).sort();
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const triangles = async wanted => {
  const out = [];
  for (const file of files) {
    for (const node of (await io.read(path(file).pathname)).getRoot().listNodes()) {
      if (!node.getMesh()) continue;
      const M = node.getWorldMatrix(), v = [];
      for (const primitive of node.getMesh().listPrimitives()) {
        const kind = wanted(node.getName(), primitive.getMaterial().getName());
        if (!kind) continue;
        const pos = primitive.getAttribute('POSITION'), idx = primitive.getIndices(), t = [];
        for (let i = 0; i < idx.getCount(); i++) {
          pos.getElement(idx.getScalar(i), v);
          t.push([0, 1, 2].map(k => M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k]));
        }
        for (let i = 0; i < t.length; i += 3) out.push({ kind, t: t.slice(i, i + 3) });
      }
    }
  }
  return out;
};
// The tower shells only: windows and roofs sit on them. The far towers share the material.
const skyline = (node, material) => (material === 'NC4 Skyline' ? 'skyline' : null);

const todo = files.map(file => ({ file, glb: readGlb(file) }))
  .map(t => ({ ...t, extras: t.glb.json.asset.extras ??= {}, nodes: (t.glb.json.nodes || []).filter(n => SKYLINE.test(n.name || '')) }))
  .filter(t => !t.extras.ncSkylineShift && (t.nodes.length || t.file === 'tile_0_0.glb'));
if (!todo.length) { console.log('The ring is open already.'); process.exit(0); }
const before = await triangles((n, m) => skyline(n, m) || (SKYLINE.test(m) ? null : 'city'));
for (const { file, glb, extras, nodes } of todo) {
  for (const node of nodes) node.translation[2] += SHIFT;
  if (file === 'tile_0_0.glb') {
    setBoxes(glb, glb.json.nodes.find(n => n.name === 'Distant Tower'), TOWERS);
    setBoxes(glb, glb.json.nodes.find(n => n.name === 'Distant Neon Roof'), ROOFS);
    growAsphalt(glb);
  }
  extras.ncSkylineShift = SHIFT;
  writeGlb(file, glb);
  console.log(file, nodes.length ? `${nodes.length} skyline meshes moved` : `${TOWERS.length} towers built`);
}

// ---------- colliders ----------
// Boxes the skyline had made, or had grown to the size of two buildings.
const at = (x, z) => c => c.x === x && c.z === z;
const GONE = [
  ...[-80.875, -56.125, -30, 89.625, 112, 138.375].map(x => at(x, -112)),
  at(94.4, -116.5), at(109.9, -115.875), at(114.4, -115.875), at(129.6, -116), at(-54.15, -107.625), at(-38.4, -107.625),
];
const box = (x, z, hx, hz, top) => ({ x, z, hx, hz, top });
const SPLIT = [   // merged box -> the north and the south building, measured at the wall faces
  [at(-66, -111.75), box(-66, -122, 7.75, 7.5, 41.9), box(-66, -102, 7.75, 8, 33.4)],
  [at(-46, -111.875), box(-46, -122, 7.75, 8, 29.1), box(-46, -102, 8, 8.25, 31.2)],
  [at(102, -111.75), box(102, -122, 8, 7.5, 40.8), box(102, -102, 7.5, 8, 36.5)],
  [at(122, -112), box(122, -122, 8, 7.5, 39.1), box(122, -102, 7.75, 7.5, 26.1)],
];
const data = readJson('colliders.json'), old = data.cells;
const northWall = old.filter(c => c.z === -151);
assert.equal(northWall.length, 22, 'the north wall row is not the one this tool knows');
let cells = [], dropped = 0;
for (const c of old) {
  const split = SPLIT.find(([is]) => is(c));
  if (split) cells.push(split[1], split[2]);
  else if (c.z === -151) { if (c === northWall[0]) cells.push(...[-112, -56, 0, 56, 112].map(x => box(x, -151, 21.75, 0.75, 2.68))); }
  else if (GONE.some(is => is(c))) dropped++;
  else cells.push(c);
}
assert.equal(dropped, GONE.length, 'a box to remove is missing');
assert.equal(cells.length, old.length - 22 + 5 - GONE.length + SPLIT.length, 'a merged box is missing');

// One box per tower: triangles that share a corner belong together.
const after = await triangles(skyline), parent = new Map();
const root = k => { while (parent.get(k) !== k) k = parent.get(k); return k; };
const corner = p => p.map(n => Math.round(n * 20)).join();
for (const { t } of after) {
  const keys = t.map(corner);
  for (const k of keys) if (!parent.has(k)) parent.set(k, k);
  for (const k of keys) parent.set(root(k), root(keys[0]));
}
const islands = new Map();
for (const { t } of after) for (const p of t) {
  const k = root(corner(p)), b = islands.get(k) ?? { lo: [...p], hi: [...p] };
  p.forEach((n, i) => { b.lo[i] = Math.min(b.lo[i], n); b.hi[i] = Math.max(b.hi[i], n); });
  islands.set(k, b);
}
const down = n => Math.floor(n * 4 + 1e-3) / 4, up = n => Math.ceil(n * 4 - 1e-3) / 4;
const towers = [...islands.values()].filter(({ lo }) => lo[1] < 2.2).map(({ lo, hi }) => {
  const [x0, x1, z0, z1] = [down(lo[0]), up(hi[0]), down(lo[2]), up(hi[2])];
  return box((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, Math.round(hi[1] * 100) / 100);
}).sort((a, b) => a.z - b.z || a.x - b.x);
cells.push(...towers);
const out = { ...data, skylineShift: SHIFT, cells };
const body = readFileSync(path('colliders.json'), 'utf8');
writeFileSync(path('colliders.json'), JSON.stringify(out) + (body.endsWith('\n') ? '\n' : ''));
console.log(`colliders: ${old.length} -> ${cells.length} (${dropped} removed, 22 wall pieces to 5, ${SPLIT.length} split, ${towers.length} towers)`);

// ---------- footprint bitmap ----------
const truth = readJson('footprints-truth.json'), { n, org, res } = truth, bits = Buffer.from(truth.bits, 'base64');
const bit = (ix, iz) => [(iz * n + ix) >> 3, 0x80 >> ((iz * n + ix) & 7)];
// Cells crossed by a triangle at body height, as in tools/city_geom.py.
function raster(list) {
  const hit = new Set();
  for (const { t: [a, b, c] } of list) {
    if (Math.max(a[1], b[1], c[1]) <= 0.55 || Math.min(a[1], b[1], c[1]) >= 2.2) continue;
    const flat = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]), long = Math.max(flat(a, b), flat(b, c), flat(c, a));
    if (long > 60) continue;
    const k = Math.floor(long / (res / 4)) + 1;
    for (let u = 0; u <= k; u++) for (let v = 0; u + v <= k; v++) {
      const ix = Math.floor((a[0] + (b[0] - a[0]) * u / k + (c[0] - a[0]) * v / k - org) / res);
      const iz = Math.floor((a[2] + (b[2] - a[2]) * u / k + (c[2] - a[2]) * v / k - org) / res);
      if (ix >= 0 && iz >= 0 && ix < n && iz < n) hit.add(iz * n + ix);
    }
  }
  return hit;
}
const walls = raster(before.filter(t => t.kind === 'city'));
const nearBuilding = i => {
  const x = org + (i % n + 0.5) * res, z = org + (Math.floor(i / n) + 0.5) * res;
  return cells.some(c => Math.abs(x - c.x) < c.hx + res && Math.abs(z - c.z) < c.hz + res);
};
let cleared = 0, set = 0;
for (const i of raster(before.filter(t => t.kind === 'skyline'))) {
  const [byte, mask] = bit(i % n, Math.floor(i / n));
  if (!(bits[byte] & mask) || (walls.has(i) && nearBuilding(i))) continue;
  bits[byte] &= ~mask; cleared++;
}
for (const i of raster(after)) {
  const [byte, mask] = bit(i % n, Math.floor(i / n));
  if (!(bits[byte] & mask)) { bits[byte] |= mask; set++; }
}
truth.cells += set - cleared; truth.skylineShift = SHIFT; truth.bits = bits.toString('base64');
const text = readFileSync(path('footprints-truth.json'), 'utf8');
writeFileSync(path('footprints-truth.json'), JSON.stringify(truth) + (text.endsWith('\n') ? '\n' : ''));
console.log(`footprints: ${cleared} cells cleared, ${set} set`);
