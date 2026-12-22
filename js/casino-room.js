// The Prism Casino room: modelled in code, merged per material. The shell (carpet, walls,
// ceiling) carries its light in vertex colours, so the warm pools cost nothing on a phone.
import * as THREE from './three.module.js';
import { CASINO_STATIONS } from './casino.js';
import { isLowEnd } from './settings.js';
import * as art from './casino-art.js';
import { createKit, runBulbs } from './casino-kit.js';
import { createSlots } from './casino-slots.js';
import { createBlackjack } from './casino-blackjack.js';
import { createRoulette } from './casino-roulette.js';
import { createStage } from './casino-stage.js';

export const GOLD = 0xd9a24e, BRASS = 0xb98338, CHROME = 0x959ba6, WALNUT = 0x3b1a14, LEATHER = 0x5a1424;
const HALF_X = 5.76, HALF_Z = 4.76, HEIGHT = 4.3, RAIL = 1.12;

// Lamps that are baked into the shell: position, colour, strength.
const LAMPS = [
  [0, 3.0, .5, 0xffc98a, 2.5], [-2.7, 2.7, -.6, 0xffd9a0, 1.8], [2.8, 2.7, -.6, 0xffd9a0, 1.8],
  [-4.6, 1.7, -3.0, 0xff4fae, 1.0], [-2.1, 1.7, -3.0, 0xff8a4a, 1.0], [1.15, 2.3, -4.1, 0xff7fae, .8],
  [4.4, 2.1, -4.1, 0xffa850, 1.3], [5.2, 2.0, 2.5, 0xffc070, .9],
  ...[-1.2, 1.2, 3.6].flatMap(z => [[-5.45, 2.35, z, 0xffb060, .75], [5.45, 2.35, z, 0xffb060, .75]]),
  [-2.9, 2.5, 4.3, 0xffb060, .7], [2.9, 2.5, 4.3, 0xffb060, .7],
];
// Contact shadows on the carpet: centre, half size.
const SHADES = [[-2.7, -.55, 1.15, .6], [2.8, -.68, 1.5, .55], [-3.3, -3.95, 2.4, .5], [4.4, -3.55, 1.3, .3], [1.15, -4.5, 1.7, .25], [-5.25, 2.6, .4, .95]];

function bake(geometry) {
  const {position, normal, color} = geometry.attributes;
  const lamps = LAMPS.map(([x, y, z, tone, power]) => ({x, y, z, power, tone: new THREE.Color(tone)}));
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
    let r = .12, g = .085, b = .14;
    for (const lamp of lamps) {
      const dx = lamp.x - x, dy = lamp.y - y, dz = lamp.z - z, d2 = dx * dx + dy * dy + dz * dz;
      const facing = Math.max(0, .3 + .7 * (dx * nx + dy * ny + dz * nz) / Math.sqrt(d2 + 1e-6));
      const light = lamp.power * facing / (.55 + d2 * .75);
      r += lamp.tone.r * light; g += lamp.tone.g * light; b += lamp.tone.b * light;
    }
    let shade = 1;
    if (y < .05) for (const [cx, cz, hx, hz] of SHADES) {
      const d = Math.hypot(Math.max(0, Math.abs(x - cx) - hx), Math.max(0, Math.abs(z - cz) - hz));
      shade = Math.min(shade, .22 + .78 * Math.min(1, d / .55));
    }
    // Corners gather less light.
    const corner = Math.min(HALF_X - Math.abs(x), HALF_Z - Math.abs(z)) + (Math.abs(ny) > .5 ? 0 : .5);
    shade *= .62 + .38 * Math.min(1, corner / .7);
    color.setXYZ(i, color.getX(i) * r * shade, color.getY(i) * g * shade, color.getZ(i) * b * shade);
  }
}

