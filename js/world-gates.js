import { SHOPS } from './commerce.js';
import { APARTMENTS } from './apartments.js';
import { CASINO } from './casino.js';
import { SERVICES } from './services.js';

// Tiny pure gates for game.js, node-tested (tests/world-gates.test.mjs).

/**
 * True while the world must hold still: pause or start screen, a panel (help, dialogue, contracts) or a
 * conversation. startVisible is a second guard for a path that shows the screen without blocking input.
 */
export const simulationPaused = ({ blocked = false, panel = null, dialogueOpen = false, startVisible = false } = {}) =>
  Boolean(blocked || panel || dialogueOpen || startVisible);

// Economy and service venues stay open whatever contract is running.
export const FREE_VENUES = ['Neon_Motors_Garage', 'Neon_Bank', 'Nexus_Cafe', ...Object.keys(APARTMENTS), ...Object.keys(SHOPS), ...Object.keys(SERVICES), CASINO];

/**
 * Can the player enter this venue? With no active contract every venue opens. With one, only the
 * economy/service venues and the room the current stage works in stay open (the other story venues
 * are locked so a contract cannot be skipped).
 */
export const venueOpen = (file, { contractActive = false, stageRoom = null } = {}) =>
  !contractActive || FREE_VENUES.includes(file) || stageRoom === file;
