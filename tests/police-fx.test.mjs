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
  lookAt(...at) { this.at = at; }
  add(...c) { this.children.push(...c); }
}
const THREE = {
  BoxGeometry: class {},
  MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); this.color = { setHex(v) { this.hex = v; } }; } },
  SphereGeometry: class {},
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
  assert.deepEqual([line.position.x, line.position.y, line.scale.z, line.at], [5, 1.3, 10, [10, 1.3, 0]]);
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