// Bright lamps on a dark warm dome: what the brass, lacquer and cards reflect.
function reflections() {
  const w = 64, h = 32, data = new Uint16Array(w * h * 4), half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const up = j / (h - 1), k = (j * w + i) * 4;       // 0 floor, 1 ceiling
    let r = .10 + up * .16, g = .05 + up * .09, b = .08 + up * .10;
    if (up > .62 && up < .74 && i % 8 < 3) { r += 5; g += 3.4; b += 1.7; }
    if (up > .84 && i % 16 < 6) { r += 3.4; g += 2.5; b += 1.6; }
    if (up > .46 && up < .58) { if (i > 6 && i < 14) { r += 1.8; b += 1.3; } if (i > 40 && i < 48) { g += .9; b += 1.5; } }
    data[k] = half(r); data[k + 1] = half(g); data[k + 2] = half(b); data[k + 3] = half(1);
  }
  const map = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function buildShell(kit) {
  const floor = new THREE.PlaneGeometry(HALF_X * 2, HALF_Z * 2, 56, 46);
  const {uv} = floor.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 8, uv.getY(i) * 6.6);
  kit.add('floor', floor, {rx: -Math.PI / 2}, 0xd2bec6);
  const ceiling = new THREE.PlaneGeometry(HALF_X * 2, HALF_Z * 2, 40, 34);
  kit.add('plaster', ceiling, {y: HEIGHT, rx: Math.PI / 2}, 0x6b4c48);

  // Four walls: wallpaper above a walnut dado, brass rail between.
  const walls = [[HALF_X, 0, -HALF_Z, 0], [HALF_X, 0, HALF_Z, Math.PI], [HALF_Z, -HALF_X, 0, Math.PI / 2], [HALF_Z, HALF_X, 0, -Math.PI / 2]];
  for (const [half, x, z, ry] of walls) {
    const upper = new THREE.PlaneGeometry(half * 2, HEIGHT - RAIL, Math.round(half * 7), 12);
    const map = upper.attributes.uv;
    for (let i = 0; i < map.count; i++) map.setXY(i, map.getX(i) * half * 1.35, map.getY(i) * 2.15);
    kit.add('wall', upper, {x, y: RAIL + (HEIGHT - RAIL) / 2, z, ry});
    // Everything below is placed in wall space: along, up, out.
    const cos = Math.cos(ry), sin = Math.sin(ry);
    const on = (along, y, out) => ({x: x + along * cos + out * sin, y, z: z - along * sin + out * cos, ry});
    kit.add('plaster', new THREE.PlaneGeometry(half * 2, RAIL, Math.round(half * 6), 3), on(0, RAIL / 2, .01), 0x4d3226);
    const panels = Math.round(half * 2 / 1.15), pitch = half * 2 / panels;
    for (let i = 0; i < panels; i++) {
      const along = (i + .5) * pitch - half;
      kit.add('plaster', new THREE.BoxGeometry(pitch - .22, .66, .03, 3, 2, 1), on(along, .6, .02), 0x69442f);
      for (const [dx, dy, w, h] of [[0, .345, pitch - .2, .018], [0, -.345, pitch - .2, .018], [pitch / 2 - .1, 0, .018, .7], [.1 - pitch / 2, 0, .018, .7]]) {
        kit.add('metal', new THREE.BoxGeometry(w, h, .02), on(along + dx, .6 + dy, .035), BRASS);
      }
    }
    kit.add('plaster', new THREE.BoxGeometry(half * 2, .16, .05, Math.round(half * 4), 1, 1), on(0, .08, .02), 0x35211a);
    kit.add('metal', new THREE.BoxGeometry(half * 2, .05, .07), on(0, RAIL, .03), GOLD);
    kit.add('plaster', new THREE.BoxGeometry(half * 2, .2, .16, Math.round(half * 4), 1, 1), on(0, HEIGHT - .1, .08), 0x7d583d);
    kit.add('metal', new THREE.BoxGeometry(half * 2, .03, .05), on(0, HEIGHT - .22, .1), GOLD);
    kit.add('glow', new THREE.BoxGeometry(half * 2 - .4, .018, .018), on(0, HEIGHT - .27, .06), 0xffb060);
  }

  // Coffered ceiling with a warm cove inside each field.
  const xs = [-3.6, -1.2, 1.2, 3.6], zs = [-1.6, 1.6];
  for (const x of xs) kit.add('plaster', new THREE.BoxGeometry(.26, .24, HALF_Z * 2, 1, 1, 30), {x, y: HEIGHT - .12}, 0x624331);
  for (const z of zs) kit.add('plaster', new THREE.BoxGeometry(HALF_X * 2, .24, .26, 36, 1, 1), {y: HEIGHT - .121, z}, 0x624331);
  const edgeX = [-HALF_X, ...xs, HALF_X], edgeZ = [-HALF_Z, ...zs, HALF_Z];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
    const x0 = edgeX[i] + (i ? .15 : .2), x1 = edgeX[i + 1] - (i < 4 ? .15 : .2), z0 = edgeZ[j] + (j ? .15 : .2), z1 = edgeZ[j + 1] - (j < 2 ? .15 : .2);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (const z of [z0, z1]) kit.box('metal', cx, HEIGHT - .2, z, x1 - x0, .03, .03, GOLD);
    for (const x of [x0, x1]) kit.box('metal', x, HEIGHT - .2, cz, .03, .03, z1 - z0, GOLD);
    for (const z of [z0 + .05, z1 - .05]) kit.box('glow', cx, HEIGHT - .012, z, x1 - x0 - .1, .012, .03, 0xc8742c);
    for (const x of [x0 + .05, x1 - .05]) kit.box('glow', x, HEIGHT - .012, cz, .03, .012, z1 - z0 - .1, 0xc8742c);
    if (i !== 2 || j !== 1) {      // the middle field holds the chandelier
      kit.tube('metal', cx, HEIGHT - .03, cz, .13, .05, GOLD, 16);
      kit.tube('glow', cx, HEIGHT - .058, cz, .095, .01, 0xffe2b0, 16);
    }
  }

  // Pilasters with sconces, and pictures between them.
  const glows = [];
  const pilaster = (x, z, ry, sconce = true) => {
    const sin = Math.sin(ry), cos = Math.cos(ry), on = (out, y) => ({x: x + out * sin, y, z: z + out * cos, ry});
    kit.add('plaster', new THREE.BoxGeometry(.4, HEIGHT - .3, .12, 1, 14, 1), on(.06, (HEIGHT - .3) / 2), 0x5f402e);
    kit.add('metal', new THREE.BoxGeometry(.48, .1, .18), on(.08, HEIGHT - .42), GOLD);
    kit.add('metal', new THREE.BoxGeometry(.46, .08, .17), on(.08, .2), BRASS);
    for (const dx of [-.12, 0, .12]) kit.add('metal', new THREE.BoxGeometry(.018, 2.4, .02), {...on(.125, 2.55), x: x + .125 * sin + dx * cos, z: z + .125 * cos - dx * sin}, BRASS);
    if (!sconce) return;
    kit.add('metal', new THREE.CylinderGeometry(.05, .02, .34, 10), on(.2, 2.02), GOLD);
    kit.add('glow', new THREE.CylinderGeometry(.095, .055, .2, 12, 1, true), on(.2, 2.28), 0xffd9a0);
    kit.add('metal', new THREE.TorusGeometry(.095, .008, 6, 14), {...on(.2, 2.38), rx: Math.PI / 2, ry: 0}, GOLD);
    glows.push([x + .22 * sin, 2.3, z + .22 * cos, .9, 0xffb060]);
  };
  for (const z of [-1.2, 1.2, 3.6]) { pilaster(-HALF_X, z, Math.PI / 2); pilaster(HALF_X, z, -Math.PI / 2); }
  for (const x of [-2.9, 2.9]) pilaster(x, HALF_Z, Math.PI);
  pilaster(3.05, -HALF_Z, 0, false);
  const picture = (name, x, y, z, ry) => {
    const sin = Math.sin(ry), cos = Math.cos(ry), on = out => ({x: x + out * sin, y, z: z + out * cos, ry});
    kit.add('metal', new THREE.BoxGeometry(.98, 1.28, .05), on(.02), GOLD);
    kit.add('gloss', new THREE.BoxGeometry(.9, 1.2, .06), on(.02), 0x1a0c14);
    kit.panel('sign', .78, 1.04, art.signRegion(name), on(.055), 0xb8a8a8);
    kit.add('metal', new THREE.CylinderGeometry(.018, .018, .5, 8), {...on(.14), y: y + .76, rz: Math.PI / 2, ry: ry}, GOLD);
  };
  picture('art0', -HALF_X, 2.35, 0, Math.PI / 2);
  picture('art1', -HALF_X, 2.35, 2.4, Math.PI / 2);
  picture('art2', HALF_X, 2.35, 0, -Math.PI / 2);
  picture('art3', HALF_X, 2.35, -2.4, -Math.PI / 2);
  return glows;
}

