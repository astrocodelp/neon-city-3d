// Guns lying about the city: walk over one to keep it. Which are left follows from what the player owns
// (commerce.equipment, saved), so a new game puts them all back and a purchase at the armory removes its twin.
import * as THREE from './three.module.js';
import { WEAPONS } from './arcade-weapons.js';
import { PLACES } from './secrets-pool.js';
import { model } from './gun-models.js';

// Quiet and dangerous corners get the heavier ones. The places are known to be free pavement.
const SPOT = { marshal: 'bank', nova: 'club', pipe: 'market', dusk: 'harbor', bat: 'mural', brass: 'eastgate', courier: 'westgate',
  breaker: 'foundry', ion: 'orion', longshot: 'lookout', bulwark: 'empty' };
export const PICKUPS = Object.freeze(Object.entries(SPOT).map(([id, place]) => Object.freeze({ id, place, x: PLACES[place].x, z: PLACES[place].z })));
export const REACH = 1.5, SEEN = 85, NOTICED = 22;

/** The one the player stands on, of those not owned yet. */
export const pickupAt = ({ x, z }, owned) => PICKUPS.find(p => !owned.includes(p.id) && Math.hypot(p.x - x, p.z - z) <= REACH) ?? null;

export function createGunPickups({ scene, ground, reduced = false, items = PICKUPS, shape = model, size = 1.5, color = 0xffc46b, name = 'gun pickup ' }) {
  const glow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexColors: true });
  // A ring on the ground and a soft column over it, bright below and gone at the top: seen from across a street.
  const shaft = new THREE.CylinderGeometry(.34, .42, 3.4, 20, 1, true).translate(0, 1.7, 0), rise = shaft.attributes.position, shade = [];
  for (let i = 0; i < rise.count; i++) { const v = .55 * (1 - rise.getY(i) / 3.4) ** 2; shade.push(v, v, v); }
  shaft.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  const views = items.map(p => {
    const group = new THREE.Group(), gun = shape(p.id);
    gun.scale.setScalar(size); gun.position.y = .95; gun.rotation.z = .12;
    group.add(gun, new THREE.Mesh(shaft, glow));
    group.position.set(p.x, ground + .02, p.z); group.visible = false; group.name = name + p.id;
    scene.add(group);
    return { ...p, group, gun };
  });
  const told = new Set();
  let time = 0;
  return {
    views,
    /** owned: ids the player has. quiet: nothing else is being said.
     *  Returns { taken } or { near } the first time one is close and it is quiet. */
    update(dt, player, owned, onFoot, quiet = true) {
      time += dt;
      const out = { taken: null, near: null };
      for (const v of views) {
        const far = Math.hypot(v.x - player.x, v.z - player.z), here = !owned.includes(v.id);
        v.group.visible = here && far < SEEN;
        if (!v.group.visible) continue;
        if (!reduced) { v.gun.rotation.y = time * 1.1; v.gun.position.y = .95 + .05 * Math.sin(time * 2); }
        if (!onFoot) continue;
        if (far <= REACH) out.taken ??= v.id;
        else if (quiet && far < NOTICED && !told.has(v.id)) { told.add(v.id); out.near ??= v.id; }
      }
      return out;
    },
  };
}
export const pickupText = id => `${WEAPONS[id].label} found.`;
