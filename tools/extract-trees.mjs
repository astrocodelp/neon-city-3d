#!/usr/bin/env node
// Cuts the street trees out of the full city model (the tile exporter dropped them, leaving the
// stone planters empty) into one small file that js/street-trees.js draws with instancing:
// each tree shape once, plus where all the trees stand (scene extras).
//
//   node tools/extract-trees.mjs path/to/city.glb [out.glb]
//
// Source: the team's V2.1 city model; the trees are Quaternius "Ultimate Stylized Nature" (CC0).
//   - textures: 512 px WebP, no normal map, colour bled into the see-through leaf pixels
//   - leaf cards are ordered so that the first half of them is an even thinning (Low quality)
//   - BirchTree_3 was exported without a trunk (one triangle of bark), so it borrows BirchTree_1's
//   - quantized and meshopt-compressed, without reordering triangles (that would undo the order)
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { getBounds, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TILE = 60;                       // metres, as in assets/city/city-manifest.json
const TEXTURE = 512;
const TRUNKLESS = { BirchTree_3: 'BirchTree_1' };
const fail = message => { throw new Error(message); };

const [source, out = resolve(ROOT, 'assets/models/Environment/Street_Trees.glb')] = process.argv.slice(2);
if (!source) { console.error('usage: node tools/extract-trees.mjs path/to/city.glb [out.glb]'); process.exit(2); }

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const src = await io.read(source);
const nodes = src.getRoot().listNodes();

// ---- shapes and placements -------------------------------------------------------------------
const apply = (m, v) => [0, 1, 2].map(i => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i]);
const rotate = (m, v) => {
  const r = [0, 1, 2].map(i => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2]);
  const length = Math.hypot(...r) || 1;
  return r.map(x => x / length);
};

const shapes = new Map();   // name -> { bark, leaves } as { position, normal, uv, index, material }
const trees = [];
for (const node of nodes.filter(n => /^Tree_\d+_Part/.test(n.getName())).sort((a, b) => a.getName().localeCompare(b.getName()))) {
  const parent = node.getParentNode() ?? fail(node.getName() + ' has no parent');
  const shape = parent.getName().match(/(MapleTree|BirchTree)_\d+/)?.[0] ?? fail('unknown shape ' + parent.getName());
  const [qx, qy, qz, qw] = parent.getWorldRotation(), scale = parent.getWorldScale();
  if (Math.abs(qx) > 1e-4 || Math.abs(qz) > 1e-4) fail(node.getName() + ' is tilted');
  if (Math.max(...scale) - Math.min(...scale) > 1e-4) fail(node.getName() + ' is stretched');
  const [x, y, z] = parent.getWorldTranslation();
  trees.push({ node, shape, x, y, z, yaw: 2 * Math.atan2(qy, qw), scale: scale[0] });
  if (shapes.has(shape)) continue;
  const local = node.getMatrix(), parts = {};
  for (const primitive of node.getMesh().listPrimitives()) {
    const material = primitive.getMaterial();
    const read = name => {
      const a = primitive.getAttribute(name), item = [];
      return Array.from({ length: a.getCount() }, (_, i) => a.getElement(i, item).slice());
    };
    parts[/leaves/i.test(material.getName()) ? 'leaves' : 'bark'] = {
      position: read('POSITION').map(v => apply(local, v)), normal: read('NORMAL').map(v => rotate(local, v)),
      uv: read('TEXCOORD_0'), index: Array.from(primitive.getIndices().getArray()), material,
    };
  }
  shapes.set(shape, parts);
}
if (!trees.length) fail('no Tree_NN_Part nodes in ' + source);

// ---- check every placement against the model -------------------------------------------------
const planters = [];
for (const node of nodes.filter(n => /^StreetTrees_/.test(n.getName()))) {
  for (const primitive of node.getMesh().listPrimitives()) {
    const position = primitive.getAttribute('POSITION'), item = [], matrix = node.getWorldMatrix();
    if (position.getCount() % 24) fail(node.getName() + ' is not made of boxes');
    for (let start = 0; start < position.getCount(); start += 24) {
      const points = Array.from({ length: 24 }, (_, i) => apply(matrix, position.getElement(start + i, item)));
      const low = [0, 1, 2].map(k => Math.min(...points.map(p => p[k]))), high = [0, 1, 2].map(k => Math.max(...points.map(p => p[k])));
      // The exporter filed each block's planters in the tile that holds the middle of the block.
      const centre = getBounds(node);
      const tile = Math.floor((centre.min[0] + centre.max[0]) / 2 / TILE) + '_' + Math.floor((centre.min[2] + centre.max[2]) / 2 / TILE);
      planters.push({ low, high, tile });
    }
  }
}
for (const tree of trees) {
  const planter = planters.find(p => tree.x > p.low[0] && tree.x < p.high[0] && tree.z > p.low[2] && tree.z < p.high[2] && Math.abs(p.high[1] - tree.y) < 0.02)
    ?? fail(tree.node.getName() + ' stands in no planter');
  if (planter.used) fail('two trees in one planter');
  planter.used = true;
  tree.tile = planter.tile;
  const want = getBounds(tree.node), c = Math.cos(tree.yaw), s = Math.sin(tree.yaw);
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const part of Object.values(shapes.get(tree.shape))) for (const [x, y, z] of part.position) {
    const p = [tree.x + tree.scale * (c * x + s * z), tree.y + tree.scale * y, tree.z + tree.scale * (c * z - s * x)];
    p.forEach((v, k) => { low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v); });
  }
  const off = Math.max(...[0, 1, 2].map(k => Math.max(Math.abs(low[k] - want.min[k]), Math.abs(high[k] - want.max[k]))));
  if (off > 0.02) fail(`${tree.node.getName()}: placement is ${off.toFixed(3)} m off the model's bounds`);
}

