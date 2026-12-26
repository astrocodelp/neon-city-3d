import { edgePenalty } from './city-layout.js';
import { interactionRadius, nounOf, specOf } from './vehicle-classes.js';

// The same decision is used after the simulation tick and again on E / tap.
export const STOP_SPEED = 0.5; // m/s; traffic often creeps rather than reaching zero
export function restriction(car) {
  if (car.destroyed || car.playerDriving || car.net) return 'Vehicle unavailable';
  if (car.model === 'Cop') return 'Police car locked';
  if (Math.abs(car.v ?? car.speed ?? 0) > STOP_SPEED) return `Wait for the ${nounOf(car)} to stop`;
  return '';
}

export function vehicleAt(position, parked, traffic) {
  let target = null, reason = '', best = Infinity, nearestBlocked = Infinity;
  for (const group of [parked, traffic]) for (const car of group) {
    const distance = Math.hypot(car.x-position.x, car.z-position.z);
    if (distance > (car.interactionRadius ?? interactionRadius(car))) continue;
    const why = restriction(car);
    if (why) {
      if (distance < nearestBlocked) { nearestBlocked = distance; reason = why; }
    } else if (distance < best) { target = car; best = distance; }
  }
  return { target, reason: target ? '' : reason };
}

// Sim and renderer iterate in lockstep. Detach both slots together; the existing
// holder stays in the scene, and the new owner has no lane/route coordinates.
export function takeTraffic(traffic, car, parked) {
  return restriction(car) ? null : detach(traffic, car, parked);
}
/** The same for a motorcycle that lost its rider, at any speed. */
export function dropFromTraffic(traffic, car, parked) {
  const vehicle = detach(traffic, car, parked);
  return vehicle && Object.assign(vehicle, { occupied: false, health: 85 });
}
function detach(traffic, car, parked) {
  const index = traffic.sim.cars.indexOf(car);
  const view = traffic.cars[index];
  if (!view) return null;
  traffic.sim.cars.splice(index, 1);
  traffic.cars.splice(index, 1);
  const vehicle = {
    id: `traffic-${car.id}`, model: car.model, holder: view.holder,
    x: car.x, z: car.z, heading: Math.atan2(car.hx, car.hz), speed: 0,
    occupied: true, health: 100, interactionRadius: interactionRadius(car), playerDriving: false,
  };
  parked.push(vehicle);
  return vehicle;
}

function insideCar(x, z, c) {
  const hx = c.hx ?? Math.sin(c.heading), hz = c.hz ?? Math.cos(c.heading);
  const dx = x-c.x, dz = z-c.z, { cls, L, W } = specOf(c);
  return Math.abs(dx*hx+dz*hz) < (cls ? L/2+.65 : 3) && Math.abs(dx*hz-dz*hx) < (cls ? W/2+.83 : 1.75);
}

export function safeExit(vehicle, offsets, walls, parked, traffic, people) {
  for (const [dx,dz] of offsets) {
    const x = vehicle.x+dx, z = vehicle.z+dz;
    if (edgePenalty(x, z) > 0) continue;
    if (people.some(p => Math.hypot(x-p.x,z-p.z) < 1.15)) continue;
    // Check the short path too: never teleport through a thin wall or a car.
    let clear = true;
    for (let i=1; i<=12; i++) {
      const a = vehicle.x+dx*i/12, b = vehicle.z+dz*i/12;
      if (walls.some(w => Math.abs(a-w.x)<w.hx+.45 && Math.abs(b-w.z)<w.hz+.45) ||
          parked.some(c => c!==vehicle && insideCar(a,b,c)) || traffic.some(c => insideCar(a,b,c))) {
        clear = false; break;
      }
    }
    if (clear) return {x,z};
  }
  return null;
}
