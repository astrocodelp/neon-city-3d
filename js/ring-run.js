// The gold gates of the Ring Run (rules in js/lap-trial.js). Only the gate you drive to is there:
// four draw calls at the start gate with its two boards, two for any other.
import { createBoard, createKit } from './prop-kit.js';
import { RING_GATES } from './lap-trial.js';

const GOLD = 0xffc93c, DARK = 0x1b2029, NEAR = 130;

// An arch over the road, `half` metres to each post. It stands along x and is turned to its street.
function arch(half) {
  const k = createKit();
  for (const s of [-1, 1]) {
    k.box(DARK, s * half, 0.5, 0, 1, 1, 1).box(DARK, s * half, 3.6, 0, 0.45, 6.4, 0.45);
    for (const z of [-0.26, 0.26]) k.light(GOLD, s * half, 3.8, z, 0.16, 5.6, 0.05);
    k.light(GOLD, s * (half - 0.26), 3.8, 0, 0.05, 5.6, 0.16);
  }
  k.box(DARK, 0, 6.9, 0, 2 * half + 0.5, 0.9, 0.4);
  for (const z of [-0.23, 0.23]) for (const y of [6.52, 7.28]) k.light(GOLD, 0, y, z, 2 * half + 0.4, 0.09, 0.05);
  k.light(GOLD, 0, 0.05, 0, 2 * half - 1.2, 0.02, 0.35);  // the line on the asphalt
  return k.build('ring gate');
}

export function createRingRun(scene) {
  const shown = new Map();
  const make = i => {
    const { x, z } = RING_GATES[i], corner = x && z, group = arch(corner ? 9.4 : 7);
    group.position.set(x, 0, z);
    group.rotation.y = corner ? (x * z > 0 ? -1 : 1) * Math.PI / 4 : x ? 0 : Math.PI / 2;
    const boards = i ? [] : [0, Math.PI].map(turn => {
      const board = createBoard(6.4, 0.66, { color: '#ffd65a', back: '#141821' });
      board.set('RING RUN');
      board.mesh.rotation.y = turn;
      board.mesh.position.set(0, 6.9, turn ? -0.25 : 0.25);
      group.add(board.mesh);
      return board;
    });
    scene.add(group);
    return { group, boards };
  };
  return {
    /** Shows the gates of `trial.next` within sight of the player, or none when `on` is false. */
    update(trial, player, on) {
      const want = on ? trial.next.map(g => RING_GATES.indexOf(g)).filter(i => trial.running || Math.hypot(RING_GATES[i].x - player.x, RING_GATES[i].z - player.z) < NEAR) : [];
      for (const i of want) if (!shown.has(i)) shown.set(i, make(i));
      for (const [i, { group }] of shown) group.visible = want.includes(i);
    },
    get count() { return [...shown.values()].filter(g => g.group.visible).length; },
  };
}
