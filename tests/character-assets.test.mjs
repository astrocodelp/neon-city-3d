// The contract of the people (built by tools/people): what the game's code looks for in them, what a
// phone can carry, and that every one of them is on record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { AnimationMixer, Box3, Vector3 } from '../js/three.module.js';
import { gltfMaterialRenders } from '../js/material-fix.js';
import { RUN_CLIP_SPEED, WALK_CLIP_SPEED } from '../js/traffic-sim.js';
import { CHARACTERS, glbJson, loadCharacter } from './character-glb.mjs';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const files = readdirSync(CHARACTERS).filter(f => f.endsWith('.glb'));
const SIDED = ['Shoulder', 'UpperArm', 'LowerArm', 'Palm', 'MiddleHand', 'Fingers', 'Thumb1', 'Thumb2', 'UpperLeg', 'LowerLeg', 'Foot'];
const BONES = ['Body', 'Hips', 'Abdomen', 'Torso', 'Neck', 'Head', ...SIDED.flatMap(b => [b + 'L', b + 'R'])];

test('all 28 people are there', () => assert.equal(files.length, 28));

for (const file of files) {
  test(`${file}: whole mesh, one picture, light enough for a phone`, async () => {
    const bytes = readFileSync(new URL(file, CHARACTERS));
    assert.ok(bytes.length < 500 * 1024, `${bytes.length} bytes`);
    const root = (await io.readBinary(new Uint8Array(bytes))).getRoot();
    let tris = 0, prims = 0;
    for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
      const n = p.getAttribute('POSITION').getCount();
      let max = 0; for (const i of p.getIndices().getArray()) if (i > max) max = i;
      assert.ok(max < n, `index ${max} past ${n} vertices`);
      assert.deepEqual(p.listSemantics().sort(), ['JOINTS_0', 'NORMAL', 'POSITION', 'TEXCOORD_0', 'WEIGHTS_0']);
      for (const s of p.listSemantics()) assert.equal(p.getAttribute(s).getCount(), n, `${s} count differs from POSITION`);
      const w = p.getAttribute('WEIGHTS_0'), e = [];
      for (let i = 0; i < n; i++) { w.getElement(i, e); assert.ok(Math.abs(e[0] + e[1] + e[2] + e[3] - 1) < .02, `vertex ${i} is not fully held by its bones`); }
      tris += p.getIndices().getCount() / 3; prims++;
    }
    assert.ok(tris > 5000 && tris < 10500, `${tris} triangles`);
    assert.ok(prims <= 2, `${prims} draw calls`);
    assert.equal(root.listTextures().length, 1);
    const { width, height, format } = await sharp(root.listTextures()[0].getImage()).metadata();
    assert.deepEqual([width, height, format], [1024, 1024, 'webp']);
    for (const m of glbJson(bytes).materials) assert.ok(gltfMaterialRenders(m) && m.pbrMetallicRoughness.baseColorTexture, `${m.name} would not draw`);
  });

  test(`${file}: stands on the ground facing +z, with the bones and clips the game uses`, async () => {
    const g = await loadCharacter(file), at = {};
    g.scene.updateMatrixWorld(true);
    for (const b of BONES) { const bone = g.scene.getObjectByName(b); assert.ok(bone?.isBone, `bone ${b}`); at[b] = bone.getWorldPosition(new Vector3()); }
    for (const b of SIDED) assert.ok(at[b + 'L'].x > .02 && at[b + 'R'].x < -.02, `${b} on the wrong side`);
    assert.deepEqual(g.animations.map(a => a.name).sort(), ['Idle', 'Run', 'Walk']);
    const box = new Box3().setFromObject(g.scene, true);
    assert.ok(Math.abs(box.min.y) < .02, `feet at ${box.min.y}`);
    assert.ok(box.max.y > 1.6 && box.max.y < 2.02, `height ${box.max.y}`);
    assert.ok(at.Head.y > 1.35 && at.Head.y < 1.75, `head joint at ${at.Head.y}`);
    // Shoes reach further forward of the ankle than behind it.
    assert.ok(box.max.z - at.FootL.z > .08, 'faces away from +z');

    // down: how far above its lowest point the ankle still counts as standing (walking, the heel rolls in first).
    // The standing foot passes under the body as fast as the game thinks the clip walks and runs.
    const feet = ['FootL', 'FootR'].map(n => g.scene.getObjectByName(n));
    for (const [name, speed, slack, down] of [['Walk', WALK_CLIP_SPEED, .08, .004], ['Run', RUN_CLIP_SPEED, .2, .012]]) {
      const mixer = new AnimationMixer(g.scene), clip = g.animations.find(a => a.name === name), n = 60, z = [[], []], y = [[], []];
      mixer.clipAction(clip).play();
      for (let i = 0; i <= n; i++) {
        mixer.setTime(clip.duration * Math.min(i / n, .9999)); g.scene.updateMatrixWorld(true);
        feet.forEach((f, k) => { const p = f.getWorldPosition(new Vector3()); z[k].push(p.z); y[k].push(p.y); });
      }
      const back = [];
      for (const k of [0, 1]) { const low = Math.min(...y[k]); for (let i = 0; i < n; i++) if (y[k][i] < low + down && z[k][i + 1] < z[k][i]) back.push((z[k][i] - z[k][i + 1]) / clip.duration * n); }
      back.sort((a, b) => a - b); const v = back[back.length >> 1];
      assert.ok(Math.abs(v / speed - 1) < slack, `${name}: foot moves ${v?.toFixed(2)} m/s, not ${speed}`);
      mixer.stopAllAction();
    }
  });
}

test('every one of the people is on record: who it is, and what made it', () => {
  const made = JSON.parse(readFileSync(new URL('../tools/people/generated.json', import.meta.url)));
  assert.deepEqual(Object.keys(made).map(n => n + '.glb').sort(), [...files].sort());
  for (const [name, m] of Object.entries(made)) assert.ok(m.who && m.portrait && m.model && m.made && m.scan, name);
});
