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
  BoxTruck: shape([-1.9, 2.3], 'heavy', [.5, .28], 'box'),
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

// name: [r, g, b, roughness, metal, lamp id, extra]
const LOOK = {
  paint: [1, 1, 1, .26, .35], white: [.84, .85, .86, .3, .15], glass: [.02, .03, .04, .06, .6], gloss: [.012, .012, .015, .12, .3],
  trim: [.03, .03, .034, .6, .1], rubber: [.025, .025, .028, .75, .05], well: [.006, .006, .007, .95, 0], line: [.006, .006, .007, .9, 0],
  alloy: [.55, .57, .6, .25, .9], steel: [.3, .31, .33, .4, .8], chrome: [.74, .76, .79, .13, 1], plate: [.7, .71, .66, .5, 0],
  head: [1, .97, .9, .08, .1, LAMP.head], tail: [.5, .008, .016, .14, .1, LAMP.tail], brake: [.42, .006, .012, .2, .1, LAMP.brake],
  left: [.62, .2, .015, .2, 0, LAMP.left], right: [.62, .2, .015, .2, 0, LAMP.right], reverse: [.8, .82, .84, .12, .1, LAMP.tail, .5],
  beaconA: [.03, .14, .85, .12, 0, LAMP.beaconA], beaconB: [.75, .015, .03, .12, 0, LAMP.beaconB], sign: [1, .82, .42, .35, 0, LAMP.sign],
  post: [.075, .08, .085, .45, .2], mirror: [1, 1, 1, .26, .35, 0, 1], mirrorTrim: [.03, .03, .034, .6, .1, 0, 1],
  cyan: [.02, .42, .5, .35, .1], lime: [.5, .72, .04, .4, 0], green: [.01, .3, .13, .35, .1], hide: [.018, .017, .017, .62, 0],
  shirt: [.035, .045, .07, .8, 0, LAMP.rider], denim: [.02, .025, .035, .85, 0, LAMP.rider], helmet: [.7, .72, .75, .2, .2, LAMP.rider],
  visor: [.01, .012, .02, .08, .5, LAMP.rider], stripe: [.03, .6, .66, .5, 0, LAMP.rider],
};
const PAINTED = new Set(['paint', 'mirror']);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const lerp2 = (a, b, t = .5) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** y at x on a line of points [[x, y], ...] sorted by x. */
function along(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    if (x <= b[0]) return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
  }
  return points.at(-1)[1];
}

/** Triangles with a look each. Shapes that are laid onto the body find its surface with `cast`. */
/** Where a panel is compared with the body under it, within each of its cells. */
const PROBES = Array.from({ length: 25 }, (_, i) => [(i % 5) / 4, Math.floor(i / 5) / 4]);
class Mould {
  constructor() { this.tris = []; this.solid = null; }
  tri(a, b, c, look) {
    const n = cross(minus(b, a), minus(c, a));
    if (dot(n, n) > 1e-12) this.tris.push([a, b, c, look]);
  }
  quad(a, b, c, d, look) { this.tri(a, b, c, look); this.tri(a, c, d, look); }
  /** As quad, turned so that it is seen from `out`. */
  face(a, b, c, d, look, out) {
    if (dot(cross(minus(c, a), minus(d, b)), out) >= 0) this.quad(a, b, c, d, look); else this.quad(a, d, c, b, look);
  }
  /** Runs `make`, then adds the same mirrored to the other side. Right indicators become left ones. */
  both(make) {
    const from = this.tris.length;
    make();
    for (const [a, b, c, look] of this.tris.slice(from)) {
      this.tris.push([...[a, c, b].map(p => [p[0], p[1], -p[2]]), look === 'right' ? 'left' : look === 'beaconB' ? 'beaconA' : look]);
    }
  }
  /** x, y, z is the middle. slant moves the top along x, narrow scales the top. */
  box(x, y, z, l, h, w, look, { slant = 0, narrow = 1, bottom = true } = {}) {
    const p = (i, j, k) => [x + i * l / 2 * (j > 0 ? narrow : 1) + (j > 0 ? slant : 0), y + j * h / 2, z + k * w / 2 * (j > 0 ? narrow : 1)];
    for (const s of [1, -1]) {
      this.quad(p(s, -1, s), p(s, -1, -s), p(s, 1, -s), p(s, 1, s), look);
      if (s > 0 || bottom) this.quad(p(-s, s, 1), p(s, s, 1), p(s, s, -1), p(-s, s, -1), look);
      this.quad(p(-s, -1, s), p(s, -1, s), p(s, 1, s), p(-s, 1, s), look);
    }
  }
  /** A skin over rings of points, closed at both ends. For round and lumpy things. */
  hull(rings, look, { open = false } = {}) {
    const middle = ring => ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length, s[2] + p[2] / ring.length], [0, 0, 0]);
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1], b = rings[i], ma = middle(a), mb = middle(b);
      for (let j = 0; j < a.length; j++) {
        const k = (j + 1) % a.length, m = [a[j], a[k], b[k], b[j]], c = middle([ma, mb]);
        this.face(...m, look, minus(middle(m), c));
      }
    }
    if (open) return;
    for (const [ring, next] of [[rings[0], rings[1]], [rings.at(-1), rings.at(-2)]]) {
      const m = middle(ring), out = minus(m, middle(next));
      for (let j = 1; j < ring.length - 1; j++) {
        const t = [ring[0], ring[j], ring[j + 1]];
        if (dot(cross(minus(t[1], t[0]), minus(t[2], t[0])), out) < 0) t.reverse();
        this.tri(...t, look);
      }
    }
  }
  /** A round bar from a to b. */
  tube(a, b, ra, look, { rb = ra, sides = 6, open = false } = {}) {
    const d = unit(minus(b, a)), u = unit(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), v = cross(d, u);
    const ring = (p, r) => Array.from({ length: sides }, (_, i) => {
      const t = (i + .5) / sides * 2 * Math.PI, c = Math.cos(t) * r, s = Math.sin(t) * r;
      return [p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s];
    });
    this.hull([ring(a, ra), ring(b, rb)], look, { open });
  }

  /** From here on the shapes made so far are the surface that `cast` finds. */
  settle() { this.solid = this.tris.slice(); this.views = {}; }
  /** Makes the shapes since `from` part of that surface: a lens lies on its housing. */
  add(from) { this.solid.push(...this.tris.slice(from)); this.views = {}; }
  /** Looks at the settled surface along an axis: 'front', 'rear', 'side' (from the right) or 'top'. Gives { p, n } or null. */
  cast(view, u, v) {
    const [axis, sign, ui, vi] = { front: [0, 1, 2, 1], rear: [0, -1, 2, 1], side: [2, 1, 0, 1], top: [1, 1, 0, 2] }[view];
    const list = this.views[view] ??= this.solid.map(([a, b, c]) => {
      const n = unit(cross(minus(b, a), minus(c, a)));
      return { a, b, c, n, lu: Math.min(a[ui], b[ui], c[ui]), hu: Math.max(a[ui], b[ui], c[ui]), lv: Math.min(a[vi], b[vi], c[vi]), hv: Math.max(a[vi], b[vi], c[vi]) };
    }).filter(t => t.n[axis] * sign > .02);
    let best = null, depth = -Infinity;
    for (const t of list) {
      if (u < t.lu - 1e-6 || u > t.hu + 1e-6 || v < t.lv - 1e-6 || v > t.hv + 1e-6) continue;
      const { a, b, c } = t, area = (b[ui] - a[ui]) * (c[vi] - a[vi]) - (c[ui] - a[ui]) * (b[vi] - a[vi]);
      const s = ((u - a[ui]) * (c[vi] - a[vi]) - (c[ui] - a[ui]) * (v - a[vi])) / area;
      const r = ((b[ui] - a[ui]) * (v - a[vi]) - (u - a[ui]) * (b[vi] - a[vi])) / area;
      if (s < -1e-4 || r < -1e-4 || s + r > 1.0001) continue;
      const d = a[axis] + s * (b[axis] - a[axis]) + r * (c[axis] - a[axis]);
      if (d * sign > depth) { depth = d * sign; best = { d, n: t.n }; }
    }
    if (!best) return null;
    const p = [0, 0, 0];
    p[axis] = best.d; p[ui] = u; p[vi] = v;
    return { p, n: best.n };
  }
  /** As cast, but slides inward when the point lies past the edge of the body. */
  touch(view, u, v) {
    for (let i = 0, k = 1; i < 30; i++, k -= .012) {
      const hit = view === 'side' ? this.cast(view, u, v) : view === 'top' ? this.cast(view, u, v * k) : this.cast(view, u * k, v);
      if (hit) return hit;
    }
    return null;
  }
  /**
   * Lays a four-sided panel onto the body: corners [u, v] in order round the panel, in the axes of `view`
   * (front and rear: z, y. side: x, y. top: x, z). It follows the surface `lift` metres above it, with closed edges.
   */
  panel(view, corners, look, { lift = .008, nu = 1, nv = 1, edge = true, base = false } = {}) {
    const from = this.tris.length;
    const [a, b, c, d] = corners, at = (s, t) => [0, 1].map(i => lerp(lerp(a[i], b[i], s), lerp(d[i], c[i], s), t));
    const hits = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) hits.push(this.touch(view, ...at(i / nu, j / nv)));
    if (hits.some(h => !h)) return;
    // Between its corners a panel is flat and the body may bulge through: lift it by as much.
    const axis = { front: 0, rear: 0, side: 2, top: 1 }[view], sign = view === 'rear' ? -1 : 1, row = nu + 1;
    let more = 0;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const q = [hits[j * row + i], hits[j * row + i + 1], hits[(j + 1) * row + i + 1], hits[(j + 1) * row + i]];
        for (const [s, t] of PROBES) {
          const real = this.touch(view, ...at((i + s) / nu, (j + t) / nv)); if (!real) continue;
          const flat = [0, 1, 2].map(k => lerp(lerp(q[0].p[k], q[1].p[k], s), lerp(q[3].p[k], q[2].p[k], s), t));
          more = Math.max(more, (real.p[axis] - flat[axis]) * sign * Math.abs(real.n[axis]));
        }
      }
    }
    const up = lift + Math.min(more, .03);
    const P = hits.map(({ p, n }) => p.map((x, i) => x + n[i] * up)), Q = hits.map(({ p, n }) => p.map((x, i) => x - n[i] * .004));
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const k = j * row + i;
        this.face(P[k], P[k + 1], P[k + row + 1], P[k + row], look, hits[k].n);
      }
    }
    if (base) this.add(from);
    if (!edge) return;
    const middle = P.reduce((s, p) => s.map((x, i) => x + p[i] / P.length), [0, 0, 0]);
    const rim = (i, j) => this.face(P[i], P[j], Q[j], Q[i], look, minus(P[i].map((x, k) => (x + P[j][k]) / 2), middle));
    for (let i = 0; i < nu; i++) { rim(i, i + 1); rim(nv * row + i, nv * row + i + 1); }
    for (let j = 0; j < nv; j++) { rim(j * row, (j + 1) * row); rim(j * row + nu, (j + 1) * row + nu); }
  }
  /** For far shapes: one flat quad just in front of the body. corners: lower two, then upper two. */
  flag(view, corners, look, lift = .02) {
    const [axis, sign] = { front: [0, 1], rear: [0, -1], side: [2, 1] }[view];
    const depth = (p, q) => Math.max(...[0, .25, .5, .75, 1].map(t => (this.touch(view, lerp(p[0], q[0], t), lerp(p[1], q[1], t))?.p[axis] ?? -9 * sign) * sign)) + lift;
    const [a, b, c, d] = corners, low = depth(a, b), high = Math.max(depth(d, c), 2 * depth(lerp2(a, d), lerp2(b, c)) - low);
    const at = (p, x) => (axis ? [p[0], p[1], x * sign] : [x * sign, p[1], p[0]]), out = [0, 0, 0];
    out[axis] = sign;
    this.face(at(a, low), at(b, low), at(c, high), at(d, high), look, out);
  }
  /** A thin strip along points [u, v]: gaps between doors, mouldings, stripes. Bends where the body bends. */
  strip(view, points, width, look, lift = .007) {
    const [axis, sign] = { front: [0, 1], rear: [0, -1], side: [2, 1], top: [1, 1] }[view], list = [];
    const add = (p, q, depth) => {
      const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], [hp, hm, hq] = [p, m, q].map(k => this.touch(view, ...k));
      if (hp && hm && hq && depth < 3 && Math.abs(hm.p[axis] - (hp.p[axis] + hq.p[axis]) / 2) > .0025) { add(p, m, depth + 1); add(m, q, depth + 1); } else list.push([p, q]);
    };
    for (let i = 1; i < points.length; i++) add(points[i - 1], points[i], 0);
    for (const [p, q] of list) {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]), s = [-(q[1] - p[1]) / l * width / 2, (q[0] - p[0]) / l * width / 2];
      const four = [[p[0] + s[0], p[1] + s[1]], [q[0] + s[0], q[1] + s[1]], [q[0] - s[0], q[1] - s[1]], [p[0] - s[0], p[1] - s[1]]].map(k => this.touch(view, ...k));
      if (four.some(h => !h)) continue;
      const out = [0, 0, 0]; out[axis] = sign;
      this.face(...four.map(({ p: o, n }) => o.map((x, i) => x + n[i] * lift)), look, out);
    }
  }
}

