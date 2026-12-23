import { edgePenalty } from './city-layout.js';
import { pace } from './car-wear.js';

export function exitOffsets(vehicle) {
  return [
      [-Math.cos(vehicle.heading) * 2.7, Math.sin(vehicle.heading) * 2.7],
      [Math.cos(vehicle.heading) * 2.7, -Math.sin(vehicle.heading) * 2.7],
      [-Math.sin(vehicle.heading) * 4, -Math.cos(vehicle.heading) * 4],
      [Math.sin(vehicle.heading) * 4, Math.cos(vehicle.heading) * 4],
    ];
}

// Brake and steer together and the car slides: it turns harder, brakes less and travels where it was
// going. Letting go after a long slide gives a short boost. A tool for corners, no faster over a street.
export const SLIDE = { steer: 0.35, speed: 9, held: 0.6, charge: 1.2, enough: 0.35, boost: 1.3, top: 1.15 };
const settle = v => { v.slide = v.slip = v.charge = v.boost = 0; };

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
    vehicle.playerDriving = true;
    return { ok: true, stolen: driving.stolen, vehicle };
  }
  function step(input, dt) {
    if (!driving) return null;
    const v = driving.vehicle;
    dt = Math.min(0.05, Math.max(0, dt));
    collisionCooldown = Math.max(0, collisionCooldown - dt);
    const throttle = input.forward ? 1 : input.back ? -1 : 0;
    const maxForward = (v.maxSpeed || 25) * pace(v.health); // a wreck only limps
    const maxReverse = -9;
    // input.steer is the analogue stick (+ is left); keys steer when it is centred.
    const steer = input.steer ? Math.max(-1, Math.min(1, input.steer)) : (input.left ? 1 : 0) - (input.right ? 1 : 0);
    // input.assisted: the steering help brakes for a corner, which must not throw the car sideways.
    const want = !!input.brake && !input.assisted && Math.abs(steer) > SLIDE.steer && v.speed > SLIDE.speed;
    v.slide = (v.slide || 0) + ((want ? 1 : 0) - (v.slide || 0)) * (1 - Math.exp(-(want ? 7 : 3.5) * dt));
    if (!want && v.slide < 0.02) v.slide = 0;
    if (want && v.slide > SLIDE.held) v.charge = Math.min(1, (v.charge || 0) + dt / SLIDE.charge);
    else if (!input.brake && v.charge) { v.boost = v.charge >= SLIDE.enough ? v.charge * SLIDE.boost : 0; v.charge = 0; }
    const boosted = v.boost > 0 && throttle > 0;
    v.boost = input.brake ? 0 : Math.max(0, (v.boost || 0) - dt);
    const top = maxForward * (boosted ? SLIDE.top : 1);

    if (input.brake) v.speed = Math.sign(v.speed)*Math.max(0,Math.abs(v.speed)-(30-21*v.slide)*brakingScale()*dt);
    // Above the top speed (a boost that ran out, a car just wrecked) it slows down, not in one frame.
    else if (throttle > 0) v.speed = v.speed > top ? Math.max(top, v.speed - 8 * dt) : Math.min(top, v.speed + (boosted ? 26 : 12) * dt);
    else if (throttle < 0) v.speed = Math.max(maxReverse, v.speed - (v.speed > 0 ? 24 : 10) * dt);
    else v.speed *= Math.exp(-1.25 * dt);

    if (Math.abs(v.speed) < 0.015) v.speed = 0;
    const turn = Math.min(1, Math.abs(v.speed) / 2.5) * Math.sign(v.speed || 1);
    v.steering = (v.steering||0)+(steer-(v.steering||0))*(1-Math.exp(-10*dt));
    v.heading += v.steering * turn * 1.65 * (v.grip || 1) * (1 + 0.75 * v.slide) * dt / (1+Math.abs(v.speed)*.035); // jobs-economy: tyre upgrades set v.grip
    v.slip = (v.slip || 0) + (v.steering * 0.55 * v.slide - (v.slip || 0)) * (1 - Math.exp(-6 * dt));
    if (!v.slide && Math.abs(v.slip) < 0.001) v.slip = 0;
    const dx = Math.sin(v.heading - v.slip) * v.speed * dt;
    const dz = Math.cos(v.heading - v.slip) * v.speed * dt;
    return { dx, dz, speed: v.speed, heading: v.heading };
  }
  function collision(impact = Math.abs(driving?.vehicle.speed || 0)) {
    if (!driving) return;
    const v = driving.vehicle;
    v.speed *= -0.16;
    settle(v);
    if (collisionCooldown <= 0 && impact > 3) { onCollision({ type: 'vehicle-collision', impact }); collisionCooldown = 0.65; }
  }
  // A slide along a wall (js/wall-slide.js): a brush costs little, a steep hit costs speed once.
  function scrape({ keep, heading, impact }, dt, free) {
    if (!driving) return;
    const v = driving.vehicle;
    const off = Math.atan2(Math.sin(heading - v.heading), Math.cos(heading - v.heading));
    if (collisionCooldown <= 0) {
      v.speed *= keep;
      if (impact > 3) { settle(v); onCollision({ type: 'vehicle-scrape', impact, side: off > 0 ? -1 : 1 }); } // +1: the wall is on the left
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
    vehicle.playerDriving = false; vehicle.speed = 0; vehicle.steering=0; settle(vehicle); vehicle.occupied = false;
    driving = null;
    return { ok: true, position };
  }
  return { enter, step, exit, collision, scrape, get driving() { return driving; },
    reset() { if (driving) { driving.vehicle.playerDriving = false; settle(driving.vehicle); } driving = null; } };
}
function performanceNow() { return globalThis.performance?.now?.() || Date.now(); }

// Three overlapping discs follow the chassis, including during turns.
// Collision penalty is 0 for a clear pose and grows with penetration depth otherwise. Keeping
// the depth (instead of a boolean) lets a car that started a frame inside another vehicle or a
// wall drive *out* of the overlap; the old boolean blocked every direction and felt like the
// controls had died until the player got out.
export function collisionPenalty(v, walls, parked, traffic) {
  let penalty = 0;
  for (const d of [-1.25,0,1.25]) {
    const x=v.x+d*Math.sin(v.heading), z=v.z+d*Math.cos(v.heading);
    const outside = edgePenalty(x, z);
    if (outside > 0) penalty += outside;
    for (const c of walls) {
      const qx=Math.abs(x-c.x)-c.hx, qz=Math.abs(z-c.z)-c.hz;
      if (qx >= 1.1 || qz >= 1.1) continue; // at least 1.1 away: no penalty, skip the square root
      // Signed distance from the disc centre to the box, negative inside. Using the nearest
      // face for an inside point makes the gradient point out of the wall.
      const signed = qx <= 0 && qz <= 0 ? -Math.min(-qx, -qz) : Math.hypot(Math.max(qx,0),Math.max(qz,0));
      if (signed < 1.1) penalty += 1.1 - signed;
    }
    for (const group of [parked,traffic]) for (const c of group) {
      if (c===v || Math.abs(x-c.x)>4 || Math.abs(z-c.z)>4) continue;
      const hx=c.hx??Math.sin(c.heading), hz=c.hz??Math.cos(c.heading);
      const t=Math.max(-1.25,Math.min(1.25,(x-c.x)*hx+(z-c.z)*hz));
      const gap=Math.hypot(x-c.x-t*hx,z-c.z-t*hz);
      if (gap < 2.18) penalty += 2.18 - gap;
    }
  }
  return penalty;
}

export function blockedPose(v, walls, parked, traffic) {
  return collisionPenalty(v, walls, parked, traffic) > 1e-9;
}
