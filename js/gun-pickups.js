// Guns lying about the city: walk over one to keep it. They turn up at random on the pavements, and every
// three minutes whatever was taken lies somewhere else. Where they are is not saved.
import * as THREE from './three.module.js';
import { WEAPONS } from './arcade-weapons.js';
import { PED_LOOPS } from './ped-paths.js';
import { OUTER_PED_LOOPS } from './ped-paths-outer.js';
import { model } from './gun-models.js';

/** Pavement the walkers use, so all of it can be reached on foot. */
export const SPOTS = Object.freeze([...PED_LOOPS, ...OUTER_PED_LOOPS].flatMap(({ pts }) =>
  Array.from({ length: pts.length / 2 }, (_, i) => Object.freeze({ x: pts[i * 2], z: pts[i * 2 + 1] }))));
export const OUT = 18, REFILL = 180, REACH = 1.5, SEEN = 85, NOTICED = 22;
export const APART = 22, AHEAD = 35, START = 15; // from each other; from the player at a restock, and at the start

/** A free spot at random, clear of the others and of the player. */
export function freeSpot(random, taken, player, clear) {
  let spot;
  for (let i = 0; i < 60; i++) {
    spot = SPOTS[Math.floor(random() * SPOTS.length)];
    if (Math.hypot(spot.x - player.x, spot.z - player.z) >= clear && taken.every(t => Math.hypot(t.x - spot.x, t.z - spot.z) >= APART)) break;
  }
  return spot;
}

/** The next gun to lie out: one not carried, never owned before owned, and the one with the fewest copies out. */
export function nextGun(out, { carried = [], equipment = [] }, random) {
  const rank = id => (equipment.includes(id) ? 100 : 0) + out.filter(o => o === id).length;
  const open = Object.keys(WEAPONS).filter(id => !carried.includes(id));
  const best = Math.min(...open.map(rank)), choice = open.filter(id => rank(id) === best);
  return choice[Math.floor(random() * choice.length)];
}

export function createGunPickups({ scene, ground, reduced = false, count = OUT, next = nextGun, random = Math.random, shape = model, size = 1.5, color = 0xffc46b, name = 'gun pickup ' }) {
  const glow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexColors: true });
  // A ring on the ground and a soft column over it, bright below and gone at the top: seen from across a street.
  const shaft = new THREE.CylinderGeometry(.34, .42, 3.4, 20, 1, true).translate(0, 1.7, 0), rise = shaft.attributes.position, shade = [];
  for (let i = 0; i < rise.count; i++) { const v = .55 * (1 - rise.getY(i) / 3.4) ** 2; shade.push(v, v, v); }
  shaft.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  const views = Array.from({ length: count }, (_, i) => {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(shaft, glow)); group.visible = false; group.name = name + i;
    scene.add(group);
    return { id: null, x: 0, z: 0, gone: true, gun: null, group };
  });
  const told = new Set();
  let time = 0, wait = 0, empty = true;
  /** New things in these places, each somewhere else. */
  function lay(list, player, held, clear) {
    for (const v of list) {
      const others = views.filter(o => o !== v && o.id);
      v.id = next(others.map(o => o.id), held, random);
      v.gone = !v.id;
      if (v.gone) continue;
      const { x, z } = freeSpot(random, others, player, clear);
      if (v.gun) v.group.remove(v.gun);
      v.gun = shape(v.id); v.gun.scale.setScalar(size); v.gun.position.y = .95; v.gun.rotation.z = .12;
      v.group.add(v.gun); v.group.position.set(x, ground + .02, z);
      v.x = x; v.z = z;
    }
  }
  return {
    views,
    /** Another save: everything is laid out afresh. */
    reset() { empty = true; wait = 0; told.clear(); },
    /** The player has taken it. */
    take(view) { view.gone = true; view.group.visible = false; },
    /** held: { carried, equipment } of the player. quiet: nothing else is being said.
     *  Returns { taken: view } or { near: id } the first time one is close and it is quiet. */
    update(dt, player, held, onFoot, quiet = true) {
      const { carried = [] } = held;
      time += dt; wait += dt;
      if (empty) { empty = false; for (const v of views) v.id = null; lay(views, player, held, START); }
      else if (wait >= REFILL) { wait = 0; lay(views.filter(v => v.gone || carried.includes(v.id)), player, held, AHEAD); }
      const out = { taken: null, near: null };
      for (const v of views) {
        const far = Math.hypot(v.x - player.x, v.z - player.z), here = !v.gone && !carried.includes(v.id);
        v.group.visible = here && far < SEEN;
        if (!v.group.visible) continue;
        if (!reduced) { v.gun.rotation.y = time * 1.1; v.gun.position.y = .95 + .05 * Math.sin(time * 2); }
        if (!onFoot) continue;
        if (far <= REACH) out.taken ??= v;
        else if (quiet && far < NOTICED && !told.has(v.id)) { told.add(v.id); out.near ??= v.id; }
      }
      return out;
    },
  };
}
export const pickupText = id => `${WEAPONS[id].label} found.`;
