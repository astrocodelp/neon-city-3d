// One draw call per car. The models come in six to eleven parts, one for each material, and that
// was a third of everything drawn at the spawn. None of the parts has a texture, so they can share
// one mesh: colour, roughness and metal move from the material to the vertices, and the few lines
// below read them back. The picture stays the same.
import * as THREE from './three.module.js';

const HEAD_LAMP = new THREE.Color(0xfff0d2), TAIL_LAMP = new THREE.Color(0xff1222), GLASS = new THREE.Color(0x0c1016);
const REPAINT = /^(white|blue|lightblue|orange|darkorange)\.\d+$/i;       // the taxi keeps its yellow
const LAMP = { '': 0, head: 0.5, tail: 1 };

/** Pure: what a car material looks like in the city. `kind` is surfaceKind() of its name. */
export function carPart(material, kind, repaint = false) {
  const lamp = /^headlights/i.test(material.name) ? 'head' : /^taillights/i.test(material.name) ? 'tail' : '';
  const part = { color: material.color, roughness: material.roughness, metalness: material.metalness, lamp, painted: false };
  if (kind === 'paint') Object.assign(part, { roughness: 0.24, metalness: 0.35 });
  if (kind === 'glass') Object.assign(part, { color: GLASS, roughness: 0.06, metalness: 0.6 });
  if (repaint && REPAINT.test(material.name)) part.painted = true;        // the colour comes from the material
  return part;
}

const joinable = o => o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.material?.isMeshStandardMaterial
  && !o.material.map && !o.material.transparent && !(o.material.alphaTest > 0);

/** Joins `meshes` (all under `root`) into one geometry in root's own space. */
export function joinParts(root, meshes, kindOf, repaint = false) {
  // Glass is seen from both sides, the bodywork is not (material-fix.js): glass goes in twice, once inside out.
  const faces = meshes.flatMap(mesh => mesh.material.side === THREE.DoubleSide ? [[mesh, 1], [mesh, -1]] : [[mesh, 1]]);
  let vertices = 0, corners = 0;
  for (const [{ geometry: g }] of faces) { vertices += g.attributes.position.count; corners += (g.index ?? g.attributes.position).count; }
  const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3), color = new Float32Array(vertices * 3);
  const surface = new Uint8Array(vertices * 4), index = new Uint16Array(corners);
  const toRoot = new THREE.Matrix4(), inverse = new THREE.Matrix4(), turn = new THREE.Matrix3(), v = new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  inverse.copy(root.matrixWorld).invert();
  let start = 0, corner = 0;
  for (const [mesh, facing] of faces) {
    const { position: p, normal: n, color: c } = mesh.geometry.attributes, { material } = mesh;
    const part = carPart(material, kindOf(material.name), repaint), tint = part.painted ? [1, 1, 1] : part.color.toArray();
    toRoot.multiplyMatrices(inverse, mesh.matrixWorld);
    turn.getNormalMatrix(toRoot);
    for (let i = 0; i < p.count; i++) {
      const k = start + i;
      v.fromBufferAttribute(p, i).applyMatrix4(toRoot).toArray(position, k * 3);
      v.fromBufferAttribute(n, i).applyMatrix3(turn).normalize().multiplyScalar(facing).toArray(normal, k * 3);
      for (let j = 0; j < 3; j++) color[k * 3 + j] = tint[j] * (material.vertexColors && c ? c.getComponent(i, j) : 1);
      surface.set([part.roughness * 255, part.metalness * 255, LAMP[part.lamp] * 255, part.painted ? 255 : 0].map(Math.round), k * 4);
    }
    const from = mesh.geometry.index, count = (from ?? p).count;
    for (let i = 0; i < count; i++) {
      const at = facing > 0 ? i : i - i % 3 + 2 - i % 3;      // the other way round
      index[corner++] = start + (from ? from.getX(at) : at);
    }
    start += p.count;
  }
  const joined = new THREE.BufferGeometry();
  joined.setAttribute('position', new THREE.BufferAttribute(position, 3));
  joined.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  joined.setAttribute('color', new THREE.BufferAttribute(color, 3));
  joined.setAttribute('carSurface', new THREE.BufferAttribute(surface, 4, true));
  joined.setIndex(new THREE.BufferAttribute(index, 1));
  joined.computeBoundingSphere();
  return joined;
}

export function createCarBodies(kindOf) {
  const geometries = new Map(), paints = new Map();
  const lamps = { carHead: { value: new THREE.Color() }, carTail: { value: new THREE.Color() } };

  // Goes in before the city's own lines (city-shaders.js calls material.userData.ncExtend).
  function extend(shader) {
    Object.assign(shader.uniforms, lamps);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 carSurface;\nvarying vec4 vCarSurface;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCarSurface = carSurface;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vCarSurface;\nuniform vec3 carHead, carTail;')
      .replace('#include <color_fragment>', '  diffuseColor.rgb = vColor * mix(vec3(1.0), diffuseColor.rgb, vCarSurface.w);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = vCarSurface.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = vCarSurface.y;')
      .replace('#include <emissivemap_fragment>', `  if (vCarSurface.z > 0.75) totalEmissiveRadiance += carTail; else if (vCarSurface.z > 0.25) totalEmissiveRadiance += carHead;
#include <emissivemap_fragment>`);
  }
  function material(paint) {
    if (!paints.has(paint)) {
      const m = new THREE.MeshStandardMaterial({ name: 'Car body', color: paint ?? 0xffffff, vertexColors: true });
      m.userData.ncExtend = extend;
      m.userData.ncExtendKey = 'car-';
      m.onBeforeCompile = extend;
      m.customProgramCacheKey = () => m.userData.ncExtendKey;
      paints.set(paint, m);
    }
    return paints.get(paint);
  }
  return {
    /** Swaps the parts of `holder`'s model for one mesh. paint: a colour for the bodywork, or null to keep the model's. */
    join(holder, paint = null) {
      const meshes = [];
      holder.traverse(o => { if (joinable(o)) meshes.push(o); });
      if (meshes.length < 2) return null;
      let root = meshes[0];
      while (root.parent !== holder) root = root.parent;
      if (meshes[0] === root) return null;
      const key = meshes[0].geometry.uuid + (paint === null ? '' : ' painted');     // clones share their geometry
      if (!geometries.has(key)) geometries.set(key, joinParts(root, meshes, kindOf, paint !== null));
      for (const mesh of meshes) mesh.removeFromParent();
      const body = new THREE.Mesh(geometries.get(key), material(paint));
      body.name = 'car_body';
      body.matrixAutoUpdate = false;
      root.add(body);
      return body;
    },
    setLamps(head, tail) {
      lamps.carHead.value.copy(HEAD_LAMP).multiplyScalar(head);
      lamps.carTail.value.copy(TAIL_LAMP).multiplyScalar(tail);
    },
    dispose() { for (const list of [geometries, paints]) { for (const item of list.values()) item.dispose(); list.clear(); } },
  };
}
