// Guard for the optimized character GLBs (tools/optimize-assets.mjs). A merge bug once left
// every index of the second and later parts pointing past the vertex array, so pedestrians drew
// only skin; geometry, colours and the invisible-by-export material quirk must survive.
// Compares against the originals in git history (skipped when that history is not available).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { gltfMaterialNeedsOpaqueFix } from '../js/material-fix.js';

const ORIGINAL_REV = '7ec3c8b';
const DIR = 'assets/models/Characters';
const root = new URL('..', import.meta.url).pathname;

function original(file) {
  try { return execFileSync('git', ['show', `${ORIGINAL_REV}:${DIR}/${file}`], { cwd: root, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch { return null; }
}

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const files = readdirSync(new URL(`../${DIR}/`, import.meta.url)).filter(f => f.endsWith('.glb'));

function summarize(doc) {
  const out = { tris: 0, verts: 0, colours: [], needsFix: [] };
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const pos = p.getAttribute('POSITION'), idx = p.getIndices();
    out.verts += pos.getCount(); out.tris += idx.getCount() / 3;
    const m = p.getMaterial();
    const [r, g, b, a] = m.getBaseColorFactor();
    out.needsFix.push(gltfMaterialNeedsOpaqueFix({ alphaMode: m.getAlphaMode(), alphaCutoff: m.getAlphaCutoff(), pbrMetallicRoughness: { baseColorFactor: [r, g, b, a], baseColorTexture: m.getBaseColorTexture() ? {} : undefined } }));
    const col = p.getAttribute('COLOR_0');
    if (col) { const seen = new Set(); const e = []; for (let i = 0; i < col.getCount(); i++) seen.add(col.getElement(i, e).map(v => Math.round(v * 255)).join(',')); out.colours.push(...seen); }
    else out.colours.push([r, g, b].map(v => Math.round(v * 255)).join(','));
  }
  return out;
}

for (const file of files) {
  test(`optimized ${file} keeps geometry, colours and the material quirk`, async () => {
    const orig = original(file);
    const doc = await io.readBinary(new Uint8Array(readFileSync(new URL(`../${DIR}/${file}`, import.meta.url))));
    for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
      const n = p.getAttribute('POSITION').getCount();
      let max = 0; for (const i of p.getIndices().getArray()) if (i > max) max = i;
      assert.ok(max < n, `${file}: index ${max} past ${n} vertices`);
      for (const s of p.listSemantics()) assert.equal(p.getAttribute(s).getCount(), n, `${file}: ${s} count differs from POSITION`);
    }
    assert.deepEqual(doc.getRoot().listAnimations().map(a => a.getName().toLowerCase()).sort(), ['idle', 'run', 'walk'], `${file}: clips`);
    const after = summarize(doc);
    assert.ok(after.needsFix.every(Boolean), `${file}: merged materials must keep the invisible-by-export quirk fixed by material-fix.js`);
    if (!orig) return; // no history: structural checks only
    const before = summarize(await io.readBinary(new Uint8Array(orig)));
    assert.equal(after.tris, before.tris, `${file}: triangle count`);
    assert.equal(after.verts, before.verts, `${file}: vertex count`);
    const have = after.colours.map(c => c.split(',').map(Number));
    for (const c of new Set(before.colours)) {
      const want = c.split(',').map(Number);
      assert.ok(have.some(h => h.every((v, i) => Math.abs(v - want[i]) <= 1)), `${file}: original colour ${c} missing (a body part would draw black or vanish)`);
    }
  });
}
