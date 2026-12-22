#!/usr/bin/env node
// Asset pipeline: shrink the city tiles and the character, vehicle and interior GLBs, and cut
// draw calls by merging meshes that share a material. Run it once; the optimised files replace
// the originals in the repo and the originals stay in git history.
//
//   node tools/optimize-assets.mjs                      optimise every unmarked GLB in place
//   node tools/optimize-assets.mjs --from-git 7ec3c8b   read the originals from that commit
//                                                       (idempotent: same input, same output)
//   node tools/optimize-assets.mjs --only city|characters|vehicles|interiors|environment
//   node tools/optimize-assets.mjs --dry                report sizes, write nothing
//
// A file that carries asset.extras.ncOptimized is already done and is skipped, so a second run
// changes nothing. Re-running from the originals (--from-git) reproduces the same bytes.
//
// City tiles (assets/city/tile_*.glb):
//   - drop the baked traffic-signal meshes (the game hides them by name and draws live signals)
//   - merge materials that look the same AND behave the same in js/world.js (name rules)
//   - flatten + join: one primitive per material per tile (this is what cuts draw calls)
//   - weld, drop UVs/tangents no texture uses, quantize (positions 16 bit, about 1 mm)
//   - meshopt compression (EXT_meshopt_compression, decoded by js/meshopt_decoder.module.js)
//   - textures: WebP, resized when oversized, shared by content hash as assets/city/tex/<hash>.webp
//     (the GLB keeps an external URI, so tiles share one cached file instead of embedding copies)
// Characters: person materials are baked into vertex colours and merged into a body and a hair
//   primitive (the people use one roughness and no textures); animations are resampled.
// Vehicles: flatten + join by material. Interiors and environment: dedup, weld, quantize, meshopt.
//
// Node names, material names and extras the game reads are kept: world.js sorts materials into
// double-sided / glass / neon / asphalt classes by NAME, material-fix.js does the same for
// characters, street-effects.js reads the bone PalmL. Merging never joins materials of different
// classes, and blended (transparent) meshes are left unjoined so depth sorting does not change.
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup, prune, flatten, join, weld, resample, meshopt,
} from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join as pjoin, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isBakedSignal, isDoubleSided } from '../js/world.js';
import { characterSide } from '../js/material-fix.js';

export const PIPELINE_VERSION = 1;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MAX_TEXTURE = 1024;
const FLAGS = { noBake: false, colorBits: 16 };
const KEEP_CLIPS = /^(idle|walk|run)$/i;
const log = (...a) => console.log(...a);

// ---------------------------------------------------------------------------------------------
// helpers

const quiet = { debug() {}, info() {}, warn() {}, error: console.error };

function hash(buf) { return crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12); }

function mark(doc, kind) {
  const asset = doc.getRoot().getAsset();
  asset.extras = { ...(asset.extras || {}), ncOptimized: { version: PIPELINE_VERSION, kind } };
  asset.generator = 'neon-city tools/optimize-assets.mjs (glTF-Transform)';
}

const round = (v, n = 4) => Math.round(v * 10 ** n) / 10 ** n;

// What js/world.js does with a material depends only on its name: merging two materials is safe
// when they have the same look AND the same name-derived class.
const worldClass = name => [isDoubleSided(name), /asphalt|concrete/i.test(name), /glass/i.test(name),
  /neon|warm window|cool window/i.test(name)].map(Number).join('');
const characterClass = name => String(characterSide(name));

function materialSignature(m, classOf) {
  const tex = [m.getBaseColorTexture(), m.getNormalTexture(), m.getMetallicRoughnessTexture(), m.getEmissiveTexture(), m.getOcclusionTexture()]
    .map(t => t ? t.getURI() + ':' + hash(t.getImage()) : '-');
  // extensions we understand are part of the look; any other extension makes the material unique
  const ext = m.listExtensions().map(e => e.extensionName + ':' + (
    e.extensionName === 'KHR_materials_emissive_strength' ? e.getEmissiveStrength()
      : e.extensionName === 'KHR_materials_specular' ? JSON.stringify([e.getSpecularFactor(), e.getSpecularColorFactor()])
        : Math.random())).sort();
  return JSON.stringify([
    m.getBaseColorFactor().map(v => round(v)), m.getMetallicFactor(), round(m.getRoughnessFactor()), m.getEmissiveFactor().map(v => round(v)),
    m.getAlphaMode(), m.getAlphaCutoff(), m.getDoubleSided(), round(m.getNormalScale()), tex, ext, classOf(m.getName()),
  ]);
}