/** Joins the triangles and rounds the normals where faces meet at a shallow angle. */
function finish({ tris }, crumple = () => 0) {
  const n = tris.length * 3, geometry = new THREE.BufferGeometry();
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), color = new Float32Array(n * 3);
  const surface = new Uint8Array(n * 4), part = new Uint8Array(n * 4), corners = new Map();
  const key = p => Math.round(p[0] * 1000) + 2e4 + 4e4 * (Math.round(p[1] * 1000) + 2e4 + 4e4 * (Math.round(p[2] * 1000) + 2e4));
  const faces = tris.map(([a, b, c]) => cross(minus(b, a), minus(c, a))), units = faces.map(unit);
  tris.forEach(([a, b, c], i) => {
    for (const p of [a, b, c]) { const k = key(p), list = corners.get(k); if (list) list.push(i); else corners.set(k, [i]); }
  });
  let i = 0;
  tris.forEach(([a, b, c, name], t) => {
    const [r, g, bl, rough, metal, lamp = 0, extra = 0] = LOOK[name];
    for (const p of [a, b, c]) {
      const sum = [0, 0, 0];
      for (const o of corners.get(key(p))) if (dot(units[o], units[t]) > .78) for (let k = 0; k < 3; k++) sum[k] += faces[o][k];
      position.set(p, i * 3); normal.set(unit(sum), i * 3); color.set([r, g, bl], i * 3);
      surface.set([rough, metal, lamp === LAMP.head ? .5 : lamp === LAMP.tail ? 1 : 0, PAINTED.has(name) ? 1 : 0].map(x => Math.round(x * 255)), i * 4);
      part.set([lamp, Math.round(crumple(p) * 255), name === 'glass' ? 255 : 0, Math.round(extra * 255)], i * 4);
      i++;
    }
  });
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setAttribute('carSurface', new THREE.BufferAttribute(surface, 4, true));
  geometry.setAttribute('carPart', new THREE.BufferAttribute(part, 4, true));
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}

// ---- the body -------------------------------------------------------------------------------------------

/**
 * The skin of a body: rings across the car, one per place along x, joined and closed at both ends.
 * deck: height along x. rows: [height, share of the half width] from the sill to the shoulder. A height of 0 or less
 * counts from the deck. roof: [share, crown] of the points on top. round, taper: the corners seen from above.
 * nose, tail: { bow, lean: [[y, metres back], ...] } bend the ends. skin(row, x) picks a look.
 */
function loft(m, d, far) {
  const { x0, x1, W, R, deck, sill, axles, rows, top, round = .5, taper = .14, nose = {}, tail = {}, crown = .025 } = d;
  const arch = d.arch ?? R + .045, edge = rows.length - 1, half = W / 2;
  const plan = x => { const t = Math.min(1, Math.min(x - x0, x1 - x) / round); return 1 - (1 - Math.sqrt(Math.max(0, 1 - (1 - t) ** 2))) * taper; };
  const bend = ([x, y, z]) => {
    const f = ease((x - x1 + .6) / .6), r = ease((x0 + .6 - x) / .6), k = (z / half) ** 2;
    return [x - f * ((nose.bow ?? .1) * k + (nose.lean ? along(nose.lean, y) : 0)) + r * ((tail.bow ?? .06) * k + (tail.lean ? along(tail.lean, y) : 0)), y, z];
  };
  const ring = (x, bare) => {
    const h = along(deck, x), w = half * plan(x);
    let lo = along(d.under ?? [[x0, sill + .08], [x0 + .5, sill], [x1 - .5, sill], [x1, sill + .02]], x), open = 0, swell = 0;
    for (const c of axles) {
      const q = arch * arch - (x - c) ** 2;
      if (!far && q > 1e-9 && !bare) { lo = Math.max(lo, R + Math.sqrt(q)); open = 1; }
      swell = Math.max(swell, Math.exp(-(((x - c) / (arch * 1.25)) ** 2)));
    }
    const wide = w * (1 - (d.flare ?? .018) * (1 - swell));
    let y = 0;
    const points = rows.map(([at, share], i) => {
      y = i ? Math.min(h - (edge - i) * .012, Math.max(at > 0 ? at : h + at, y + .016)) : lo;
      if (i === edge) y = h;
      return [x, y, wide * (open && share < .985 && i < 3 ? .985 : share)];
    });
    const c = crown * Math.min(1, (Math.min(x - x0, x1 - x) + .1) / .5);
    for (const share of top) points.push([x, h + c * (1 - (share / rows[edge][1]) ** 2), wide * share]);
    return points.map(bend);
  };
  const places = new Set([x0, x1, ...deck.map(p => p[0]), ...(d.cuts ?? [])]);
  for (const t of far ? [.35] : [.06, .24, .55, 1]) { places.add(x0 + round * t); places.add(x1 - round * t); }
  if (!far) {
    for (const c of axles) {
      const n = 8;
      for (let i = 0; i <= n; i++) places.add(c - (arch - .0005) * Math.cos(Math.PI * i / n));
      places.add(c - arch); places.add(c + arch);
    }
  }
  const X = [];
  for (const x of [...places].filter(p => p >= x0 && p <= x1).sort((a, b) => a - b)) {
    const near = X.length && x - X.at(-1) < (far ? .1 : .03), sharp = v => axles.some(c => Math.abs(Math.abs(v - c) - arch) < .001);
    if (!near || sharp(x) || x === x1 || d.cuts?.includes(x)) X.push(x);
  }
  const G = X.map(x => ring(x)), flip = p => [p[0], p[1], -p[2]], skin = d.skin ?? (j => (j < 1 ? 'trim' : 'paint'));
  for (let i = 1; i < X.length; i++) {
    const a = G[i - 1], b = G[i], x = (X[i - 1] + X[i]) / 2;
    for (let j = 1; j < a.length; j++) {
      if (j > edge && d.hidden && X[i - 1] >= d.hidden[0] && X[i] <= d.hidden[1]) continue;
      const look = skin(j - 1, x);
      m.quad(a[j - 1], b[j - 1], b[j], a[j], look);
      m.quad(flip(b[j - 1]), flip(a[j - 1]), flip(a[j]), flip(b[j]), look);
    }
    m.quad(flip(a[0]), flip(b[0]), b[0], a[0], 'well');
  }
  const shares = [1, ...top.map(s => s / rows[edge][1])], across = [...shares, ...shares.slice(0, -1).reverse().map(s => -s)];
  for (const [x, s] of [[x0, -1], [x1, 1]]) {
    const flat = ring(x), h = along(deck, x), c = crown * .2;
    const grid = flat.slice(0, edge + 1).map((p, j) => across.map(k => bend([x, j === edge ? h + c * (1 - k * k) : p[1], p[2] * k])));
    for (let j = 1; j < grid.length; j++) for (let k = 1; k < across.length; k++) m.face(grid[j - 1][k - 1], grid[j - 1][k], grid[j][k], grid[j][k - 1], skin(j - 1, x), [s, 0, 0]);
  }
  if (!far) {
    // Wheel wells are closed inside, so nobody sees through the car.
    for (const c of axles) {
      const z = half - (d.well ?? .34), n = 6, at = i => [c - arch * Math.cos(Math.PI * i / n), R + arch * Math.sin(Math.PI * i / n), z];
      m.both(() => {
        for (let i = 0; i < n; i++) m.tri(at(i + 1), at(i), [c, sill, z], 'well');
        m.tri(at(0), [c - arch, sill, z], [c, sill, z], 'well'); m.tri([c + arch, sill, z], at(n), [c, sill, z], 'well');
      });
    }
  }
  return { edgeAt: x => ring(x, true)[edge], half, edge };
}

/**
 * Windows and roof. posts: from the back, [x at the belt, x at the roof], one line per edge of a pane; panes: the look
 * between two posts. roof: heights along x. wide: half width of the roof as a share. bow: how far the screens bulge.
 */
function cabin(m, d, body, far) {
  const { posts, panes, roof, wide, bow = [.07, .11], drop = .055, belt = 'gloss', screens = ['glass', 'glass'] } = d.cab;
  const levels = far ? [0, 1] : [0, .07, .5, .87, 1], zt = d.W / 2 * wide, first = posts[0], last = posts.at(-1);
  const post = ([xb, xt]) => {
    const b = body.edgeAt(xb), y = along(roof, xt) - drop, narrow = 1 - .03 * ease((posts[1][1] + .5 - xt) / .8);
    return levels.map(v => [lerp(b[0], xt, v), lerp(b[1], y, v), lerp(b[2], zt * narrow, v) + (d.cab.bulge ?? .022) * 4 * v * (1 - v)]);
  };
  const lines = posts.map(post), flip = p => [p[0], p[1], -p[2]];
  for (let i = 1; i < lines.length; i++) {
    for (let j = 1; j < levels.length; j++) {
      const pane = panes[i - 1], look = far || pane === 'paint' ? pane : j === 1 ? belt : j === levels.length - 1 ? (d.cab.rail ?? 'paint') : pane;
      const q = [lines[i - 1][j - 1], lines[i][j - 1], lines[i][j], lines[i - 1][j]];
      m.quad(...q, look); m.quad(...q.map(flip).reverse(), look);
    }
  }
  const across = far ? [-1, 0, 1] : [-1, -.5, 0, .5, 1];
  const swell = x => lerp(-bow[0], bow[1], (x - first[1]) / (last[1] - first[1])) * .7;
  const screen = (line, s, sideways, look) => {
    const rows = line.map((p, j) => across.map(k => [p[0] + s * sideways * (1 - k * k) * (1 - .3 * levels[j]), p[1] + levels[j] * drop * (1 - k * k), p[2] * k]));
    for (let j = 1; j < rows.length; j++) for (let k = 1; k < across.length; k++) m.face(rows[j - 1][k - 1], rows[j - 1][k], rows[j][k], rows[j][k - 1], j === 1 && !far ? 'trim' : look, [s, .5, 0]);
  };
  screen(lines[0], -1, bow[0], screens[0]); screen(lines.at(-1), 1, bow[1], screens[1]);
  const tops = lines.map(l => { const p = l.at(-1); return across.map(k => [p[0] + swell(p[0]) * (1 - k * k), p[1] + drop * (1 - k * k), p[2] * k]); });
  const list = far ? [tops[0], tops.at(-1)] : tops;
  for (let i = 1; i < list.length; i++) for (let k = 1; k < across.length; k++) m.face(list[i - 1][k - 1], list[i - 1][k], list[i][k], list[i][k - 1], d.cab.top ?? 'paint', [0, 1, 0]);
}