function buildEntrance(kit) {
  const z = HALF_Z;
  kit.box('metal', 0, 1.3, z - .02, 2.12, 2.62, .08, GOLD);
  for (const side of [-1, 1]) {
    kit.box('gloss', side * .5, 1.24, z - .05, .96, 2.4, .08, 0x2a0f16);
    kit.panel('sign', .7, 1.8, art.signRegion('door'), {x: side * .5, y: 1.4, z: z - .095, ry: Math.PI}, 0xb0a0b8);
    kit.tube('metal', side * .1, 1.15, z - .15, .02, .7, GOLD, 10);
    // Velvet drapes: a pleated sheet.
    const drape = new THREE.PlaneGeometry(.72, 3.1, 36, 6), p = drape.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 52) * .05 + .05);
    drape.computeVertexNormals();
    kit.add('soft', drape, {x: side * 1.52, y: 1.62, z: z - .1, ry: Math.PI}, 0x74112a);
    kit.add('metal', new THREE.TorusGeometry(.2, .022, 8, 18, Math.PI), {x: side * 1.52, y: 1.35, z: z - .16, rz: Math.PI, sx: 1.75}, GOLD);
  }
  kit.tube('metal', 0, 3.2, z - .16, .035, 3.9, GOLD, 12, {rz: Math.PI / 2});
  kit.panel('sign', .5, .25, art.signRegion('exit'), {y: 2.82, z: z - .1, ry: Math.PI});
}

