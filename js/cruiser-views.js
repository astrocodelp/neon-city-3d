// Police cars for js/police-system.js, drawn by the fleet: createPolice({ spawn: views.spawn }).
// A fixed pool of empty holders; the light bar is part of the body and flashes in js/vehicle-fleet.js.
import * as THREE from './three.module.js';
import { MAX_CRUISERS } from './police-system.js';

export function createCruiserViews(scene, fleet, size = MAX_CRUISERS) {
  const pool = Array.from({ length: size }, () => {
    const holder = new THREE.Group();
    holder.name = 'police_cruiser'; holder.visible = false;       // city-look.js leaves its visibility alone
    scene.add(holder);
    fleet.add(holder, 'Cop', { kind: 'cruiser' });
    return { holder, used: false };
  });
  return {
    pool,
    spawn(cruiser) {
      const slot = pool.find(p => !p.used);
      if (!slot) return null;
      slot.used = slot.holder.visible = true;
      fleet.own(slot.holder, cruiser, 'cruiser');
      const view = {
        sync(car) { slot.holder.position.set(car.x, 0, car.z); slot.holder.rotation.y = car.heading - Math.PI / 2; },
        dispose() { slot.used = slot.holder.visible = false; },
      };
      view.sync(cruiser);
      return view;
    },
  };
}
