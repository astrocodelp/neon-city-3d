import { edgePenalty } from './city-layout.js';
import { power } from './car-wear.js';
import { isBike, leanBrake, leanStep, leanTurn } from './motorcycle.js';
import { BOUNCE, exitOffsets, specOf, touchGap } from './vehicle-classes.js';

export { exitOffsets };

// Brake and steer together and the car slides: it turns harder, brakes less and travels where it was
// going. Letting go after a long slide gives a short boost. A tool for corners, no faster over a street.
export const SLIDE = { steer: 0.35, speed: 9, held: 0.6, charge: 1.2, enough: 0.35, boost: 1.3, top: 1.15 };
const settle = v => { v.slide = v.slip = v.charge = v.boost = 0; if (v.lean) v.lean = 0; };
const still = v => { v.accelNow = v.turnNow = 0; v.braking = v.reversing = false; };

// Player-controlled vehicle rules, independent from rendering.
export function createVehicleSystem({ onCrime = () => {}, onCollision = () => {}, brakingScale = () => 1 } = {}) {
  let driving = null;
  let collisionCooldown = 0;
  function enter(vehicle, player) {
    if (driving || !vehicle || vehicle.destroyed) return { ok: false, reason: 'Vehicle unavailable' };
    const distance = Math.hypot(vehicle.x - player.x, vehicle.z - player.z);
    if (distance > (vehicle.interactionRadius || 7)) return { ok: false, reason: 'Move closer to the driver door' };
    driving = { vehicle, stolen: false, enteredAt: performanceNow() };
    if (vehicle.occupied && !vehicle.playerOwned) {
      driving.stolen = true;
      onCrime({ type: 'vehicle-theft', x: vehicle.x, z: vehicle.z, vehicle });
    }
    vehicle.playerDriving = true; delete vehicle.fallen; // a bike that lies there is picked up
    return { ok: true, stolen: driving.stolen, vehicle };
  }
  function step(input, dt) {
    if (!driving) return null;
    const v = driving.vehicle, s = specOf(v), able = power(v.health, s), bike = isBike(v); // s: what this class can do
    dt = Math.min(0.05, Math.max(0, dt));
    collisionCooldown = Math.max(0, collisionCooldown - dt);
    const throttle = input.forward ? 1 : input.back ? -1 : 0;
    const maxForward = (v.maxSpeed || s.top) * able.top; // a wreck only limps
    const maxReverse = -s.reverse, accel = s.accel * able.accel, before = v.speed;
    // input.steer is the analogue stick (+ is left); keys steer when it is centred.
    const steer = input.steer ? Math.max(-1, Math.min(1, input.steer)) : (input.left ? 1 : 0) - (input.right ? 1 : 0);
    // input.assisted: the steering help brakes for a corner, which must not throw the car sideways.
    const want = s.slide > 0 && !!input.brake && !input.assisted && Math.abs(steer) > SLIDE.steer && v.speed > SLIDE.speed;
    v.slide = (v.slide || 0) + ((want ? 1 : 0) - (v.slide || 0)) * (1 - Math.exp(-(want ? 7 : 3.5) * dt));
    if (!want && v.slide < 0.02) v.slide = 0;
    if (want && v.slide > SLIDE.held) v.charge = Math.min(1, (v.charge || 0) + dt / SLIDE.charge);
    else if (!input.brake && v.charge) { v.boost = v.charge >= SLIDE.enough ? v.charge * SLIDE.boost : 0; v.charge = 0; }
    const boosted = v.boost > 0 && throttle > 0;
    v.boost = input.brake ? 0 : Math.max(0, (v.boost || 0) - dt);
    const top = maxForward * (boosted ? SLIDE.top : 1);

    if (input.brake) v.speed = Math.sign(v.speed)*Math.max(0,Math.abs(v.speed)-(s.brake - .7 * s.brake * v.slide)*(bike ? leanBrake(v) : 1)*brakingScale()*dt);
    // Above the top speed (a boost that ran out, a car just wrecked) it slows down, not in one frame.
    else if (throttle > 0) v.speed = v.speed > top ? Math.max(top, v.speed - 8 * dt) : Math.min(top, v.speed + (boosted ? accel + 14 : accel) * dt);
    else if (throttle < 0) v.speed = Math.max(maxReverse, v.speed - (v.speed > 0 ? s.brake * .8 : accel / 1.2) * dt);
    else v.speed *= Math.exp(-s.coast * dt);

    if (Math.abs(v.speed) < 0.015) v.speed = 0;
    const turn = Math.min(1, Math.abs(v.speed) / 2.5) * Math.sign(v.speed || 1);
    v.steering = (v.steering||0)+(steer-(v.steering||0))*(1-Math.exp(-s.steer*dt));
    let turned = v.steering * turn * 1.65 * s.grip * (v.grip || 1) * (1 + 0.75 * v.slide * s.slide) * dt / (1+Math.abs(v.speed)*.035); // jobs-economy: tyre upgrades set v.grip
    if (bike && dt) { // it leans first and then turns (js/motorcycle.js)
      leanStep(v, v.steering, dt);
      turned = leanTurn(v, turned / dt, 1 + 0.75 * v.slide * s.slide) * dt;
    }
    if (s.tight) { // a long vehicle needs room, however slowly it goes
      const most = Math.abs(v.speed) / s.tight * dt;
      turned = Math.max(-most, Math.min(most, turned));
    }
    v.heading += turned;
    if (dt) { // for the picture and the sound
      v.accelNow = (v.accelNow || 0) + ((v.speed - before) / dt - (v.accelNow || 0)) * (1 - Math.exp(-8 * dt));
      v.turnNow = turned / dt;
      v.braking = !!input.brake || (throttle < 0 && before > 0); v.reversing = v.speed < 0;
    }
    v.slip = (v.slip || 0) + (v.steering * 0.55 * v.slide - (v.slip || 0)) * (1 - Math.exp(-6 * dt));
    if (!v.slide && Math.abs(v.slip) < 0.001) v.slip = 0;
    const dx = Math.sin(v.heading - v.slip) * v.speed * dt;
    const dz = Math.cos(v.heading - v.slip) * v.speed * dt;
    return { dx, dz, speed: v.speed, heading: v.heading };
  }
  // hit: what js/vehicle-contact.js found when it was another vehicle: { car, zone, speed }, where speed
  // is what is left when that one gave way. Without it this was a wall.
  function collision(impact = Math.abs(driving?.vehicle.speed || 0), hit = null) {
    if (!driving) return;
    const v = driving.vehicle, zone = hit?.zone ?? (v.speed < 0 ? 'rear' : 'front'), gaveWay = hit?.speed !== undefined;
    v.speed = gaveWay ? hit.speed : v.speed * -BOUNCE;
    if (!gaveWay || impact > 3) settle(v); // leaning on a car is no crash
    if (collisionCooldown <= 0 && impact > 3) {
      const info = { type: 'vehicle-collision', impact, zone, vehicle: v };
      if (hit) info.car = hit.car;
      if (zone === 'left' || zone === 'right') info.side = zone === 'left' ? 1 : -1;
      onCollision(info); collisionCooldown = 0.65;
    }
  }
  // A slide along a wall (js/wall-slide.js): a brush costs little, a steep hit costs speed once.
  function scrape({ keep, heading, impact }, dt, free) {
    if (!driving) return;
    const v = driving.vehicle;
    const off = Math.atan2(Math.sin(heading - v.heading), Math.cos(heading - v.heading));
    if (collisionCooldown <= 0) {
      v.speed *= keep;
      if (impact > 3) { settle(v); onCollision({ type: 'vehicle-scrape', impact, side: off > 0 ? -1 : 1, zone: off > 0 ? 'right' : 'left', vehicle: v }); } // +1: the wall is on the left
      collisionCooldown = 0.65;
    }
    v.speed *= Math.exp(-((1 - keep) * 6 + 0.4) * dt);
    const turned = v.heading + off * (1 - Math.exp(-6 * dt));
    if (free(v.x, v.z, turned)) v.heading = turned;
  }
  function exit(vehicle, player, findSafePosition) {
    if (!driving || driving.vehicle !== vehicle) return { ok: false, reason: 'Not driving' };
    const candidates = exitOffsets(vehicle);
    const position = findSafePosition(vehicle, candidates);
    if (!position) return { ok: false, reason: 'Stop somewhere with room to open the door' };
    player.x = position.x; player.z = position.z;
    vehicle.playerDriving = false; vehicle.speed = 0; vehicle.steering=0; settle(vehicle); still(vehicle); vehicle.occupied = false;
    driving = null;
    return { ok: true, position };
  }
  return { enter, step, exit, collision, scrape, get driving() { return driving; },
    reset() { if (driving) { driving.vehicle.playerDriving = false; settle(driving.vehicle); still(driving.vehicle); } driving = null; } };
}
function performanceNow() { return globalThis.performance?.now?.() || Date.now(); }