function buildChandelier(kit, glows, fine) {
  const x = 0, z = .5, segments = fine ? 40 : 24;
  kit.tube('metal', x, 3.95, z, .025, .7, GOLD, 8);
  kit.turn('metal', x, 0, z, [[0, 4.28], [.24, 4.26], [.2, 4.18], [.05, 4.1], [0, 4.1]], GOLD, 20);
  kit.turn('metal', x, 0, z, [[0, 2.62], [.05, 2.66], [.1, 2.78], [.04, 2.92], [.06, 3.2], [.12, 3.36], [.03, 3.6]], GOLD, 16);
  for (const [radius, y, lamps] of [[.92, 2.98, 16], [.6, 3.28, 12], [.32, 3.56, 8]]) {
    kit.add('metal', new THREE.TorusGeometry(radius, .024, 8, segments), {x, y, z, rx: Math.PI / 2}, GOLD);
    kit.add('metal', new THREE.TorusGeometry(radius - .05, .01, 6, segments), {x, y: y + .05, z, rx: Math.PI / 2}, BRASS);
    for (let i = 0; i < lamps; i++) {
      const a = i / lamps * Math.PI * 2, px = x + Math.cos(a) * radius, pz = z + Math.sin(a) * radius;
      kit.tube('gloss', px, y + .07, pz, .016, .1, 0xfff0d8, 6);
      kit.add('glow', new THREE.OctahedronGeometry(.026, fine ? 1 : 0), {x: px, y: y + .155, z: pz, sy: 1.7}, 0xffe6b4);
      if (i % 2 === 0) glows.push([px, y + .16, pz, .42, 0xffc070]);
      if (i % 2 === 0) kit.box('metal', x + Math.cos(a) * radius / 2, y - .005, z + Math.sin(a) * radius / 2, radius, .012, .012, BRASS, {ry: -a});
      // Crystal drops hang from the ring and swag towards the next one.
      for (const [offset, drop, size] of [[0, .12, .03], [.5, .2, .022]]) {
        const b = (i + offset) / lamps * Math.PI * 2;
        for (let k = 0; k < (fine ? 2 : 1); k++) kit.add('crystal', new THREE.OctahedronGeometry(size - k * .007), {x: x + Math.cos(b) * radius, y: y - drop * (k + 1) * .62, z: z + Math.sin(b) * radius, sy: 1.8});
      }
    }
  }
  kit.add('crystal', new THREE.IcosahedronGeometry(.085, 1), {x, y: 2.56, z});
}

