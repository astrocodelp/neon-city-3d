import test from 'node:test';
import assert from 'node:assert/strict';
import { createPoliceFx } from '../js/police-fx.js';

class Vec3 {
  constructor() { this.x = 0; this.y = 0; this.z = 0; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; }
  setScalar(v) { this.x = this.y = this.z = v; }
}
class Obj {
  constructor() { this.position = new Vec3(); this.scale = new Vec3(); this.visible = true; this.children = []; }
  add(...c) { this.children.push(...c); }
}
class Attr {
  constructor(array) { this.array = array; this.needsUpdate = false; }
  setXYZ(i, x, y, z) { this.array.set([x, y, z], i * 3); }
}
class Geo {
  constructor() { this.attr = new Attr(new Float32Array(6)); }
  setAttribute(_name, attr) { this.attr = attr; }
  getAttribute() { return this.attr; }
  clone() { return new Geo(); }
}
const THREE = {
  BufferGeometry: Geo,
  BufferAttribute: class { constructor(array) { this.array = array; } },
  LineBasicMaterial: class { constructor(o) { Object.assign(this, o); this.color = { setHex(v) { this.hex = v; } }; } },
  MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } },
  SphereGeometry: class {},
  Line: class extends Obj { constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; } },
  Mesh: class extends Obj { constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; } },
};

test('police FX pools tracers and sparks, then fades and clears them', () => {
  const scene = new Obj();
  const fx = createPoliceFx({ scene, THREE, tracers: 2, sparks: 1 });
  fx.init();
  assert.equal(scene.children.length, 3);
  fx.spawn({ x: 0, z: 0 }, { x: 10, z: 0 }, { hit: true });
  assert.equal(fx.activeShots, 1);
  const line = scene.children.find(c => c.name === 'police_tracer' && c.visible);
  assert.ok(line, 'a tracer is visible');
  const coords = [...line.geometry.getAttribute('position').array.slice(0, 6)];
  [0, 1.3, 0, 10, 1.3, 0].forEach((v, i) => assert.ok(Math.abs(coords[i] - v) < 1e-4, `coord ${i}`));
  const spark = scene.children.find(c => c.name === 'police_impact');
  assert.equal(spark.visible, true);
  fx.update(0.15);
  assert.equal(fx.activeShots, 0, 'tracer expires');
  assert.equal(line.visible, false);
  fx.spawn({ x: 0, z: 0 }, { x: 5, z: 0 });
  fx.clear();
  assert.equal(fx.activeShots, 0);
  assert.equal(spark.visible, false);
});
