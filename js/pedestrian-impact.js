// People the player's car runs into: they fall, lie a moment, get up and run. Nobody is hurt for good,
// nothing bleeds and nothing is paid. Pure rules plus the pose of the fallen body.
import { edgePenalty } from './city-layout.js';
import { onStreet, setGait } from './street-life.js';
import { specOf } from './vehicle-classes.js';

export const CRIME_EVERY = 6; // seconds before hitting the same person counts as a crime again
const BODY = .28, MIN_SPEED = 2.2, PANIC = 14;
const KEEP = .91, STANDARD = 1400; // share of its speed a car of that many kg keeps; heavier ones keep more
const unit = t => Math.max(0, Math.min(1, t));
const smooth = t => unit(t) ** 2 * (3 - 2 * unit(t));

// Somebody the game needs on their feet: officers at work, a ticket being written, fixers.
const needed = a => a.duty || a.ticketing || a.nonLethal || a.def;

/** Did one of the car's discs pass over `p` between the poses `from` and `to`? */
function touches(p, from, to, { r, discs }) {
  const sin0 = Math.sin(from.heading), cos0 = Math.cos(from.heading), sin1 = Math.sin(to.heading), cos1 = Math.cos(to.heading);
  for (const d of discs) {
    const x = from.x + d * sin0, z = from.z + d * cos0;
    const dx = to.x + d * sin1 - x, dz = to.z + d * cos1 - z, px = p.x - x, pz = p.z - z;
    const toward = px * dx + pz * dz;
    if (toward <= 0) continue; // backing away from somebody already at the bumper
    const t = Math.min(1, toward / (dx * dx + dz * dz));
    if ((px - t * dx) ** 2 + (pz - t * dz) ** 2 <= (r + BODY) ** 2) return true;
  }
  return false;
}

/**
 * After the car has moved from the pose `from` ({ x, z, heading, speed }) to where it is now.
 * onHit({ target, type, impact, x, z, counts }): `counts` says whether this one is a crime, or only
 * the same person again within CRIME_EVERY seconds.
 */
export function sweepPeople(from, car, actors, visible, onHit, now = performance.now() / 1000) {
  // A wall may have stopped the car in this very step: what it drove with is what counts.
  const impact = Math.max(Math.abs(car.speed), Math.abs(from.speed || 0));
  const dx = car.x - from.x, dz = car.z - from.z, length = Math.hypot(dx, dz);
  if (impact < MIN_SPEED || !length) return;
  const spec = specOf(car), reach = spec.half + spec.r + BODY, fx = dx / length, fz = dz / length;
  for (const actor of actors) {
    if (actor.incapacitated || actor.dead || needed(actor)) continue;
    const p = actor.holder.position;
    if (Math.abs(p.x - from.x) > reach + Math.abs(dx) || Math.abs(p.z - from.z) > reach + Math.abs(dz)) continue;
    if (!touches(p, from, car, spec) || !visible(from, p, .25)) continue;
    const side = Math.sign((p.x - from.x) * fz - (p.z - from.z) * fx) || 1;
    knockDown(actor, fx, fz, side, impact);
    car.speed *= 1 - (1 - KEEP) * Math.min(1, Math.sqrt(STANDARD / spec.mass));
    const counts = !(now - actor.hitAt < CRIME_EVERY);
    if (counts) actor.hitAt = now;
    scare(p, actors, visible);
    onHit({ target: actor, type: 'ped-hit', impact, x: p.x, z: p.z, counts });
  }
}

// Passers-by who see it run. Whoever films or fights goes on with that.
function scare(p, actors, visible) {
  for (const other of actors) {
    if (other.incapacitated || other.police || needed(other) || (other.intent && other.intent !== 'return')) continue;
    const at = other.holder.position;
    if (Math.hypot(at.x - p.x, at.z - p.z) > PANIC || !visible(at, p)) continue;
    other.intent = 'run';
    other.remaining = Math.max(4, other.remaining || 0);
  }
}

