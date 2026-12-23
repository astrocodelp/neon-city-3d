import { WALK_CLIP_SPEED, RUN_CLIP_SPEED, RUN_PHASE } from './traffic-sim.js';
import { ROAD_HALF, onRoad, verticalAt, horizontalAt, hasPavement } from './city-layout.js';

const curb = ROAD_HALF + .5;
export function onStreet({x,z}) { return onRoad(x, z); }

// A street target is observed from the near pavement: a point on the asphalt moves to the kerb on
// the side of `from`, or to the other kerb where no block touches that side. Once a crossing
// starts, finish it even if the reaction expires or the destination moves mid-crossing.
function pavement(point, from) {
  const near = (axis, line, value, along) => {
    const side = Math.sign(value-line) || 1;
    return line + (hasPavement(axis, line, side, along) ? side : -side)*curb;
  };
  const v = verticalAt(point.x, point.z), h = horizontalAt(point.x, point.z);
  return {
    x: v === undefined ? point.x : near('z', v, from.x, point.z),
    z: h === undefined ? point.z : near('x', h, from.z, point.x),
  };
}

// Unit separation vector away from neighbours inside personal space. Deterministic even when
// two actors occupy exactly the same point (their id picks the direction).
function crowdPush(actor, x, z, neighbors) {
  let ax = 0, az = 0;
  for (const other of neighbors) {
    if (other === actor) continue;
    const op = (other.holder || other.obj)?.position;
    if (!op) continue;
    const ox = x-op.x, oz = z-op.z, d = Math.hypot(ox,oz);
    if (d >= 1.05) continue;
    if (d > 1e-3) { ax += ox/d*(1.05-d)/1.05; az += oz/d*(1.05-d)/1.05; }
    else {
      const label = String(actor.id ?? (actor.police ? 'officer' : 'civilian'));
      let hash = 0; for (let i = 0; i < label.length; i++) hash = (hash*31 + label.charCodeAt(i)) | 0;
      const angle = (Math.abs(hash) % 628) / 100;
      ax += Math.cos(angle); az += Math.sin(angle);
    }
  }
  const magnitude = Math.hypot(ax,az);
  if (magnitude > 1) { ax /= magnitude; az /= magnitude; }
  return [ax, az];
}

// Below the first speed (m/s) a person walks, above the second they run, between they blend.
const RUN_FROM = 2.6, RUN_FULL = 4.2;

/**
 * Walk, run and idle weights for a person covering `speed` metres a second. Both strides share one
 * cycle rate, so the feet match the ground and the blend does not scissor the legs.
 */
export function setGait(actor, speed, moving, dt = 0) {
  const { walk, run, idle } = actor;
  idle?.setEffectiveWeight(moving ? 0 : 1);
  if (!moving) { walk?.setEffectiveWeight(0); run?.setEffectiveWeight(0); actor.gait = 0; return; }
  // ease into a new pace, so nobody snaps from a walk into a sprint
  actor.gait = actor.gait ? actor.gait + (speed - actor.gait) * (1 - Math.exp(-8 * dt)) : speed;
  if (!run || !walk) { walk?.setEffectiveWeight(1).setEffectiveTimeScale(actor.gait / WALK_CLIP_SPEED); return; }
  const t = Math.min(1, Math.max(0, (actor.gait - RUN_FROM) / (RUN_FULL - RUN_FROM))), w = t * t * (3 - 2 * t);
  const walkLength = walk.getClip().duration, runLength = run.getClip().duration;
  const stride = WALK_CLIP_SPEED * walkLength * (1 - w) + RUN_CLIP_SPEED * runLength * w;   // metres per cycle
  const cycles = actor.gait / stride;
  walk.setEffectiveWeight(1 - w).setEffectiveTimeScale(cycles * walkLength);
  run.setEffectiveWeight(w).setEffectiveTimeScale(cycles * runLength);
  run.time = ((walk.time / walkLength + RUN_PHASE) % 1) * runLength;
}