// three.js draws opaque meshes in material-creation order, and the city relies on it where two
// materials sit on the very same plane (a window frame on a tower wall, a glass pane on concrete):
// the later material wins the depth tie. Merging materials moves them in that order, so a material
// that lies within COPLANAR_GAP of a surface of another material is left alone (never merged).
const COPLANAR_GAP = 0.0075; // metres; depth-buffer resolution at 50 m is about 1.5 mm

function orderSensitiveMaterials(doc) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const inside = (p, t) => {
    const v0 = sub(t[2], t[0]), v1 = sub(t[1], t[0]), v2 = sub(p, t[0]);
    const d00 = dot(v0, v0), d01 = dot(v0, v1), d11 = dot(v1, v1), d20 = dot(v2, v0), d21 = dot(v2, v1);
    const den = d00 * d11 - d01 * d01;
    if (!den) return false;
    const u = (d11 * d20 - d01 * d21) / den, v = (d00 * d21 - d01 * d20) / den;
    return u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6;
  };
  const tris = [], cell = 2, grid = new Map();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const M = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'), idx = prim.getIndices()?.getArray(), m = prim.getMaterial();
      if (!pos || !idx || !m) continue;
      const P = i => { const v = pos.getElement(i, []); return [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]]; };
      for (let t = 0; t < idx.length; t += 3) {
        const a = P(idx[t]), b = P(idx[t + 1]), c = P(idx[t + 2]);
        const cr = cross(sub(b, a), sub(c, a)), len = Math.hypot(...cr);
        if (len < 1e-9) continue;
        const n = cr.map(v => v / len), cen = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
        const tri = { n, cen, t: [a, b, c], m, d: dot(n, cen) };
        tris.push(tri);
        const k = cen.map(v => Math.floor(v / cell)).join(',');
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(tri);
      }
    }
  }
  const sensitive = new Set();
  for (const a of tris) {
    const [cx, cy, cz] = a.cen.map(v => Math.floor(v / cell));
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) {
      for (const b of grid.get(x + ',' + y + ',' + z) || []) {
        if (b.m === a.m || sensitive.has(a.m) && sensitive.has(b.m)) continue;
        if (Math.abs(dot(a.n, b.n)) < 0.9995 || Math.abs(a.d - dot(a.n, b.cen)) > COPLANAR_GAP) continue;
        if (inside(a.cen, b.t) || inside(b.cen, a.t)) { sensitive.add(a.m); sensitive.add(b.m); }
      }
    }
  }
  return sensitive;
}

// Replace every material by the first material with the same signature. Returns how many went.
function mergeEquivalentMaterials(doc, classOf, skip = new Set()) {
  const first = new Map();
  let merged = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const m = prim.getMaterial();
      if (!m || skip.has(m)) continue;
      const sig = materialSignature(m, classOf);
      if (!first.has(sig)) first.set(sig, m);
      else if (first.get(sig) !== m) { prim.setMaterial(first.get(sig)); merged++; }
    }
  }
  return merged;
}

