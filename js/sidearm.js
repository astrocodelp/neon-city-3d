// A pistol in an officer's hand: it hangs beside the leg, and comes up in both hands to aim.
import * as THREE from './three.module.js';
import { model, weaponShape } from './gun-models.js';
import { createArmPose } from './street/pose.js';

const DOWN = -1.25, CLEAR = .055, // the lowered gun keeps this far out from the palm, clear of the thigh
  GRIP = new THREE.Vector3(0, -.045, .072), at = new THREE.Vector3();

/** Gives `view` (holder, mixer) a gun. view.aiming is true while it should be raised. */
export function giveSidearm(view, id = 'pulse') {
  const palm = view.holder.getObjectByName('PalmR'), gun = model(id), pose = createArmPose(view.holder.children[0], 'aim');
  gun.name = 'Patrol prop'; gun.scale.setScalar(1.15); gun.rotation.order = 'YXZ';
  view.holder.add(gun);
  let raised = 0;
  const step = view.mixer.update.bind(view.mixer);
  view.mixer.update = dt => { // the raised arms lie over the walk
    pose.restore(); step(dt);
    raised += Math.sign((view.aiming ? 1 : 0) - raised) * Math.min(Math.abs((view.aiming ? 1 : 0) - raised), dt * 5);
    pose.apply(raised);
    return view.mixer;
  };
  view.sidearm = {
    gun,
    sync() {
      if (!palm) { gun.visible = false; return; }
      gun.rotation.set(DOWN * (1 - raised), Math.PI, 0);
      view.holder.worldToLocal(palm.getWorldPosition(gun.position));
      gun.position.sub(at.copy(GRIP).multiplyScalar(gun.scale.x).applyEuler(gun.rotation));
      gun.position.x -= CLEAR * (1 - raised);
    },
    muzzle(out) {
      const [y, forward] = weaponShape(id).muzzle;
      gun.updateWorldMatrix(true, false);
      return gun.localToWorld(out.set(0, y, -forward));
    },
  };
  return view.sidearm;
}
