// What six of the rooms came without: a ceiling with lights, a closed front door and a sign with today's name.
import * as THREE from './three.module.js';
import { buildingName } from './building-names.js';
import { createBoard, createKit } from './prop-kit.js';

const OPEN = new Set(['BEK_Studios', 'Nexus_Cafe', 'Neon_Bank', 'After_Dark_Nightclub', 'Neon_Motors_Garage', 'Police_Station']);
const HQ = 'Astrocode_HQ';
export const needsShell = file => OPEN.has(file) || file === HQ;
/** The old name boards inside the models: buildings were renamed since. */
export const oldBoard = name => /_Export$/i.test(name) && /AFTER[ _]DARK|BEK[ _]STUDIOS|NEXUS[ _]CAFE|NEON[ _]BANK|NEON[ _]MOTORS|POLICE[ _]STATION/i.test(name);

/** A group for the room, or null when the room is complete. `hex` is the colour of the venue. */
export function createRoomShell(file, model, hex) {
  if (!needsShell(file)) return null;
  const kit = createKit(), hq = file === HQ, wall = hq ? 6.95 : 5.02;
  if (!hq) {
    kit.box(0x2a2d3c, 0, 3.28, 0, 12.4, .14, 10.4);
    for (const x of [-4, 0, 4]) kit.box(0x1b1e2a, x, 3.17, 0, .18, .1, 10.1);
    for (const x of [-2, 2]) for (const z of [-2.6, 1.6]) kit.box(0x151823, x, 3.19, z, 1.5, .05, .42).light(0xffeed2, x, 3.155, z, 1.36, .02, .28);
    kit.light(hex, 0, 3.12, -4.86, 11.6, .04, .04).light(hex, 0, 3.12, 4.84, 11.6, .04, .04);
  }
  // Double door with a lit glass strip: from inside this is where the street is.
  kit.box(0x161a26, 0, 1.32, wall + .1, 2.7, 2.66, .06);
  for (const side of [-1, 1]) {
    kit.box(0x39415a, side * .6, 1.28, wall, 1.14, 2.5, .08).light(0x24506b, side * .6, 1.5, wall - .045, .62, 1.5, .01);
    kit.box(0xc7ced8, side * .12, 1.15, wall - .08, .04, .6, .05);
  }
  kit.light(0x8fe7fc, 0, 2.56, wall - .05, 2.2, .04, .03);
  const shell = new THREE.Group();
  shell.name = 'Room shell';
  shell.add(kit.build('Room shell'));
  const exit = createBoard(.8, .2, { color: '#d9fbff', back: '#0d3b4c' });
  exit.set('EXIT');
  exit.mesh.position.set(0, 2.42, wall - .06); exit.mesh.rotation.y = Math.PI;
  shell.add(exit.mesh);
  const old = [];
  model.traverse(o => { if (o.isMesh && oldBoard(o.name)) old.push(o); });
  if (old.length) {
    for (const mesh of old) mesh.visible = false;
    const name = createBoard(3.6, .5, { color: '#' + hex.toString(16).padStart(6, '0'), back: '#0c1020' });
    name.set(buildingName(file).toUpperCase());
    name.mesh.position.set(0, 2.74, -4.79);
    shell.add(name.mesh);
  }
  return shell;
}
