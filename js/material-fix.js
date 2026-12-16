// Repairs for how the V2.1 character and vehicle GLBs were exported. No three.js import, so the
// rules run in node tests against the real files and in the browser against loaded materials.
//
// Every NC7 character (and Cop.glb) was exported with alphaMode MASK and a base colour alpha of 0
// on materials that have no texture. three.js turns MASK into alphaTest = 0.5 and discards every
// pixel whose alpha is below it, so those people drew nothing, or only their one opaque part (a
// tie, a detail), which read as "some people are not visible".

// glTF material JSON: would three.js draw any pixel of it?
export function gltfMaterialRenders(m) {
  const pbr = m.pbrMetallicRoughness || {};
  const a = (pbr.baseColorFactor || [1, 1, 1, 1])[3];
  const mode = m.alphaMode || 'OPAQUE';
  if (mode === 'MASK') return !!pbr.baseColorTexture || a >= (m.alphaCutoff ?? 0.5);
  if (mode === 'BLEND') return !!pbr.baseColorTexture || a > 0;
  return true;
}

// glTF material JSON: the cut-out is an export mistake when there is no texture that could carry
// a real alpha channel, so the whole surface was meant to be solid.
export function gltfMaterialNeedsOpaqueFix(m) {
  const pbr = m.pbrMetallicRoughness || {};
  return !gltfMaterialRenders(m) && !pbr.baseColorTexture;
}

// A loaded three.js material (or any object with the same fields): make it solid when its
// cut-out or blend would hide all of it and no texture carries alpha. Returns true when changed.
export function fixInvisibleMaterial(mat) {
  if (!mat || mat.map || mat.alphaMap) return false;
  const hiddenByTest = mat.alphaTest > 0 && mat.opacity < mat.alphaTest;
  const hiddenByBlend = mat.transparent && mat.opacity <= 0.01;
  if (!hiddenByTest && !hiddenByBlend) return false;
  mat.alphaTest = 0; mat.transparent = false; mat.opacity = 1; mat.depthWrite = true;
  mat.needsUpdate = true;
  return true;
}

// three.js side constants (FrontSide = 0, DoubleSide = 2), kept here so this file needs no import.
export const FRONT_SIDE = 0, DOUBLE_SIDE = 2;
// Every character and vehicle material was exported double-sided. Closed bodies and car shells
// only need their front faces; hair cards, brows and glass stay double-sided.
export function characterSide(name) {
  return /hair|eyebrow|lash|glass|window/i.test(name || '') ? DOUBLE_SIDE : FRONT_SIDE;
}

// Walk a loaded model: solid materials, front faces only where that is safe, and skinned meshes
// never culled by their bind-pose box (an animated limb can leave it, and the box is computed
// before the holder is moved). agents.js gives pedestrians a fixed body sphere instead.
export function prepareCharacter(root) {
  let fixed = 0;
  root.traverse(o => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      if (fixInvisibleMaterial(m)) fixed++;
      if (m.side !== undefined) m.side = characterSide(m.name);
    }
    if (o.isSkinnedMesh) o.frustumCulled = false;
    o.castShadow = o.receiveShadow = false;
  });
  return fixed;
}
