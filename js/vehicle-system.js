// Player-controlled vehicle rules, independent from rendering.
export function createVehicleSystem({ onCrime = () => {}, onCollision = () => {} } = {}) {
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
    const maxForward = v.maxSpeed || 25;
    const maxReverse = -9;
    if (throttle > 0) v.speed = Math.min(maxForward, v.speed + 12 * dt);
    else if (throttle < 0) v.speed = Math.max(maxReverse, v.speed - (v.speed > 0 ? 24 : 10) * dt);
    else v.speed *= Math.exp(-1.25 * dt);
    if (input.brake) v.speed *= Math.exp(-7 * dt);
    if (Math.abs(v.speed) < 0.015) v.speed = 0;
    const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const turn = Math.min(1, Math.abs(v.speed) / 2.5) * Math.sign(v.speed || 1);
    v.heading += steer * turn * 1.25 * dt;
    const dx = Math.sin(v.heading) * v.speed * dt;
    const dz = Math.cos(v.heading) * v.speed * dt;
    return { dx, dz, speed: v.speed, heading: v.heading };
  }
  function collision(impact = Math.abs(driving?.vehicle.speed || 0)) {
    if (!driving) return;
    const v = driving.vehicle;
    v.speed *= -0.16;
    if (collisionCooldown <= 0 && impact > 3) { onCollision({ type: 'vehicle-collision', impact }); collisionCooldown = 0.65; }
  }
  function exit(vehicle, player, findSafePosition) {
    if (!driving || driving.vehicle !== vehicle) return { ok: false, reason: 'Not driving' };
    const candidates = [
      [-Math.cos(vehicle.heading) * 2.7, Math.sin(vehicle.heading) * 2.7],
      [Math.cos(vehicle.heading) * 2.7, -Math.sin(vehicle.heading) * 2.7],
      [-Math.sin(vehicle.heading) * 4, -Math.cos(vehicle.heading) * 4],
      [Math.sin(vehicle.heading) * 4, Math.cos(vehicle.heading) * 4],
    ];
    const position = findSafePosition(vehicle, candidates);
    if (!position) return { ok: false, reason: 'Stop somewhere with room to open the door' };
    player.x = position.x; player.z = position.z;
    vehicle.playerDriving = false; vehicle.speed = 0; vehicle.occupied = false;
    driving = null;
    return { ok: true, position };
  }
  return { enter, step, exit, collision, get driving() { return driving; },
    reset() { if (driving) driving.vehicle.playerDriving = false; driving = null; } };
}
function performanceNow() { return globalThis.performance?.now?.() || Date.now(); }
