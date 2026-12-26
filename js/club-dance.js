// Dancing, laid over the idle clip: hips and spine keep the beat, the arms are aimed bone by bone.
import * as THREE from './three.module.js';

const ARMS = [['UpperArm', 'LowerArm'], ['LowerArm', 'Palm']];
// [upper arm, forearm] for the left side: outward, up, forward. b is the beat (-1..1), s a slow swing (-1..1).
const MOVES = {
  groove: (b, s) => [[.45, -.8, .35 + .15 * b], [-.1 + .25 * s, .25 + .25 * b, .9]],
  high: (b, s) => [[.55, .62 + .12 * b, .3], [.12 * s - .15, 1, .1 + .1 * b]],
  show: (b, s) => [[.75 + .2 * s, .1 + .35 * s, .35], [.35 - .4 * s, .75 + .2 * b, .35]],
};
const from = new THREE.Vector3(), way = new THREE.Vector3(), to = new THREE.Vector3();
const body = new THREE.Quaternion(), own = new THREE.Quaternion(), turn = new THREE.Quaternion();
const bend = new THREE.Euler();

/** One dancer. `restore` goes before the mixer, `apply(time)` after it. */
export function createDance(model, { move = 'groove', phase = 0, beat = 2.05 } = {}) {
  const get = name => model.getObjectByName(name), all = [];
  const track = name => { const bone = get(name); if (!bone) return null; const t = { bone, kept: bone.quaternion.clone() }; all.push(t); return t; };
  const spine = { abdomen: track('Abdomen'), torso: track('Torso'), head: track('Head') };
  const arms = ['L', 'R'].flatMap(side => ARMS.map(([a, b], i) => ({ t: track(a + side), next: get(b + side), i, sign: side === 'L' ? 1 : -1 }))).filter(a => a.t && a.next);
  const home = { y: model.position.y, turn: model.rotation.y };
  let posed = false;
  const twist = (t, x, y, z) => { if (t) t.bone.quaternion.multiply(turn.setFromEuler(bend.set(x, y, z))); };
  return {
    restore() { if (posed) for (const { bone, kept } of all) bone.quaternion.copy(kept); posed = false; },
    apply(time) {
      const p = (time * beat + phase) * Math.PI * 2, b = Math.sin(p), s = Math.sin(p / 4 + phase), side = Math.sin(p / 2);
      for (const t of all) t.kept.copy(t.bone.quaternion);
      posed = true;
      model.rotation.y = home.turn + .28 * s + .08 * side;
      model.rotation.z = .025 * side;
      model.position.y = home.y - .012 + .012 * b;
      twist(spine.abdomen, .05 * b, .1 * side, .09 * side);
      twist(spine.torso, .04 * b, -.14 * side, -.11 * side);
      twist(spine.head, .07 * b, .08 * s, .04 * side);
      model.updateWorldMatrix(true, true);
      model.getWorldQuaternion(body);
      for (const { t, next, i, sign } of arms) { // upper arm first
        const [x, y, z] = MOVES[move](sign > 0 ? b : -b * .6, sign > 0 ? s : -s)[i];
        t.bone.getWorldPosition(from);
        next.getWorldPosition(to).sub(from).normalize();
        turn.setFromUnitVectors(to, way.set(x * sign, y, z).normalize().applyQuaternion(body));
        t.bone.getWorldQuaternion(own).premultiply(turn);
        t.bone.quaternion.copy(t.bone.parent.getWorldQuaternion(turn).invert().multiply(own));
        t.bone.updateWorldMatrix(false, true);
      }
    },
  };
}
