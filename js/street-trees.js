// The street trees in the stone planters. tools/extract-trees.mjs cuts them out of the city model
// into one small file: each tree shape once, plus where all the trees stand. Every shape draws as
// one InstancedMesh for its leaves and one for its trunk, so the whole city's trees cost about a
// dozen draw calls. The file loads after the spawn streets are in; without it the planters stay empty.
import * as THREE from './three.module.js';
import { GLTFLoader } from './GLTFLoader.js';
import { versioned } from './asset-version.js';

export const TREES_URL = 'assets/models/Environment/Street_Trees.glb';
const SWAY = 0.035;          // metres the crown moves in the wind
const LEAF_TINT = 0.72;

/** Which trees to draw: near enough, and standing in a tile that is in the scene. */
export function treesInReach(trees, eye, reach, tiles) {
  return trees.filter(([x, , z, , , , tile]) => tiles.has(tile) && Math.hypot(x - eye.x, z - eye.z) < reach);
}

const up = new THREE.Vector3(0, 1, 0);
export function treeMatrix([x, y, z, yaw, scale], target = new THREE.Matrix4()) {
  return target.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, yaw), new THREE.Vector3().setScalar(scale));
}

// Spliced in before city-look.js adds its own lines (patchMaterial calls material.userData.ncExtend).
function extend(material, leaves, sway, uniforms) {
  const own = shader => {
    if (!leaves) return;
    // Small mipmaps average the holes into the leaves; raise the alpha again or far crowns vanish.
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec2 treeTexel = vMapUv * vec2(textureSize(map, 0));
    float treeMip = 0.5 * log2(max(max(dot(dFdx(treeTexel), dFdx(treeTexel)), dot(dFdy(treeTexel), dFdy(treeTexel))), 1.0));
    diffuseColor.a *= 1.0 + 0.3 * treeMip;
  }`)
      // Foliage is lit from the crown's side on both faces of a card.
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
  normal *= faceDirection;`);
    if (!sway) return;
    shader.uniforms.treeTime = uniforms.treeTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float treeTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    float treeScale2 = dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
    float treeHigh = smoothstep(1.2, 3.4, (instanceMatrix * vec4(transformed, 1.0)).y - instanceMatrix[3].y);
    float treePhase = treeTime * 1.3 + instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17;
    vec3 gust = vec3(sin(treePhase) + 0.35 * sin(treePhase * 2.7 + transformed.y * 9.0), 0.0, 0.6 * cos(treePhase * 0.8));
    transformed += (gust * mat3(instanceMatrix)) * (${SWAY.toFixed(3)} * treeHigh / treeScale2);
  }`);
  };
  material.userData.ncExtend = own;
  material.userData.ncExtendKey = `tree-${leaves ? 1 : 0}${sway ? 1 : 0}`;
  material.onBeforeCompile = own;
  material.customProgramCacheKey = () => material.userData.ncExtendKey;
}

/**
 * @param scene the city
 * @param reduced prefers reduced motion: no wind
 */
export function createStreetTrees(scene, { reduced = false, url = versioned(TREES_URL) } = {}) {
  const uniforms = { treeTime: { value: 0 } };
  const group = new THREE.Group();
  group.name = 'street_trees';
  let parts = [], trees = [], loading = null, disposed = false, shown = null, wet = -1;
  let reach = 150, half = false;

  async function build(gltf) {
    gltf.scene.updateMatrixWorld(true);
    const { shapes, trees: all } = gltf.scene.userData;
    const meshes = new Map();
    gltf.scene.traverse(o => { if (o.isMesh) meshes.set(o.name, o); });
    for (const [name, source] of meshes) {
      const leaves = name.endsWith('_leaves'), role = leaves ? 'leaves' : 'bark';
      const mine = all.filter(tree => shapes[tree[5]][role] === name);
      const material = source.material;
      if (!material.userData.ncExtend) extend(material, leaves, leaves && !reduced, uniforms);
      material.userData.roughness ??= material.roughness;
      const mesh = new THREE.InstancedMesh(source.geometry, material, mine.length);
      mesh.name = 'tree_' + name;
      mesh.userData.castShadow = true;            // city-look.js: shadows on High
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.count = 0;
      mesh.visible = false;
      group.add(mesh);
      // `base` undoes the file's vertex quantization.
      parts.push({ mesh, trees: mine, base: source.matrixWorld.clone(), half: source.userData.half ?? 0 });
    }
    trees = all;
    detail();
    scene.add(group);
  }
  function detail() {
    for (const p of parts) if (p.half) p.mesh.geometry.setDrawRange(0, half ? p.half : Infinity);
  }
  function free() {
    scene.remove(group);
    for (const { mesh } of parts) {
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    group.clear();
    parts = []; trees = []; shown = null;
  }

  return {
    group,
    get total() { return trees.length; },
    get shown() { return shown ? shown.size : 0; },
    load() {
      loading ??= new GLTFLoader().loadAsync(url)
        .then(gltf => { if (!disposed) return build(gltf); })
        .catch(err => console.warn('Street trees not loaded', err.message));
      return loading;
    },
    /** metres: how far trees are drawn. half: draw every other leaf card (Low). */
    setDetail(next) {
      reach = next.reach; half = next.half; shown = null;
      detail();
    },
    /** Wet bark and leaves are darker and shinier. */
    setWet(value) {
      if (!parts.length || Math.abs(value - wet) < 0.02) return;
      wet = value;
      for (const { mesh: { name, material } } of parts) {
        // The yellow leaf texture is bright enough to set off the glow pass in daylight.
        material.color.setScalar((name.endsWith('_leaves') ? LEAF_TINT : 1) * (1 - 0.22 * value));
        material.roughness = material.userData.roughness - 0.4 * value;
      }
    },
    wind(seconds) { uniforms.treeTime.value = seconds; },
    /** A few times a second: draw the trees near the eye whose planters are loaded. */
    cull(eye) {
      if (!parts.length) return;
      const tiles = new Set(scene.children.map(c => c.userData.tile).filter(Boolean));
      const near = new Set(treesInReach(trees, eye, reach, tiles));
      if (shown && shown.size === near.size && [...near].every(t => shown.has(t))) return;
      shown = near;
      const matrix = new THREE.Matrix4();
      for (const { mesh, trees: mine, base } of parts) {
        let n = 0;
        for (const tree of mine) if (near.has(tree)) mesh.setMatrixAt(n++, treeMatrix(tree, matrix).multiply(base));
        mesh.count = n;
        mesh.visible = n > 0;
        if (!n) continue;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    },
    dispose() { disposed = true; free(); },
  };
}