/** How much a crash moves a point: most at the corners, nothing at the wheels, the roof and the floor. */
const crumpling = d => ([x, y, z]) => {
  const [rear, front] = d.axles, reach = x > 0 ? (x - front) / (d.x1 - front) : (rear - x) / (rear - d.x0);
  const end = ease(reach * 1.15), flank = .5 * ease((Math.abs(z) / (d.W / 2) - .55) / .4);
  const wheel = Math.min(...d.axles.map(a => Math.hypot(x - a, y - d.R))), free = ease((wheel - d.R * .9) / .3);
  const belt = along(d.deck, x), high = 1 - ease((y - belt + .05) / (d.soft ?? .3));
  return Math.max(end, flank) * free * high;
};

/** Eight-sided wheels without depth, for bodies far away. */
function farWheels(m, model, look = 'alloy') {
  for (const { x, y, z, R, width, side } of wheelsOf(model)) {
    const turn = (i, r, n, w) => [x + r * Math.cos((i + .5) / n * 2 * Math.PI), y + r * Math.sin((i + .5) / n * 2 * Math.PI), z + w];
    for (const s of shapeOf(model).wheel === 'bike' ? [1, -1] : [side]) {
      const w = s * (width / 2 + .045);
      for (const [r, n, kind, more] of [[R, 8, 'rubber', 0], [R * .64, 6, look, .012]]) {
        for (let i = 1; i < n - 1; i++) {
          const t = [turn(0, r, n, w + s * more), turn(i, r, n, w + s * more), turn(i + 1, r, n, w + s * more)];
          if (s < 0) t.reverse();
          m.tri(...t, kind);
        }
      }
      for (const i of [4, 5, 6]) m.face(turn(i, R, 8, w), turn(i + 1, R, 8, w), turn(i + 1, R, 8, w - s * width), turn(i, R, 8, w - s * width), 'rubber', [0, -1, 0]);
    }
  }
}

// ---- cars -----------------------------------------------------------------------------------------------

const row = (...rows) => rows;
/** The rows every car shares: sill, rocker, door, crease, shoulder, edge of the deck. */
const carRows = (sill, crease, { waist = .955, shoulder = .97, edge = .87 } = {}) =>
  row([sill, .88], [sill + .075, .955], [lerp(sill, crease, .48), waist], [crease, 1], [-.11, shoulder], [-.03, lerp(shoulder, edge, .45)], [0, edge]);

const saloon = {
  sill: .19, deck: [[-2.35, .93], [-2.24, 1], [-1.7, 1.02], [-1, .985], [.2, .95], [1, .915], [1.7, .83], [2.15, .74], [2.35, .655]],
  rows: carRows(.19, .7), top: [.46, 0], nose: { bow: .15, lean: [[.2, .07], [.34, .01], [.5, 0], [.68, .06], [.8, .12]] },
  tail: { bow: .08, lean: [[.2, .09], [.4, .01], [.6, 0], [.95, .05]] },
  cab: {
    posts: [[-1.86, -1.02], [-1.42, -.86], [-.24, -.27], [-.14, -.18], [.86, .09], [1.02, .18]], panes: ['paint', 'glass', 'gloss', 'glass', 'paint'],
    roof: [[-1.02, 1.385], [-.65, 1.44], [-.25, 1.46], [.18, 1.42]], wide: .68,
  },
  lamp: [[.44, .535], [.84, .56], [.84, .685], [.5, .635]], grille: [[-.38, .5], [.38, .5], [.42, .63], [-.42, .63]], bars: 3,
  intake: [[-.6, .255], [.6, .255], [.52, .375], [-.52, .375]], tailLamp: [[.36, .77], [.8, .75], [.8, .9], [.38, .875]],
  doors: [[[1, .3], [.98, .55], [.92, .87]], [[-.19, .3], [-.19, .91]], [[-1.08, .66], [-1.26, .93]]], handles: [[.0, .8], [-.98, .815]], mirror: [.74, 1.0],
};
const CARS = {
  NormalCar1: saloon,
  Taxi: saloon,
  // A two-door pursuit coupe: long bonnet, low roof that falls to the tail, one long door a side.
  Cop: {
    ...saloon, deck: [[-2.35, .96], [-2.24, 1.03], [-1.8, 1.02], [-1.2, .97], [.2, .925], [1, .9], [1.7, .835], [2.15, .755], [2.35, .665]], flare: .025,
    rows: carRows(.19, .69, { waist: .945, shoulder: .975, edge: .86 }),
    cab: {
      posts: [[-1.98, -.9], [-1.42, -.74], [-.78, -.62], [-.64, -.52], [.66, -.06], [.84, .04]], panes: ['paint', 'glass', 'paint', 'glass', 'paint'],
      roof: [[-.9, 1.33], [-.6, 1.385], [-.25, 1.405], [.04, 1.375]], wide: .66,
    },
    lamp: [[.42, .55], [.86, .575], [.85, .67], [.46, .645]], grille: [[-.42, .46], [.42, .46], [.4, .64], [-.4, .64]], bars: 1,
    tailLamp: [[.34, .8], [.83, .78], [.83, .9], [.36, .905]], bar: true,
    doors: [[[.86, .3], [.85, .55], [.78, .85]], [[-.72, .3], [-.78, .6], [-.74, .9]]], handles: [[-.56, .79]], mirror: [.6, .985], panel: [-.7, .84],
  },
  NormalCar2: {
    ...saloon, deck: [[-2.35, .93], [-2.26, 1], [-1.7, 1], [-1, .98], [.2, .95], [1, .915], [1.7, .83], [2.15, .74], [2.35, .655]],
    cab: {
      posts: [[-2.24, -1.94], [-2.04, -1.8], [-1.24, -1.14], [-1.13, -1.05], [-.24, -.27], [-.14, -.18], [.86, .09], [1.02, .18]], rails: [-1.75, .02],
      panes: ['paint', 'glass', 'gloss', 'glass', 'gloss', 'glass', 'paint'], roof: [[-1.94, 1.37], [-1.2, 1.425], [-.3, 1.44], [.18, 1.41]], wide: .7, bow: [.05, .11],
    },
    tailLamp: [[.5, .76], [.8, .74], [.8, .97], [.6, .95]], hatch: true,
  },
  Compact: {
    ...saloon, sill: .2, deck: [[-1.95, .9], [-1.88, 1], [-1.3, 1.01], [.2, .99], [.9, .965], [1.4, .87], [1.76, .77], [1.95, .68]], round: .5, taper: .17,
    rows: carRows(.2, .72), nose: { bow: .17, lean: [[.2, .06], [.34, .01], [.5, 0], [.68, .05], [.85, .12]] }, tail: { bow: .1, lean: [[.2, .07], [.45, 0], [.7, .01], [1, .05]] },
    cab: {
      posts: [[-1.86, -1.46], [-1.22, -1.1], [-.3, -.34], [-.19, -.24], [.86, .1], [1.02, .2]], panes: ['paint', 'glass', 'gloss', 'glass', 'paint'],
      roof: [[-1.46, 1.41], [-1.0, 1.485], [-.4, 1.52], [.2, 1.48]], wide: .71, bow: [.07, .1],
    },
    lamp: [[.42, .57], [.77, .59], [.77, .74], [.5, .7]], grille: [[-.34, .575], [.34, .575], [.38, .64], [-.38, .64]], bars: 1,
    intake: [[-.55, .26], [.55, .26], [.45, .42], [-.45, .42]], tailLamp: [[.5, .74], [.73, .72], [.73, .97], [.58, .96]], hatch: true,
    doors: [[[.92, .32], [.92, .6], [.88, .92]], [[-.24, .32], [-.24, .95]], [[-.96, .7], [-1.1, .96]]], handles: [[-.1, .84], [-.98, .86]], mirror: [.7, 1.05],
  },
  SUV: {
    ...saloon, sill: .29, deck: [[-2.37, 1.02], [-2.3, 1.1], [-1.5, 1.12], [.2, 1.1], [1.03, 1.07], [1.7, 1.02], [2.2, .95], [2.375, .85]], round: .42, taper: .12,
    rows: carRows(.29, .84, { waist: .96, edge: .88 }), nose: { bow: .12, lean: [[.3, .07], [.45, .01], [.65, 0], [.9, .05], [1.05, .1]] }, tail: { bow: .06, lean: [[.3, .06], [.55, 0], [1.1, .04]] },
    cab: {
      posts: [[-2.25, -2.04], [-1.98, -1.84], [-1.2, -1.16], [-1.08, -1.05], [-.17, -.21], [-.05, -.11], [.88, .22], [1.04, .31]], rails: [-1.8, .05],
      panes: ['paint', 'glass', 'gloss', 'glass', 'gloss', 'glass', 'paint'], roof: [[-2.04, 1.68], [-1.3, 1.735], [-.4, 1.745], [.31, 1.69]], wide: .73, bow: [.05, .09],
    },
    lamp: [[.49, .76], [.88, .785], [.88, .91], [.53, .88]], grille: [[-.42, .6], [.42, .6], [.45, .825], [-.45, .825]], bars: 3,
    intake: [[-.66, .34], [.66, .34], [.6, .45], [-.6, .45]], tailLamp: [[.6, .8], [.86, .78], [.86, 1.07], [.7, 1.06]], hatch: true, clad: .075,
    doors: [[[1, .42], [.98, .75], [.93, 1.02]], [[-.11, .42], [-.11, 1.05]], [[-1.03, .84], [-1.13, 1.06]]], handles: [[.05, .95], [-.92, .965]], mirror: [.76, 1.16],
  },
  SportsCar: {
    ...saloon, sill: .12, deck: [[-2.225, .8], [-2.12, .87], [-1.6, .895], [-1.1, .86], [.2, .8], [.9, .765], [1.36, .74], [1.9, .6], [2.225, .455]], round: .6, taper: .2,
    rows: carRows(.12, .6, { waist: .945, shoulder: .965, edge: .84 }), flare: .03, middle: true, nose: { bow: .22, lean: [[.12, .02], [.2, 0], [.36, .03], [.5, .12]] }, tail: { bow: .1, lean: [[.12, .16], [.35, .03], [.6, 0], [.9, .06]] },
    cab: {
      posts: [[-1.62, -.62], [-.98, -.46], [.7, -.06], [.88, .04]], panes: ['paint', 'glass', 'paint'],
      roof: [[-.62, 1.155], [-.25, 1.2], [.04, 1.175]], wide: .6, bow: [.06, .13], bulge: .03,
    },
    lamp: [[.5, .46], [.84, .52], [.83, .6], [.55, .53]], grille: [[-.5, .2], [.5, .2], [.42, .34], [-.42, .34]], bars: 0, vents: true, intake: null,
    tailLamp: [[.36, .69], [.82, .67], [.82, .76], [.38, .775]], bar: true, wing: true,
    doors: [[[.84, .22], [.87, .5], [.79, .72]], [[-.62, .24], [-.74, .55], [-.68, .79]]], handles: [[-.5, .7]], mirror: [.56, .87],
  },
};
CARS.SportsCar2 = {
  ...CARS.SportsCar, deck: [[-2.225, .87], [-2.13, .93], [-1.95, .9], [-1.2, .88], [.2, .82], [.9, .785], [1.36, .75], [1.9, .625], [2.225, .48]],
  cab: {
    posts: [[-2.0, -.7], [-1.42, -.56], [-.36, -.32], [-.27, -.25], [.72, -.02], [.9, .08]], panes: ['paint', 'glass', 'gloss', 'glass', 'paint'],
    roof: [[-.7, 1.15], [-.3, 1.2], [.08, 1.17]], wide: .62, bow: [.05, .12], bulge: .03,
  },
  lamp: [[.52, .49], [.85, .53], [.84, .62], [.54, .585]], grille: [[-.34, .28], [.34, .28], [.3, .42], [-.3, .42]], bars: 0, vents: false, sideIntake: true,
  tailLamp: [[.3, .75], [.82, .73], [.82, .815], [.32, .84]], wing: false,
};