function buildVideoWall(kit, texture) {
  const x = 1.15, y = 2.42, z = -HALF_Z, w = 3.36, h = w * 9 / 16;
  kit.box('gloss', x, y, z + .05, w + .34, h + .34, .1, 0x1c0b14);
  for (const [dx, dy, bw, bh] of [[0, h / 2 + .1, w + .4, .07], [0, -h / 2 - .1, w + .4, .07], [w / 2 + .165, 0, .07, h + .27], [-w / 2 - .165, 0, .07, h + .27]]) {
    kit.box('metal', x + dx, y + dy, z + .11, bw, bh, .08, GOLD);
  }
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({map: texture, toneMapped: false}));
  screen.name = 'casino-video-wall';
  screen.position.set(x, y, z + .115);
  runBulbs(kit, x, y, z + .155, w + .33, h + .2, 34, 19);
  // Console with uplights and planters beneath it.
  kit.box('gloss', x, .42, z + .3, 3.3, .84, .4, WALNUT);
  kit.box('metal', x, .85, z + .3, 3.4, .035, .48, GOLD);
  kit.box('metal', x, .05, z + .3, 3.36, .05, .44, BRASS);
  for (let i = -2; i <= 2; i++) {
    kit.box('metal', x + i * .64, .44, z + .505, .52, .58, .012, BRASS);
    kit.box('gloss', x + i * .64, .44, z + .512, .48, .54, .012, 0x55211a);
  }
  for (const dx of [-1.35, 1.35]) {
    kit.turn('metal', x + dx, .87, z + .3, [[0, 0], [.09, 0], [.12, .1], [.15, .24], [.13, .25], [0, .22]], GOLD, 16);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2;
      kit.add('soft', new THREE.ConeGeometry(.035, .5, 4), {x: x + dx + Math.cos(a) * .09, y: 1.27, z: z + .3 + Math.sin(a) * .06, rx: Math.sin(a) * .35, rz: -Math.cos(a) * .45}, i % 2 ? 0x2c6b3c : 0x3f8a48);
    }
  }
  return screen;
}

function buildBar(kit, stool) {
  const x = 4.42, w = 2.5, back = -HALF_Z;
  kit.panel('sign', 2.2, 1.1, art.signRegion('bottles'), {x, y: 1.95, z: back + .1});
  for (const y of [1.36, 1.4, 2.52]) kit.box('metal', x, y, back + .16, 2.3, .03, .16, GOLD);
  for (const dx of [-1.15, 1.15]) kit.box('metal', x + dx, 1.95, back + .16, .05, 1.2, .16, GOLD);
  const tones = [0x6b2a12, 0x1f5a3c, 0x8a5a16, 0x3a2f7a, 0x9a2a3c];
  for (let i = 0; i < 15; i++) kit.turn('gloss', x - 1.02 + i * .146, 1.415, back + .2, [[0, 0], [.036, 0], [.038, .17], [.014, .23], [.013, .31], [0, .31]], tones[i * 2 % 5], 9);
  kit.panel('sign', 1.35, .5, art.signRegion('bar'), {x, y: 2.95, z: back + .12});
  kit.box('metal', x, 2.95, back + .06, 1.43, .58, .06, GOLD);
  kit.box('gloss', x, .52, -3.6, w, 1.04, .4, WALNUT);
  kit.box('gloss', x, 1.08, -3.56, w + .12, .07, .6, 0x160a10);
  kit.box('metal', x, 1.045, -3.27, w + .12, .022, .02, GOLD);
  kit.box('glow', x, 1.02, -3.37, w, .015, .015, 0xffa040);
  for (let i = -2; i <= 2; i++) {
    kit.box('soft', x + i * .48, .55, -3.39, .42, .7, .03, LEATHER);
    kit.box('metal', x + i * .48 - .24, .55, -3.39, .02, .8, .04, BRASS);
  }
  kit.tube('metal', x, .16, -3.25, .022, w, GOLD, 10, {rz: Math.PI / 2});
  for (const dx of [-.8, 0, .8]) stool(x + dx, -2.93, 0, .76);
  for (const dx of [-.5, .3]) kit.turn('crystal', x + dx, 1.115, -3.5, [[0, 0], [.035, .004], [.006, .012], [.006, .09], [.045, .15], [.05, .2]], 0xffffff, 12);
}

