// A car left standing in a traffic lane is a wall to every car behind it (TrafficSim.leaderGap),
// so a few stolen cars freeze the streets for the rest of the session. Once a second this moves
// abandoned ones away, only where the player cannot see it happen. No three.js: game.js wires it
// to PlayerVehicles.list and the Traffic object; node tests drive it with plain objects.
import { LINES, LANE, ROAD_HALF, CAR_WID } from './traffic-sim.js';
import { CAR_SPAWNS } from './car-spawns.js';
import { DEALERSHIP } from './commerce.js';

const EDGE = LINES[LINES.length - 1] + ROAD_HALF;
const GAP = 10; // free space a returning traffic car needs around it

// True where a parked car's centre is close enough to a lane to stop traffic.
export function onTrafficLane(x, z) {
  return LINES.some(line => [line - LANE, line + LANE].some(lane =>
    (Math.abs(x - lane) < CAR_WID && Math.abs(z) <= EDGE) || (Math.abs(z - lane) < CAR_WID && Math.abs(x) <= EDGE)));
}

// vehicles: the live PlayerVehicles.list (mutated in place). traffic: { sim, cars } as in agents.js.
export function createCarRecycler({ vehicles, traffic, spawns = CAR_SPAWNS, dealership = DEALERSHIP, range = 60, interval = 1, onRecycle = () => {} }) {
  let wait = 0;

  // Where a car-N or owned car belongs. Traffic cars have no home: they rejoin the sim.
  function homeOf(vehicle) {
    if (vehicle.playerOwned) return dealership[vehicle.dealerId] || null;
    const m = /^car-(\d+)$/.exec(vehicle.id);
    return m ? spawns[Number(m[1])] || null : null;
  }

  function refill(vehicle, hidden) {
    const id = Number(vehicle.id.slice('traffic-'.length));
    const clear = (x, z) => hidden(x, z) &&
      [...traffic.sim.cars, ...vehicles].every(o => Math.hypot(o.x - x, o.z - z) >= GAP);
    const car = traffic.sim.respawn({ id, model: vehicle.model }, clear);
    if (!car) return false;
    // sim.cars and the render views stay in lockstep: both gain the same last slot.
    traffic.cars.push({ holder: vehicle.holder, yaw: Math.atan2(-car.hz, car.hx) });
    vehicles.splice(vehicles.indexOf(vehicle), 1);
    return true;
  }

  function sendHome(vehicle, hidden) {
    const home = homeOf(vehicle);
    if (!home || Math.hypot(vehicle.x - home.x, vehicle.z - home.z) < 0.5) return false;
    if (!hidden(home.x, home.z) || vehicles.some(o => o !== vehicle && Math.hypot(o.x - home.x, o.z - home.z) < 4)) return false;
    // car-N keeps its slot in the list: steal jobs address cars by index.
    Object.assign(vehicle, { x: home.x, z: home.z, heading: home.heading, speed: 0, steering: 0, health: 100, destroyed: false });
    if (!vehicle.playerOwned) { // a street car also loses the upgrades that followed the player into it
      vehicle.occupied = home.occupied;
      delete vehicle.maxSpeed; delete vehicle.grip; delete vehicle.armor;
    }
    vehicle.holder?.position.set(home.x, 0, home.z);
    if (vehicle.holder) vehicle.holder.rotation.y = home.heading - Math.PI / 2;
    return true;
  }

  // ctx: { player: {x, z}, inView?(x, z), keep?(vehicle, index) } where keep protects the car an
  // active steal job needs. Returns the vehicles recycled on this tick.
  function update(dt, { player, inView = () => false, keep = () => false } = {}) {
    wait += dt;
    if (wait < interval || !player || !traffic?.sim) return [];
    wait = 0;
    const hidden = (x, z) => Math.hypot(x - player.x, z - player.z) > range && !inView(x, z);
    const done = [];
    for (const [index, vehicle] of [...vehicles].entries()) {
      if (vehicle.playerDriving || keep(vehicle, index) || !hidden(vehicle.x, vehicle.z) || !onTrafficLane(vehicle.x, vehicle.z)) continue;
      const moved = String(vehicle.id).startsWith('traffic-') ? refill(vehicle, hidden) : sendHome(vehicle, hidden);
      if (moved) { done.push(vehicle); onRecycle(vehicle); }
    }
    return done;
  }

  return { update };
}