// ---- leaf cards: an even half of them first ----------------------------------------------------
function thinnable({ position, normal, uv, index, material }) {
  const root = position.map((_, i) => i);
  const find = i => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) root[find(index[t + k])] = find(index[t]);
  const cards = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const card = find(index[t]);
    if (!cards.has(card)) cards.set(card, []);
    cards.get(card).push(index[t], index[t + 1], index[t + 2]);
  }
  // A fixed shuffle, so that any leading run of cards is spread over the whole crown.
  const order = [...cards.values()].map((tris, i) => ({ tris, key: Math.imul(i + 1, 0x9e3779b1) >>> 0 })).sort((a, b) => a.key - b.key);
  const move = new Map(), flat = [];
  for (const { tris } of order) for (const i of tris) { if (!move.has(i)) move.set(i, move.size); flat.push(move.get(i)); }
  const old = [...move.keys()];
  const half = order.slice(0, Math.ceil(order.length / 2)).reduce((n, card) => n + card.tris.length, 0);
  return { position: old.map(i => position[i]), normal: old.map(i => normal[i]), uv: old.map(i => uv[i]), index: flat, material, half };
}

// ---- textures ----------------------------------------------------------------------------------
async function leafTexture(image) {
  const { data, info } = await sharp(image).resize(TEXTURE, TEXTURE).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  // Give see-through pixels the colour of the nearest leaf, or the smaller mipmaps get dark rims.
  const size = info.width, known = new Uint8Array(size * size);
  for (let i = 0; i < known.length; i++) known[i] = data[i * 4 + 3] > 128 ? 1 : 0;
  for (let pass = 0; pass < 48; pass++) {
    const found = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (known[i]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = ((y + dy + size) % size) * size + (x + dx + size) % size;
        if (known[j]) { r += data[j * 4]; g += data[j * 4 + 1]; b += data[j * 4 + 2]; n++; }
      }
      if (n) found.push([i, r / n, g / n, b / n]);
    }
    if (!found.length) break;
    for (const [i, r, g, b] of found) { data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; known[i] = 1; }
  }
  return sharp(data, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: 80, alphaQuality: 90, effort: 6, exact: true }).toBuffer();
}
const barkTexture = image => sharp(image).resize(TEXTURE, TEXTURE).removeAlpha().webp({ quality: 78, effort: 6 }).toBuffer();

// ---- write -------------------------------------------------------------------------------------
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('StreetTrees');
const materials = new Map();
async function materialFor(material) {
  const name = material.getName().replace(/\.\d+$/, '');
  if (!materials.has(name)) {
    const leaves = /leaves/i.test(name), image = material.getBaseColorTexture().getImage();
    const texture = doc.createTexture(name).setMimeType('image/webp').setImage(await (leaves ? leafTexture : barkTexture)(image));
    const next = doc.createMaterial(name).setBaseColorTexture(texture).setMetallicFactor(0).setRoughnessFactor(leaves ? 0.8 : 0.95);
    if (leaves) next.setAlphaMode('MASK').setAlphaCutoff(0.45).setDoubleSided(true);
    materials.set(name, next);
  }
  return materials.get(name);
}
const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
async function addMesh(name, part) {
  const primitive = doc.createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(part.position.flat())))
    .setAttribute('NORMAL', accessor('VEC3', new Float32Array(part.normal.flat())))
    .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(part.uv.flat())))
    .setIndices(accessor('SCALAR', new Uint16Array(part.index)))
    .setMaterial(await materialFor(part.material));
  const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive));
  if (part.half) node.setExtras({ half: part.half });   // indices that draw an even half of the cards
  scene.addChild(node);
}
const names = [...shapes.keys()].sort();
const list = [];
for (const name of names) {
  const barkFrom = TRUNKLESS[name] ?? name;
  await addMesh(name + '_leaves', thinnable(shapes.get(name).leaves));
  if (barkFrom === name) await addMesh(name + '_bark', shapes.get(name).bark);
  list.push({ name, bark: barkFrom + '_bark', leaves: name + '_leaves' });
}
const round = v => Math.round(v * 1000) / 1000;
scene.setExtras({
  shapes: list,
  // x, y, z, yaw, scale, shape, tile
  trees: trees.map(t => [round(t.x), round(t.y), round(t.z), Math.round(t.yaw * 1e4) / 1e4, round(t.scale), names.indexOf(t.shape), t.tile]),
});
await doc.transform(quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }));
doc.createExtension(EXTMeshoptCompression).setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
doc.getRoot().getAsset().generator = 'neon-city tools/extract-trees.mjs (glTF-Transform)';
const bytes = await io.writeBinary(doc);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, bytes);

const tris = name => [...shapes.get(name).leaves.index, ...shapes.get(TRUNKLESS[name] ?? name).bark.index].length / 3;
for (const name of names) console.log(`${name.padEnd(12)} ${String(trees.filter(t => t.shape === name).length).padStart(2)} trees, ${tris(name)} triangles each`);
console.log(`${trees.length} trees checked against their planters and the model; ${(bytes.length / 1024).toFixed(0)} KB -> ${out}`);
for (const texture of doc.getRoot().listTextures()) console.log(`  ${texture.getName()} ${(texture.getImage().length / 1024).toFixed(0)} KB`);
