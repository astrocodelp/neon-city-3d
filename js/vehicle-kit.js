// Every vehicle body and wheel, made by code: no model files. Metres, nose along +x, ground at y = 0,
// right-hand side (the kerb) at +z, wheel axles along z.
//
// What a vertex carries, besides position and normal:
//   color       linear RGB. Painted parts are white here: the paint comes from the material or the instance
//   carSurface  u8 x 4, 0 to 1 in the shader: roughness, metal, old lamp mark (.5 head, 1 tail), painted
//   carPart     u8 x 4, 0 to 1 in the shader: lamp id / 255, crumple, glass, extra
//               lamp id: LAMP below. crumple: 0 at wheels and roof, 1 at the corners.
//               extra: 1 a mirror (it can be knocked off), .5 the reversing lamp inside the tail lamp
import * as THREE from './three.module.js';
import { specOf } from './vehicle-classes.js';

export const LAMP = Object.freeze({ head: 1, tail: 2, brake: 3, left: 4, right: 5, beaconA: 6, beaconB: 7, sign: 8, rider: 9 });

// The first eight are the ones the city has always used, in that order.
export const PAINTS = Object.freeze([0x15181f, 0x7c0f22, 0x0d3d57, 0xb9bec6, 0x3a1a5c, 0x0f5a52, 0xb0491a, 0x454c58,
  0xe4e6e8, 0x8d949c, 0x090a0c, 0x173f86, 0xa3141c, 0xd8d3c6]);

// axles: x of the rear and the front one. tyre: width at the back and the front.
// paint: the only colour it comes in, or null for any of PAINTS. far: which shape stands in for it far away.
const shape = (axles, wheel, tyre, far, paint = null) => Object.freeze({ axles: Object.freeze(axles), wheel, tyre: Object.freeze(tyre), far, paint });
export const SHAPES = Object.freeze({
  NormalCar1: shape([-1.38, 1.42], 'car', [.23, .23], 'car'),
  NormalCar2: shape([-1.38, 1.42], 'car', [.23, .23], 'tall'),
  Compact: shape([-1.22, 1.25], 'car', [.2, .2], 'tall'),
  SUV: shape([-1.4, 1.42], 'car', [.26, .26], 'tall'),
  SportsCar: shape([-1.3, 1.36], 'car', [.3, .26], 'car'),
  SportsCar2: shape([-1.3, 1.36], 'car', [.29, .25], 'car'),
  Taxi: shape([-1.38, 1.42], 'car', [.23, .23], 'car', 0xe8a60c),
  Cop: shape([-1.38, 1.42], 'car', [.24, .24], 'car', 0x0d1626),
  Bike: shape([-.74, .71], 'bike', [.18, .13], 'bike'),
  BoxTruck: shape([-1.9, 2.3], 'heavy', [.5, .28], 'box', 0xdfe2e4),
  CityBus: shape([-2.2, 2.4], 'heavy', [.5, .29], 'box', 0x0f8a86),
  Ambulance: shape([-1.75, 1.85], 'heavy', [.24, .24], 'box', 0xeef0f0),
  FireTruck: shape([-1.95, 2.35], 'heavy', [.52, .3], 'box', 0xb00f14),
});
const known = model => (Object.hasOwn(SHAPES, model) ? model : 'NormalCar1');
export const shapeOf = model => SHAPES[known(model)];

/** Where the wheels go: { x, y, z, R, width, front, side }. side is 1 on the right (+z), -1 on the left. */
export function wheelsOf(model) {
  const { axles, tyre, wheel } = shapeOf(model), { R, W } = specOf({ model: known(model) }), list = [];
  axles.forEach((x, i) => {
    for (const side of wheel === 'bike' ? [1] : [-1, 1]) {
      list.push({ x, y: R, z: wheel === 'bike' ? 0 : side * (W / 2 - tyre[i] / 2 - .03), R, width: tyre[i], front: i === 1, side });
    }
  });
  return list;
}

