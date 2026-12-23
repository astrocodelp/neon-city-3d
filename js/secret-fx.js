// What the secrets put in the world: chalk marks that each give a clue, and the odd machine of a
// secret that is pressed. Nothing here decides anything; js/city-secrets.js does.
import * as THREE from './three.module.js';
import { createBoard, createKit, disposeProp } from './prop-kit.js';
import { PLACES, CHALK } from './secrets-pool.js';

const REACH = 1.6, FAR = 60;
const DARK = 0x1c222c, PALE = 0xdfe6ee, YELLOW = 0xffd23f;

// Four hand-drawn signs, on a 256 square.
const SIGNS = [
  g => { g.moveTo(30, 128); g.quadraticCurveTo(128, 40, 226, 128); g.quadraticCurveTo(128, 216, 30, 128); g.moveTo(160, 128); g.arc(128, 128, 32, 0, 7); },
  g => { g.moveTo(40, 190); g.lineTo(200, 66); g.moveTo(128, 58); g.lineTo(204, 62); g.lineTo(190, 138); g.moveTo(52, 150); g.lineTo(84, 190); },
  g => { g.arc(128, 128, 86, .9, 5.4); g.quadraticCurveTo(96, 128, 180, 196); },
  g => { g.arc(76, 128, 40, 0, 7); g.moveTo(116, 128); g.lineTo(226, 128); g.lineTo(226, 172); g.moveTo(186, 128); g.lineTo(186, 160); },
];

const PROPS = {
  vending(k) {
    k.box(0xc33f4c, 0, .9, 0, .9, 1.8, .6).box(DARK, -.12, 1.15, .3, .5, .9, .02).box(DARK, 0, .3, .3, .62, .18, .02).light(0x8fe8ff, -.12, 1.15, .315, .44, .82, .01);
    for (const y of [.88, 1.16, 1.44]) for (const x of [-.27, -.12, .03]) k.box(y > 1 ? YELLOW : PALE, x, y, .33, .09, .16, .02);
    k.light(YELLOW, .3, 1.05, .31, .14, .14, .03);
  },
  payphone(k) {
    k.tube(DARK, 0, .5, -.05, .07, 1).box(0x2f62a8, 0, 1.45, -.05, .66, .95, .34).box(0x234a80, 0, 1.98, .03, .76, .1, .52);
    k.box(DARK, -.18, 1.45, .14, .12, .46, .08).box(DARK, -.18, 1.68, .16, .18, .12, .1).box(DARK, -.18, 1.22, .16, .18, .12, .1);
    for (const y of [1.3, 1.4, 1.5]) for (const x of [.06, .15, .24]) k.box(PALE, x, y, .13, .06, .06, .02);
    k.light(0xff5a7a, .15, 1.17, .13, .2, .09, .03);
  },
  duck(k) {
    k.box(YELLOW, 0, .42, -.05, .8, .6, .95).box(YELLOW, 0, .62, -.56, .4, .3, .22, [-.5, 0, 0]).box(YELLOW, 0, .98, .24, .56, .52, .5);
    k.box(0xff8a2a, 0, .9, .56, .34, .14, .2);
    for (const x of [-.17, .17]) k.box(DARK, x, 1.08, .495, .08, .1, .02);
    for (const x of [-.43, .43]) k.box(0xe9b91f, x, .46, -.08, .1, .3, .56);
    k.light(0xff4f9a, 0, 1.28, .2, .2, .08, .2);
  },
};
// Where the screen that says PRESS sits on each.
const SCREEN = { vending: [.5, .14, -.12, 1.68, .315], payphone: [.5, .14, 0, 1.82, .125], duck: [.5, .15, 0, .5, .43] };

export function createSecretFx({ scene, ground, spawn }) {
  const geometry = new THREE.PlaneGeometry(1.2, 1.2);
  const marks = CHALK.map((spot, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const g = canvas.getContext('2d');
    g.strokeStyle = '#f1efe6'; g.lineWidth = 11; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); SIGNS[i](g); g.stroke();
    // Chalk is broken up, never a clean line.
    g.globalCompositeOperation = 'destination-out';
    for (let n = 0; n < 900; n++) g.fillRect((n * 97) % 256, (n * 61 + n * n * 7) % 256, 3, 2);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    mesh.name = 'chalk mark';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(spot.x, ground + .02, spot.z);
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });
  let prop = null, picks = [], scratch = null;

  function clearProp() {
    if (!prop) return;
    prop.board.dispose(); disposeProp(prop.group); prop = null;
  }
  return {
    setRun(next) {
      picks = next;
      clearProp();
      const pick = picks.find(p => p.prop);
      if (!pick) return;
      // Just behind the spot as you arrive from the start, facing back toward it.
      const place = PLACES[pick.at], dx = place.x - spawn.x, dz = place.z - spawn.z, d = Math.hypot(dx, dz) || 1;
      const x = place.x + dx / d * 1.2, z = place.z + dz / d * 1.2;
      const kit = createKit(), [w, h, sx, sy, sz] = SCREEN[pick.prop];
      PROPS[pick.prop](kit);
      const group = kit.build(pick.prop), board = createBoard(w, h, { color: '#8cffc8', back: '#08140f' });
      board.set('PRESS');
      board.mesh.position.set(sx, sy, sz);
      group.add(board.mesh);
      group.position.set(x, ground, z);
      group.rotation.y = Math.atan2(-dx, -dz);
      scene.add(group);
      prop = { group, board, id: pick.prop, x, z };
    },
    /** What the act key would use here: { type: 'chalk', index } or { type: 'prop', id }. */
    near({ x, z }, chalkOpen) {
      if (prop && Math.hypot(prop.x - x, prop.z - z) <= REACH) return { type: 'prop', id: prop.id };
      const index = CHALK.findIndex((c, i) => Math.hypot(c.x - x, c.z - z) <= REACH && chalkOpen(i));
      return index < 0 ? null : { type: 'chalk', index };
    },
    update(player, chalkOpen) {
      marks.forEach((mesh, i) => {
        mesh.visible = Math.hypot(CHALK[i].x - player.x, CHALK[i].z - player.z) < FAR;
        mesh.material.opacity = chalkOpen(i) ? 1 : .35;
      });
      if (prop) prop.group.visible = Math.hypot(prop.x - player.x, prop.z - player.z) < FAR + 30;
    },
    /** Is the place in the picture: close, and inside the middle of the frame. */
    framed(view, place) {
      if (Math.hypot(view.position.x - place.x, view.position.z - place.z) > 25) return false;
      view.updateMatrixWorld();
      scratch ??= new THREE.Vector3();
      scratch.set(place.x, ground + 1.2, place.z).project(view);
      return scratch.z < 1 && Math.abs(scratch.x) <= .7 && Math.abs(scratch.y) <= .7;
    },
    dispose() {
      clearProp();
      for (const mesh of marks) { mesh.removeFromParent(); mesh.material.map.dispose(); mesh.material.dispose(); }
      geometry.dispose();
    },
  };
}