function buildLounge(kit) {
  // Banquette on the left, cashier's window on the right.
  const x = -5.28, z = 2.6;
  kit.box('gloss', x, .14, z, .78, .14, 1.9, WALNUT);
  kit.add('soft', new THREE.CapsuleGeometry(.16, 1.6, 4, 12), {x: x + .12, y: .36, z, rx: Math.PI / 2, sx: 1.9}, LEATHER);
  for (let i = 0; i < 6; i++) kit.add('soft', new THREE.CapsuleGeometry(.15, .34, 4, 10), {x: x - .3, y: .7, z: z - .79 + i * .316, sx: .7}, 0x74182c);
  kit.box('metal', x - .3, 1.03, z, .1, .03, 1.9, GOLD);
  const wall = HALF_X, cz = 2.4;
  kit.panel('sign', 1.7, 1.2, art.signRegion('cage'), {x: wall - .03, y: 1.75, z: cz, ry: -Math.PI / 2}, 0xd8c0a8);
  kit.panel('sign', 1.3, .46, art.signRegion('cashier'), {x: wall - .12, y: 2.72, z: cz, ry: -Math.PI / 2});
  kit.box('metal', wall - .06, 2.72, cz, .1, .54, 1.38, GOLD);
  for (let i = 0; i <= 12; i++) kit.tube('metal', wall - .1, 1.75, cz - .84 + i * .14, .012, 1.2, GOLD, 6);
  for (const y of [1.14, 1.75, 2.36]) kit.box('metal', wall - .1, y, cz, .05, .04, 1.78, GOLD);
  for (const dz of [-.88, .88]) kit.box('metal', wall - .08, 1.75, cz + dz, .12, 1.3, .07, GOLD);
  kit.box('gloss', wall - .2, 1.12, cz, .42, .06, 1.9, 0x160a10);
  kit.box('gloss', wall - .12, .55, cz, .24, 1.08, 1.8, WALNUT);
  // Brass posts and a velvet rope guide the way in from the door.
  for (const side of [-1, 1]) {
    for (const pz of [2.1, 3.0]) {
      kit.turn('metal', side * 1.12, 0, pz, [[0, 0], [.14, 0], [.14, .02], [.03, .05], [.022, .1], [.022, .86], [.04, .88], [.045, .93], [0, .97]], GOLD, 14);
    }
    const rope = new THREE.QuadraticBezierCurve3(new THREE.Vector3(side * 1.12, .84, 2.1), new THREE.Vector3(side * 1.12, .42, 2.55), new THREE.Vector3(side * 1.12, .84, 3.0));
    kit.add('soft', new THREE.TubeGeometry(rope, 12, .022, 8), {}, 0x7a1024);
  }
}