/** A part of a four-sided panel, in shares of it. */
const within = ([a, b, c, d], s0, t0, s1, t1) => [[s0, t0], [s1, t0], [s1, t1], [s0, t1]].map(([s, t]) => [0, 1].map(i => lerp(lerp(a[i], b[i], s), lerp(d[i], c[i], s), t)));
const box4 = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

function carParts(m, d, model) {
  const { x0, x1, W } = d, half = W / 2, noseY = v => m.touch('front', 0, v), tailAt = v => m.touch('rear', 0, v).p[0];
  // Front: dark lamp housings with a light inside, grille, lower intake, plate.
  m.both(() => {
    m.panel('front', d.lamp, 'gloss', { nu: 5, nv: 2, lift: .008, base: true });
    m.panel('front', within(d.lamp, .05, .52, .94, .86), 'head', { nu: 4, lift: .006, edge: false });
    m.panel('front', within(d.lamp, .1, .12, .44, .4), 'head', { nu: 2, lift: .006, edge: false });
    m.panel('front', within(d.lamp, .56, .14, .92, .34), 'right', { nu: 2, lift: .006, edge: false });
    if (d.vents !== undefined) m.panel('front', [[.56, .2], [.84, .24], [.82, .36], [.6, .33]], 'well', { nu: 2, lift: .006 });
  });
  m.panel('front', d.grille, 'well', { nu: 4, nv: 2, lift: .006, base: true });
  for (let i = 0; i < d.bars; i++) m.panel('front', within(d.grille, .03, (i + .7) / (d.bars + .6), .97, (i + .7) / (d.bars + .6) + .1), 'chrome', { nu: 4, lift: .008, edge: false });
  if (d.intake) m.panel('front', d.intake, 'trim', { nu: 4, lift: .006 });
  const plate = d.intake ? lerp(d.intake[2][1], d.grille[0][1], .5) : d.grille[0][1] + .02;
  if (d.vents !== true) m.box(Math.max(noseY(plate - .04).p[0], noseY(plate + .04).p[0]) + .012, plate, 0, .024, .1, .48, 'plate');
  // Rear: lamps, reversing light, brake light, plate, bumper insert, exhausts.
  m.both(() => {
    m.panel('rear', d.tailLamp, 'gloss', { nu: 4, lift: .008, base: true });
    m.panel('rear', within(d.tailLamp, .06, .5, .95, .9), 'tail', { nu: 4, lift: .006, edge: false });
    m.panel('rear', within(d.tailLamp, .62, .12, .94, .36), 'right', { nu: 2, lift: .006, edge: false });
    m.panel('rear', within(d.tailLamp, .1, .12, .5, .36), 'reverse', { nu: 2, lift: .006, edge: false });
    m.tube([tailAt(d.sill + .12) - .012, d.sill + .1, half * .62], [tailAt(d.sill + .12) + .1, d.sill + .1, half * .62], .042, 'chrome', { sides: 7 });
  });
  const [low, high] = [d.tailLamp[0][1], d.tailLamp[3][1]];
  if (d.bar) m.panel('rear', box4(-d.tailLamp[0][0], lerp(low, high, .55), d.tailLamp[0][0], lerp(low, high, .9)), 'tail', { nu: 4, lift: .012 });
  const plateY = d.hatch ? low + .06 : low - .1;
  m.panel('rear', box4(-.33, plateY - .075, .33, plateY + .075), 'trim', { nu: 2, lift: .005 });
  m.box(tailAt(plateY) - .012, plateY, 0, .02, .1, .48, 'plate');
  m.panel('rear', [[-half * .66, d.sill + .06], [half * .66, d.sill + .06], [half * .74, d.sill + .2], [-half * .74, d.sill + .2]], 'trim', { nu: 4, lift: .006 });
  // Gaps between doors, bonnet and boot.
  const gap = .011;
  m.both(() => {
    for (const line of d.doors) m.strip('side', line, gap, 'line');
    m.strip('side', [d.doors[0][0], [d.doors.at(-1)[0][0], d.doors[0][0][1]]], gap, 'line');
    const w = half * .74, screen = d.cab.posts.at(-1)[0];
    m.strip('top', [[screen + .06, w], [lerp(screen, x1, .4), w * .97], [x1 - .36, w * .84]], gap, 'line');
    for (const [x, y] of d.handles) m.panel('side', box4(x - .09, y - .014, x + .09, y + .016), d.wing || d.sideIntake ? 'gloss' : 'chrome', { lift: .02 });
    // Mirror: arm, shell, glass, side indicator.
    const [mx, my] = d.mirror, mz = half + .035;
    m.box(mx, my - .075, half - .07, .08, .04, .18, 'mirrorTrim');
    m.box(mx, my, mz, .15, .125, .17, 'mirror', { slant: -.015, narrow: .86 });
    m.quad([mx - .083, my - .045, mz - .068], [mx - .083, my - .045, mz + .068], [mx - .09, my + .045, mz + .06], [mx - .09, my + .045, mz - .06], 'glass');
    m.face([mx + .081, my - .035, mz], [mx + .081, my - .035, mz + .075], [mx + .078, my - .01, mz + .072], [mx + .078, my - .01, mz], 'right', [1, 0, 0]);
    if (d.clad) {
      for (const c of d.axles) {
        const r = d.arch, n = 8, at = (i, q) => [c - q * Math.cos(Math.PI * i / n), d.R + q * Math.sin(Math.PI * i / n)];
        for (let i = 0; i < n; i++) m.panel('side', [at(i, r + .004), at(i + 1, r + .004), at(i + 1, r + d.clad), at(i, r + d.clad)], 'trim', { lift: .012, edge: false });
      }
    }
    if (d.sideIntake) m.panel('side', [[-.9, .5], [-.76, .46], [-.8, .7], [-.9, .74]], 'well', { nu: 1, nv: 2, lift: .008 });
  });
  m.strip('rear', d.hatch ? [[-half * .7, low - .14], [half * .7, low - .14]] : [[-half * .8, low - .03], [half * .8, low - .03]], gap, 'line');
  // Wipers, third brake light, aerial.
  const [wx, tx] = d.cab.posts.at(-1), base = along(d.deck, wx), roofY = along(d.cab.roof, tx), bowed = d.cab.bow?.[1] ?? .11;
  for (const z of [-.48, .08]) {
    const p = (z0, v) => [lerp(wx, tx, v) + bowed * (1 - (z0 / half) ** 2) * (1 - .3 * v) + .014, lerp(base, roofY, v) + .012, z0];
    m.tube(p(z, .06), p(z + .5, .17), .009, 'trim', { sides: 3, open: true });
  }
  const [bx, rx] = d.cab.posts[0], roofRear = along(d.cab.roof, rx);
  if (d.hatch) {
    m.box(rx - .05, roofRear - .02, 0, .18, .026, W * .55, 'paint', { slant: .01 });
    m.box(rx - .146, roofRear - .02, 0, .012, .018, .34, 'brake');
  } else {
    m.box(lerp(bx, rx, .86) - .056, lerp(along(d.deck, bx), roofRear, .86), 0, .02, .022, .3, 'brake');
    m.hull([[[rx + .28, 0, .022], [rx + .28, 0, -.022], [rx + .1, 0, -.022], [rx + .1, 0, .022]].map(([x, , z]) => [x, along(d.cab.roof, x) - .01, z]), [[rx + .12, .004], [rx + .12, -.004], [rx + .1, -.004], [rx + .1, .004]].map(([x, z]) => [x, along(d.cab.roof, x) + .055, z])], 'gloss');
  }
  if (d.cab.rails) {
    const [a, b] = d.cab.rails, z = half * d.cab.wide * .93, y = x => along(d.cab.roof, x) + .012;
    m.both(() => { m.tube([a, y(a), z], [lerp(a, b, .5), y(lerp(a, b, .5)) + .006, z], .016, 'trim', { sides: 4 }); m.tube([lerp(a, b, .5), y(lerp(a, b, .5)) + .006, z], [b, y(b), z], .016, 'trim', { sides: 4 }); });
  }
  if (d.wing) {
    m.box(-2.02, 1.07, 0, .3, .028, W * .8, 'gloss', { slant: -.012 });
    m.both(() => {
      m.box(-1.99, .97, .56, .13, .2, .022, 'gloss', { slant: -.03, bottom: false });
      m.box(-2.02, 1.085, W * .4 + .008, .32, .1, .014, 'gloss');
    });
  }
  if (d.vents !== undefined) {
    // Lower lip, side skirts and a finned undertray.
    m.both(() => { m.panel('side', box4(-.8, d.sill + .005, .84, d.sill + .06), 'gloss', { lift: .03, nu: 2 }); });
    for (const z of [-.24, .24]) m.box(x0 + .24, .17, z, .26, .1, .018, 'trim');
    m.strip('front', [[-.8, .15], [-.4, .15], [0, .15], [.4, .15], [.8, .15]], .03, 'gloss', .02);
  }
  if (model === 'Taxi') taxi(m, d); if (model === 'Cop') patrol(m, d);
}

function taxi(m, d) {
  const y = along(d.cab.roof, -.3);
  m.box(-.3, y + .012, 0, .26, .03, .72, 'trim');
  m.box(-.3, y + .093, 0, .2, .13, .64, 'sign', { narrow: .84, bottom: false });
  m.both(() => {
    for (let i = 0; i < 12; i++) for (const k of [0, 1]) if ((i + k) % 2) m.panel('side', box4(-.94 + i * .15, .82 + k * .045, -.79 + i * .15, .865 + k * .045), 'line', { lift: .005, edge: false });
  });
}
// Strokes of the letters on a patrol car's doors, in a cell of 1 by 1.
const LETTERS = {
  P: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, .48], [1, .48, 0, .48]], O: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0]],
  L: [[0, 1, 0, 0], [0, 0, 1, 0]], I: [[.5, 0, .5, 1]], C: [[1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0]], E: [[1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0], [0, .5, .8, .5]],
};
/** A word on both sides, each to be read from its own side. x is the middle, y the foot. */
function lettering(m, word, x, y, { w = .1, h = .15, space = .055, bold = .032, look = 'line' } = {}) {
  const step = w + space, from = -(word.length * step - space) / 2;
  const write = way => [...word].forEach((c, i) => {
    for (const [x0, y0, x1, y1] of LETTERS[c]) {
      const along = Math.hypot(x1 - x0, y1 - y0) || 1, ex = (x1 - x0) / along * bold / 2, ey = (y1 - y0) / along * bold / 2; // corners closed
      const u = v => x + way * (from + i * step + v);
      m.strip('side', [[u(x0 * w - ex), y + y0 * h - ey], [u(x1 * w + ex), y + y1 * h + ey]], bold, look, .008);
    }
  });
  const start = m.tris.length;
  write(-1);
  m.tris.push(...m.tris.splice(start).map(([a, b, c, l]) => [...[a, c, b].map(p => [p[0], p[1], -p[2]]), l]));
  write(1);
}
function patrol(m, d) {
  const y = along(d.cab.roof, -.25), nose = d.x1;
  // Light bar: a dark tray over the whole roof and a long lens a side.
  m.box(-.25, y + .035, 0, .24, .07, 1.16, 'trim');
  m.box(-.25, y + .122, 0, .24, .1, .16, 'gloss', { narrow: .9, bottom: false });
  m.both(() => {
    m.box(-.25, y + .13, .33, .27, .12, .46, 'beaconB', { narrow: .86, bottom: false });
    // Push bar: two uprights and a hoop round the lamps.
    m.box(nose + .005, .47, .3, .05, .4, .05, 'trim');
    m.tube([nose - .01, .34, .3], [nose - .1, .36, .74], .02, 'trim', { sides: 4, open: true });
    m.tube([nose - .01, .6, .3], [nose - .13, .58, .76], .02, 'trim', { sides: 4, open: true });
  });
  m.tube([nose, .58, -.3], [nose, .58, .3], .02, 'trim', { sides: 4, open: true });
  lettering(m, 'POLICE', .06, .5);
}

