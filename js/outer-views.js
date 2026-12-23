// The four outer places as you see them: a noodle cart, a repair stand, a scanner shack and a telescope.
import { createBoard, createKit, disposeProp } from './prop-kit.js';
import { PLACES, standOf } from './outer-places.js';
import { propSolid } from './job-props-plan.js';

const DARK = 0x1c222c, STEEL = 0x59636f, PALE = 0xb9c2c8, WOOD = 0x7a5233, GOLD = 0xffd65a, CYAN = 0x57e4ff;
const LOOKS = {
  noodles(k) {
    k.box(0x8f2f35, 0, .55, 0, 2.1, .9, .8).box(WOOD, 0, 1.04, .06, 2.2, .08, .9);
    for (const x of [-.7, .7]) k.tube(DARK, x, .22, .38, .22, .08, [Math.PI / 2, 0, 0]);
    for (const x of [-1, 1]) k.box(DARK, x, 1.7, -.3, .06, 1.4, .06);
    for (let i = 0; i < 6; i++) k.box(i % 2 ? 0xf4efe2 : 0xd9434e, -.92 + i * .368, 2.42, .05, .368, .06, 1.2, [.2, 0, 0]);
    k.tube(STEEL, -.5, 1.24, 0, .24, .32).tube(0xe7c98b, -.5, 1.4, 0, .21, .02);
    for (const x of [.2, .55]) k.tube(0xf4efe2, x, 1.13, .15, .08, .1, null, { top: .14 }).tube(0xe7a94b, x, 1.18, .15, .12, .01);
    for (const x of [-.8, .8]) k.tube(0xffb25a, x, 2.12, .5, .1, .22, null, { bright: true });
  },
  repair(k) {
    k.box(0x2b4a6b, 0, .55, 0, 2.3, 1.1, .7).box(STEEL, 0, 1.12, 0, 2.4, .06, .84).box(DARK, 0, 1.75, -.36, 2.3, 1.2, .08);
    for (const y of [.3, .55, .8]) for (const x of [-.75, 0, .75]) k.box(STEEL, x, y, .36, .66, .2, .02).box(PALE, x, y, .375, .24, .03, .02);
    for (let i = 0; i < 7; i++) k.box(i % 2 ? PALE : 0xd9434e, -.9 + i * .3, 1.75, -.3, .06, .5 - (i % 3) * .1, .03);
    k.box(0xd9434e, -.6, 1.28, .05, .5, .24, .3).tube(DARK, .7, 1.34, 0, .3, .2, [Math.PI / 2, 0, 0], { sides: 18 }).tube(PALE, .7, 1.34, .02, .14, .2, [Math.PI / 2, 0, 0]);
    k.light(GOLD, 0, 2.38, -.3, 2.2, .04, .06);
  },
  scanner(k) {
    k.box(0x37434f, 0, 1.1, -.1, 2, 2.2, .7).box(DARK, 0, 1.45, .26, 1.5, .8, .04).box(STEEL, 0, 1, .34, 1.7, .06, .3).box(DARK, 0, 2.26, 0, 2.2, .1, 1);
    for (const x of [-.45, 0, .45]) k.light(x ? CYAN : 0xff5a5a, x, 1.4, .285, .36, .22, .01);
    for (const x of [-.8, .75]) k.tube(PALE, x, 3, -.2, .02, 1.4);
    k.box(STEEL, .3, 2.38, -.12, .06, .2, .06).tube(PALE, .3, 2.5, -.1, .07, .16, [.9, 0, 0], { top: .32 }).light(0xff5a5a, -.8, 3.72, -.2, .07, .07, .07);
  },
  lookout(k) {
    k.tube(DARK, 0, .05, 0, .32, .1).tube(STEEL, 0, .65, 0, .07, 1.2).box(0x2f8f6b, 0, 1.2, 0, .3, .2, .26);
    k.tube(0x2f8f6b, 0, 1.42, .1, .14, .7, [Math.PI / 2 - .15, 0, 0], { top: .17 }).tube(0x0d2431, 0, 1.475, .46, .15, .02, [Math.PI / 2 - .15, 0, 0]);
    k.box(GOLD, 0, 1.2, .135, .14, .1, .01);
  },
};
const BOARDS = { noodles: [1.9, .28, 0, 2.1, .62], repair: [1.9, .3, 0, 2.62, -.3], scanner: [1.7, .26, 0, 2.02, .3], lookout: [.7, .16, 0, .95, .15] };

/** Adds each place while the player is within `near` metres; far ones cost nothing. */
export function createOuterViews(scene, ground, near = 85) {
  const live = new Map();
  let solids = [], revision = 0;
  return {
    get solids() { return solids; },
    get revision() { return revision; },
    update(player) {
      let moved = false;
      for (const place of PLACES) {
        const away = Math.hypot(place.x - player.x, place.z - player.z), entry = live.get(place.id);
        if (!entry && away < near) {
          const kit = createKit(), [w, h, x, y, z] = BOARDS[place.id];
          LOOKS[place.id](kit);
          // A pale line on the pavement where you stand.
          const stand = standOf(place);
          kit.light(0xbfeaff, 0, .02, Math.hypot(stand.x - place.x, stand.z - place.z), 1.1, .015, .06);
          const group = kit.build(place.id), board = createBoard(w, h, { color: '#ffd98a', back: '#141020' });
          board.set(place.name.toUpperCase());
          board.mesh.position.set(x, y, z);
          group.add(board.mesh);
          group.position.set(place.x, ground, place.z);
          group.rotation.y = place.turn * Math.PI / 2;
          scene.add(group);
          live.set(place.id, { group, board }); moved = true;
        } else if (entry && away > near + 10) {
          entry.board.dispose(); disposeProp(entry.group);
          live.delete(place.id); moved = true;
        }
      }
      if (moved) { solids = PLACES.filter(p => live.has(p.id)).map(propSolid); revision++; }
    },
  };
}
