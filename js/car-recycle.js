// A car left standing in a traffic lane is a wall to every car behind it (TrafficSim.leaderGap),
// so a few stolen cars freeze the streets for the rest of the session. Once a second this moves
// abandoned ones away, only where the player cannot see it happen. No three.js: game.js wires it
// to PlayerVehicles.list and the Traffic object; node tests drive it with plain objects.
import { LANE, CAR_WID, CAR_LEN } from './traffic-sim.js';
import { specOf, touchGap, CLASSES } from './vehicle-classes.js';
import { verticalAt, horizontalAt } from './city-layout.js';
import { CAR_SPAWNS } from './car-spawns.js';
import { DEALERSHIP } from './commerce.js';

const GAP = 10; // free space a returning traffic car needs around it

const longer = vehicle => Math.max(0, specOf(vehicle).L - CAR_LEN) / 2;
// Closer than this somebody already stands there. The dealer's bays are 4 m apart; a long vehicle needs
// the room to stand nose to nose.
const meet = (a, b) => (longer(a) + longer(b) > 0.3 ? specOf(a).half + specOf(b).half + touchGap(a, b) : 4);

// True where a parked vehicle's centre is close enough to a lane to stop an ordinary car.
export function onTrafficLane(x, z, vehicle) {
  const { cls, laneW } = specOf(vehicle), near = cls ? (laneW + CLASSES.sedan.laneW) / 2 : CAR_WID;
  const onLane = off => Math.abs(Math.abs(off) - LANE) < near; // undefined line: NaN, so false
  return onLane(x - verticalAt(x, z)) || onLane(z - horizontalAt(x, z));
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
      [...traffic.sim.cars, ...vehicles].every(o => Math.hypot(o.x - x, o.z - z) >= GAP + longer(vehicle) + longer(o));
    const car = traffic.sim.respawn({ id, model: vehicle.model }, clear);
    if (!car) return false;
    // sim.cars and the render views stay in lockstep: both gain the same last slot.
    traffic.cars.push({ holder: vehicle.holder, yaw: Math.atan2(-car.hz, car.hx) });
    vehicles.splice(vehicles.indexOf(vehicle), 1);
    return true;
  }

  function sendHome(vehicle, hidden, home = homeOf(vehicle)) {
    if (!home || Math.hypot(vehicle.x - home.x, vehicle.z - home.z) < 0.5) return false;
    if (!hidden(home.x, home.z) || vehicles.some(o => o !== vehicle && Math.hypot(o.x - home.x, o.z - home.z) < meet(o, vehicle))) return false;
    // car-N keeps its slot in the list: steal jobs address cars by index.
    Object.assign(vehicle, { x: home.x, z: home.z, heading: home.heading, speed: 0, steering: 0, health: 100, destroyed: false });
    delete vehicle.dent; delete vehicle.push; delete vehicle.fallen;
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
      if (vehicle.playerDriving || keep(vehicle, index) || !hidden(vehicle.x, vehicle.z) || !onTrafficLane(vehicle.x, vehicle.z, vehicle)) continue;
      const moved = String(vehicle.id).startsWith('traffic-') ? refill(vehicle, hidden) : sendHome(vehicle, hidden);
      if (moved) { done.push(vehicle); onRecycle(vehicle); }
    }
    return done;
  }

  // After an arrest the police keep a stolen car: a street car goes back to its owner's kerb, one
  // taken out of traffic goes back into it, or is towed away when there is no room yet.
  function impound(vehicle, player) {
    const i = vehicles.indexOf(vehicle);
    if (i < 0 || vehicle.playerOwned) return false;
    if (String(vehicle.id).startsWith('traffic-')) {
      const away = (x, z) => Math.hypot(x - player.x, z - player.z) > range;
      if (!traffic?.sim || !refill(vehicle, away)) { vehicles.splice(i, 1); vehicle.holder?.parent?.remove(vehicle.holder); }
      return true;
    }
    // Its own kerb, or another free one when somebody has parked there.
    const taken = s => vehicles.some(o => o !== vehicle && Math.hypot(o.x - s.x, o.z - s.z) < meet(o, vehicle));
    // A truck or a bus only fits where one stands.
    const fits = s => longer(vehicle) <= longer(s) || s === homeOf(vehicle);
    const kerb = [homeOf(vehicle), ...spawns].find(s => s && fits(s) && !taken(s));
    if (!kerb) return false;
    sendHome(vehicle, () => true, kerb);
    return true;
  }

  return { update, impound };
}
