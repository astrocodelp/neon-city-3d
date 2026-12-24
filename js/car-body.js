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

// ---- the generated bodies (vehicle-kit.js), many in one draw (vehicle-fleet.js) ---------------------
// Per vehicle: instanceColor the paint; iLamps headlights, brake, left, right; iDamage front, rear, left,
// right; iMore beacon (0 off, 1 red, 2 blue), tail lamps (2 adds the reversing lamp), half its length
// (negative: nobody rides it), soot. Everything a lamp or a dent needs is worked out per vertex.
const FLEET_VERTEX = /* glsl */`
attribute vec4 carSurface, carPart, iLamps, iDamage, iMore;
varying vec4 vCarSurface, vHurt;
varying vec3 vPaint, vGlow;
uniform vec3 carHead, carTail, carBrake, carBlink, carWhite, carSign;
`;
const FLEET_COLOR = /* glsl */`
  vColor = color;
  vPaint = vec3(1.0);
#ifdef USE_INSTANCING_COLOR
  vPaint = instanceColor;
#endif
  vCarSurface = vec4(carSurface.xy, carPart.z, carSurface.w);
  int fLamp = int(carPart.x * 255.0 + 0.5);
  float fHalf = max(abs(iMore.z), 0.01), fLong = position.x / fHalf;
  vec4 fZone = iDamage * vec4(smoothstep(0.3, 0.9, fLong), smoothstep(0.3, 0.9, -fLong), smoothstep(0.2, 0.5, -position.z), smoothstep(0.2, 0.5, position.z));
  vHurt = vec4(position, max(max(fZone.x, fZone.y), max(fZone.z, fZone.w)));
  // One lamp of a pair goes first, the other needs a harder hit.
  float fWorks = 1.0 - step(position.z < 0.0 ? 0.4 : 0.7, position.x > 0.0 ? iDamage.x : iDamage.y);
  vGlow = vec3(0.0);
  if (fLamp == 1) vGlow = carHead * iLamps.x * fWorks;
  else if (fLamp == 2) {
    vGlow = (carTail * min(iMore.y, 1.0) + carBrake * iLamps.y) * fWorks;
    if (carPart.w > 0.25 && carPart.w < 0.75 && iMore.y > 1.5) vGlow = carWhite * fWorks;
  } else if (fLamp == 3) vGlow = carBrake * iLamps.y;
  else if (fLamp == 4) vGlow = carBlink * iLamps.z * fWorks;
  else if (fLamp == 5) vGlow = carBlink * iLamps.w * fWorks;
  else if (fLamp == 6 && iMore.x > 0.5 && iMore.x < 1.5) vGlow = vec3(3.2, 0.10, 0.16);
  else if (fLamp == 7 && iMore.x > 1.5) vGlow = vec3(0.12, 0.42, 3.4);
  else if (fLamp == 8 && iMore.y > 0.0) vGlow = color * carSign;
`;
const FLEET_NORMAL = /* glsl */`
#include <beginnormal_vertex>
  vec4 fHit = fZone * carPart.y * step(0.6, fHalf);
  float fSum = min(fHit.x + fHit.y + fHit.z + fHit.w, 1.0);
  objectNormal = normalize(objectNormal + 0.7 * fSum * sin(position.yzx * vec3(9.1, 7.7, 8.3) + position.zxy * 5.3));
`;
const FLEET_PLACE = /* glsl */`
#include <begin_vertex>
  float fNoise = 0.35 + 0.65 * (0.5 + 0.5 * sin(dot(position, vec3(7.1, 5.3, 6.7))));
  transformed += 0.3 * fNoise * vec3(fHit.y - fHit.x, -0.3 * (fHit.x + fHit.y), fHit.z - fHit.w);
`;
// The rider of a parked motorcycle, and a mirror on a side that was hit, are folded away.
const FLEET_HIDE = /* glsl */`
  if ((int(carPart.x * 255.0 + 0.5) == 9 && iMore.z <= 0.0) || (carPart.w > 0.9 && (position.z < 0.0 ? iDamage.z : iDamage.w) > 0.5)) transformed = vec3(0.0, 0.4, 0.0);
`;
const FLEET_FRAGMENT = /* glsl */`
uniform float carFill;
varying vec4 vCarSurface, vHurt;
varying vec3 vPaint, vGlow;
float fleetNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  const vec3 k = vec3(1.0, 57.0, 113.0);
  vec4 n = vec4(0.0, k.x, k.y, k.x + k.y) + dot(i, k);
  vec4 a = fract(sin(n) * 43758.5453), b = fract(sin(n + k.z) * 43758.5453);
  a = mix(a, b, f.z);
  a.xy = mix(a.xz, a.yw, f.x);
  return mix(a.x, a.y, f.y);
}
`;
const FLEET_PAINT = /* glsl */`
  diffuseColor.rgb = vColor * mix(vec3(1.0), vPaint, vCarSurface.w);
  float fScratch = 0.0;
  if (vHurt.w > 0.05) {
    float fDeep = vHurt.w * vCarSurface.w;
    // long thin scores, and patches where the paint is gone down to the primer
    fScratch = smoothstep(1.02 - 0.50 * fDeep, 1.12 - 0.50 * fDeep, fleetNoise(vHurt.xyz * vec3(2.2, 26.0, 2.2)) * 0.62 + fleetNoise(vHurt.xyz * 6.0) * 0.55);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.085, 0.082, 0.08), vec3(0.03, 0.028, 0.026), step(0.75, fDeep) * fleetNoise(vHurt.xyz * 11.0)), fScratch * 0.9);
    // broken glass goes milky
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.33, 0.35), vCarSurface.z * smoothstep(0.45, 0.6, vHurt.w) * (0.35 + 0.65 * fleetNoise(vHurt.xyz * 19.0)));
  }
`;

