import test from 'node:test';
import assert from 'node:assert/strict';
import { FAR_KINDS, LAMP, PAINTS, SHAPES, buildBody, buildFar, buildWheel, wheelsOf } from '../js/vehicle-kit.js';
import { MODELS, specOf } from '../js/vehicle-classes.js';

const names = Object.keys(SHAPES), heavy = ['BoxTruck', 'CityBus', 'Ambulance', 'FireTruck'];
const built = new Map(names.map(name => [name, [buildBody(name), buildBody(name, 1)]]));
const count = g => g.attributes.position.count / 3;
const lampOf = (g, i) => Math.round(g.attributes.carPart.getX(i) * 255);
/** Outer limits of the vertices that pass. */
function limits(g, pass = () => true) {
  const p = g.attributes.position, min = [9, 9, 9], max = [-9, -9, -9];
  for (let i = 0; i < p.count; i++) if (pass(i)) [p.getX(i), p.getY(i), p.getZ(i)].forEach((v, a) => { min[a] = Math.min(min[a], v); max[a] = Math.max(max[a], v); });
  return { min, max };
}
const triangles = g => Array.from({ length: count(g) }, (_, t) => [0, 1, 2].map(k => { const p = g.attributes.position, i = t * 3 + k; return [p.getX(i), p.getY(i), p.getZ(i)]; }));
const cross = ([a, b, c]) => { const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]); return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };

test('every model of the class table has a body', () => {
  assert.deepEqual(new Set(names), new Set(Object.keys(MODELS)));
  assert.equal(new Set(PAINTS).size, PAINTS.length);
});

test('bodies stay within the triangle budget', () => {
  for (const [name, [near, far]] of built) {
    assert.ok(count(near) >= 1000 && count(near) <= 2400, `${name} near ${count(near)}`);
    assert.ok(count(far) < 260, `${name} far ${count(far)}`);
  }
  for (const kind of ['car', 'heavy', 'bike']) assert.ok(count(buildWheel(kind)) <= 260, kind);
});

test('every number is finite, normals have length one, no triangle is empty', () => {
  for (const [name, list] of [...built, ...['car', 'heavy', 'bike'].map(kind => [kind, [buildWheel(kind)]])]) {
    for (const g of list) {
      for (const key of ['position', 'normal', 'color', 'carSurface', 'carPart']) {
        assert.equal(g.attributes[key]?.count, g.attributes.position.count, `${name} ${key}`);
        assert.ok(g.attributes[key].array.every(Number.isFinite), `${name} ${key}`);
      }
      const n = g.attributes.normal;
      for (let i = 0; i < n.count; i++) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < .02, `${name} normal ${i}`);
      const empty = triangles(g).filter(t => Math.hypot(...cross(t)) < 1e-8).length;
      assert.equal(empty, 0, `${name}: ${empty} empty triangles`);
    }
  }
});

test('bodies have the size of their class', () => {
  for (const [name, list] of built) {
    const { L, W, H } = specOf({ model: name });
    list.forEach((g, far) => {
      const by = far ? .06 : .03, solid = limits(g, i => lampOf(g, i) !== LAMP.rider);
      const size = solid.max.map((v, a) => v - solid.min[a]);
      assert.ok(Math.abs(size[0] - L) <= L * by, `${name} length ${size[0]} against ${L}`);
      assert.ok(Math.abs(solid.max[1] - H) <= H * by, `${name} height ${solid.max[1]} against ${H}`);
      assert.ok(size[2] >= W * (1 - by) && size[2] <= W + .31, `${name} width ${size[2]} against ${W}`);
      assert.ok(solid.min[1] >= 0, `${name} is not under the road`);
    });
  }
});

test('wheels stand on the road, inside the body', () => {
  for (const name of names) {
    const { W, R, wb } = specOf({ model: name }), wheels = wheelsOf(name);
    assert.equal(wheels.length, name === 'Bike' ? 2 : 4, name);
    for (const w of wheels) { assert.ok(Math.abs(w.y - w.R) < .001 && w.R === R, name); assert.ok(Math.abs(w.z) + w.width / 2 <= W / 2, name); }
    const xs = wheels.map(w => w.x); assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - wb) < .01, name);
  }
});