export function createCasinoRoom({quality = 'medium'} = {}) {
  const room = new THREE.Group(), solids = new THREE.Group();
  const low = isLowEnd(quality), q = low ? .5 : 1;
  const signs = art.signTexture(q), chips = art.chipTexture(q, [5, 10, 25, 50]);
  const tile = texture => { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; return texture; };
  const bulbs = tile(art.bulbTexture());
  bulbs.magFilter = bulbs.minFilter = THREE.NearestFilter;
  bulbs.generateMipmaps = false;
  const standard = options => new THREE.MeshStandardMaterial({vertexColors: true, ...options});
  const basic = options => new THREE.MeshBasicMaterial({vertexColors: true, ...options});
  const materials = {
    floor: basic({map: tile(art.carpetTexture(q))}),
    wall: basic({map: tile(art.wallpaperTexture(q))}),
    plaster: basic(),
    metal: standard({metalness: 1, roughness: .27}),
    gloss: standard({roughness: .26}),
    soft: standard({roughness: .82, side: THREE.DoubleSide}),
    crystal: standard({metalness: .55, roughness: .06, side: THREE.DoubleSide}),
    glow: basic({toneMapped: false}),
    sign: basic({map: signs, toneMapped: false}),
    bulbs: basic({map: bulbs, toneMapped: false}),
    chips: standard({map: chips, color: 0xb0aaa4, roughness: .5}),
  };
  const kit = createKit(materials, low ? .6 : 1);
  // Collision comes from these plain boxes, not from the thousands of modelled triangles.
  const solid = (x, z, w, d, height = 1) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, height, d));
    mesh.position.set(x, height / 2, z);
    solids.add(mesh);
  };
  const stool = (x, z, turn = 0, height = .66) => {
    kit.turn('metal', x, 0, z, [[0, 0], [.19, 0], [.19, .018], [.05, .05], [.026, .1], [.026, height - .06], [.12, height - .03], [.12, height]], CHROME, 16);
    kit.add('metal', new THREE.TorusGeometry(.13, .009, low ? 4 : 6, low ? 12 : 18), {x, y: height * .38, z, rx: Math.PI / 2}, CHROME);
    kit.turn('soft', x, height, z, [[.15, -.01], [.185, .02], [.18, .06], [.12, .085], [0, .09]], LEATHER, 18);
    kit.add('metal', new THREE.TorusGeometry(.178, .009, low ? 4 : 6, low ? 12 : 20), {x, y: height + .01, z, rx: Math.PI / 2}, GOLD);
    kit.add('soft', new THREE.TorusGeometry(.17, .035, 8, 14, Math.PI * .8), {x, y: height + .25, z, rx: Math.PI / 2, rz: .314 - turn}, LEATHER);
    solid(x, z, .3, .3, .8);
  };

  const glows = buildShell(kit);
  buildEntrance(kit);
  buildChandelier(kit, glows, !low);
  const wallScreen = buildVideoWall(kit, art.wallArtTexture(q));
  room.add(wallScreen);
  buildBar(kit, stool);
  buildLounge(kit);

  const parts = {kit, room, solid, stool, glows, chips, low, q, colors: {GOLD, BRASS, CHROME, WALNUT, LEATHER}};
  const games = {slots: createSlots(parts), blackjack: createBlackjack(parts), roulette: createRoulette(parts)};
  // Overhead signs hang above the tables, clear of a player who looks straight ahead.
  for (const {game, x} of CASINO_STATIONS) {
    if (game === 'slots') continue;
    const cx = game === 'roulette' ? 2.8 : x;
    kit.box('metal', cx, 3.25, -1.42, 1.96, .54, .07, GOLD);
    kit.panel('sign', 1.88, .47, art.signRegion(game), {x: cx, y: 3.25, z: -1.38});
    kit.panel('sign', 1.88, .47, art.signRegion(game), {x: cx, y: 3.25, z: -1.46, ry: Math.PI});
    for (const dx of [-.8, .8]) kit.tube('metal', cx + dx, 3.8, -1.42, .012, .6, GOLD, 6);
  }
  const meshes = kit.build(room);
  for (const name of ['floor', 'wall', 'plaster']) bake(meshes[name].geometry);

  if (!low) {
    const halo = new THREE.BufferGeometry();
    halo.setAttribute('position', new THREE.Float32BufferAttribute(glows.flatMap(([x, y, z]) => [x, y, z]), 3));
    halo.setAttribute('color', new THREE.Float32BufferAttribute(glows.flatMap(glow => new THREE.Color(glow[4]).multiplyScalar(glow[3] * .5).toArray()), 3));
    const points = new THREE.Points(halo, new THREE.PointsMaterial({size: .62, map: art.glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false}));
    points.name = 'casino-halo';
    room.add(points);
  }

  solid(1.15, -4.46, 3.5, .5);
  solid(4.42, -3.6, 2.7, .7);
  solid(-5.28, 2.6, .8, 1.95);
  solid(5.6, 2.4, .5, 1.9);
  for (const side of [-1, 1]) solid(side * 1.12, 2.55, .1, 1.0);

  const environment = reflections();
  const stage = createStage({games, bulbs});
  Object.assign(room.userData, {
    solids, stage,
    // Called once by Interiors with the lights every room gets.
    light(scene, key, fill) {
      const sky = scene.children.find(child => child.isHemisphereLight);
      scene.environment = environment;
      scene.background.set(0x14080f);
      sky.color.set(0xffd9b8); sky.groundColor.set(0x5a2030); sky.intensity = .55;
      key.color.set(0xffd2a0); key.intensity = 10; key.distance = 8; key.position.set(-2.7, 2.75, .25);
      fill.color.set(0xffd2a0); fill.intensity = 10; fill.distance = 8; fill.position.set(2.8, 2.75, .25);
      if (low) return;
      const parlour = new THREE.PointLight(0xffb37a, 14, 9), machines = new THREE.PointLight(0xff5fb0, 7, 4.5);
      parlour.position.set(0, 2.7, 2.6);
      machines.position.set(-3.3, 2.3, -2.3);
      scene.add(parlour, machines);
    },
    // Meshes outside the world registry's reach: instance buffers and the reflection map.
    dispose() {
      environment.dispose();
      room.traverse(object => { if (object.isInstancedMesh) object.dispose(); if (object.isPoints) { object.geometry.dispose(); object.material.map.dispose(); object.material.dispose(); } });
    },
  });
  return room;
}