function car(m, model, far) {
  const spec = CARS[model], { L, W, R } = specOf({ model }), { axles } = shapeOf(model);
  const d = { ...spec, x0: -L / 2, x1: L / 2, L, W, R, axles, arch: R + .04, cuts: spec.cab.posts.map(p => p[0]) };
  d.hidden = [d.cuts[0] + .25, d.cuts.at(-1) - .1];
  if (d.middle) d.cuts = [...d.cuts, -.7, -.3, .15, .5];
  if (L !== spec.L && model === 'Cop') d.deck = spec.deck.map(([x, y]) => [Math.abs(x) > 2.3 ? Math.sign(x) * L / 2 : x, y]);
  const white = spec.panel ?? null;
  if (white) d.cuts = [...d.cuts, ...white];
  d.skin = (j, x) => (j === 0 ? 'trim' : white && j < 5 && x > white[0] && x < white[1] ? 'white' : d.clad && j === 1 && x > d.axles[0] && x < d.axles[1] ? 'trim' : 'paint');
  if (far) {
    d.rows = [spec.rows[0], spec.rows[3], spec.rows.at(-1)]; d.top = [0]; d.cuts = [d.cuts[0], d.cuts.at(-1)]; d.skin = () => 'paint';
    d.deck = [spec.deck[0], spec.deck[1], along2(spec.deck, d.cuts[0]), along2(spec.deck, d.cuts[1]), spec.deck.at(-2), spec.deck.at(-1)].map(([x, y]) => [Math.abs(x) > 2.3 ? Math.sign(x) * L / 2 : x, y]);
    d.hidden = [d.cuts[0] - .01, d.cuts[1] + .01];
    const p = spec.cab.posts; d.cab = { ...spec.cab, posts: [p[0], p[1], p.at(-2), p.at(-1)], panes: ['paint', 'glass', 'paint'] };
  }
  const body = loft(m, d, far);
  m.settle();
  if (!far) { carParts(m, d, model); cabin(m, d, body, false); return d; }
  cabin(m, d, body, true);
  m.both(() => {
    m.flag('front', d.lamp, 'head'); m.flag('rear', d.tailLamp, 'tail');
    if (model === 'Cop') m.flag('side', box4(d.panel[0], .3, d.panel[1], .86), 'white');
  });
  if (model === 'Taxi') m.box(-.3, 1.54, 0, .22, .16, .66, 'sign', { bottom: false });
  if (model === 'Cop') m.both(() => m.box(-.25, 1.5, .3, .24, .17, .58, 'beaconB', { bottom: false }));
  farWheels(m, model);
  return d;
}
const along2 = (points, x) => [x, along(points, x)];

// ---- trucks, bus, vans ----------------------------------------------------------------------------------

/** A box along x with its long edges cut off, so that they catch the light. */
function crate(m, xa, xb, y0, y1, half, look, cut = .06) {
  const ring = x => [[y0, half - .02], [y1 - cut, half], [y1, half - cut], [y1, cut - half], [y1 - cut, -half], [y0, .02 - half]].map(([y, z]) => [x, y, z]);
  m.hull([ring(xa), ring(xb)], look);
}
/** A window: black rubber with glass on it. Corners as for panel. */
function pane(m, view, u0, v0, u1, v1, { nu = 1, rim = .035, slant = 0 } = {}) {
  const at = (r, s) => [[u0 + r, v0 + r], [u1 - r, v0 + r], [u1 - r - s, v1 - r], [u0 + r, v1 - r]];
  m.panel(view, at(0, slant), 'gloss', { nu, lift: .01, base: true, edge: false });
  m.panel(view, at(rim, slant), 'glass', { nu, lift: .006, edge: false });
}
/** An upright windscreen, narrower at the top. */
function screen(m, low, high, y0, y1) {
  const at = r => [[-low + r, y0 + r], [low - r, y0 + r], [high - r, y1 - r], [-high + r, y1 - r]];
  m.panel('front', at(0), 'gloss', { nu: 4, nv: 2, lift: .01, base: true, edge: false });
  m.panel('front', at(.045), 'glass', { nu: 4, nv: 2, lift: .006, edge: false });
  for (const z of [-.62, .12]) {
    const [a, b] = [m.touch('front', z, y0 + .06), m.touch('front', z + .6, y0 + .16)].map(h => [h.p[0] + .02, h.p[1], h.p[2]]);
    m.tube(a, b, .011, 'trim', { sides: 3, open: true });
  }
}
/** The tall kind of mirror on two arms. */
function bigMirror(m, x, y, z, h = .42) {
  m.both(() => {
    m.box(x, y, z, .1, h, .13, 'mirrorTrim', { narrow: .9 });
    m.quad([x - .054, y - h * .4, z - .05], [x - .054, y - h * .4, z + .05], [x - .054, y + h * .4, z + .045], [x - .054, y + h * .4, z - .045], 'glass');
    m.box(x - .02, y + h * .3, z - .1, .04, .03, .16, 'mirrorTrim'); m.box(x - .02, y - h * .3, z - .1, .04, .03, .16, 'mirrorTrim');
  });
}
const heavyFront = (m, y, z0, z1, h = .16) => m.both(() => {
  const lamp = box4(z0, y, z1, y + h);
  m.panel('front', lamp, 'gloss', { nu: 2, lift: .01, base: true });
  m.panel('front', within(lamp, .06, .14, .66, .86), 'head', { nu: 2, lift: .006, edge: false });
  m.panel('front', within(lamp, .72, .14, .95, .86), 'right', { lift: .006, edge: false });
});
const heavyRear = (m, x, y, z, w = .34) => m.both(() => {
  m.box(x, y, z, .05, .15, w, 'gloss');
  const p = (a, b, look) => m.face([x - .031, y - .055, z + a * w], [x - .031, y - .055, z + b * w], [x - .031, y + .055, z + b * w], [x - .031, y + .055, z + a * w], look, [-1, 0, 0]);
  p(-.46, -.2, 'reverse'); p(-.17, .2, 'tail'); p(.23, .46, 'right');
});
const base = model => {
  const { L, W, H, R } = specOf({ model });
  return { L, W, H, R, axles: shapeOf(model).axles, x0: -L / 2, x1: L / 2, soft: .9 };
};

/** Cab with an upright front: truck and fire engine. It ends at x = back. */
function cab(m, d, back, width, height, { front, belt = 1.3, look = 'paint', far = false }) {
  const x1 = front, W = width, rows = [[d.sill, .95], [d.sill + .2, .98], [belt - .3, 1], [belt, 1], [-.36, .955], [-.09, .93], [0, .85]];
  loft(m, {
    x0: back, x1, W, R: d.R, axles: [d.axles[1]], arch: d.R + .07, sill: d.sill, flare: 0, round: .3, taper: .1, crown: .02, well: .45,
    deck: [[back, height], [x1 - .55, height], [x1 - .22, height - .05], [x1, height - .16]], rows: far ? [rows[0], rows[3], rows[6]] : rows, top: [0],
    nose: { bow: .12, lean: [[.4, .03], [.6, 0], [belt - .1, .015], [height, .3]] }, tail: { bow: 0 }, cuts: far ? [] : [x1 - .9],
    skin: j => (far ? 'paint' : j < 1 ? 'trim' : j === 1 && look === 'paint' ? 'trim' : look),
  }, far);
}

function truck(m, model, far) {
  const d = { ...base(model), sill: .4, deck: [[-3.7, 1], [1.7, 1], [1.8, 1.4], [3.7, 1.3]] }, half = d.W / 2;
  cab(m, d, 1.78, 2.2, 2.42, { front: 3.7, far });
  crate(m, -3.66, 1.66, 1.0, 3.05, half, 'white', .07);
  m.settle();
  if (far) {
    m.flag('front', box4(-.92, 1.4, .92, 2.2), 'glass');
    m.both(() => { m.flag('side', box4(2.1, 1.4, 3.25, 2.1), 'glass'); m.flag('front', box4(.6, .66, 1, .84), 'head'); });
    m.box(-.9, .84, 0, 5.4, .3, 1.7, 'trim'); m.both(() => m.box(-3.63, .86, .85, .06, .16, .34, 'tail')); farWheels(m, model, 'steel'); return d;
  }
  screen(m, .97, .86, 1.34, 2.2);
  m.panel('front', box4(-.62, .92, .62, 1.2), 'well', { nu: 2, lift: .008, base: true });
  for (const y of [.96, 1.04, 1.12]) m.panel('front', box4(-.58, y, .58, y + .03), 'steel', { nu: 2, lift: .006, edge: false });
  heavyFront(m, .64, .62, 1.0);
  m.box(m.touch('front', 0, .52).p[0] + .012, .52, 0, .02, .1, .48, 'plate');
  m.both(() => {
    pane(m, 'side', 2.16, 1.36, 3.22, 2.12, { slant: .16 });
    m.strip('side', [[2.06, .62], [2.06, 2.2]], .012, 'line'); m.strip('side', [[3.34, 1], [3.32, 1.4], [3.12, 2.2]], .012, 'line');
    m.panel('side', box4(2.12, 1.2, 2.3, 1.235), 'trim', { lift: .025 });
    m.box(2.95, .52, 1.06, .42, .05, .1, 'steel');
    // Edges, panel joints and a stripe on the load box.
    for (const x of [-3.62, 1.62]) m.panel('side', box4(x - .035, 1.02, x + .035, 2.97), 'alloy', { lift: .008 });
    m.panel('side', box4(-3.58, 1.02, 1.58, 1.1), 'alloy', { lift: .008 });
    for (const x of [-2.6, -1.6, -.6, .4]) m.strip('side', [[x, 1.12], [x, 2.96]], .014, 'line');
    m.panel('side', [[-3.4, 1.3], [-.4, 1.3], [.1, 1.62], [-3.4, 1.62]], 'cyan', { lift: .007, edge: false });
    m.panel('side', [[-.2, 1.3], [.1, 1.3], [.6, 1.62], [.3, 1.62]], 'cyan', { lift: .007, edge: false });
    // Frame, side guards, mudguards.
    m.box(-.95, .86, .42, 5.4, .24, .09, 'trim');
    for (const y of [.55, .76]) m.box(.2, y, 1.06, 2.5, .09, .035, 'steel');
    for (const x of [-.7, .6]) m.box(x, .74, 1.0, .06, .46, .06, 'trim');
    m.box(-1.9, .985, .84, 1.3, .03, .56, 'trim'); m.box(-2.6, .8, .84, .03, .36, .56, 'trim'); m.box(-1.2, .8, .84, .03, .36, .56, 'trim');
  });
  m.tube([.0, .68, .72], [1.1, .68, .72], .25, 'alloy', { sides: 8 });
  // Rear: roll-up door, beam with lamps, bar.
  m.panel('rear', box4(-1.02, 1.08, 1.02, 2.92), 'white', { lift: .012, base: true });
  for (let i = 1; i < 7; i++) m.strip('rear', [[-1.02, 1.08 + i * .262], [1.02, 1.08 + i * .262]], .014, 'line');
  m.box(-3.69, 1.24, 0, .025, .05, .3, 'chrome'); m.box(-3.6, .86, 0, .12, .2, 2.16, 'trim'); m.box(-3.62, .56, 0, .08, .1, 1.9, 'steel');
  m.both(() => m.box(-3.55, .7, .6, .06, .26, .06, 'trim'));
  heavyRear(m, -3.68, .86, .82); m.box(-3.67, .86, 0, .02, .1, .48, 'plate');
  m.panel('rear', box4(-.3, 2.955, .3, 2.98), 'brake', { lift: .012 });
  // The deflector that leads the air over the box.
  m.hull([[[1.95, 2.42, -.92], [1.95, 2.42, .92], [1.95, 2.92, .8], [1.95, 2.92, -.8]], [[2.95, 2.4, -.8], [2.95, 2.4, .8], [2.75, 2.5, .72], [2.75, 2.5, -.72]]], 'paint');
  bigMirror(m, 3.42, 1.78, 1.22);
  return d;
}

