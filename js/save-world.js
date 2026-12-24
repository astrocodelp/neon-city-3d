// Where the player and their cars were, and how to put them back. Pure, no three.js:
// game.js hands in plain objects and applies the plan it gets back.
const LIMIT = 400;         // m; a generous bound, the map is growing. game.js tests the real edge
const MAX_CARS = 8;
const GETAWAY_CAR = 'car-8'; // the free west side getaway car (js/car-spawns.js)

const round = (v, places) => Math.round(v * 10 ** places) / 10 ** places;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const near = (v, limit) => Number.isFinite(v) && Math.abs(v) <= limit;
const str = (v, max = 80) => (typeof v === 'string' && v ? v.slice(0, max) : null);

// `camera` has position and rotation (order YXZ), `driving` is vehicleSystem.driving, `outside`
// is the pose the player returns to from a room (venues.saved, null outdoors).
export function captureWorld({ camera, driving = null, outside = null, place = null, cars = [], lastCarId = null }) {
  const car = driving?.vehicle ?? null;
  const pose = outside ?? camera;
  const kept = new Set([car, cars.find(c => c.id === lastCarId), ...cars.filter(c => c.playerOwned)]);
  return {
    x: round(car ? car.x : pose.position.x, 1),
    z: round(car ? car.z : pose.position.z, 1),
    // A car's heading points the other way round from the camera's yaw.
    yaw: round(wrap(car ? car.heading + Math.PI : pose.rotation.y), 3),
    place,
    seat: car?.id ?? null,
    stolen: !!driving?.stolen,
    cars: [...kept].filter(c => c && Number.isFinite(c.x) && Number.isFinite(c.z) && Number.isFinite(c.heading))
      .slice(0, MAX_CARS)
      .map(c => ({ id: c.id, model: c.model, x: round(c.x, 1), z: round(c.z, 1), h: round(wrap(c.heading), 3) })),
  };
}

export function resumePlan(data, { spawn, limit = LIMIT }) {
  const world = data?.world;
  const known = { place: near(world?.x, limit) && near(world?.z, limit) && Number.isFinite(world?.yaw), wanted: !!data?.wanted };
  const cars = (Array.isArray(world?.cars) ? world.cars : [])
    .filter(c => str(c?.id) && near(c.x, limit) && near(c.z, limit) && Number.isFinite(c.h))
    .slice(0, MAX_CARS);
  // No seat without a place: the player would be put in a car somewhere unknown.
  const id = known.place ? str(world.seat) : null;
  const seat = id ? { id, model: str(cars.find(c => c.id === id)?.model) } : null;
  const raw = {};
  for (const key of ['world', 'wanted', 'droppedJob']) if (data?.[key] !== undefined) raw[key] = data[key];
  return {
    x: known.place ? world.x : spawn.x,
    z: known.place ? world.z : spawn.z,
    yaw: known.place ? world.yaw : spawn.yaw ?? 0,
    seat,
    stolen: !!seat && world.stolen === true,
    cars,
    heat: Number.isFinite(data?.wanted?.heat) ? Math.max(0, Math.min(100, data.wanted.heat)) : 0,
    droppedJob: str(data?.droppedJob),
    known,
    raw,
  };
}

/**
 * An old save may put a car where a vehicle stands now that was not there then. That one makes room: the
 * next free place along its own kerb, in steps of 6 m. With none free it stays, and can still drive out.
 */
export function makeRoom(vehicle, blocked) {
  if (!blocked(vehicle)) return false;
  const { x, z, heading } = vehicle;
  for (const step of [6, -6, 12, -12, 18]) {
    vehicle.x = x + Math.sin(heading) * step; vehicle.z = z + Math.cos(heading) * step;
    if (!blocked(vehicle)) return true;
  }
  vehicle.x = x; vehicle.z = z;
  return false;
}

/** The car in `list` for a saved one. For the seat another car will do, so a driver wakes in one. */
export function matchCar(list, saved, { seat = false } = {}) {
  if (!saved) return null;
  const same = list.find(c => c.id === saved.id);
  if (same || !seat) return same ?? null;
  const spare = list.filter(c => !c.playerOwned && !c.playerDriving && !c.destroyed && c.id !== GETAWAY_CAR);
  return spare.find(c => c.model === saved.model) ?? spare[0] ?? null;
}
