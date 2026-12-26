// Adrenaline injections lying about the city: walk over one to take it along (three at most). Each place has
// a new one the next day; commerce.shots remembers the day it was emptied.
import { PLACES } from './secrets-pool.js';
import { createGunPickups } from './gun-pickups.js';
import { syringe } from './gun-models.js';

const SPOTS = ['center', 'kettle', 'precinct', 'heights', 'noodles', 'scanner', 'repairs', 'kerbS'];
export const SHOTS = Object.freeze(SPOTS.map(id => Object.freeze({ id, x: PLACES[id].x, z: PLACES[id].z })));
export const emptied = (shots, day) => Object.keys(shots).filter(id => shots[id] === day);
export const createInjections = ({ scene, ground, reduced }) =>
  createGunPickups({ scene, ground, reduced, items: SHOTS, shape: syringe, size: 2.4, color: 0x5dffb0, name: 'injection ' });