function bus(m, model, far) {
  const d = { ...base(model), sill: .3 }, half = d.W / 2, top = 3.0;
  d.deck = [[-4.3, top - .12], [-4.18, top], [3.95, top], [4.16, top - .04], [4.3, top - .14]];
  const rows = [[.3, .955], [.52, .985], [1.02, 1], [1.12, 1], [2.52, .985], [-.1, .965], [-.02, .93], [0, .86]];
  loft(m, {
    ...d, rows: far ? [rows[0], rows[3], rows[7]] : rows, top: [0], arch: d.R + .06, flare: 0, round: .28, taper: .09, well: .45, crown: .02,
    nose: { bow: .1, lean: [[.3, .02], [.6, 0], [1.1, .01], [3, .14]] }, tail: { bow: .04, lean: [[.3, .06], [.7, 0], [3, .05]] },
    cuts: far ? [] : [-1.2, 0, 1.2], skin: j => (far ? 'paint' : j === 0 ? 'trim' : j === 3 ? 'post' : 'paint'),
  }, far);
  m.settle();
  if (far) {
    m.flag('front', box4(-1, 1.1, 1, 2.5), 'glass'); m.flag('front', box4(-.8, 2.58, .8, 2.82), 'sign');
    m.both(() => {
      m.flag('side', box4(-4.05, 1.15, 4.0, 2.5), 'glass');
      m.flag('front', box4(.66, .66, 1.04, .84), 'head'); m.flag('rear', box4(.8, .9, 1.04, 1.3), 'tail');
    });
    farWheels(m, model, 'steel'); return d;
  }
  // Front: one tall screen, lit strip above it, lamps, bumper.
  m.panel('front', [[-1.06, 1.0], [1.06, 1.0], [.95, 2.85], [-.95, 2.85]], 'gloss', { nu: 4, nv: 3, lift: .008, base: true });
  m.panel('front', [[-1.0, 1.1], [1.0, 1.1], [.92, 2.5], [-.92, 2.5]], 'glass', { nu: 4, nv: 2, lift: .006, edge: false });
  for (const [a, b] of [[-.86, -.6], [-.54, .86]]) m.panel('front', box4(a, 2.6, b, 2.8), 'sign', { nu: 2, lift: .006, edge: false });
  heavyFront(m, .66, .62, 1.06, .17);
  m.panel('front', box4(-.98, .36, .98, .54), 'trim', { nu: 4, lift: .02 });
  m.strip('front', [[-.56, .92], [.56, .92]], .03, 'cyan', .008);
  m.box(m.touch('front', 0, .72).p[0] + .012, .72, 0, .02, .1, .48, 'plate');
  for (const z of [-.7, .1]) m.tube([4.33 - .1 * (z / half) ** 2, 1.14, z], [4.3 - .1 * (z / half) ** 2, 1.26, z + .62], .012, 'trim', { sides: 3, open: true });
  // Sides: panes with black posts between them, doors at the kerb.
  const door = (x0, x1) => {
    m.panel('side', box4(x0, .42, x1, 2.56), 'gloss', { nv: 3, lift: .012, base: true });
    const mid = (x0 + x1) / 2;
    for (const [a, b] of [[x0 + .05, mid - .025], [mid + .025, x1 - .05]]) m.panel('side', box4(a, .52, b, 2.44), 'glass', { nv: 3, lift: .006, edge: false });
    m.tube([mid - .07, 1.0, half + .03], [mid - .07, 1.7, half + .03], .014, 'lime', { sides: 4 });
    m.tube([mid + .07, 1.0, half + .03], [mid + .07, 1.7, half + .03], .014, 'lime', { sides: 4 });
  };
  const row = list => list.forEach(([a, b]) => { m.panel('side', box4(a, 1.17, b, 2.46), 'glass', { lift: .006, edge: false }); m.strip('side', [[a + .06, 2.37], [b - .06, 2.37]], .035, 'sign', .018); });
  // The left side first, while there are no doors to lie on.
  const from = m.tris.length;
  row([[-4.08, -3.1], [-3.02, -1.9], [-1.82, -.7], [-.62, .5], [.58, 1.7], [1.78, 2.9], [2.98, 3.98]]);
  for (const t of m.tris.splice(from)) m.tris.push([...[t[0], t[2], t[1]].map(p => [p[0], p[1], -p[2]]), t[3]]);
  door(3.0, 3.95); door(-.6, .6);
  row([[-4.08, -3.1], [-3.02, -1.9], [-1.82, -.68], [.68, 1.78], [1.86, 2.92]]);
  m.both(() => {
    m.strip('side', [[-4.1, 1.06], [-2.9, 1.06], [2.9, 1.06]], .045, 'cyan', .008);
    for (const x of [-3.3, .9]) m.strip('side', [[x, .55], [x, 1.0]], .012, 'line');
    m.strip('side', [[-4.05, 2.72], [3.95, 2.72]], .02, 'line', .011);
    // Rear lamps, one above the other.
    const lamp = box4(.84, .82, 1.06, 1.5);
    m.panel('rear', lamp, 'gloss', { nv: 2, lift: .008, base: true });
    m.panel('rear', within(lamp, .12, .46, .88, .95), 'tail', { nv: 2, lift: .006, edge: false });
    m.panel('rear', within(lamp, .12, .26, .88, .42), 'right', { lift: .006, edge: false }); m.panel('rear', within(lamp, .12, .06, .88, .22), 'reverse', { lift: .006, edge: false });
  });
  pane(m, 'rear', -.86, 1.62, .86, 2.5, { nu: 2 });
  m.panel('rear', box4(-.7, .74, .7, 1.4), 'trim', { nu: 2, lift: .008, base: true });
  for (let i = 0; i < 5; i++) m.panel('rear', box4(-.64, .8 + i * .115, .64, .85 + i * .115), 'well', { nu: 2, lift: .006, edge: false });
  m.panel('rear', box4(-1, .36, 1, .56), 'trim', { nu: 2, lift: .02 });
  m.box(-4.35, .64, 0, .02, .1, .48, 'plate'); m.panel('rear', box4(-.3, 2.62, .3, 2.66), 'brake', { lift: .012 });
  // Roof: cooling unit and battery pack.
  crate(m, -3.1, -.9, 2.98, 3.1, .82, 'white', .05); crate(m, .3, 2.6, 2.98, 3.09, .78, 'white', .05);
  for (const x of [-2.5, -1.5]) m.box(x, 3.1, 0, .5, .014, .9, 'well', { bottom: false });
  m.both(() => {
    m.box(4.2, 2.02, half + .075, .1, .4, .14, 'mirrorTrim', { narrow: .9 }); m.box(4.12, 2.26, half + .02, .14, .05, .1, 'mirrorTrim');
    m.quad([4.147, 1.86, half + .02], [4.147, 1.86, half + .13], [4.147, 2.18, half + .125], [4.147, 2.18, half + .025], 'glass');
  });
  return d;
}

/** The body behind a cab, with its own wheel arches: ambulance and fire engine. */
function trunk(m, d, xa, xb, y0, y1, look, far) {
  const rows = [[y0, .97], [y0 + .1, .99], [1.12, 1], [y1 - .4, 1], [-.07, 1], [0, .94]];
  loft(m, {
    x0: xa, x1: xb, W: d.W, R: d.R, axles: [d.axles[0]], arch: d.R + .06, sill: y0, under: [[xa, y0], [xb, y0]], flare: 0, round: .05, taper: .03, crown: .012, well: .45,
    deck: [[xa, y1], [xb, y1]], rows: far ? [rows[0], rows[2], rows[5]] : rows, top: [0], nose: { bow: 0 }, tail: { bow: 0 }, skin: j => (!far && j < 1 ? 'trim' : look),
  }, far);
}

function ambulance(m, model, far) {
  const d = { ...base(model), sill: .32 }, half = d.W / 2;
  const front = {
    ...saloon, x0: .8, x1: 2.95, W: 1.98, R: d.R, axles: [d.axles[1]], arch: d.R + .05, sill: .32, round: .4, taper: .13, flare: .012,
    deck: [[.8, 1.3], [1.7, 1.28], [2.1, 1.22], [2.5, 1.12], [2.8, 1.0], [2.95, .86]], rows: carRows(.32, .84, { waist: .97, shoulder: .98, edge: .9 }), top: [.46, 0],
    nose: { bow: .15, lean: [[.32, .05], [.5, 0], [.8, .01], [1.1, .12]] }, tail: { bow: 0 },
    cab: { posts: [[.82, .86], [.98, 1.0], [1.94, 1.4], [2.1, 1.5]], panes: ['paint', 'glass', 'paint'], roof: [[.86, 2.06], [1.5, 2.0]], wide: .76, bow: [0, .13] },
  };
  front.cuts = front.cab.posts.map(p => p[0]); front.hidden = [.79, 2.0];
  if (far) { front.rows = [front.rows[0], front.rows[3], front.rows.at(-1)]; front.top = [0]; front.deck = [[.8, 1.3], [2.1, 1.22], [2.95, .9]]; front.cuts = [.82, 2.1]; front.hidden = [.79, 2.12]; front.skin = () => 'paint'; }
  d.deck = [[-2.95, 1.2], ...front.deck];
  const body = loft(m, front, far);
  trunk(m, d, -2.9, .92, .42, 2.42, 'paint', far);
  m.settle();
  const blocks = lift => m.both(() => {
    const n = far ? 4 : 9, w = 3.7 / n;
    for (let i = 0; i < n; i++) m.panel('side', box4(-2.84 + i * w, 1.02, -2.84 + (i + 1) * w, 1.3), i % 2 ? 'lime' : 'green', { lift, edge: false });
  });
  if (far) {
    blocks(.01); cabin(m, front, body, true);
    m.both(() => {
      m.flag('front', box4(.55, .72, .88, .92), 'head'); m.flag('rear', box4(.84, .8, 1.0, 1.3), 'tail');
      m.box(.72, 2.48, .42, .3, .13, .8, 'beaconB', { bottom: false });
    });
    farWheels(m, model, 'alloy'); return d;
  }
  blocks(.007); cabin(m, front, body, false);
  heavyFront(m, .74, .5, .83, .16);
  m.panel('front', box4(-.42, .68, .42, .88), 'well', { nu: 4, nv: 2, lift: .01, base: true });
  for (const y of [.72, .8]) m.panel('front', box4(-.4, y, .4, y + .03), 'chrome', { nu: 4, lift: .006, edge: false });
  m.panel('front', [[-.76, .38], [.76, .38], [.7, .52], [-.7, .52]], 'trim', { nu: 4, lift: .008 });
  m.box(m.touch('front', 0, .6).p[0] + .012, .6, 0, .02, .1, .48, 'plate');
  m.both(() => {
    m.panel('side', [[.96, 1.02], [1.94, 1.02], [1.88, 1.16], [.96, 1.16]], 'green', { nv: 2, lift: .01, edge: false });
    m.strip('side', [[2.06, .5], [2.02, .9], [2.0, 1.16]], .012, 'line'); m.panel('side', box4(1.0, .93, 1.18, .96), 'trim', { lift: .02 });
    m.box(1.86, 1.52, 1.12, .12, .3, .12, 'mirrorTrim', { narrow: .88 }); m.box(1.84, 1.38, 1.02, .06, .04, .16, 'mirrorTrim');
    m.quad([1.796, 1.4, 1.07], [1.796, 1.4, 1.17], [1.8, 1.64, 1.165], [1.8, 1.64, 1.075], 'glass');
    pane(m, 'side', -1.0, 1.52, -.1, 2.1);
    m.panel('side', box4(-2.84, .53, -2.3, .58), 'cyan', { lift: .007, edge: false });
    for (const x of [-2.55, .6]) m.panel('side', box4(x - .1, 2.24, x + .1, 2.32), 'beaconB', { lift: .025 });
  });
  m.strip('side', [[-1.12, .56], [-1.12, 2.18], [.1, 2.18], [.1, .56]], .013, 'line'); m.strip('side', [[-1.12, 2.22], [.7, 2.22]], .03, 'alloy', .012);
  m.box(-.98, 1.42, half + .015, .05, .16, .03, 'trim'); m.box(-.5, .4, half - .06, 1.1, .04, .26, 'steel');
  // Rear doors.
  m.strip('rear', [[0, .6], [0, 2.3]], .014, 'line'); m.strip('rear', [[-.9, .6], [-.9, 2.3], [.9, 2.3], [.9, .6]], .014, 'line');
  m.both(() => {
    pane(m, 'rear', .12, 1.46, .8, 2.08);
    for (let i = 0; i < 3; i++) m.panel('rear', [[.06 + i * .28, .72], [.2 + i * .28, .72], [.34 + i * .28, 1.02], [.2 + i * .28, 1.02]], i % 2 ? 'green' : 'lime', { lift: .007, edge: false });
    m.box(-2.92, 1.22, .08, .035, .24, .03, 'trim');
    m.panel('rear', box4(.62, 2.33, .9, 2.4), 'beaconB', { lift: .02 });
  });
  m.panel('rear', box4(-.24, 2.33, .24, 2.37), 'brake', { lift: .012 });
  heavyRear(m, -2.92, .5, .8, .36); m.box(-2.9, .36, 0, .1, .08, 1.5, 'trim'); m.box(-2.92, .5, 0, .02, .1, .48, 'plate');
  // Light bar over the cab, air intake.
  m.box(.72, 2.44, 0, .26, .04, 1.7, 'trim');
  m.both(() => m.box(.72, 2.505, .5, .28, .09, .68, 'beaconB', { narrow: .88, bottom: false })); m.box(.72, 2.5, 0, .24, .08, .28, 'gloss', { bottom: false });
  m.hull([[[.93, 2.0, -.7], [.93, 2.0, .7], [.93, 2.4, .8], [.93, 2.4, -.8]], [[1.5, 2.0, -.6], [1.5, 2.0, .6], [1.32, 2.1, .56], [1.32, 2.1, -.56]]], 'paint');
  return d;
}

