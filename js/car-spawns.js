// Where the player's parked cars start and which model each one is. Pure data, so the job
// generator (js/jobs.js) can name a car model and a place without loading three.js.
export const CAR_FILES = ['NormalCar1.glb', 'SUV.glb', 'SportsCar.glb'];
export const CAR_SPAWNS = [
  { x: 4, z: 23.6, heading: Math.PI / 2, occupied: false },
  { x: -32.4, z: 4, heading: 0, occupied: true },
  { x: 44, z: 32.4, heading: -Math.PI / 2, occupied: false },
  { x: -56, z: -23.6, heading: Math.PI / 2, occupied: true },
  // Curbside cars in the outer districts live outside streamed tile roots.
  { x: -65, z: 89.6, heading: Math.PI / 2, occupied: false },
  { x: 89.6, z: -65, heading: 0, occupied: false },
  { x: 66, z: -89.6, heading: -Math.PI / 2, occupied: false },
  { x: -89.6, z: 65, heading: 0, occupied: false },
];
export const carModel = index => CAR_FILES[index % CAR_FILES.length].slice(0, -4);
export const CAR_MODELS = CAR_FILES.map(f => f.slice(0, -4));
