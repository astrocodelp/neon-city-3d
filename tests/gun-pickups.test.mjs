import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/three.module.js';
import { WEAPONS } from '../js/arcade-weapons.js';
import { AHEAD, APART, OUT, REFILL, SPOTS, START, createGunPickups } from '../js/gun-pickups.js';
import { awardWeapon, readCommerce } from '../js/commerce.js';
import { hands, model, weaponShape } from '../js/gun-models.js';
import { giveSidearm } from '../js/sidearm.js';

const seeded = (n = 1) => () => (n = (n * 48271) % 2147483647) / 2147483647;
const HELD = { carried: ['pulse'], equipment: ['pulse'] }, away = { x: 0, z: 0 };

test('every weapon but the first lies somewhere, on pavement and apart, and there are spares', () => {
  const guns = createGunPickups({ scene: new THREE.Scene(), ground: .4, random: seeded() });
  guns.update(.1, away, HELD, true);
  assert.equal(guns.views.length, OUT);
  assert.deepEqual(new Set(guns.views.map(v => v.id)), new Set(Object.keys(WEAPONS).filter(id => id !== 'pulse')));
  for (const a of guns.views) {
    assert.ok(SPOTS.some(s => s.x === a.x && s.z === a.z) && Math.hypot(a.x, a.z) >= START);
    for (const b of guns.views) assert.ok(a === b || Math.hypot(a.x - b.x, a.z - b.z) >= APART, a.id + ' ' + b.id);
  }
});

test('walking over one takes it, driving over it does not, and another one comes after three minutes', () => {
  const guns = createGunPickups({ scene: new THREE.Scene(), ground: .4, random: seeded(7) });
  guns.update(.1, away, HELD, true);
  const view = guns.views[0], was = { x: view.x, z: view.z }, near = { x: view.x + 10, z: view.z };
  assert.equal(guns.update(.1, near, HELD, true, false).near, null, 'waits while something else is being said');
  assert.equal(guns.update(.1, near, HELD, true).near, view.id);
  assert.equal(guns.update(.1, near, HELD, true).near, null, 'said once');
  assert.equal(view.group.visible, true);
  assert.equal(guns.update(.1, was, HELD, false).taken, null);
  assert.equal(guns.update(.1, was, HELD, true).taken, view);
  guns.take(view);
  assert.equal(guns.update(.1, was, HELD, true).taken, null);
  assert.equal(view.group.visible, false);
  guns.update(REFILL - 1, was, HELD, false);
  assert.equal(view.gone, true, 'not yet');
  const still = guns.views.slice(1).map(v => [v.id, v.x, v.z]);
  guns.update(1, was, HELD, false);
  assert.equal(view.gone, false);
  assert.ok(Math.hypot(view.x - was.x, view.z - was.z) >= AHEAD, 'somewhere else, not at the feet');
  assert.deepEqual(guns.views.slice(1).map(v => [v.id, v.x, v.z]), still, 'what was left alone stays');
});

test('a gun carried does not lie out, and is replaced at the next restock', () => {
  const guns = createGunPickups({ scene: new THREE.Scene(), ground: .4, random: seeded(3) });
  guns.update(.1, away, HELD, true);
  const view = guns.views[0], id = view.id, carried = ['pulse', id];
  assert.equal(guns.update(.1, view, { carried, equipment: carried }, true).taken, null);
  assert.equal(view.group.visible, false);
  guns.update(REFILL, away, { carried, equipment: carried }, false);
  assert.ok(guns.views.every(v => v.id !== id));
});

test('a finished heist pays with a gun never owned, in hand only if one is free', () => {
  const commerce = readCommerce();
  const first = awardWeapon(commerce, () => 0);
  assert.deepEqual(first, { id: 'nova', carried: true });
  awardWeapon(commerce, () => 0);
  const third = awardWeapon(commerce, () => 0);
  assert.equal(third.carried, false);
  assert.deepEqual([commerce.carried.length, commerce.selected, commerce.equipment.includes(third.id)], [3, 'pulse', true]);
  while (awardWeapon(commerce)) ;
  assert.deepEqual(commerce.equipment, Object.keys(WEAPONS));
  assert.deepEqual(readCommerce(commerce).equipment, commerce.equipment);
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