/** One material for every body and wheel of the fleet. depth: for the shadow of a parked motorcycle. */
export function createFleetMaterial() {
  const lamps = Object.fromEntries(['carHead', 'carTail', 'carBrake', 'carBlink', 'carWhite', 'carSign'].map(name => [name, { value: new THREE.Color() }]));
  lamps.carFill = { value: 0 };                       // the light of a neon street on the paint at night
  const extend = shader => {
    Object.assign(shader.uniforms, lamps);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + FLEET_VERTEX)
      .replace('#include <color_vertex>', FLEET_COLOR)
      .replace('#include <beginnormal_vertex>', FLEET_NORMAL)
      .replace('#include <begin_vertex>', FLEET_PLACE + FLEET_HIDE);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FLEET_FRAGMENT)
      .replace('#include <color_fragment>', FLEET_PAINT)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = min(1.0, vCarSurface.x + 0.45 * fScratch);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = vCarSurface.y;')
      .replace('#include <emissivemap_fragment>', '  totalEmissiveRadiance += vGlow + diffuseColor.rgb * carFill;\n#include <emissivemap_fragment>');
  };
  const material = new THREE.MeshStandardMaterial({ name: 'Car body', vertexColors: true });
  material.userData.ncExtend = extend;                // city-shaders.js calls it before its own lines
  material.userData.ncExtendKey = 'fleet-';
  material.onBeforeCompile = extend;
  material.customProgramCacheKey = () => 'fleet-';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 carPart, iDamage, iMore;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + FLEET_HIDE);
  };
  depth.customProgramCacheKey = () => 'fleet-depth';
  return {
    material, depth,
    /** night 0 to 1; hdr: with the glow pass a lamp may be brighter than white. */
    setLamps(night, hdr) {
      lamps.carFill.value = 0.075 * night;
      lamps.carHead.value.copy(HEAD_LAMP).multiplyScalar(hdr ? 0.5 + 5 * night : 0.4 + 1.1 * night);
      lamps.carTail.value.copy(TAIL_LAMP).multiplyScalar(hdr ? 0.12 + 1.5 * night : 0.12 + 0.55 * night);
      lamps.carBrake.value.copy(TAIL_LAMP).multiplyScalar(hdr ? 1.8 + 2 * night : 0.95);
      lamps.carBlink.value.setHex(0xff8a10).multiplyScalar(hdr ? 2.2 + 1.4 * night : 1);
      lamps.carWhite.value.setHex(0xfff6e6).multiplyScalar(hdr ? 0.9 + 1.4 * night : 0.8);
      lamps.carSign.value.setScalar(hdr ? 0.35 + 1.5 * night : 0.3 + 0.7 * night);
    },
    dispose() { material.dispose(); depth.dispose(); },
  };
}

/** A body for a show room: the paint goes into the vertices and nothing is instanced. */
export function createShowMaterial() {
  const m = new THREE.MeshStandardMaterial({ name: 'Car body', vertexColors: true });
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 carSurface;\nvarying vec4 vCarSurface;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCarSurface = carSurface;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vCarSurface;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = vCarSurface.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = vCarSurface.y;');
  };
  m.customProgramCacheKey = () => 'fleet-show';
  return m;
}