function fireEngine(m, model, far) {
  const d = { ...base(model), sill: .42, deck: [[-3.9, 1.2], [1.2, 1.2], [1.3, 1.5], [3.9, 1.4]] }, half = d.W / 2;
  cab(m, d, 1.16, 2.34, 2.62, { front: 3.8, belt: 1.42, look: 'paint', far });
  trunk(m, d, -3.84, 1.08, .5, 2.62, 'paint', far);
  m.settle();
  const ladder = (parts, sides) => {
    const a = [-3.7, 2.84], b = [2.9, 2.98];
    m.both(() => { m.tube([a[0], a[1], .3], [b[0], b[1], .3], .032, 'alloy', { sides }); m.tube([a[0], a[1] + .1, .3], [b[0], b[1] + .1, .3], .02, 'alloy', { sides }); });
    for (let i = 0; i < parts; i++) { const t = (i + .5) / parts, x = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t); m.box(x, y, 0, .035, .03, .58, 'alloy'); }
  };
  if (far) {
    m.flag('front', box4(-.98, 1.5, .98, 2.4), 'glass');
    m.both(() => {
      m.flag('side', box4(1.5, 1.5, 3.4, 2.3), 'glass'); m.flag('side', box4(-3.7, 1.0, 1.0, 1.14), 'white');
      m.flag('front', box4(.66, .7, 1.04, .9), 'head'); m.flag('rear', box4(.9, .8, 1.14, 1.1), 'tail');
      m.box(3.05, 2.7, .5, .3, .15, .8, 'beaconB', { bottom: false });
    });
    m.box(-.6, 2.95, 0, 6.2, .1, .66, 'alloy', { bottom: false }); farWheels(m, model, 'steel'); return d;
  }
  screen(m, 1.03, .92, 1.46, 2.38);
  m.panel('front', box4(-.56, .98, .56, 1.28), 'well', { nu: 2, lift: .008, base: true });
  for (const y of [1.02, 1.1, 1.18]) m.panel('front', box4(-.52, y, .52, y + .035), 'chrome', { nu: 2, lift: .006, edge: false });
  heavyFront(m, .94, .66, 1.06, .2);
  // Bumper that stands forward, with a pale band.
  m.hull([[3.72, .44], [3.72, .78], [3.86, .74], [3.86, .48]].map(([x, y]) => [-1.12, -.8, 0, .8, 1.12].map(z => [x - .3 * Math.max(0, Math.abs(z) - .8), y, z])).reduce((r, line) => { line.forEach((p, i) => { (r[i] ??= []).push(p); }); return r; }, []), 'white');
  m.box(3.885, .6, 0, .02, .1, .48, 'plate');
  m.both(() => {
    pane(m, 'side', 2.5, 1.48, 3.36, 2.28, { slant: .17 }); pane(m, 'side', 1.36, 1.48, 2.32, 2.28);
    for (const x of [1.28, 2.41]) m.strip('side', [[x, .72], [x, 2.36]], .013, 'line'); m.strip('side', [[3.46, 1.1], [3.44, 1.5], [3.24, 2.36]], .013, 'line');
    for (const x of [1.42, 2.54]) m.panel('side', box4(x, 1.3, x + .18, 1.335), 'chrome', { lift: .025 });
    m.box(2.95, .5, 1.12, .4, .05, .1, 'steel'); m.box(1.5, .5, 1.12, .5, .05, .1, 'steel');
    // Roller shutters over the lockers.
    for (const [a, b, y] of [[-3.72, -2.62, .72], [-2.54, -1.36, 1.26], [-1.28, -.16, .72], [-.08, 1.0, .72]]) {
      m.panel('side', box4(a, y, b, 2.24), 'gloss', { lift: .006, base: true, edge: false }); m.panel('side', box4(a + .035, y + .03, b - .035, 2.21), 'alloy', { lift: .006, edge: false, base: true });
      for (let v = y + .28; v < 2.1; v += .3) m.strip('side', [[a + .035, v], [b - .035, v]], .014, 'line');
      m.panel('side', box4((a + b) / 2 - .16, y + .06, (a + b) / 2 + .16, y + .1), 'trim', { lift: .02 });
    }
    m.strip('side', [[-3.8, 2.36], [1.0, 2.36]], .09, 'white', .011); m.strip('side', [[-3.8, .62], [-2.6, .62]], .07, 'lime', .007); m.strip('side', [[-1.3, .62], [1.0, .62]], .07, 'lime', .007);
    m.strip('side', [[1.24, 1.08], [3.5, 1.08]], .15, 'white', .007); m.strip('side', [[1.24, .95], [3.5, .95]], .05, 'lime', .007);
    // Roof edge rail, blue lamps at the back.
    m.box(-1.4, 2.68, half - .1, 4.8, .1, .04, 'alloy'); m.box(-3.68, 2.7, half - .16, .2, .14, .2, 'beaconB', { narrow: .8, bottom: false });
    for (let i = 0; i < 4; i++) m.panel('rear', [[.1 + i * .26, .74], [.24 + i * .26, .74], [.24 + i * .26 - .12, 1.7], [.1 + i * .26 - .12, 1.7]].map(([z, y]) => [Math.max(.02, z), y]), 'lime', { lift: .007, edge: false });
  });
  m.panel('rear', box4(-.7, 1.78, .7, 2.4), 'alloy', { lift: .008, base: true });
  for (const y of [1.98, 2.18]) m.strip('rear', [[-.7, y], [.7, y]], .014, 'line');
  heavyRear(m, -3.86, .58, .94, .36); m.box(-3.85, .44, 0, .12, .07, 2.2, 'steel'); m.box(-3.86, .6, 0, .02, .1, .48, 'plate'); m.panel('rear', box4(-.3, 2.46, .3, 2.5), 'brake', { lift: .012 });
  // Light bar on the cab, ladder on its turntable.
  m.box(3.0, 2.64, 0, .28, .05, 1.9, 'trim');
  m.both(() => m.box(3.0, 2.725, .56, .3, .12, .76, 'beaconB', { narrow: .86, bottom: false })); m.box(3.0, 2.72, 0, .24, .1, .3, 'gloss', { bottom: false });
  m.tube([-2.6, 2.6, 0], [-2.6, 2.82, 0], .42, 'trim', { sides: 10 }); m.box(1.9, 2.74, 0, .08, .3, .7, 'trim');
  ladder(13, 4);
  bigMirror(m, 3.5, 1.9, 1.27);
  return d;
}

// ---- motorcycle -----------------------------------------------------------------------------------------

