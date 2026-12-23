// Where the thing each contract task is about stands. No three.js here: tests and tools read it too.
// A prop looks along +z; `turn` counts quarter turns to the left. `size` is its solid box [width, depth].
// The ring of the task (js/heists.js) is on the pavement in front of it.
export const JOB_PROPS = [
  { id: 'camera-loop', heist: 'after-hours-ledger', task: 1, x: -77.4, z: -10, turn: 1, size: [.7, .6] },
  { id: 'ledger-safe', heist: 'after-hours-ledger', task: 2, x: -71.5, z: -18.25, turn: 2, size: [1.1, .8] },
  { id: 'manifest', heist: 'harbor-ghost', task: 0, x: 64.5, z: -37.4, turn: 0, size: [1.1, .6] },
  { id: 'container', heist: 'harbor-ghost', task: 1, x: 70.1, z: -56.4, turn: 1, size: [2.44, 6] },
  { id: 'drives', heist: 'harbor-ghost', task: 2, x: 72.4, z: -74.1, turn: 2, size: [2.2, 1] },
  { id: 'access-codes', heist: 'dead-drop-frequency', task: 1, x: 12, z: -37.95, turn: 0, size: [.9, .5] },
  { id: 'transmitter', heist: 'dead-drop-frequency', task: 2, x: -71, z: -34.5, turn: 2, size: [1.5, .8] },
  { id: 'executive-key', heist: 'heights-ransom', task: 0, x: -41, z: -37.1, turn: 0, size: [1, .3] },
  { id: 'power-grid', heist: 'heights-ransom', task: 1, x: -50, z: -74.45, turn: 2, size: [1.8, .8] },
  { id: 'archive', heist: 'heights-ransom', task: 2, x: -70.5, z: -74, turn: 2, size: [1.6, .8] },
  { id: 'paint', heist: 'eastside-dawn', task: 0, x: -38.1, z: 67.5, turn: 1, size: [2.6, .6] },
  { id: 'market-ledger', heist: 'eastside-dawn', task: 2, x: 65, z: -21.5, turn: 0, size: [2, .9] },
];

// Tasks inside a room: the prop stands at x, z in the room and the player has to walk up to `stand`.
export const ROOM_TASKS = {
  After_Dark_Nightclub: { id: 'guest-list', thing: 'the guest list on the VIP table', x: 4, z: -.7, y: .6, turn: 0, size: null, stand: { x: 3.4, z: .75 } },
  BEK_Studios: { id: 'relay', thing: 'the relay rack', x: 3.6, z: 4.4, y: 0, turn: 2, size: [1, .7], stand: { x: 3.6, z: 2.9 } },
  Neon_Bank: { id: 'fund', thing: 'the fund case', x: -4.6, z: .4, y: 0, turn: 1, size: [1.2, .7], stand: { x: -3.2, z: .4 } },
};
export const TASK_REACH = 1.7;
/** Is the player at the thing the room task is about? Rooms without a prop have no spot to reach. */
export const atRoomTask = (file, x, z, reach = TASK_REACH) => {
  const stand = ROOM_TASKS[file]?.stand;
  return !stand || Math.hypot(x - stand.x, z - stand.z) <= reach;
};

/** The solid box of a prop in the world, in the shape of the city colliders. */
export function propSolid({ x, z, turn = 0, size }) {
  if (!size) return null;
  const [w, d] = turn % 2 ? [size[1], size[0]] : size;
  return { x, z, hx: w / 2, hz: d / 2, top: 3 };
}