// Materials that differ only in base colour become ONE material with the colour written into
// COLOR_0 (three.js multiplies base colour by vertex colour, so the pixels are the same). This is
// the second big draw-call cut: a tile has ~25 plain painted materials that only differ in colour.
// Left alone: textured materials, glowing materials (emissive is a per-material uniform), blended
// ones, and neon/window names whose emissive js/world.js derives from the material colour.
// Where world.js overrides roughness/metalness by name (asphalt, concrete, glass) the original
// values do not matter and are ignored for grouping.
function bakeColorsIntoVertices(doc, skip = new Set()) {
  const buffer = doc.getRoot().listBuffers()[0];
  const groups = new Map();
  const eligible = m => !m.getBaseColorTexture() && !m.getNormalTexture() && !m.getMetallicRoughnessTexture() && !m.getEmissiveTexture()
    && !m.getOcclusionTexture() && m.getAlphaMode() === 'OPAQUE' && m.getBaseColorFactor()[3] === 1
    && m.listExtensions().length === 0 && m.getEmissiveFactor().every(v => v === 0)
    && !/neon|warm window|cool window/i.test(m.getName());
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    const m = prim.getMaterial();
    if (!m || skip.has(m) || !eligible(m) || prim.getAttribute('COLOR_0')) continue;
    const name = m.getName();
    const overridden = /asphalt|concrete|glass/i.test(name);
    const key = JSON.stringify([overridden ? null : [m.getMetallicFactor(), round(m.getRoughnessFactor())], worldClass(name), m.getDoubleSided()]);
    if (!groups.has(key)) groups.set(key, { materials: new Set(), prims: [] });
    const g = groups.get(key); g.materials.add(m); g.prims.push(prim);
  }
  let baked = 0;
  for (const { materials, prims } of groups.values()) {
    if (materials.size < 2) continue;
    const base = [...materials][0];
    const canon = base.clone().setBaseColorFactor([1, 1, 1, 1]).setName(base.getName());
    for (const prim of prims) {
      const [r, g, b] = prim.getMaterial().getBaseColorFactor();
      const n = prim.getAttribute('POSITION').getCount();
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b; }
      prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(col).setBuffer(buffer));
      prim.setMaterial(canon);
      baked++;
    }
  }
  return baked;
}

// UVs and tangents are dead weight on a primitive whose material samples no texture.
function dropUnusedAttributes(doc) {
  let dropped = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const m = prim.getMaterial();
      const textured = m && (m.getBaseColorTexture() || m.getNormalTexture() || m.getMetallicRoughnessTexture() || m.getEmissiveTexture() || m.getOcclusionTexture());
      for (const s of prim.listSemantics()) {
        const dead = (!textured && (s.startsWith('TEXCOORD_') || s === 'TANGENT')) || (s === 'TANGENT' && !m?.getNormalTexture());
        if (dead) { prim.setAttribute(s, null); dropped++; }
      }
    }
  }
  return dropped;
}

// Textures -> WebP (when smaller), resized to MAX_TEXTURE, named by content hash so identical
// images across tiles collapse to one file.
async function processTextures(doc, { external }) {
  const textures = doc.getRoot().listTextures();
  for (const t of textures) {
    const src = Buffer.from(t.getImage());
    const type = t.getMimeType();
    let out = src, mime = type;
    const meta = await sharp(src).metadata();
    const needsResize = Math.max(meta.width, meta.height) > MAX_TEXTURE;
    if (type !== 'image/webp' || needsResize) {
      let pipe = sharp(src);
      if (needsResize) pipe = pipe.resize({ width: MAX_TEXTURE, height: MAX_TEXTURE, fit: 'inside' });
      const webp = await pipe.webp({ quality: 88, alphaQuality: 100, effort: 6 }).toBuffer();
      if (webp.length < src.length || needsResize) { out = webp; mime = 'image/webp'; }
    }
    t.setImage(new Uint8Array(out)).setMimeType(mime);
    if (external) t.setURI(`tex/${hash(out)}.${mime === 'image/webp' ? 'webp' : mime === 'image/png' ? 'png' : 'jpg'}`);
  }
  await doc.transform(dedup({ propertyTypes: [PropertyType.TEXTURE] }));
}

// Pack as a GLB whose images stay external files (tex/<hash>.webp next to the tile).
async function writeExternalTextureGlb(io, doc) {
  const { json, resources } = await io.writeJSON(doc);
  return { json, resources };
}