// How far each joint gives way, about x and z. All people share one rig.
const LIMP = [
  ['Abdomen', .14, 0], ['Neck', .19, 0], ['UpperLegL', -.61, 0], ['LowerLegL', .95, 0], ['UpperLegR', -.33, 0], ['LowerLegR', .49, 0],
  ['UpperArmL', .64, -.13], ['UpperArmR', .45, .15], ['LowerArmL', 0, -.53], ['LowerArmR', 0, .69],
];

/** A person falls the way (fx, fz), to one side. Riders come off their motorcycle the same way. */
export function knockDown(actor, fx, fz, side, impact) {
  const root = actor.holder, energy = unit(impact / 25);
  const push = 2.5 + 8 * energy, lateral = side * (3.8 + energy), turn = Math.atan2(-fx, -fz) - root.rotation.y;
  actor.incapacitated = true; // the crowd, the police and the aim all leave such a person alone
  actor.intent = 'down';
  actor.provoked = false;
  actor.stalled = actor.flinch = 0;
  actor.crossing = null;
  if (actor.route) actor.route.resting = true;
  if (actor.burst) actor.burst.visible = false;
  actor.smoke?.forEach(m => { m.visible = false; });
  // Stand still first, then bend from that pose. The clips are shared, so they are not touched.
  setGait(actor, 0, false);
  actor.mixer?.update(0);
  const joints = [];
  for (const [name, x, z] of LIMP) {
    const bone = root.getObjectByName(name);
    if (bone) joints.push({ bone, rest: bone.quaternion.clone(), x, z });
  }
  actor.knockdown = {
    age: 0, energy, joints, yaw: root.rotation.y, order: root.rotation.order, turn: Math.atan2(Math.sin(turn), Math.cos(turn)),
    vx: fx * push + fz * lateral, vz: fz * push - fx * lateral,
  };
}

/** One frame of a person who is down: a short arc, sliding to a stop, lying, getting up. */
export function advanceKnockdown(actor, dt, collide, reduced = false) {
  const k = actor.knockdown, root = actor.holder, pos = root.position;
  const flight = .34 + .25 * k.energy, riseAt = 2.2 + .9 * k.energy, before = k.age;
  k.age += dt;
  if (before < 1.3) {
    const step = (Math.exp(-2.2 * before) - Math.exp(-2.2 * Math.min(1.3, k.age))) / 2.2;
    const [x, z] = collide(pos.x + k.vx * step, pos.z + k.vz * step);
    if (!edgePenalty(x, z)) { pos.x = x; pos.z = z; }
  }
  const ground = onStreet(pos) ? 0 : .4, t = unit(k.age / flight), rise = actor.dead ? 0 : smooth((k.age - riseAt) / .9);
  const tilt = (reduced ? 1 : smooth(t)) * (1 - rise);
  const arc = reduced ? 0 : 4 * t * (1 - t) * (.12 + .58 * k.energy);
  root.rotation.set(-Math.PI / 2 * tilt, k.yaw + k.turn * (reduced ? 1 : smooth(t * 2)), 0, 'YXZ');
  pos.y = ground + .115 * tilt + arc;
  root.userData.impactGround = ground; // where the soft shadow under them belongs
  for (const { bone, rest, x, z } of k.joints) bone.quaternion.copy(rest), bone.rotateX(x * tilt), bone.rotateZ(z * tilt);
  if (rise < 1) return;
  root.rotation.set(0, root.rotation.y, 0, k.order);
  delete root.userData.impactGround;
  actor.knockdown = null;
  actor.incapacitated = false;
  // A patrol dusts himself off and goes back to his round, free for the police to call on. The rest run.
  actor.intent = actor.police ? 'return' : 'run';
  actor.remaining = actor.police ? 0 : 5;
  if (actor.route) actor.route.resting = false;
  actor.smoke?.forEach(m => { m.visible = true; });
}
