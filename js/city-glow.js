// Light that is not a light: the neon map the shaders read, soft halos, headlight pools, shadows
// under cars and people, the vertical neon signs and the rain. Each group is one draw call.
import * as THREE from './three.module.js';

export const MAP_METRES = 288, MAP_SIZE = 256, MAP_HEIGHT = 24;

// Repeatable random numbers for textures and sign choices.
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Four channels of smooth, tiling value noise (128 px), mean about 0.5. */
export function noiseTexture(size = 128) {
  const random = mulberry(9241), data = new Uint8Array(size * size * 4);
  for (let channel = 0; channel < 4; channel++) {
    const sum = new Float32Array(size * size);
    for (const [cells, weight] of [[4, 0.5], [8, 0.27], [16, 0.15], [32, 0.08]]) {
      const lattice = Float32Array.from({ length: cells * cells }, random);
      const smooth = t => t * t * (3 - 2 * t);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = x / size * cells, v = y / size * cells, i = Math.floor(u), j = Math.floor(v);
        const at = (a, b) => lattice[((b % cells) * cells) + (a % cells)];
        const fx = smooth(u - i), fy = smooth(v - j);
        sum[y * size + x] += weight * ((at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy);
      }
    }
    for (let i = 0; i < sum.length; i++) data[i * 4 + channel] = Math.max(0, Math.min(255, ((sum[i] - 0.5) * 1.7 + 0.5) * 255));
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Splat lights [x, y, z, r, g, b, power, kind] into an RGBA byte map of the ground, about 1.1 m
 * per texel: rgb is the light (square-root coded, 6 = full), a the height it hangs at.
 */
export function bakeLightMap(lights, size = MAP_SIZE) {
  const rgb = new Float32Array(size * size * 3), height = new Float32Array(size * size), total = new Float32Array(size * size);
  const metres = MAP_METRES / size;
  for (const [x, y, z, r, g, b, power, kind] of lights) {
    const radius = kind === 2 ? 2.4 : 2.6 + Math.min(y, 12) * 0.42;
    const amount = (kind === 1 ? 1.5 : kind === 2 ? 0.05 : 0.10) * Math.min(power, 14) * (kind === 1 ? 0.25 : 1);
    const cx = x / metres + size / 2 - 0.5, cz = z / metres + size / 2 - 0.5, reach = Math.ceil(radius * 2.2 / metres);
    for (let j = Math.max(0, Math.floor(cz - reach)); j <= Math.min(size - 1, cz + reach); j++)
      for (let i = Math.max(0, Math.floor(cx - reach)); i <= Math.min(size - 1, cx + reach); i++) {
        const d2 = ((i - cx) ** 2 + (j - cz) ** 2) * metres * metres / (radius * radius);
        const w = Math.exp(-d2 * 1.4) * amount;
        if (w < 1e-3) continue;
        const k = j * size + i;
        rgb[k * 3] += r * w; rgb[k * 3 + 1] += g * w; rgb[k * 3 + 2] += b * w;
        const bright = w * Math.max(r, g, b);
        height[k] += y * bright; total[k] += bright;
      }
  }
  const data = new Uint8Array(size * size * 4);
  for (let k = 0; k < size * size; k++) {
    const r = rgb[k * 3], g = rgb[k * 3 + 1], b = rgb[k * 3 + 2], top = Math.max(r, g, b);
    const roll = top > 0 ? 1 / (1 + top * 0.35) : 0;      // many signs together level off, not clip
    [r, g, b].forEach((c, n) => { data[k * 4 + n] = Math.min(255, Math.sqrt(c * roll / 6) * 255); });
    data[k * 4 + 3] = total[k] ? Math.min(255, height[k] / total[k] / MAP_HEIGHT * 255) : 0;
  }
  return data;
}
export function lightMapTexture(lights) {
  const texture = new THREE.DataTexture(bakeLightMap(lights), MAP_SIZE, MAP_SIZE);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// ---- halos, headlight pools and blob shadows ---------------------------------------------------
// One instanced draw with premultiplied blending: rgb adds light, alpha takes it away. `shape`
// 0 is a halo facing the camera, 1 a soft patch on the ground, 2 a headlight fan on the ground.
const GLOW_VERTEX = /* glsl */`
attribute vec3 at;
attribute vec4 tint;                 // rgb light, a darkness
attribute vec4 form;                 // half width, half length, yaw, shape
varying vec2 vP;
varying vec4 vTint;
varying float vShape;
uniform vec4 ncAir;
void main() {
  vP = position.xy * 2.0;
  vShape = form.w;
  vec4 view;
  if (form.w < 0.5) {
    view = viewMatrix * vec4(at, 1.0);
    // A halo stands in front of its lamp, and never swallows a camera that walks into it.
    view.xy += vP * form.xy;
    view.z += min(0.5, -view.z * 0.3);
  } else {
    float s = sin(form.z), c = cos(form.z);
    vec2 q = vP * form.xy;
    view = viewMatrix * vec4(at.x + c * q.x + s * q.y, at.y, at.z - s * q.x + c * q.y, 1.0);
  }
  float dist = length(view.xyz);
  float air = exp(-pow(dist * ncAir.x, 1.5));
  vTint = vec4(tint.rgb * air * (form.w < 0.5 ? smoothstep(0.6, 3.0, dist) : 1.0), tint.a * air);
  gl_Position = projectionMatrix * view;
}`;
const GLOW_FRAGMENT = /* glsl */`
varying vec2 vP;
varying vec4 vTint;
varying float vShape;
void main() {
  float r = length(vP), a;
  if (vShape < 0.5) { a = max(0.0, 1.0 - r); a = a * a * (0.35 + 0.65 * a) + 0.6 * exp(-r * 14.0); }
  else if (vShape < 1.5) { a = smoothstep(1.0, 0.25, r); if (vTint.a <= 0.0) a *= a * a; }
  else {
    float ahead = vP.x * 0.5 + 0.5;                       // 0 at the bumper, 1 at the far end
    float across = vP.y / (0.35 + 0.65 * ahead);
    a = exp(-across * across * 3.5) * smoothstep(0.0, 0.12, ahead) * pow(1.0 - ahead, 1.6) * 1.6;
  }
  gl_FragColor = vec4(vTint.rgb * a, vTint.a * a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createGlows(uniforms, capacity = 640) {
  const plane = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.getAttribute('position'));
  const attribute = (name, width) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * width), width);
    a.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, a);
    return a;
  };
  const at = attribute('at', 3), tint = attribute('tint', 4), form = attribute('form', 4);
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    name: 'City glows', uniforms, vertexShader: GLOW_VERTEX, fragmentShader: GLOW_FRAGMENT,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'City glows';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 1;                  // under the route arrows and the markers
  let count = 0;
  return {
    mesh,
    begin() { count = 0; },
    add(x, y, z, r, g, b, dark, halfWidth, halfLength, yaw, shape) {
      if (count >= capacity) return;
      const i3 = count * 3, i4 = count * 4;
      at.array[i3] = x; at.array[i3 + 1] = y; at.array[i3 + 2] = z;
      tint.array[i4] = r; tint.array[i4 + 1] = g; tint.array[i4 + 2] = b; tint.array[i4 + 3] = dark;
      form.array[i4] = halfWidth; form.array[i4 + 1] = halfLength; form.array[i4 + 2] = yaw; form.array[i4 + 3] = shape;
      count++;
    },
    end() {
      geometry.instanceCount = count;
      for (const a of [at, tint, form]) a.needsUpdate = true;
    },
    get count() { return count; },
    dispose() { geometry.dispose(); plane.dispose(); material.dispose(); },
  };
}

// ---- vertical neon signs -----------------------------------------------------------------------
// Words only, no brands. Each is drawn once into an atlas column and reused along the streets.
const WORDS = ['HOTEL', 'NOODLES', 'KARAOKE', 'ARCADE', 'PHARMACY', 'CINEMA', 'SYNTH BAR', 'RAMEN', 'CAPSULES', 'OPEN 24H', 'TATTOO', 'BILLIARDS'];
const INKS = [[255, 40, 120], [40, 225, 255], [255, 60, 190], [255, 150, 40], [120, 110, 255], [70, 255, 190]];
const COLUMN = 84, ATLAS = 1024;

function signAtlas(doc) {
  const canvas = doc.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  const g = canvas.getContext('2d');
  g.fillStyle = '#04050a';
  g.fillRect(0, 0, ATLAS, ATLAS);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  WORDS.forEach((word, i) => {
    const [r, gg, b] = INKS[i % INKS.length], x = i * COLUMN + 4, w = COLUMN - 8, h = ATLAS - 8;
    const filled = i % 3 !== 1;                           // a lit panel with dark words, or bright tubes on dark
    const fade = g.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, `rgb(${r},${gg},${b})`);
    fade.addColorStop(1, `rgb(${Math.round(r * 0.62)},${Math.round(gg * 0.62)},${Math.round(b * 0.7)})`);
    g.fillStyle = filled ? fade : `rgb(${r * 0.09 | 0},${gg * 0.09 | 0},${b * 0.11 | 0})`;
    g.fillRect(x, 4, w, h);
    g.lineWidth = 7;
    g.strokeStyle = `rgb(${r},${gg},${b})`;
    g.strokeRect(x + 6, 10, w - 12, h - 12);
    const letters = [...word], step = (h - 60) / letters.length;
    g.font = `900 ${Math.min(74, step * 0.92)}px system-ui, sans-serif`;
    g.fillStyle = filled ? '#fffdf4' : `rgb(${r},${gg},${b})`;
    letters.forEach((letter, n) => g.fillText(letter, x + w / 2, 34 + step * (n + 0.5), w - 22));
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** Which sign hangs on which wall: about three spots in five, never two alike in a row. */
export function chooseSigns(spots, seed = 41) {
  const random = mulberry(seed), out = [];
  let last = -1;
  for (const [x, z, dx, dz, top] of spots) {
    const skip = random() > 0.62, pick = random(), tall = random();
    if (skip) continue;
    let word = Math.floor(pick * WORDS.length);
    if (word === last) word = (word + 1) % WORDS.length;
    last = word;
    const bottom = 5.6 + (tall > 0.7 ? 1.4 : 0);
    const height = Math.min(top - bottom, 5 + tall * 5.5);
    out.push({ x, z, dx, dz, bottom, height, width: Math.max(0.85, Math.min(1.35, height / 6)), word });
  }
  return out;
}
export function signLights(signs) {
  return signs.map(s => {
    const [r, g, b] = INKS[s.word % INKS.length].map(c => (c / 255) ** 2.2);
    return [s.x - s.dx * 1.2, s.bottom + s.height * 0.35, s.z - s.dz * 1.2, r, g, b, s.word % 3 === 1 ? 9 : 14, 0];
  });
}
/** All signs as one mesh: a thin box each, words on both faces, dark metal on the edges. */
export function createSigns(signs, doc = document) {
  const position = [], uv = [], normal = [], index = [];
  const edge = [(WORDS.length * COLUMN + 6) / ATLAS, 0.5];
  const face = (corners, n, uvs) => {
    const base = position.length / 3;
    corners.forEach((c, i) => { position.push(...c); normal.push(...n); uv.push(...uvs[i]); });
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (const s of signs) {
    const ox = -s.dx, oz = -s.dz, tx = -oz, tz = ox;     // out from the wall, and along the street
    const near = 0.35, far = near + s.width, thick = 0.13, y0 = s.bottom, y1 = s.bottom + s.height;
    const p = (out, along, y) => [s.x + ox * out + tx * along, y, s.z + oz * out + tz * along];
    const u0 = (s.word * COLUMN + 4) / ATLAS, u1 = ((s.word + 1) * COLUMN - 4) / ATLAS, v0 = 4 / ATLAS, v1 = 1 - 4 / ATLAS;
    const words = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], plain = [edge, edge, edge, edge];
    face([p(near, thick, y0), p(far, thick, y0), p(far, thick, y1), p(near, thick, y1)].reverse(), [tx, 0, tz], words.slice().reverse());
    face([p(near, -thick, y0), p(far, -thick, y0), p(far, -thick, y1), p(near, -thick, y1)], [-tx, 0, -tz], [words[1], words[0], words[3], words[2]]);
    face([p(far, -thick, y0), p(far, thick, y0), p(far, thick, y1), p(far, -thick, y1)], [ox, 0, oz], plain);
    face([p(near, -thick, y0), p(near, thick, y0), p(far, thick, y0), p(far, -thick, y0)], [0, -1, 0], plain);
    for (const y of [y0 + 0.5, y1 - 0.5]) face([p(-0.1, -0.05, y), p(near, -0.05, y), p(near, -0.05, y + 0.12), p(-0.1, -0.05, y + 0.12)], [-tx, 0, -tz], plain);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const material = new THREE.MeshBasicMaterial({ name: 'City signs', map: signAtlas(doc), side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'City signs';
  mesh.matrixAutoUpdate = false;
  return mesh;
}

// ---- rain --------------------------------------------------------------------------------------
const RAIN_VERTEX = /* glsl */`
attribute vec4 seed;
uniform vec4 ncWeather;
uniform vec3 eye;
varying float vAlong;
varying float vFade;
void main() {
  // A box of streaks that wraps around the camera, so the shower never ends and never moves with it.
  const vec3 box = vec3(26.0, 15.0, 26.0);
  float speed = 13.0 + seed.w * 6.0;
  vec3 p = seed.xyz * box;
  p.y -= ncWeather.z * speed;
  p.x += ncWeather.z * 1.3;
  p = mod(p - eye, box) - box * 0.5 + eye;
  p.y += 3.0;
  vec3 fall = normalize(vec3(1.3, -speed, 0.0));
  vec3 side = normalize(cross(fall, p - eye));
  float dist = distance(p, eye);
  vAlong = position.y;
  vFade = smoothstep(0.8, 2.5, dist) * smoothstep(13.0, 7.0, dist) * step(0.05, p.y) * ncWeather.y;
  p += side * position.x * (0.006 + dist * 0.0011) + fall * position.y * (0.35 + seed.w * 0.4);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const RAIN_FRAGMENT = /* glsl */`
varying float vAlong;
varying float vFade;
uniform vec3 ncHorizon, ncGlow;
void main() {
  float a = vFade * smoothstep(0.5, 0.0, abs(vAlong)) * 0.46;
  gl_FragColor = vec4((ncHorizon * 1.5 + ncGlow * 0.35 + 0.10) * a, a * 0.35);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export function createRain(uniforms, drops) {
  const random = mulberry(77), seeds = Float32Array.from({ length: drops * 4 }, random);
  const plane = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.getAttribute('position'));
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = drops;
  const eye = { value: new THREE.Vector3() };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    name: 'City rain', uniforms: { ...uniforms, eye }, vertexShader: RAIN_VERTEX, fragmentShader: RAIN_FRAGMENT,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }));
  mesh.name = 'City rain';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 5;
  mesh.eye = eye.value;
  mesh.dispose = () => { geometry.dispose(); plane.dispose(); mesh.material.dispose(); };
  return mesh;
}