function glbWithExternalImages(json, resources) {
  const bin = Object.entries(resources).filter(([uri]) => json.buffers.some(b => b.uri === uri));
  if (bin.length > 1) throw new Error('expected one buffer, got ' + bin.length);
  const data = bin.length ? Buffer.from(bin[0][1]) : Buffer.alloc(0);
  const j = { ...json };
  if (bin.length) j.buffers = json.buffers.map(b => { const { uri, ...rest } = b; return { ...rest, byteLength: data.length }; });
  const jsonBuf = Buffer.from(JSON.stringify(j));
  const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const jc = pad(jsonBuf, 0x20), bc = pad(data, 0);
  if (!data.length) return Buffer.concat([glbHeader(12 + 8 + jc.length), chunkHeader(jc.length, 'JSON'), jc]);
  return Buffer.concat([glbHeader(12 + 8 + jc.length + 8 + bc.length), chunkHeader(jc.length, 'JSON'), jc, chunkHeader(bc.length, 'BIN\0'), bc]);
}
function glbHeader(total) { const b = Buffer.alloc(12); b.write('glTF', 0); b.writeUInt32LE(2, 4); b.writeUInt32LE(total, 8); return b; }
function chunkHeader(len, type) { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.write(type, 4, 'latin1'); return b; }

function countDraws(doc) {
  let prims = 0, verts = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) { prims++; verts += p.getAttribute('POSITION').getCount(); }
  return { meshes: doc.getRoot().listMeshes().length, prims, verts, materials: doc.getRoot().listMaterials().length };
}

// ---------------------------------------------------------------------------------------------
// profiles

async function optimizeCityTile(doc, report) {
  // 1. baked signals: invisible in the game (world.js hides them by name)
  let removed = 0;
  for (const node of doc.getRoot().listNodes()) {
    if (isBakedSignal(node.getName()) || isBakedSignal(node.getMesh()?.getName())) { node.dispose(); removed++; }
  }
  report.removedSignals = removed;
  await doc.transform(prune());
  await doc.transform(dedup());
  await doc.transform(flatten()); // world-space triangles for the coplanar scan; join needs it anyway
  const sensitive = orderSensitiveMaterials(doc);
  report.orderSensitiveMaterials = sensitive.size;
  report.mergedMaterials = mergeEquivalentMaterials(doc, worldClass, sensitive);
  report.bakedColors = FLAGS.noBake ? 0 : bakeColorsIntoVertices(doc, sensitive);
  await doc.transform(dedup(), prune());
  // 2. merge by material (blended prims keep their own nodes so transparent sorting is unchanged)
  const blendNodes = new Set();
  for (const node of doc.getRoot().listNodes()) {
    if (node.getMesh()?.listPrimitives().some(p => p.getMaterial()?.getAlphaMode() === 'BLEND')) blendNodes.add(node);
  }
  await doc.transform(join({ keepNamed: false, filter: node => !blendNodes.has(node) }));
  // 3. weld exact duplicates, strip dead attributes, then quantize + meshopt
  report.droppedAttributes = dropUnusedAttributes(doc);
  await doc.transform(weld(), prune());
  await processTextures(doc, { external: true });
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeTexcoord: 16, quantizeColor: FLAGS.colorBits }));
}

