// The things contract tasks are about: a mast, a safe, a container... Built from code when their step
// comes up, moved by the progress of the task, and removed once the player has gone on.
import * as THREE from './three.module.js';
import { createBoard, createKit, disposeProp } from './prop-kit.js';
import { JOB_PROPS, propSolid } from './job-props-plan.js';

const DARK = 0x1c222c, STEEL = 0x59636f, PALE = 0xb9c2c8, RUST = 0x8c4a2b, WOOD = 0x7a5233;
const GOLD = 0xffd65a, CYAN = 0x57e4ff, RED = 0xff4a4a, GREEN = 0x4dff9a;
const ease = p => p * p * (3 - 2 * p);

// Each entry: still(kit) and optional moving(kit) with pose(part, 0..1), and a board [w, h, x, y, z, before, after].
const LOOKS = {
  'camera-loop': {
    still(k) {
      k.tube(DARK, 0, .06, 0, .3, .12).tube(STEEL, 0, 2.1, 0, .07, 4.2);
      k.box(PALE, 0, 1.1, .18, .5, .8, .24).box(DARK, 0, 1.1, .31, .42, .7, .03);
      k.light(CYAN, 0, 1.34, .33, .3, .12, .01).light(GREEN, -.12, 1.02, .33, .05, .05, .01).light(GOLD, 0, 1.02, .33, .05, .05, .01);
      k.box(STEEL, 0, 4.1, .1, 1.3, .08, .08);
    },
    // Two cameras that swing away from the street while the loop goes in.
    moving(k) {
      for (const x of [-.55, .55]) k.box(PALE, x, 0, .2, .2, .2, .55).tube(DARK, x, 0, .52, .08, .1, [Math.PI / 2, 0, 0]).light(RED, x, .13, .3, .04, .04, .04);
    },
    pose(part, p, t) { part.position.set(0, 3.9, .1); part.rotation.set(.35, p < 1 ? Math.sin(t * .6) * .35 * (1 - p) : 0, 0); },
    board: [.4, .13, 0, .72, .335, 'CAM 04 LIVE', 'LOOP ON'],
  },
  'ledger-safe': {
    still(k) {
      k.box(DARK, 0, .05, 0, 1.1, .1, .8).box(STEEL, 0, .75, -.34, 1, 1.3, .1);
      for (const x of [-.46, .46]) k.box(STEEL, x, .75, 0, .1, 1.3, .7);
      k.box(STEEL, 0, 1.42, 0, 1.06, .1, .78).box(DARK, 0, .62, 0, .84, .04, .6);
      k.box(0x5a1f2c, 0, .72, .05, .34, .14, .46).light(GOLD, 0, .8, .05, .3, .01, .42).light(0xffe2ab, 0, 1.34, .1, .5, .03, .05);
    },
    moving(k) {
      k.box(PALE, .42, 0, .04, .84, 1.2, .08).tube(DARK, .42, .1, .1, .17, .06, [Math.PI / 2, 0, 0], { sides: 20 });
      k.box(STEEL, .42, .1, .15, .36, .04, .04).box(STEEL, .42, .1, .15, .04, .36, .04).light(RED, .7, .42, .09, .06, .06, .02);
    },
    pose(part, p) { part.position.set(-.42, .75, .34); part.rotation.y = -1.9 * ease(Math.max(0, (p - .35) / .65)); },
    board: [.9, .16, 0, 1.58, .36, 'PRIVATE DEPOSIT', 'LEDGER TAKEN'],
  },
  manifest: {
    still(k) {
      k.box(0x1d4a5e, 0, 1.05, -.05, 1, 2.1, .4).box(DARK, 0, 1.42, .16, .84, .62, .04).box(STEEL, 0, .95, .22, .8, .06, .2, [.3, 0, 0]);
      k.box(GOLD, 0, 2.2, 0, 1.1, .12, .56).box(DARK, 0, .05, 0, 1.1, .1, .6).light(GOLD, .32, .72, .16, .18, .03, .02);
    },
    moving(k) { k.box(0xf1ead6, 0, 0, 0, .3, .01, .34); },
    pose(part, p) { part.position.set(-.18, .72, .1 + .26 * p); part.rotation.x = .2; part.visible = p > 0; },
    board: [.78, .54, 0, 1.42, .19, 'HARBOR\nMANIFEST\n117 BOXES', 'HARBOR\nMANIFEST\nCOPIED'],
  },
  container: {
    still(k) {
      const teal = 0x1f6d74, rib = 0x185a60;
      k.box(teal, 0, 2.5, 0, 2.44, .1, 6).box(DARK, 0, .1, 0, 2.44, .2, 6).box(teal, 0, 1.3, -2.95, 2.44, 2.4, .1);
      for (const x of [-1.18, 1.18]) {
        k.box(teal, x, 1.3, 0, .08, 2.4, 6);
        for (let z = -2.6; z < 2.9; z += .52) k.box(rib, x * 1.015, 1.3, z, .06, 2.3, .16);
      }
      // The community drives, in lit racks at the back.
      for (const x of [-.75, 0, .75]) for (const y of [.5, 1.05, 1.6]) k.box(DARK, x, y, .9, .62, .44, .7).light(x ? CYAN : GREEN, x, y + .1, 1.26, .4, .03, .01);
      k.light(0xbfeaff, 0, 2.42, 1.4, 1.5, .03, .1);
    },
    moving(k) {
      k.box(0x237a82, .6, 0, 0, 1.18, 2.3, .07).tube(PALE, .35, 0, .07, .025, 2.2).tube(PALE, .85, 0, .07, .025, 2.2);
      k.box(RUST, 1, -.05, .09, .22, .3, .04);
    },
    twin: true, // two doors, one mirrored
    pose(part, p, t, side) { part.position.set(-1.18 * side, 1.35, 2.98); part.rotation.y = -side * 1.95 * ease(Math.max(0, (p - .25) / .75)); },
    board: [1.5, .3, 0, 2.72, 3, 'GHOST 0-0-0', 'SEAL CUT'],
  },
  drives: {
    still(k) {
      k.box(WOOD, 0, .08, 0, 2.2, .1, 1);
      for (const [x, y, c] of [[-.7, .42, 0x24548a], [.7, .42, 0x24548a], [-.7, 1.02, 0x2f6a4c]]) {
        k.box(c, x, y, 0, .8, .56, .8).box(PALE, x, y + .2, .41, .5, .08, .02).light(CYAN, x, y - .06, .41, .5, .04, .02);
      }
      k.box(0x24548a, .05, .16, 0, .6, .06, .8);
      for (const x of [-.12, .05, .22]) k.box(DARK, x, .4, 0, .1, .4, .6).light(GREEN, x, .5, .31, .05, .05, .01);
    },
    moving(k) { k.box(0x2f6a4c, 0, .04, .41, .82, .08, .82).box(PALE, 0, .09, .71, .3, .03, .06); }, // hinged at the back
    pose(part, p) { part.position.set(.7, .7, -.41); part.rotation.x = -1.9 * (1 - ease(p)); },
    board: [.7, .2, -.7, 1.02, .42, 'COMMUNITY', 'PACKED'],
  },
  'access-codes': {
    still(k) {
      k.box(DARK, 0, .5, -.05, .8, 1, .4).box(STEEL, 0, 1.03, .06, .86, .07, .5, [.25, 0, 0]).box(DARK, 0, 1.6, -.12, .86, .74, .1);
      for (let i = 0; i < 9; i++) k.light(i % 4 ? 0x2c86a0 : GOLD, -.2 + (i % 3) * .2, 1.12 - Math.floor(i / 3) * .035, -.02 + Math.floor(i / 3) * .13, .12, .02, .08, [.25, 0, 0]);
    },
    moving(k) { k.box(PALE, 0, 0, 0, .22, .02, .14).light(GOLD, 0, .012, 0, .16, .005, .03); },
    pose(part, p) { part.position.set(.34, 1.12, .3 - .16 * Math.min(1, p * 3)); part.visible = p > 0; },
    board: [.78, .62, 0, 1.6, -.06, 'ACCESS\n* * * *', 'ACCESS\n7 3 0 9'],
  },
  transmitter: {
    still(k) {
      k.box(DARK, 0, .06, 0, 1.5, .12, .8);
      for (const x of [-.5, .5]) {
        k.box(STEEL, x, .95, 0, .44, 1.7, .6);
        for (let y = .4; y < 1.7; y += .26) k.box(DARK, x, y, .31, .36, .16, .02).light(y > 1.2 ? RED : CYAN, x - .1, y, .325, .1, .03, .01);
      }
      k.tube(STEEL, 0, 1.6, -.2, .05, 3).tube(PALE, 0, 3.1, .1, .1, .22, [1.1, 0, 0], { top: .62, sides: 20 }).light(RED, 0, 3.5, -.1, .08, .08, .08);
      k.box(DARK, 0, .4, 0, .46, .6, .5);
    },
    moving(k) { k.tube(0x8af6ff, 0, 0, 0, .11, .5, null, { bright: true, sides: 8 }).tube(STEEL, 0, .3, 0, .15, .1).tube(STEEL, 0, -.3, 0, .15, .1); },
    pose(part, p, t) { part.position.set(0, .95 + .6 * ease(p), .05 + .2 * p); part.rotation.y = t * (1 - p) * 2; part.visible = p < 1; },
    board: [.4, .16, 0, .5, .27, 'ON AIR', 'SILENT'],
  },
  'executive-key': {
    still(k) {
      k.box(0x2a2333, 0, 1.45, -.08, 1, 1.1, .14).box(GOLD, 0, 2.02, -.06, 1.04, .05, .18).box(GOLD, 0, .88, -.06, 1.04, .05, .18);
      k.box(DARK, .28, 1.3, .02, .3, .5, .08).light(CYAN, .28, 1.42, .07, .2, .12, .01).light(GREEN, .28, 1.2, .07, .2, .03, .01);
      for (const x of [-.36, -.2, -.04]) for (const y of [1.25, 1.55]) k.box(PALE, x, y, .01, .08, .14, .02).box(GOLD, x, y + .1, .01, .02, .06, .02);
    },
    moving(k) { k.box(0xf2f2f2, 0, 0, 0, .2, .13, .015).light(GOLD, 0, .02, .01, .15, .03, .005); },
    pose(part, p) { part.position.set(.28, 1.62 - .56 * Math.min(1, p * 1.4), .1); part.visible = p > 0; },
    board: [.94, .2, 0, 1.86, .01, 'EXECUTIVE KEYS', 'KEY CLONED'],
  },
  'power-grid': {
    still(k) {
      k.box(DARK, 0, .06, 0, 1.8, .12, .8).box(0x55703f, 0, .95, -.05, 1.7, 1.7, .62).box(DARK, 0, 1.84, -.05, 1.8, .08, .74);
      for (const y of [.35, .47, .59]) k.box(DARK, -.42, y, .27, .6, .04, .02);
      k.box(DARK, .42, 1, .27, .66, 1.1, .03).box(GOLD, -.42, 1.62, .27, .3, .2, .02);
      for (const x of [-.7, -.45, -.2]) k.tube(PALE, x, 2.1, -.1, .07, .44);
    },
    moving(k) { k.box(RED, 0, .2, 0, .1, .44, .06).tube(DARK, 0, 0, 0, .07, .1, [0, 0, Math.PI / 2]); },
    pose(part, p) { part.position.set(.42, .98, .34); part.rotation.x = 2.5 * ease(p); },
    board: [.62, .16, .42, 1.66, .285, 'GRID ON', 'GRID DARK'],
  },
  archive: {
    still(k) {
      k.box(DARK, 0, .05, 0, 1.6, .1, .8);
      for (const x of [-.52, 0, .52]) {
        k.box(0x262b3a, x, 1.05, -.05, .5, 1.9, .66);
        for (let i = 0; i < 6; i++) k.box(DARK, x, .35 + i * .27, .29, .42, .2, .02).light(i % 2 ? CYAN : 0xb06cff, x - .12, .35 + i * .27, .305, .08, .03, .01).light(GREEN, x + .1, .35 + i * .27, .305, .03, .03, .01);
      }
    },
    moving(k) { k.box(PALE, 0, 0, 0, .3, .05, .22).light(GREEN, 0, .03, .06, .2, .01, .03); },
    pose(part, p, t) { part.position.set(0, .95, .42); part.visible = p > 0 && (p >= 1 || Math.sin(t * 18) > -.6); },
    board: [1.5, .22, 0, 2.14, .02, 'DEBTS AND NAMES', 'ARCHIVE COPIED'],
  },
  paint: {
    still(k) {
      k.box(0xdad3c4, 0, 1.35, -.18, 2.4, 1.7, .08);
      for (const x of [-1.1, 1.1]) k.box(WOOD, x, .9, -.1, .09, 1.8, .09).box(WOOD, x, .06, .05, .09, .12, .5);
      // A half-painted sunrise over the quarter.
      for (const [c, x, y, w, h] of [[0xff8a4a, -.5, 1.2, 1.2, .3], [0xffc25a, -.35, 1.5, .9, .26], [0x3d5fd0, -.75, 1.85, .7, .24], [0x2f8f6b, -.2, .85, 1.7, .32]]) k.box(c, x, y, -.13, w, h, .02);
      k.box(0xf4efe2, .7, 1.5, -.13, .6, .8, .015, [0, 0, .06]);
      for (const [c, x] of [[0xff8a4a, .35], [0x3d5fd0, .62], [0x2f8f6b, .9]]) k.tube(PALE, x, .16, .08, .12, .3).tube(c, x, .32, .08, .11, .02);
    },
    moving(k) { k.tube(PALE, 0, 0, 0, .12, .3).tube(0xffc25a, 0, .16, 0, .11, .02).tube(0xf4efe2, .25, .05, 0, .04, .7, [0, 0, 1.4]); },
    pose(part, p) { part.position.set(-.3, .16 + .7 * ease(p), .12); part.visible = p < 1; },
    board: [1.1, .18, -.5, 2.08, -.12, 'OUR WALL', 'PAINT TAKEN'],
  },
  'market-ledger': {
    still(k) {
      k.box(WOOD, 0, .5, 0, 1.9, 1, .7).box(0xc9a26a, 0, 1.03, 0, 2, .07, .85);
      for (const x of [-.94, .94]) k.box(DARK, x, 1.25, -.36, .06, 2.5, .06);
      for (let i = 0; i < 6; i++) k.box(i % 2 ? 0xf4efe2 : 0xd9434e, -.83 + i * .333, 2.44, 0, .333, .06, 1.1, [.22, 0, 0]);
      for (const [c, x] of [[0xff8a3c, -.7], [0x9bd04f, -.35]]) for (let i = 0; i < 6; i++) k.tube(c, x + (i % 3) * .1, 1.12, -.1 + Math.floor(i / 3) * .14, .05, .09, null, { sides: 8 });
      k.box(DARK, .72, 1.18, -.1, .3, .24, .3).light(GREEN, .72, 1.24, .06, .2, .06, .01);
    },
    // The false book slides off, the true one takes its place.
    moving(k) { k.box(0x274b8f, 0, 0, 0, .34, .06, .44).box(0xf4efe2, .55, 0, 0, .3, .05, .4).box(0x8c2f3a, .55, .03, 0, .34, .02, .44); },
    pose(part, p) { part.position.set(.1 - .55 * ease(p), 1.1, .1); },
    board: [1.7, .24, 0, 2.18, .3, 'MARKET LEDGER', 'BOOKS BALANCED'],
  },
  'guest-list': {
    still(k) {
      k.box(0x3a2233, 0, .02, 0, .62, .03, .8).box(0xf6efdc, 0, .045, 0, .48, .015, .66);
      for (let i = 0; i < 7; i++) k.box(i === 3 ? RED : 0x50485a, -.03 + (i % 2) * .03, .055, -.24 + i * .075, .32, .004, .022);
      k.tube(GOLD, -.42, .16, -.2, .03, .32).tube(0xffcf8a, -.42, .36, -.2, .13, .14, null, { top: .07, bright: true });
    },
    moving(k) { k.light(0xffffff, 0, 0, 0, .46, .004, .06); },
    pose(part, p) { part.position.set(0, .066, -.32 + .64 * p); part.visible = p > 0 && p < 1; },
    board: [.5, .15, 0, .2, -.36, 'GUEST LIST', '4 NAMES'],
  },
  relay: {
    still(k) {
      k.box(DARK, 0, 1, 0, .8, 2, .56);
      for (let i = 0; i < 5; i++) k.box(STEEL, 0, .4 + i * .3, .29, .7, .22, .03).light(i % 2 ? GOLD : CYAN, -.22, .4 + i * .3, .31, .12, .04, .01).tube(PALE, .18, .4 + i * .3, .32, .05, .05, [Math.PI / 2, 0, 0]);
      k.tube(PALE, -.25, 2.45, 0, .015, .9).tube(PALE, .25, 2.45, 0, .015, .9);
    },
    moving(k) { k.box(RED, 0, 0, 0, .02, .16, .02); },
    pose(part, p, t) { part.position.set(-.28 + .56 * p + (p > 0 && p < 1 ? Math.sin(t * 9) * .04 : 0), 1.84, .33); },
    board: [.7, .2, 0, 1.84, .315, '88.1  STATIC', '94.7  VOICES'],
  },
  fund: {
    still(k) {
      k.box(0x4a3222, 0, .4, 0, 1.2, .8, .7).box(0x211a22, 0, .86, 0, .8, .12, .5);
      for (let i = 0; i < 6; i++) k.box(0x6fae7a, -.25 + (i % 3) * .25, .95, -.1 + Math.floor(i / 3) * .2, .2, .08, .15).box(0xf4efe2, -.25 + (i % 3) * .25, .992, -.1 + Math.floor(i / 3) * .2, .05, .005, .15);
    },
    moving(k) { k.box(0x211a22, 0, .03, .25, .8, .06, .5).box(GOLD, 0, .03, .5, .14, .05, .03); },
    pose(part, p) { part.position.set(0, .98, -.25); part.rotation.x = -1.7 * (1 - ease(p)); },
    board: [.9, .2, 0, .5, .36, 'EASTSIDE FUND', 'RECOVERED'],
  },
};

