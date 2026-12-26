// Second half of the people build: simplify each part to its budget, join by material, compress, write.
// node tools/people/finish.mjs DIR [assets/models/Characters]
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { joinPrimitives, prune, dedup, quantize, reorder, resample, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [from, to = 'assets/models/Characters'] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
sharp.concurrency(2);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

for (const file of readdirSync(from).filter(f => f.endsWith('.glb'))) {
  const doc = await io.read(join(from, file)), root = doc.getRoot(), mesh = root.listMeshes()[0];
  const byMaterial = new Map(), counts = {};
  for (const prim of mesh.listPrimitives()) {
    const { part, tris } = prim.getExtras(), pos = prim.getAttribute('POSITION').getArray(), nrm = prim.getAttribute('NORMAL').getArray(), uv = prim.getAttribute('TEXCOORD_0').getArray();
    const n = pos.length / 3, attr = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) { attr.set(nrm.subarray(i * 3, i * 3 + 3), i * 5); attr.set(uv.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
    let index = new Uint32Array(prim.getIndices().getArray());
    if (index.length > tris * 3) {
      // First by shape and shading; what will not go that way (hair of many small cards) loses whole small pieces.
      [index] = MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, attr, 5, [.35, .35, .35, 1.5, 1.5], null, tris * 3, .06, /^(head|skin|hands)$/.test(part) ? ['LockBorder'] : []);
      if (index.length > tris * 3 * 1.25) [index] = MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, attr, 5, [.1, .1, .1, .3, .3], null, tris * 3, .2, ['Prune']);
      // Shoes made of many small shells do not fold up edge by edge.
      if (index.length > tris * 3 * 1.25) [index] = MeshoptSimplifier.simplifySloppy(index, pos, 3, null, tris * 3, .05);
    }
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(index).setBuffer(root.listBuffers()[0])).setExtras({});
    counts[part] = index.length / 3;
    weldPrimitive(prim); // drops the vertices nobody uses any more
    const m = prim.getMaterial(); byMaterial.set(m, [...(byMaterial.get(m) ?? []), prim]);
  }
  for (const prims of byMaterial.values()) {
    for (const p of prims) mesh.removePrimitive(p);
    mesh.addPrimitive(prims.length > 1 ? joinPrimitives(prims) : prims[0]);
    for (const p of prims) if (prims.length > 1) p.dispose();
  }
  const tex = root.listTextures()[0];
  tex.setImage(await sharp(tex.getImage()).webp({ quality: 90, alphaQuality: 70, effort: 6, smartSubsample: true }).toBuffer()).setMimeType('image/webp').setURI('');
  doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(resample({ tolerance: 2e-3 }), dedup(), prune({ keepLeaves: true }), reorder({ encoder: MeshoptEncoder }),
    quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12, quantizeWeight: 8, quantizationVolume: 'mesh' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const bytes = await io.writeBinary(doc);
  await (await import('node:fs/promises')).writeFile(join(to, file), bytes);
  console.log(file, `${(bytes.length / 1024).toFixed(0)} KB (picture ${(tex.getImage().length / 1024).toFixed(0)})`, Object.values(counts).reduce((a, b) => a + b, 0), 'triangles', JSON.stringify(counts));
}