async function optimizeCharacter(doc, report) {
  // Bake each person material into vertex colours and merge: one body primitive (front faces)
  // and one hair/brow primitive (double-sided), as material-fix.js characterSide() expects.
  // The merged materials keep the original's invisible-by-export quirk (MASK, alpha 0, no
  // texture) because js/material-fix.js fixInvisibleMaterial() and tests/street-life.test.mjs
  // rely on it; the game turns it solid at load time.
  const root = doc.getRoot();
  // The game plays Idle, Walk and Run only (js/agents.js, js/street-life.js, js/game.js); the other
  // four clips of every export (Jump, RunningJump, Sit, Standing) are most of the file and unused.
  for (const clip of root.listAnimations()) {
    if (KEEP_CLIPS.test(clip.getName())) continue;
    for (const ch of clip.listChannels()) ch.dispose();
    for (const sampler of clip.listSamplers()) sampler.dispose();
    clip.dispose();
  }
  const skinned = root.listNodes().filter(n => n.getSkin() && n.getMesh());
  report.srcPrims = 0;
  const materialsByClass = new Map();
  for (const node of skinned) {
    const mesh = node.getMesh();
    const groups = { 0: [], 2: [] };
    for (const prim of mesh.listPrimitives()) {
      report.srcPrims++;
      const m = prim.getMaterial();
      const cls = characterSide(m?.getName());
      const count = prim.getAttribute('POSITION').getCount();
      const [r, g, b] = m ? m.getBaseColorFactor() : [1, 1, 1];
      const col = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) { col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b; }
      prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(col).setBuffer(root.listBuffers()[0]));
      groups[cls].push(prim);
    }
    for (const [cls, prims] of Object.entries(groups)) {
      if (!prims.length) continue;
      if (!materialsByClass.has(cls)) {
        const mat = doc.createMaterial(cls === '2' ? 'HairCards' : 'Body')
          .setBaseColorFactor([1, 1, 1, 0]).setAlphaMode('MASK').setMetallicFactor(0)
          .setRoughnessFactor(prims[0].getMaterial()?.getRoughnessFactor() ?? 0.69).setDoubleSided(cls === '2');
        materialsByClass.set(cls, mat);
      }
      for (const p of prims) p.setMaterial(materialsByClass.get(cls));
    }
  }
  // dedup() cannot join primitives, so merge each mesh's same-material primitives by hand.
  mergeSkinnedPrimitives(doc);
  await doc.transform(prune(), dedup());
  report.mergedMaterials = report.srcPrims;
  report.staticChannels = bakeStaticChannels(doc);
  await doc.transform(
    resample({ tolerance: 1e-4 }),
    prune({ keepLeaves: true }),
  );
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeColor: 16, quantizeWeight: 8 }));
}

// A joint whose track never moves (scale 1, a fixed offset, ...) in every clip does not need a
// channel: write the constant onto the node and drop the channels. Roughly half of a rig's tracks.
function bakeStaticChannels(doc, eps = 1e-5) {
  const groups = new Map(); // node|path -> channels
  for (const clip of doc.getRoot().listAnimations()) {
    for (const ch of clip.listChannels()) {
      const key = ch.getTargetNode().getName() + '|' + ch.getTargetPath();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(ch);
    }
  }
  let removed = 0;
  for (const channels of groups.values()) {
    const first = channels[0].getSampler().getOutput().getElement(0, []);
    const constant = channels.every(ch => {
      const out = ch.getSampler().getOutput(), el = [];
      for (let i = 0; i < out.getCount(); i++) { out.getElement(i, el); if (el.some((v, k) => Math.abs(v - first[k]) > eps)) return false; }
      return true;
    });
    if (!constant) continue;
    const node = channels[0].getTargetNode(), path = channels[0].getTargetPath();
    if (path === 'translation') node.setTranslation(first);
    else if (path === 'rotation') node.setRotation(first);
    else if (path === 'scale') node.setScale(first);
    else continue;
    for (const ch of channels) { ch.dispose(); removed++; }
  }
  for (const clip of doc.getRoot().listAnimations()) {
    const used = new Set(clip.listChannels().map(ch => ch.getSampler()));
    for (const sampler of clip.listSamplers()) if (!used.has(sampler)) { clip.removeSampler(sampler); sampler.dispose(); }
  }
  return removed;
}