function bike(m, model, far) {
  const d = { ...base(model), deck: [[0, .8]] }, sides = far ? 3 : 6;
  /** A lying barrel: [x, bottom, top, half width] per ring. */
  const pod = (rings, look, n = far ? 4 : 8) => m.hull(rings.map(([x, lo, hi, w]) => Array.from({ length: n }, (_, i) => {
    const t = (i + .5) / n * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t), k = .82;
    return [x, (lo + hi) / 2 + (hi - lo) / 2 * Math.sign(s) * Math.abs(s) ** k / Math.sin(Math.PI / n * (n / 2 - 1)) ** k * 1, w * Math.sign(c) * Math.abs(c) ** k];
  })), look);
  if (far) { pod([[.4, .76, .96, .12], [-.1, .74, .92, .13]], 'paint'); pod([[-.1, .72, .84, .12], [-.98, .86, .93, .06]], 'hide'); } else {
    pod([[.4, .8, .9, .07], [.3, .74, .99, .14], [.1, .72, 1.0, .155], [-.1, .74, .9, .1]], 'paint');
    pod([[-.06, .76, .85, .1], [-.3, .74, .83, .14], [-.52, .77, .87, .13], [-.8, .85, .93, .07]], 'hide');
    pod([[-.4, .68, .77, .09], [-.72, .76, .86, .09], [-.98, .87, .92, .035]], 'paint');
  }
  if (!far) {
    m.both(() => {
      m.tube([.71, .31, .1], [.55, .7, .1], .03, 'steel', { sides }); m.tube([.57, .66, .1], [.44, .98, .1], .022, 'chrome', { sides });
      m.tube([-.74, .31, .12], [-.16, .42, .09], .028, 'alloy', { sides: 4 });
      m.tube([.42, .84, .04], [.2, .5, .13], .024, 'paint', { sides: 5 }); m.tube([.2, .5, .13], [-.22, .4, .13], .024, 'paint', { sides: 5 }); m.tube([.36, .8, .05], [-.3, .7, .1], .024, 'paint', { sides: 5 }); m.tube([-.2, .42, .13], [-.42, .72, .09], .02, 'paint', { sides: 5 });
      m.tube([.42, 1.0, .06], [.36, 1.04, .26], .014, 'trim', { sides: 5 }); m.tube([.36, 1.04, .26], [.3, 1.03, .4], .019, 'rubber', { sides: 6 });
      m.tube([.36, 1.04, .22], [.33, 1.11, .27], .007, 'trim', { sides: 3 }); m.box(.33, 1.115, .3, .02, .065, .12, 'mirror');
      m.tube([-.08, .37, .13], [-.08, .37, .22], .014, 'steel', { sides: 4 });
      m.tube([.5, .84, .1], [.5, .84, .19], .009, 'trim', { sides: 3 }); m.box(.5, .84, .2, .05, .035, .05, 'right');
      m.tube([-.84, .82, .06], [-.86, .82, .15], .009, 'trim', { sides: 3 }); m.box(-.86, .82, .16, .05, .035, .05, 'right');
      m.box(.13, .64, .1, .24, .16, .05, 'steel');
    });
    // Engine: cases, two cylinders with fins, radiator, exhaust.
    pod([[.22, .32, .54, .12], [.02, .27, .58, .15], [-.2, .3, .54, .13]], 'steel');
    for (let i = 0; i < 4; i++) m.box(.1, .56 + i * .042, 0, .3, .02, .27, i % 2 ? 'trim' : 'alloy', { slant: .01 });
    m.box(.33, .6, 0, .04, .26, .28, 'trim');
    m.tube([.26, .62, .08], [.34, .4, .1], .024, 'chrome', { sides, open: true }); m.tube([.34, .4, .1], [.12, .25, .13], .024, 'chrome', { sides, open: true });
    m.tube([.12, .25, .13], [-.35, .27, .17], .026, 'chrome', { sides, open: true }); m.tube([-.32, .27, .17], [-.86, .43, .19], .05, 'alloy', { sides: 8, rb: .058 });
    m.tube([-.2, .48, 0], [-.4, .74, 0], .04, 'lime', { sides: 6 });
    // Front mudguard over the tyre.
    const guard = Array.from({ length: 6 }, (_, i) => { const a = .12 + i * .43; return [[.345, .055], [.36, .0], [.345, -.055], [.335, -.05], [.335, .05]].map(([r, z]) => [.71 + r * Math.cos(a), .31 + r * Math.sin(a), z]); });
    m.hull(guard, 'paint');
    m.box(-1.0, .68, 0, .02, .2, .05, 'trim', { slant: .06 }); m.box(-1.075, .62, 0, .05, .13, .2, 'plate', { slant: .04 });
  } else {
    m.box(.02, .47, 0, .5, .42, .22, 'steel'); m.tube([.71, .31, 0], [.42, 1.0, 0], .06, 'trim', { sides: 4 }); m.box(.33, 1.04, 0, .06, .05, .76, 'trim'); m.box(.52, 1.06, 0, .03, .16, .14, 'gloss'); m.box(-.45, .35, .1, .8, .09, .1, 'alloy'); m.box(-1.05, .68, 0, .08, .18, .14, 'trim');
  }
  // Headlamp in a small cowl, tail lamp.
  pod(far ? [[.46, .82, 1.0, .1], [.68, .82, .97, .09]] : [[.46, .84, 1.02, .1], [.6, .8, 1.0, .11], [.68, .83, .96, .085]], 'paint');
  const lens = (x, y, h, w, look, s) => m.face([x, y - h, -w], [x, y - h, w], [x + (s > 0 ? -.012 : .012), y + h, w * .9], [x + (s > 0 ? -.012 : .012), y + h, -w * .9], look, [s, 0, 0]);
  lens(.692, .895, .042, .065, 'head', 1); lens(-.99, .895, .02, .034, 'tail', -1); lens(-.992, .866, .008, .034, 'brake', -1);
  if (!far) m.hull([[[.6, .99, -.09], [.6, .99, .09], [.585, .99, .09], [.585, .99, -.09]], [[.46, 1.14, -.06], [.46, 1.14, .06], [.45, 1.14, .06], [.45, 1.14, -.06]]], 'gloss');
  // Rider: drawn only when somebody rides.
  const limb = (a, b, ra, rb, look) => m.tube(a, b, ra, look, { rb, sides: far ? 3 : 6 });
  m.hull((far ? [[-.34, .86, .15, .13], [.02, 1.32, .2, .1]] : [[-.36, .85, .14, .12], [-.28, .98, .16, .13], [-.12, 1.2, .19, .13], [0, 1.33, .19, .1], [.04, 1.4, .08, .06]]).map(([x, y, w, t]) => Array.from({ length: far ? 4 : 8 }, (_, i) => {
    const a = (i + .5) / (far ? 4 : 8) * 2 * Math.PI, u = Math.cos(a) * w * 1.08, v = Math.sin(a) * t; return [x + v * .8, y - v * .55, u];
  })), 'shirt');
  m.both(() => {
    if (far) { limb([0, 1.3, .2], [.34, 1.06, .32], .07, .05, 'shirt'); limb([.02, .8, .19], [-.08, .4, .2], .09, .06, 'denim'); return; }
    limb([0, 1.32, .19], [.18, 1.1, .3], .062, .05, 'shirt'); limb([.18, 1.1, .3], [.34, 1.06, .32], .048, .042, 'shirt');
    limb([-.3, .9, .1], [.1, .78, .2], .09, .068, 'denim'); limb([.1, .78, .2], [-.08, .42, .2], .065, .05, 'denim');
    m.box(-.02, .39, .2, .26, .09, .09, 'visor');
  });
  if (!far) m.hull([[-.2, 1.09, .09], [-.11, 1.215, .09]].map(([x, y, w]) => [[x - .108, y + .073, -w], [x - .108, y + .073, w], [x - .09, y + .06, w], [x - .09, y + .06, -w]]), 'stripe');
  const c = [.1, 1.475], n = far ? 5 : 8, ball = (far ? [-.7, .6] : [-.92, -.5, 0, .5, .92]).map(h => Array.from({ length: n }, (_, i) => {
    const a = (i + .5) / n * 2 * Math.PI, r = Math.sqrt(1 - h * h) * .125; return [c[0] + Math.cos(a) * r * 1.12, c[1] + h * .125, Math.sin(a) * r];
  }));
  m.hull(ball, 'helmet');
  if (!far) m.face([.244, 1.43, -.062], [.244, 1.43, .062], [.236, 1.515, .058], [.236, 1.515, -.058], 'visor', [1, .1, 0]);
  if (far) farWheels(m, model);
  return d;
}

const BUILD = { Bike: bike, BoxTruck: truck, CityBus: bus, Ambulance: ambulance, FireTruck: fireEngine };

// ---- wheels ---------------------------------------------------------------------------------------------

/** kind: 'car' | 'heavy' | 'bike'. Radius 1, width 1, axle along z, the side one sees at +z. */
export function buildWheel(kind) {
  const m = new Mould(), N = kind === 'bike' ? 14 : 18, at = (i, r, z) => [r * Math.cos(i / N * 2 * Math.PI), r * Math.sin(i / N * 2 * Math.PI), z];
  const band = (r0, z0, r1, z1, look, out) => { for (let i = 0; i < N; i++) { const c = at(i + .5, 1, 0); m.face(at(i, r0, z0), at(i + 1, r0, z0), at(i + 1, r1, z1), at(i, r1, z1), look, [c[0] * out[0], c[1] * out[0], out[1]]); } };
  const disc = (r, z, look, s = 1, n = N) => { const p = i => [r * Math.cos(i / n * 2 * Math.PI), r * Math.sin(i / n * 2 * Math.PI), z]; for (let i = 1; i < n - 1; i++) m.face(p(0), p(i), p(i + 1), p(i + 1), look, [0, 0, s]); };
  if (kind === 'bike') {
    for (const s of [1, -1]) { band(1, 0, .84, .5 * s, 'rubber', [1, s]); band(.84, .5 * s, .74, .4 * s, 'gloss', [0, s]); }
    band(.74, .4, .74, -.4, 'gloss', [-1, 0]);
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * 2 * Math.PI, p = (r, w, z) => [r * Math.cos(a) - w * Math.sin(a), r * Math.sin(a) + w * Math.cos(a), z];
      for (const s of [1, -1]) {
        m.face(p(.1, -.07, .3 * s), p(.76, -.045, .3 * s), p(.76, .045, .3 * s), p(.1, .07, .3 * s), 'alloy', [0, 0, s]);
        m.face(p(.1, .07 * s, .3), p(.76, .045 * s, .3), p(.76, .045 * s, -.3), p(.1, .07 * s, -.3), 'alloy', [-s * Math.sin(a), s * Math.cos(a), 0]);
      }
    }
    for (const s of [1, -1]) { disc(.42, .52 * s, 'steel', s, 10); disc(.16, .7 * s, 'trim', s, 6); }
    return finish(m);
  }
  const rim = kind === 'car' ? .7 : .6;
  band(1, .34, 1, -.42, 'rubber', [1, 0]); band(1, .34, .93, .48, 'rubber', [.6, .8]); band(.93, .48, rim + .02, .5, 'rubber', [0, 1]);
  band(rim + .02, .5, rim - .04, .43, 'chrome', [-.4, .6]);
  disc(1, -.42, 'well', -1, 12);
  if (kind === 'car') {
    disc(rim - .03, .12, 'well'); disc(.42, .17, 'steel', 1, 12);
    // Five pairs of spokes that fall away towards the hub.
    for (let k = 0; k < 5; k++) {
      for (const pair of [-1, 1]) {
        const a = k / 5 * 2 * Math.PI, p = (r, t, z) => [r * Math.cos(a + t), r * Math.sin(a + t), z];
        const q = [p(.12, pair * .5, .36), p(rim - .03, pair * .23 - .062, .46), p(rim - .03, pair * .23 + .062, .46), p(.2, pair * .5 + .3, .36)];
        const side = pair > 0 ? [q[2], q[3]] : [q[0], q[1]];
        if (pair < 0) { q[0] = p(.2, -.8, .36); q[3] = p(.12, -.5, .36); side[0] = q[0]; }
        m.face(...q, 'alloy', [0, 0, 1]);
        const d = [side[1][0] - side[0][0], side[1][1] - side[0][1]], n = [-d[1], d[0], 0];
        const outward = (n[1] * Math.cos(a) - n[0] * Math.sin(a)) * pair > 0 ? n : n.map(v => -v);
        m.face(side[0], side[1], [side[1][0], side[1][1], .2], [side[0][0], side[0][1], .2], 'steel', outward);
      }
    }
    disc(.17, .4, 'gloss', 1, 8);
    return finish(m);
  }
  // Steel wheel of a truck: a dish with holes round a big hub.
  band(rim - .04, .43, .34, .2, 'steel', [-.3, 1]);
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * 2 * Math.PI, p = (r, t, z) => [r * Math.cos(a + t), r * Math.sin(a + t), z];
    m.face(p(.4, -.13, .275), p(.51, -.13, .39), p(.51, .13, .39), p(.4, .13, .275), 'well', [0, 0, 1]);
  }
  band(.34, .2, .2, .42, 'alloy', [.8, .6]); disc(.2, .42, 'steel', 1, 9);
  return finish(m);
}

// ---- what the game calls --------------------------------------------------------------------------------

/** detail 0: near, without wheels. 1: far, wheels baked in. The caller frees the geometry. */
export function buildBody(model, detail = 0) {
  const name = known(model), m = new Mould(), d = (BUILD[name] ?? car)(m, name, detail > 0);
  return finish(m, crumpling(d));
}

/** One far shape for several models, one metre long, wide and high: scale it to L x W x H of the class. */
export const FAR_KINDS = Object.freeze({ car: 'NormalCar1', tall: 'SUV', box: 'BoxTruck', bike: 'Bike' });
export function buildFar(kind) {
  const model = FAR_KINDS[kind], { L, W, H } = specOf({ model });
  return buildBody(model, 1).scale(1 / L, 1 / H, 1 / W);
}