// Overlapping discs follow the chassis, including during turns: three for a car, more for a long one.
// Collision penalty is 0 for a clear pose and grows with penetration depth otherwise. Keeping
// the depth (instead of a boolean) lets a car that started a frame inside another vehicle or a
// wall drive *out* of the overlap; the old boolean blocked every direction and felt like the
// controls had died until the player got out.
export function collisionPenalty(v, walls, parked, traffic) {
  const { r, discs } = specOf(v);
  let penalty = 0;
  for (const d of discs) {
    const x=v.x+d*Math.sin(v.heading), z=v.z+d*Math.cos(v.heading);
    const outside = edgePenalty(x, z);
    if (outside > 0) penalty += outside;
    for (const c of walls) {
      const qx=Math.abs(x-c.x)-c.hx, qz=Math.abs(z-c.z)-c.hz;
      if (qx >= r || qz >= r) continue; // far enough away: no penalty, skip the square root
      // Signed distance from the disc centre to the box, negative inside. Using the nearest
      // face for an inside point makes the gradient point out of the wall.
      const signed = qx <= 0 && qz <= 0 ? -Math.min(-qx, -qz) : Math.hypot(Math.max(qx,0),Math.max(qz,0));
      if (signed < r) penalty += r - signed;
    }
    for (const group of [parked,traffic]) for (const c of group) {
      if (c===v || Math.abs(x-c.x)>6 || Math.abs(z-c.z)>6) continue; // no two vehicles touch from further
      const other = specOf(c).half, touch = touchGap(v, c);
      const hx=c.hx??Math.sin(c.heading), hz=c.hz??Math.cos(c.heading);
      const t=Math.max(-other,Math.min(other,(x-c.x)*hx+(z-c.z)*hz));
      const gap=Math.hypot(x-c.x-t*hx,z-c.z-t*hz);
      if (gap < touch) penalty += touch - gap;
    }
  }
  return penalty;
}

export function blockedPose(v, walls, parked, traffic) {
  return collisionPenalty(v, walls, parked, traffic) > 1e-9;
}