// Concatenate primitives of one mesh that share a material (same attribute set, indexed).
function mergeSkinnedPrimitives(doc) {
  for (const mesh of doc.getRoot().listMeshes()) {
    const byMaterial = new Map();
    for (const prim of mesh.listPrimitives()) {
      const key = (prim.getMaterial()?.getName() || '') + '|' + prim.listSemantics().sort().join(',') + '|' + prim.getMode();
      if (!byMaterial.has(key)) byMaterial.set(key, []);
      byMaterial.get(key).push(prim);
    }
    for (const prims of byMaterial.values()) {
      if (prims.length < 2) continue;
      const dst = prims[0], semantics = dst.listSemantics();
      let vertexCount = 0, indexCount = 0;
      // Counts and index arrays are read up front: the loop below replaces dst's attributes with the
      // merged ones, and a later read of dst's POSITION count would then offset every other primitive.
      const counts = prims.map(p => p.getAttribute('POSITION').getCount());
      const indexArrays = prims.map(p => p.getIndices().getArray());
      for (const p of prims) { vertexCount += p.getAttribute('POSITION').getCount(); indexCount += p.getIndices().getCount(); }
      const buffer = doc.getRoot().listBuffers()[0];
      for (const s of semantics) {
        const a = dst.getAttribute(s);
        const out = new (a.getArray().constructor)(vertexCount * a.getElementSize());
        let o = 0;
        for (const p of prims) { const arr = p.getAttribute(s).getArray(); out.set(arr, o); o += arr.length; }
        dst.setAttribute(s, doc.createAccessor().setType(a.getType()).setArray(out).setNormalized(a.getNormalized()).setBuffer(buffer));
      }
      const idx = new Uint32Array(indexCount);
      let io = 0, base = 0;
      prims.forEach((p, k) => {
        const ia = indexArrays[k];
        for (let i = 0; i < ia.length; i++) idx[io + i] = ia[i] + base;
        io += ia.length; base += counts[k];
      });
      dst.setIndices(doc.createAccessor().setType('SCALAR').setArray(vertexCount < 65535 ? new Uint16Array(idx) : idx).setBuffer(buffer));
      for (const p of prims.slice(1)) mesh.removePrimitive(p);
    }
  }
}

async function optimizeVehicle(doc, report) {
  await doc.transform(prune(), dedup());
  await doc.transform(flatten(), join({ keepNamed: false, filter: node => !node.getMesh()?.listPrimitives().some(p => p.getMaterial()?.getAlphaMode() === 'BLEND') }));
  await doc.transform(weld(), prune());
  await processTextures(doc, { external: false });
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeColor: 16 }));
}

async function optimizeStatic(doc, report) {
  // interiors and vegetation: keep the node layout (the interior obstacle scan and doors read it)
  await doc.transform(prune(), dedup());
  await doc.transform(weld(), prune());
  await processTextures(doc, { external: false });
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeTexcoord: 16 }));
}

export const GROUPS = {
  city: { dir: 'assets/city', match: /^tile_.*\.glb$/, run: optimizeCityTile, external: true },
  characters: { dir: 'assets/models/Characters', match: /\.glb$/, run: optimizeCharacter },
  vehicles: { dir: 'assets/models/Vehicles', match: /\.glb$/, run: optimizeVehicle },
  interiors: { dir: 'assets/models/Interiors', match: /\.glb$/, run: optimizeStatic },
  environment: { dir: 'assets/models/Environment/LOD', match: /\.glb$/, run: optimizeStatic },
};

// ---------------------------------------------------------------------------------------------
// driver

function listFiles(dir, match) { return existsSync(dir) ? readdirSync(dir).filter(f => match.test(f)).sort() : []; }

function checkoutOriginals(rev) {
  const tmp = mkdtempSync(pjoin(tmpdir(), 'nc-originals-'));
  const paths = [...new Set(Object.values(GROUPS).map(g => g.dir))];
  execFileSync('sh', ['-c', `git archive ${rev} ${paths.join(' ')} | tar -x -C ${tmp}`], { cwd: ROOT, stdio: 'inherit' });
  return tmp;
}

// The city tiles use KHR_materials_emissive_strength on their neon and window materials but never
// list it in extensionsUsed, so glTF-Transform would drop it (and neon would lose its glow).
// three.js reads it either way. Declare what is actually used, then load with external images.
function parseGlb(buf) {
  if (buf.toString('latin1', 0, 4) !== 'glTF') throw new Error('not a GLB');
  let json = null, bin = null;
  for (let off = 12; off < buf.length;) {
    const len = buf.readUInt32LE(off), type = buf.toString('latin1', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'JSON') json = JSON.parse(data.toString('utf8'));
    else if (type.startsWith('BIN')) bin = new Uint8Array(data);
    off += 8 + len;
  }
  const resources = {};
  if (bin && json.buffers?.[0] && !json.buffers[0].uri) { json.buffers[0].uri = '@glb.bin'; resources['@glb.bin'] = bin; }
  return { json, resources };
}

