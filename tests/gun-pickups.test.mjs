import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/three.module.js';
import { WEAPONS } from '../js/arcade-weapons.js';
import { PICKUPS, createGunPickups, pickupAt } from '../js/gun-pickups.js';
import { hands, model, weaponShape } from '../js/gun-models.js';
import { giveSidearm } from '../js/sidearm.js';

test('every weapon but the first lies somewhere, each in its own place', () => {
  assert.deepEqual(new Set(PICKUPS.map(p => p.id)), new Set(Object.keys(WEAPONS).filter(id => id !== 'pulse')));
  for (const a of PICKUPS) for (const b of PICKUPS) assert.ok(a === b || Math.hypot(a.x - b.x, a.z - b.z) > 20, a.id + ' ' + b.id);
});

test('walking over one takes it, driving over it does not, and an owned one is gone', () => {
  const scene = new THREE.Scene(), guns = createGunPickups({ scene, ground: .4 }), spot = PICKUPS.find(p => p.id === 'breaker');
  const near = { x: spot.x + 10, z: spot.z }, view = guns.views.find(v => v.id === 'breaker');
  assert.equal(guns.update(.1, near, ['pulse'], true, false).near, null, 'waits while something else is being said');
  assert.deepEqual(guns.update(.1, near, ['pulse'], true), { taken: null, near: 'breaker' });
  assert.equal(guns.update(.1, near, ['pulse'], true).near, null, 'said once');
  assert.equal(view.group.visible, true);
  assert.equal(guns.update(.1, spot, ['pulse'], false).taken, null);
  assert.equal(guns.update(.1, spot, ['pulse'], true).taken, 'breaker');
  assert.equal(guns.update(.1, spot, ['pulse', 'breaker'], true).taken, null);
  assert.equal(view.group.visible, false);
  assert.equal(pickupAt(spot, ['breaker']), null);
});

test('weapon models: one mesh, true to size, muzzle in front, triangles in budget', () => {
  for (const [id, { melee }] of Object.entries(WEAPONS)) {
    const mesh = model(id), g = mesh.geometry, count = g.attributes.position.count / 3;
    assert.ok(count > 300 && count < 2600, `${id} ${count}`);
    assert.ok(g.attributes.position.array.every(Number.isFinite) && g.attributes.normal.array.every(Number.isFinite), id);
    g.computeBoundingBox(); const size = g.boundingBox.getSize(new THREE.Vector3());
    assert.ok(Math.max(size.x, size.y, size.z) < 1.4, id);
    if (melee) assert.equal(weaponShape(id).muzzle, null);
    else assert.ok(Math.abs(-g.boundingBox.min.z - weaponShape(id).muzzle[1]) < .03, id + ' muzzle');
    assert.equal(model(id).geometry, g, 'copies share the shape');
    assert.ok(hands(id).geometry.attributes.position.count > 100);
  }
});

test('an officer raises the gun to aim and lowers it again', () => {
  const holder = new THREE.Group(), body = new THREE.Group(); holder.add(body);
  const bone = (name, parent, x, y) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, 0); parent.add(b); return b; };
  for (const [side, s] of [['R', -1], ['L', 1]]) { const u = bone('UpperArm' + side, body, .2 * s, 1.4), l = bone('LowerArm' + side, u, 0, -.28); bone('Palm' + side, l, 0, -.26); }
  const view = { holder, mixer: { update() {} } }, arm = giveSidearm(view), tip = new THREE.Vector3();
  view.mixer.update(.1); arm.sync();
  assert.ok(arm.muzzle(tip).y < .9, 'hangs down');
  view.aiming = true; for (let i = 0; i < 5; i++) { view.mixer.update(.1); arm.sync(); }
  assert.ok(arm.muzzle(tip).y > 1.2 && tip.z > .5, 'points ahead: ' + tip.toArray());
  view.aiming = false; for (let i = 0; i < 5; i++) { view.mixer.update(.1); arm.sync(); }
  assert.ok(arm.muzzle(tip).y < .9);
});