/** One prop: { group, solid, set(progress, seconds, done), dispose() }. */
export function buildProp(plan, ground = 0) {
  const look = LOOKS[plan.id], still = createKit(), group = new THREE.Group(), parts = [];
  look.still(still);
  group.add(still.build(plan.id));
  group.name = 'Job prop ' + plan.id;
  for (const side of look.twin ? [1, -1] : [1]) {
    const kit = createKit();
    look.moving(kit);
    const part = kit.build(plan.id + ' part');
    part.scale.x = side;
    group.add(part);
    parts.push([part, side]);
  }
  const [w, h, x, y, z, before, after] = look.board;
  const board = createBoard(w, h);
  board.mesh.position.set(x, y, z);
  group.add(board.mesh);
  group.position.set(plan.x, ground + (plan.y || 0), plan.z);
  group.rotation.y = (plan.turn || 0) * Math.PI / 2;
  const prop = {
    group, solid: propSolid(plan),
    set(progress, t = 0) {
      for (const [part, side] of parts) look.pose(part, progress, t, side);
      board.set(progress >= 1 ? after : before);
    },
    dispose() { board.dispose(); disposeProp(group); },
  };
  prop.set(0);
  return prop;
}

const NEAR = 90, LEAVE = 30;
/** Keeps the prop of the running street task in the scene, and the last finished one until you leave it. */
export function createJobProps(scene, heists, ground) {
  const live = new Map();
  let solids = [], revision = 0;
  const planned = () => {
    const heist = heists.active();
    if (!heist) return null;
    const task = heists.get(heist.id).stage - 1;
    return JOB_PROPS.find(p => p.heist === heist.id && p.task === task) ?? null;
  };
  const changed = () => { solids = [...live.values()].map(l => l.prop.solid); revision++; };
  return {
    get solids() { return solids; },
    get revision() { return revision; },
    get ids() { return [...live.keys()]; },
    update(player, t) {
      const now = planned();
      if (now && !live.has(now.id) && Math.hypot(now.x - player.x, now.z - player.z) < NEAR) {
        live.set(now.id, { plan: now, prop: buildProp(now, ground), done: 0 });
        scene.add(live.get(now.id).prop.group);
        changed();
      }
      for (const [id, entry] of live) {
        const far = Math.hypot(entry.plan.x - player.x, entry.plan.z - player.z);
        if (entry.plan === now) {
          entry.done = 0;
          const busy = heists.busy;
          entry.prop.set(busy ? Math.min(.999, 1 - busy.remaining / busy.total) : 0, t);
          entry.worked ||= !!busy;
        } else if (entry.worked && heists.active()?.id === entry.plan.heist && heists.get(entry.plan.heist).stage - 1 > entry.plan.task) entry.prop.set(1, t);
        if (entry.plan === now ? far > NEAR + 10 : far > LEAVE || !entry.worked) {
          entry.prop.dispose(); live.delete(id); changed();
        }
      }
    },
  };
}