async function readGlb(io, file) {
  const jsonDoc = parseGlb(readFileSync(file));
  if (jsonDoc.json.asset?.extras?.ncOptimized) return null;
  const used = new Set(jsonDoc.json.extensionsUsed || []);
  const walk = o => {
    if (!o || typeof o !== 'object') return;
    if (o.extensions) for (const k of Object.keys(o.extensions)) used.add(k);
    for (const v of Object.values(o)) walk(v);
  };
  walk(jsonDoc.json);
  if (used.size) jsonDoc.json.extensionsUsed = [...used];
  for (const img of jsonDoc.json.images || []) if (img.uri && !(img.uri in jsonDoc.resources)) jsonDoc.resources[img.uri] = new Uint8Array(readFileSync(pjoin(dirname(file), img.uri)));
  return io.readJSON(jsonDoc);
}

export async function optimizeFile(srcFile, group, { io, dst, dry = false }) {
  const doc = await readGlb(io, srcFile);
  const before = statSync(srcFile).size;
  if (!doc) return { file: srcFile, skipped: true, before, after: before };
  const report = { before: countDraws(doc) };
  await group.run(doc, report);
  mark(doc, group === GROUPS.city ? 'city' : 'model');
  report.after = countDraws(doc);
  let bytes, textures = {};
  if (group.external) {
    const { json, resources } = await writeExternalTextureGlb(io, doc);
    bytes = glbWithExternalImages(json, resources);
    for (const [uri, data] of Object.entries(resources)) if (uri.startsWith('tex/')) textures[uri] = data;
  } else bytes = Buffer.from(await io.writeBinary(doc));
  if (!dry) { writeFileSync(dst, bytes); }
  return { file: srcFile, dst, before, after: bytes.length, textures, report };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = n => { const i = args.indexOf('--' + n); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
  const dry = !!opt('dry');
  const only = opt('only');
  const rev = opt('from-git');
  const outRoot = opt('out') ? resolve(opt('out')) : ROOT;
  FLAGS.noBake = !!opt('no-bake');
  if (opt('color-bits')) FLAGS.colorBits = Number(opt('color-bits'));
  await MeshoptEncoder.ready;
  const srcRoot = rev ? checkoutOriginals(rev) : ROOT;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).setLogger(quiet);
  const sharedTextures = new Map();
  const rows = [];
  for (const [name, group] of Object.entries(GROUPS)) {
    if (only && only !== name) continue;
    const dir = pjoin(srcRoot, group.dir), outDir = pjoin(outRoot, group.dir);
    if (!dry) mkdirSync(outDir, { recursive: true });
    for (const f of listFiles(dir, group.match)) {
      const res = await optimizeFile(pjoin(dir, f), group, { io, dst: pjoin(outDir, f), dry });
      for (const [uri, data] of Object.entries(res.textures || {})) sharedTextures.set(uri, data);
      rows.push({ name, ...res });
      if (res.skipped) log(`skip   ${group.dir}/${f} (already optimised)`);
      else log(`${name.padEnd(11)} ${f.padEnd(34)} ${(res.before / 1024).toFixed(0).padStart(6)} KB -> ${(res.after / 1024).toFixed(0).padStart(6)} KB   prims ${res.report.before.prims}->${res.report.after.prims}  verts ${res.report.before.verts}->${res.report.after.verts}`);
    }
    // shared textures: write the unique set, delete orphaned originals
    if (group.external && !dry && sharedTextures.size) {
      const texDir = pjoin(outDir, 'tex');
      {
        mkdirSync(texDir, { recursive: true });
        const keep = new Set([...sharedTextures.keys()].map(u => basename(u)));
        for (const f of existsSync(texDir) ? readdirSync(texDir) : []) if (!keep.has(f)) rmSync(pjoin(texDir, f));
        for (const [uri, data] of sharedTextures) writeFileSync(pjoin(outDir, uri), data);
      }
    }
  }
  const total = (key, g) => rows.filter(r => !g || r.name === g).reduce((a, r) => a + r[key], 0);
  for (const g of Object.keys(GROUPS)) if (rows.some(r => r.name === g)) log(`${g.padEnd(12)} ${(total('before', g) / 1048576).toFixed(2)} MB -> ${(total('after', g) / 1048576).toFixed(2)} MB`);
  if (rev) rmSync(srcRoot, { recursive: true, force: true });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
