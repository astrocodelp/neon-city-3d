// Where the player's parked cars start and which model each one is. Pure data, so the job
// generator (js/jobs.js) can name a car model and a place without loading three.js.
export const CAR_FILES = ['NormalCar1.glb', 'SUV.glb', 'SportsCar.glb'];
export const CAR_SPAWNS = [
  // Kerbside, at least CAR_WID from the lane centre: a car parked any closer stops all traffic behind it.
  { x: 4, z: 22.5, heading: Math.PI / 2, occupied: false },
  { x: -33.5, z: 4, heading: 0, occupied: true },
  { x: 44, z: 33.5, heading: -Math.PI / 2, occupied: false },
  { x: -56, z: -22.5, heading: Math.PI / 2, occupied: true },
  // Curbside cars in the outer districts live outside streamed tile roots.
  { x: -65, z: 89.6, heading: Math.PI / 2, occupied: false },
  { x: 89.6, z: -65, heading: 0, occupied: false },
  { x: 66, z: -89.6, heading: -Math.PI / 2, occupied: false },
  { x: -89.6, z: 65, heading: 0, occupied: false },
  // A free getaway car for the west-side contracts. Append only: ids and models follow the index.
  { x: -89.6, z: -50, heading: 0, occupied: false },
  // One on each side of the ring.
  { x: 145.6, z: -56, heading: 0, occupied: false },
  { x: -145.6, z: 56, heading: 0, occupied: false },
  { x: 56, z: 145.6, heading: Math.PI / 2, occupied: false },
  { x: -56, z: -134.4, heading: Math.PI / 2, occupied: false },
  // One of each other kind. They name their model, and no steal job asks for them (job: false).
  // The truck and the bus stand a little further in, so a bus can pass, where the pavement has room for that.
  { model: 'Bike', x: -8, z: 89.6, heading: Math.PI / 2, occupied: false, job: false },
  { model: 'Compact', x: 68, z: 22.4, heading: -Math.PI / 2, occupied: false, job: false },
  { model: 'BoxTruck', x: 104, z: -78.3, heading: Math.PI / 2, occupied: false, job: false },
  { model: 'Taxi', x: 12, z: 78.4, heading: -Math.PI / 2, occupied: true, job: false },
  { model: 'CityBus', x: -56, z: -89.8, heading: -Math.PI / 2, occupied: true, job: false },
];
export const FIRST_NEW = 13; // a save from before these stood there does not know them
export const carModel = index => CAR_SPAWNS[index].model ?? CAR_FILES[index % CAR_FILES.length].slice(0, -4);
export const CAR_MODELS = CAR_FILES.map(f => f.slice(0, -4));