// Reactions temporarily own the actor's position, then guide them back to their route.
export function react(actor, random = Math.random) {
  actor.intent = actor.police || random() < .35 ? 'fight' : 'run';
  actor.provoked = true; // a direct hit is not the same as the heat-based patrol response
  actor.remaining = 5 + random()*4;
}
export function moveActor(actor, home, player, heat, dt, collide, cars = [], neighbors = []) {
  if (actor.duty) return false; // an officer on duty is moved by the police lanes
  const pos = (actor.holder || actor.obj).position;
  const dx = player.x-pos.x, dz = player.z-pos.z;
  const distance = Math.hypot(dx,dz);
  if (actor.police && actor.ticketing && heat < 10) { actor.intent = 'citation'; actor.remaining = 1; }
  // Only the officers the game assigned to this incident close in. Without this every patrol
  // within 68 m ran at the same point and they stacked into one another around the player.
  if (actor.police && heat >= 10 && distance < 68 && actor.engage !== false) {
    actor.intent = 'fight'; actor.remaining = 2;
  } else if (actor.police && actor.engage === false && actor.intent === 'fight' && !actor.provoked) {
    actor.intent = 'return'; actor.remaining = 0;
  }
  // A wounded fixer flees first (intent 'run'), then hunts the player until actor.hostile runs out.
  if (actor.hostile > 0 && actor.intent !== 'run' && distance < 40) { actor.intent = 'fight'; actor.remaining = 2; }
  if (!actor.intent && onStreet(pos)) { actor.intent = 'return'; actor.remaining = 0; }
  if (!actor.intent) return false;
  if (actor.intent === 'film') {            // stands still, faces the player, phone up
    if ((actor.remaining -= dt) <= 0) actor.intent = 'return';
    (actor.holder || actor.obj).rotation.y = Math.atan2(dx, dz);
    setGait(actor, 0, false, dt);
    return false;
  }
  if ((actor.remaining -= dt) <= 0) { actor.intent = 'return'; actor.provoked = false; }
  const back = actor.intent === 'return', flee = actor.intent === 'run';
  if (!actor.crossing && back && Math.hypot(home.x-pos.x,home.z-pos.z) < .3) {
    actor.intent = null; pos.x=home.x; pos.z=home.z;
    if (actor.obj) { actor.obj.rotation.y=Math.PI; setGait(actor, 0, false); }
    return false;
  }
  const reach = actor.intent === 'citation' ? 3 : actor.police ? 7 : 1.6;
  const wantsMove = back || (flee ? distance < 30 : distance > reach);
  const target = back ? home : flee ? {
    x: pos.x-dx*(30-distance)/Math.max(distance,.01),
    z: pos.z-dz*(30-distance)/Math.max(distance,.01),
  } : player;
  const goal = pavement(target, pos);
  if (!actor.crossing && onStreet(pos)) actor.crossing = pavement(pos, wantsMove ? goal : pos);
  const dest = actor.crossing || goal;
  const x = dest.x-pos.x, z = dest.z-pos.z, len = Math.hypot(x,z);
  let moving = !!(actor.crossing || wantsMove) && len > .001, speed = 0;
  if (moving) {
    // Police approach at a walk, not a sprint. They still catch a walking player but a
    // sprint or a car breaks contact; close range is slower still.
    const pace = back ? 2.7 : flee ? 4.6 : actor.police ? (distance < 10 ? 2.0 : 2.9) : 3.6;
    const step = Math.min(len, dt*pace);
    speed = pace;
    let [nx,nz] = collide(pos.x+x/len*step,pos.z+z/len*step);
    // Local separation: officers converging on the same target used to occupy the same
    // coordinates. Nudge away from nearby people before committing the step.
    if (neighbors.length) {
      const [ax,az] = crowdPush(actor,nx,nz,neighbors);
      if (ax || az) [nx,nz] = collide(nx+ax*Math.min(step,.25), nz+az*Math.min(step,.25));
    }
    // Yield before stepping off the kerb, never after entering the road.
    // An officer writing a ticket walks past cars that stand still: they are queued behind the stopped driver.
    if (!actor.crossing && onStreet({x:nx,z:nz}) && cars.some(car => Math.hypot(car.x-nx,car.z-nz)<12 &&
        (actor.intent !== 'citation' || Math.abs(car.v ?? car.speed ?? 0) > .5))) {
      moving = false;
    } else {
      pos.x=nx; pos.z=nz;
    }
  } else if (neighbors.length) {
    // Even when standing at the arrest/standoff point, do not let people occupy one spot.
    const [ax,az] = crowdPush(actor,pos.x,pos.z,neighbors);
    if (ax || az) {
      const [nx,nz] = collide(pos.x+ax*Math.min(dt*2,.25), pos.z+az*Math.min(dt*2,.25));
      pos.x=nx; pos.z=nz;
    }
  }
  if (actor.crossing || (back && moving)) {
    const left = Math.hypot(dest.x-pos.x,dest.z-pos.z);
    actor.stalled = left >= len-dt*.1 ? (actor.stalled || 0)+dt : 0;
    if (left < .02 || actor.stalled > 1) {
      // A blocked kerb or wall must not strand an actor indefinitely.
      if (actor.stalled > 1) { pos.x=home.x; pos.z=home.z; actor.intent='return'; }
      actor.crossing = null;
      actor.stalled = 0;
    }
  }
  (actor.holder || actor.obj).rotation.y = Math.atan2(x,z);
  setGait(actor, speed, moving, dt);
  return actor.intent !== 'citation' && !back && !flee && distance <= reach;
}

/** Calm every NPC after an arrest or a death: hostile fixers stop hunting and nobody keeps fighting or fleeing. */
export function calmNpcs(list) {
  for (const npc of list || []) { npc.hostile = 0; npc.intent = null; npc.remaining = 0; npc.provoked = false; }
}
