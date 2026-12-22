// Small modelling helpers for the casino: parts are collected per material and merged into one
// mesh each, so a detailed room stays at a few dozen draw calls.
import * as THREE from './three.module.js';
import { mergeGeometries } from '../utils/BufferGeometryUtils.js';

const matrix = new THREE.Matrix4(), rotation = new THREE.Quaternion(), euler = new THREE.Euler();
const position = new THREE.Vector3(), scale = new THREE.Vector3(), tint = new THREE.Color();

// Give every part the same attributes, so any two of them can be merged.
function normalise(source, color) {
  const geometry = source.index ? source : source.clone().setIndex([...Array(source.attributes.position.count).keys()]);
  const count = geometry.attributes.position.count;
  if (!geometry.attributes.uv) geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  if (!geometry.attributes.color) {
    tint.set(color ?? 0xffffff);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  for (const name of Object.keys(geometry.attributes)) {
    if (!['position', 'normal', 'uv', 'color'].includes(name)) geometry.deleteAttribute(name);
  }
  return geometry;
}

export function place(geometry, {x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1} = {}) {
  return geometry.applyMatrix4(matrix.compose(position.set(x, y, z), rotation.setFromEuler(euler.set(rx, ry, rz)), scale.set(sx, sy, sz)));
}

export function mergeParts(parts) {
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

// `detail` below 1 makes round parts coarser, for phones.
export function createKit(materials, detail = 1) {
  const around = segments => Math.max(6, Math.round(segments * detail));
  const groups = new Map(Object.keys(materials).map(name => [name, []]));
  const kit = {
    // `color` tints this part; `at` moves it. Parts must not be reused after they are added.
    add(name, geometry, at, color) {
      groups.get(name).push(place(normalise(geometry, color), at));
      return kit;
    },
    box: (name, x, y, z, w, h, d, color, at) => kit.add(name, new THREE.BoxGeometry(w, h, d), {x, y, z, ...at}, color),
    tube: (name, x, y, z, radius, height, color, segments = 12, at) =>
      kit.add(name, new THREE.CylinderGeometry(radius, radius, height, around(segments)), {x, y, z, ...at}, color),
    // A profile of [radius, height] pairs turned around the vertical axis.
    turn: (name, x, y, z, profile, color, segments = 20, at) =>
      kit.add(name, new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), around(segments)), {x, y, z, ...at}, color),
    // A flat panel showing one region of an atlas: region is [u0, v0, u1, v1].
    panel(name, w, h, region, at, color) {
      const geometry = new THREE.PlaneGeometry(w, h);
      const {uv} = geometry.attributes;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? region[2] : region[0], uv.getY(i) ? region[3] : region[1]);
      return kit.add(name, geometry, at, color);
    },
    build(root) {
      const meshes = {};
      for (const [name, parts] of groups) {
        if (!parts.length) continue;
        const mesh = new THREE.Mesh(mergeParts(parts), materials[name]);
        mesh.name = 'casino-' + name;
        root.add(mesh);
        meshes[name] = mesh;
      }
      groups.clear();
      return meshes;
    },
  };
  return kit;
}

// Bulbs around a rectangle. Each bulb is one step along the light strip, so a moving texture
// offset makes them run.
export function runBulbs(kit, x, y, z, w, h, across, up, size = .017) {
  const total = (across + up) * 2;
  for (let i = 0; i < total; i++) {
    let px, py;
    if (i < across) { px = -w / 2 + i / across * w; py = h / 2; }
    else if (i < across + up) { px = w / 2; py = h / 2 - (i - across) / up * h; }
    else if (i < across * 2 + up) { px = w / 2 - (i - across - up) / across * w; py = -h / 2; }
    else { px = -w / 2; py = -h / 2 + (i - across * 2 - up) / up * h; }
    const bulb = new THREE.OctahedronGeometry(size), {uv} = bulb.attributes;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (i % 4 + .5) / 4, .5);
    kit.add('bulbs', bulb, {x: x + px, y: y + py, z});
  }
}

export function canvasTexture(width, height, scaleBy, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scaleBy);
  canvas.height = Math.round(height * scaleBy);
  const context = canvas.getContext('2d');
  context.scale(scaleBy, scaleBy);
  draw(context, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = scaleBy < 1 ? 2 : 8;
  return texture;
}

// One running clock for a game round. Steps get 0..1, marks fire once, and finish() jumps to the
// end through every remaining step in order, so skipping always lands on the true final picture.
export function createTimeline() {
  let items = [], time = 0, length = 0, done = null;
  const order = (a, b) => a.start + a.span - (b.start + b.span);
  function run(to) {
    time = to;
    for (const item of items) {
      if (item.ended || time < item.start) continue;
      const u = item.span ? Math.min(1, (time - item.start) / item.span) : 1;
      if (u === 1) item.ended = true;
      item.step(u);
    }
    if (time >= length) {
      const finished = done;
      items = [];
      done = null;
      finished?.();
    }
  }
  return {
    get active() { return done !== null || items.length > 0; },
    get time() { return time; },
    start(onDone) { items = []; time = length = 0; done = onDone ?? null; },
    tween(start, span, step) {
      items.push({start, span, step, ended: false});
      items.sort(order);
      length = Math.max(length, start + span);
    },
    at(start, step) { this.tween(start, 0, step); },
    update(dt) { if (this.active) run(time + dt); },
    finish() { if (this.active) run(Infinity); },
    clear() { items = []; done = null; },
  };
}

export const clamp01 = value => Math.max(0, Math.min(1, value));
export const easeOut = u => 1 - (1 - u) ** 3;
export const easeInOut = u => u * u * (3 - 2 * u);