test('lamps are all there, at the right end and on the right side', () => {
  for (const [name, [near, far]] of built) {
    const at = (g, id) => limits(g, i => lampOf(g, i) === id), has = (g, id) => at(g, id).max[0] > -9;
    const need = ['head', 'tail', 'brake', 'left', 'right'];
    if (['Cop', 'Ambulance', 'FireTruck'].includes(name)) need.push('beaconA', 'beaconB');
    if (['Taxi', 'CityBus'].includes(name)) need.push('sign');
    if (name === 'Bike') need.push('rider');
    for (const key of need) assert.ok(has(near, LAMP[key]), `${name} ${key}`);
    for (const key of need.filter(k => !['brake', 'left', 'right'].includes(k))) assert.ok(has(far, LAMP[key]), `${name} far ${key}`);
    assert.ok(at(near, LAMP.head).min[0] > 0 && at(near, LAMP.tail).max[0] < 0, `${name}: white in front, red behind`);
    assert.ok(at(near, LAMP.right).min[2] > 0 && at(near, LAMP.left).max[2] < 0, `${name}: indicators`);
    if (need.includes('beaconA')) assert.ok(at(near, LAMP.beaconA).min[2] * at(near, LAMP.beaconB).min[2] < 0 || at(near, LAMP.beaconA).max[2] !== at(near, LAMP.beaconB).max[2], name);
  }
});

test('the left half is the right half in a mirror, except the doors of bus and ambulance', () => {
  for (const [name, [near]] of built) {
    if (['CityBus', 'Ambulance', 'Bike', 'BoxTruck'].includes(name)) continue;
    const { min, max } = limits(near);
    assert.ok(Math.abs(min[2] + max[2]) < .002, `${name}: ${min[2]} and ${max[2]}`);
    const area = side => triangles(near).reduce((sum, t) => sum + (t.every(p => p[2] * side > .01) ? Math.hypot(...cross(t)) / 2 : 0), 0);
    assert.ok(Math.abs(area(1) - area(-1)) < area(1) * .02, `${name}: ${area(1)} and ${area(-1)}`);
  }
});

test('nothing flickers: no two faces over 20 cm2 and of different colour lie within 2 mm on top of each other', () => {
  for (const [name, list] of built) {
    list.forEach((g, far) => {
      const flat = triangles(g).map(t => { const n = cross(t), l = Math.hypot(...n); return { t, m: n.map(v => v / l), c: [0, 1, 2].map(a => (t[0][a] + t[1][a] + t[2][a]) / 3), l }; }).map((f, i) => ({ ...f, look: [0, 1, 2].map(a => g.attributes.color.array[i * 9 + a]).join() })).filter(f => f.l > .004);
      const inside = (f, p) => f.t.every((a, i) => { const b = f.t[(i + 1) % 3], e = cross([a, b, p]); return e[0] * f.m[0] + e[1] * f.m[1] + e[2] * f.m[2] > 1e-5; });
      const bad = [];
      for (const a of flat) for (const b of flat) if (a.look !== b.look && a.m[0] * b.m[0] + a.m[1] * b.m[1] + a.m[2] * b.m[2] > .9999 && Math.abs(a.c.reduce((s, v, i) => s + (v - b.t[0][i]) * b.m[i], 0)) < .002 && inside(b, a.c)) bad.push(a.c.map(v => v.toFixed(2)).join(' '));
      assert.deepEqual(bad.slice(0, 6), [], `${name} ${far ? 'far' : 'near'}: ${bad.length}`);
    });
  }
});

test('the same call gives the same body, and far kinds are one unit in size', () => {
  assert.deepEqual(buildBody('Taxi').attributes.position.array, built.get('Taxi')[0].attributes.position.array);
  for (const kind of Object.keys(FAR_KINDS)) {
    const { min, max } = limits(buildFar(kind)), long = max[0] - min[0];
    assert.ok(long > .93 && long < 1.03, `${kind} ${long}`);
  }
  assert.ok(heavy.every(name => SHAPES[name]));
});
