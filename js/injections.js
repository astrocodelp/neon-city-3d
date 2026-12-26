// Adrenaline injections lying about the city: walk over one to take it along (three at most). They turn up
// like the guns do (js/gun-pickups.js): at random, and again every three minutes for those taken.
import { createGunPickups } from './gun-pickups.js';
import { syringe } from './gun-models.js';

export const OUT_SHOTS = 16;
export const createInjections = ({ scene, ground, reduced, random }) =>
  createGunPickups({ scene, ground, reduced, random, count: OUT_SHOTS, next: () => 'shot', shape: syringe, size: 2.4, color: 0x5dffb0, name: 'injection ' });