// name: [r, g, b, roughness, metal, lamp id]
const LOOK = {
  paint: [1, 1, 1, .26, .35, 0], glass: [.02, .03, .04, .06, .6, 0], rubber: [.025, .025, .028, .75, .05, 0],
  alloy: [.55, .57, .6, .25, .9, 0], trim: [.03, .03, .034, .6, .1, 0],
};

/** Triangles with a look each, turned into a geometry at the end. */
class Mould {
  constructor() { this.tris = []; }
  tri(a, b, c, look) { this.tris.push([a, b, c, look]); }
  quad(a, b, c, d, look) { this.tri(a, b, c, look); this.tri(a, c, d, look); }
  box(x, y, z, l, h, w, look) {
    const p = (i, j, k) => [x + i * l / 2, y + j * h / 2, z + k * w / 2];
    for (const s of [1, -1]) {
      this.quad(p(s, -1, s), p(s, -1, -s), p(s, 1, -s), p(s, 1, s), look);
      this.quad(p(-s, s, 1), p(s, s, 1), p(s, s, -1), p(-s, s, -1), look);
      this.quad(p(-s, -1, s), p(s, -1, s), p(s, 1, s), p(-s, 1, s), look);
    }
  }
}

function finish({ tris }, crumple = () => 0) {
  const n = tris.length * 3, geometry = new THREE.BufferGeometry();
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), color = new Float32Array(n * 3);
  const surface = new Uint8Array(n * 4), part = new Uint8Array(n * 4);
  let i = 0;
  for (const [a, b, c, name] of tris) {
    const [r, g, bl, rough, metal, lamp, extra = 0] = LOOK[name];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], length = Math.hypot(...face) || 1;
    for (const p of [a, b, c]) {
      position.set(p, i * 3); normal.set(face.map(f => f / length), i * 3); color.set([r, g, bl], i * 3);
      surface.set([rough, metal, lamp === 1 ? .5 : lamp === 2 ? 1 : 0, name === 'paint' ? 1 : 0].map(x => Math.round(x * 255)), i * 4);
      part.set([lamp, Math.round(crumple(p) * 255), name === 'glass' ? 255 : 0, Math.round(extra * 255)], i * 4);
      i++;
    }
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setAttribute('carSurface', new THREE.BufferAttribute(surface, 4, true));
  geometry.setAttribute('carPart', new THREE.BufferAttribute(part, 4, true));
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}

/** detail 0: near, without wheels. 1: far, wheels baked in. The caller frees the geometry. */
export function buildBody(model, detail = 0) {
  const { L, W, H } = specOf({ model: known(model) }), m = new Mould(), low = detail ? 0 : .2;
  m.box(0, (H + low) / 2, 0, L, H - low, W, 'paint');
  return finish(m, ([x, y]) => (y < H / 2 && Math.abs(x) > L / 3 ? 1 : 0));
}

/** One far shape for several models, one metre long, wide and high: scale it to L x W x H of the class. */
export const FAR_KINDS = Object.freeze({ car: 'NormalCar1', tall: 'SUV', box: 'BoxTruck', bike: 'Bike' });
export function buildFar(kind) {
  const model = FAR_KINDS[kind], { L, W, H } = specOf({ model });
  return buildBody(model, 1).scale(1 / L, 1 / H, 1 / W);
}

/** kind: 'car' | 'heavy' | 'bike'. Radius 1, width 1, axle along z, the side one sees at +z. */
export function buildWheel(kind) {
  const m = new Mould(), N = 16, at = (i, r, z) => [r * Math.cos(i / N * 2 * Math.PI), r * Math.sin(i / N * 2 * Math.PI), z];
  for (let i = 0; i < N; i++) {
    m.quad(at(i, 1, .5), at(i, 1, -.5), at(i + 1, 1, -.5), at(i + 1, 1, .5), 'rubber');
    m.tri([0, 0, .5], at(i, 1, .5), at(i + 1, 1, .5), kind === 'bike' ? 'rubber' : 'alloy');
    m.tri([0, 0, -.5], at(i + 1, 1, -.5), at(i, 1, -.5), 'rubber');
  }
  return finish(m);
}
