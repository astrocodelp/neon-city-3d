// The street trees (tools/extract-trees.mjs -> js/street-trees.js): one small file, every tree in
// a stone planter of its own, see-through leaves that never need sorting, and culling that only
// draws trees whose street is loaded.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { createStreetTrees, treesInReach, treeMatrix, TREES_URL } from '../js/street-trees.js';
import { PRESETS } from '../js/settings.js';
import * as THREE from '../js/three.module.js';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const path = new URL('../' + TREES_URL, import.meta.url);
const doc = await io.readBinary(new Uint8Array(readFileSync(path)));
const { shapes, trees } = doc.getRoot().listScenes()[0].getExtras();
const nodes = new Map(doc.getRoot().listNodes().map(n => [n.getName(), n]));

test('the tree file is small and holds six shapes and 36 trees', () => {
  assert.ok(statSync(path).size < 500 * 1024, 'under 500 KB');
  assert.equal(shapes.length, 6);
  assert.equal(trees.length, 36);
  assert.equal(shapes.filter(s => s.name.startsWith('Maple')).length, 1);
  for (const shape of shapes) for (const role of ['bark', 'leaves']) assert.ok(nodes.get(shape[role])?.getMesh(), shape.name + ' ' + role);
  // at most 12 instanced meshes, so at most 12 draw calls
  assert.ok(nodes.size <= 12, nodes.size + ' meshes');
});

test('leaves are alpha tested with a half-detail range, textures are small WebP', () => {
  for (const shape of shapes) {
    const node = nodes.get(shape.leaves), primitive = node.getMesh().listPrimitives()[0];
    assert.equal(primitive.getMaterial().getAlphaMode(), 'MASK');
    const cutoff = primitive.getMaterial().getAlphaCutoff();
    assert.ok(cutoff >= 0.4 && cutoff <= 0.5);
    const { half } = node.getExtras();
    assert.ok(half > 0 && half % 3 === 0 && half < primitive.getIndices().getCount());
  }
  for (const texture of doc.getRoot().listTextures()) {
    assert.equal(texture.getMimeType(), 'image/webp');
    assert.ok(Math.max(...texture.getSize()) <= 512);
  }
  assert.ok(doc.getRoot().listMaterials().every(m => !m.getNormalTexture()));
});

test('every shape has a trunk that reaches from the ground into its crown', () => {
  const span = name => {
    const node = nodes.get(name), matrix = new THREE.Matrix4().fromArray(node.getWorldMatrix());
    const position = node.getMesh().listPrimitives()[0].getAttribute('POSITION'), box = new THREE.Box3(), item = [];
    for (let i = 0; i < position.getCount(); i++) box.expandByPoint(new THREE.Vector3().fromArray(position.getElement(i, item)).applyMatrix4(matrix));
    return box;
  };
  for (const shape of shapes) {
    const trunk = span(shape.bark), crown = span(shape.leaves);
    assert.ok(Math.abs(trunk.min.y) < 0.05, shape.name + ' trunk starts at the ground');
    assert.ok(trunk.max.y > crown.min.y + 0.5, shape.name + ' trunk reaches the crown');
    // over head height, and nowhere near the video billboards (which start at 8 m)
    assert.ok(crown.min.y * 0.85 + 0.9 > 1.9, shape.name + ' crown is above head height');
    assert.ok(crown.max.y * 1.1 + 0.9 < 6, shape.name + ' stays low');
  }
});

test('every tree stands in its own planter, in the tile the planter is filed under', async () => {
  const corners = new Map();                    // tile -> "x,z" of concrete vertices at planter height
  for (const file of readdirSync(new URL('../assets/city/', import.meta.url)).filter(f => /^tile_.*\.glb$/.test(f))) {
    const tile = file.slice(5, -4);
    if (!trees.some(t => t[6] === tile)) continue;
    const set = new Set();
    for (const node of (await io.read(new URL('../assets/city/' + file, import.meta.url).pathname)).getRoot().listNodes()) {
      const matrix = new THREE.Matrix4().fromArray(node.getWorldMatrix()), point = new THREE.Vector3(), item = [];
      for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
        if (!/concrete/i.test(primitive.getMaterial().getName())) continue;
        const position = primitive.getAttribute('POSITION');
        for (let i = 0; i < position.getCount(); i++) {
          point.fromArray(position.getElement(i, item)).applyMatrix4(matrix);
          if (Math.abs(point.y - 0.9) < 0.01) set.add(point.x.toFixed(1) + ',' + point.z.toFixed(1));
        }
      }
    }
    corners.set(tile, set);
  }
  assert.equal(new Set(trees.map(t => t[0] + ',' + t[2])).size, 36);
  for (const [x, y, z, , scale, shape, tile] of trees) {
    assert.equal(y, 0.9);
    assert.ok(scale > 0.8 && scale < 1.1 && shapes[shape]);
    for (const dx of [-0.7, 0.7]) for (const dz of [-0.7, 0.7]) {
      assert.ok(corners.get(tile)?.has((x + dx).toFixed(1) + ',' + (z + dz).toFixed(1)), `no planter corner for the tree at ${x}, ${z} in tile ${tile}`);
    }
  }
});

test('trees are drawn only near the eye and only where their tile is loaded', () => {
  const list = [[0, 0.9, 0, 0, 1, 0, '0_0'], [100, 0.9, 0, 0, 1, 0, '1_0'], [0, 0.9, 40, 0, 1, 0, '0_0']];
  const all = new Set(['0_0', '1_0']), eye = { x: 0, z: 0 };
  assert.equal(treesInReach(list, eye, 200, all).length, 3);
  assert.deepEqual(treesInReach(list, eye, 30, all), [list[0]]);
  assert.deepEqual(treesInReach(list, eye, 200, new Set(['1_0'])), [list[1]]);
  const p = new THREE.Vector3(1, 0, 0).applyMatrix4(treeMatrix([5, 0.9, 2, Math.PI / 2, 2]));
  assert.ok(p.distanceTo(new THREE.Vector3(5, 0.9, 0)) < 1e-6);
  assert.ok(PRESETS.low.look.trees.half && PRESETS.low.look.trees.reach < PRESETS.medium.look.trees.reach);
});

test('a missing tree file leaves the city as it was', async () => {
  const scene = new THREE.Scene(), forest = createStreetTrees(scene, { url: 'http://127.0.0.1:9/none.glb' });
  const warn = console.warn, said = [];
  console.warn = (...a) => said.push(a.join(' '));
  try { await forest.load(); } finally { console.warn = warn; }
  forest.setDetail(PRESETS.low.look.trees);
  forest.cull({ x: 0, z: 0 });
  forest.setWet(1);
  forest.dispose();
  assert.equal(scene.children.length, 0);
  assert.match(said.join(), /Street trees not loaded/);
});
