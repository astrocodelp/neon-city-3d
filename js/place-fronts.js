// The shop fronts of the city: sign, awning, lit windows, door, two painted bays and a few props for each business
// of js/places-plan.js. All of them are three meshes: painted parts, lit parts, and the sign boards on one picture.
import * as THREE from './three.module.js';
import { createKit } from './prop-kit.js';
import { buildingName } from './building-names.js';
import { BOARDS, DELIVERY, FRONT_WIDTH, FRONTS, signPose, spotOf, STRIPS } from './places-plan.js';
import { skyAt } from './sky.js';

const PAVEMENT = 0.4, ROAD = 0, NEAR = 95;                 // farther away a front is a few pixels
const DARK = 0x171b26, STEEL = 0x5b6470, PALE = 0xc9ced4, WOOD = 0x74502f, WARM = 0xc58a48, GLASS = 0x5f93bd, PAINT = 0xd8dde2, RED = 0xc8343c, LEAF = 0x3f8a4c, PINK = 0xff2aa8;
const ROWS = 25, ROW = 80, SHEET = 1024, TALL = 2048;       // the picture: a board is 1024 x 80, the last row is the barber pole
/** Crates in the loading spots stop a car. People walk by: the spots are off every route. */
const CRATES = new Set(['Daybreak_Market', 'Sunburst_Market', 'Ionworks_Armory', 'Underground_Fight_Club']);
export const crateSolids = () => [...CRATES].map(file => ({ x: FRONTS[file].loading[0], z: FRONTS[file].loading[1], hx: .6, hz: .6, top: PAVEMENT + 1.2 }));

const awning = (k, a, b) => { for (let i = 0; i < 10; i++) k.box(i % 2 ? a : b, -3.6 + i * .8, 2.98, .55, .8, .05, 1.16, [.24, 0, 0]); };
const lintel = (k, color) => k.box(DARK, 0, 3.1, .5, 8, .14, 1).light(color, 0, 3.02, 1.01, 7.9, .05, .04);
const crate = (k, x, z, h, color = WOOD, y = 0) => k.box(color, x, y + h / 2, z, .62, h, .5).box(DARK, x, y + h / 2, z + .255, .5, .05, .02);

// x runs along the wall, z is the way to the street, y starts on the pavement. d: where the door is on x.
// Everything stands within .9 m of the wall, less where people walk close by (tests/places.test.mjs measures it).
const DRESS = {
  Neon_Casino(k, d) {
    lintel(k, 0xffc65c);
    k.box(DARK, 4.7, 4.4, .02, 1.3, .82, .22);   // over the last old letter beside the board
    for (let i = 0; i < 26; i++) k.light(i % 2 ? 0xfff0c0 : 0xff5db1, -3.75 + i * .3, 3.24, 1.0, .1, .1, .1);
    k.box(0x9c1f3a, d, .012, 1.2, 1.5, .02, 2.3);
    for (const s of [-1, 1]) k.tube(0xd8b45a, d + s * 1.0, .5, .4, .05, 1).form(0xd8b45a, new THREE.SphereGeometry(.09, 10, 8), d + s * 1.0, 1.05, .4).box(0x9c1f3a, d + s * 1.0, .85, .24, .05, .07, .32);
  },
  Daybreak_Market(k) {
    awning(k, 0xf3efe2, 0xe0a13c);
    const fruit = [0xe2492f, 0xf2a52c, 0x7fb83d, 0xf2d13c];
    [-3.2, -2.45, 2.45, 3.2].forEach((x, i) => {
      k.box(WOOD, x, .4, .33, .7, .5, .46, [.25, 0, 0]);
      for (let n = 0; n < 6; n++) k.form(fruit[i], new THREE.SphereGeometry(.1, 7, 5), x - .22 + (n % 3) * .22, .7 - (n > 2) * .06, .23 + (n > 2) * .2);
    });
    k.box(STEEL, 1.7, .55, .45, .5, .5, .7).tube(DARK, 1.5, .1, .2, .08, .05, [0, 0, Math.PI / 2]).tube(DARK, 1.9, .1, .7, .08, .05, [0, 0, Math.PI / 2]).box(RED, 1.7, .95, .1, .5, .05, .05);
  },
  Sunburst_Market(k) {
    awning(k, 0xffd766, 0xd9542b);
    for (const [x, h] of [[-3.5, .8], [-2.8, .5], [2.7, .5]]) { crate(k, x, .45, h); k.box(LEAF, x, h + .05, .45, .5, .12, .38); }
    k.box(PALE, 3.45, .55, .45, .9, 1.1, .75).box(0x3d8fd0, 3.45, 1.12, .45, .92, .06, .77).light(0xbfeaff, 3.45, .72, .835, .6, .3, .02);
  },
  Ionworks_Armory(k) {
    lintel(k, 0xff8a5a);
    for (let i = 0; i < 6; i++) k.box(i % 2 ? STEEL : 0x6d7682, 0, 2.93 - i * .07, .1, 7.6, .06, .1);   // the roller shutter, half up
    for (const x of [-3.5, 3.5]) k.box(STEEL, x, .45, .45, .8, .9, .6).box(DARK, x, .45, .76, .7, .06, .02).box(0xe0a13c, x, .9, .45, .82, .05, .62);
    k.box(STEEL, 2.6, .3, .45, .7, .6, .6);
  },
  Ironcomb_Barber(k) {
    lintel(k, 0x95e4be);
    k.tube(PALE, 3.75, 1.22, .35, .15, .1).tube(PALE, 3.75, 2.48, .35, .15, .1).form(PALE, new THREE.SphereGeometry(.15, 12, 8), 3.75, 2.6, .35).box(DARK, 3.75, 1.85, .1, .08, .08, .3);
    k.box(WOOD, -2.6, .46, .36, 1.6, .07, .4).box(WOOD, -2.6, .8, .18, 1.6, .3, .06, [-.15, 0, 0]);
    for (const x of [-3.25, -1.95]) k.box(DARK, x, .22, .36, .07, .44, .38);
  },
  Prism_Strand_Salon(k) {
    lintel(k, 0xff9fcb);
    for (const x of [-3.5, 3.5]) {
      k.box(0xe9e2ea, x, .3, .48, .8, .6, .6);
      for (let i = 0; i < 4; i++) k.form(i % 2 ? LEAF : 0x5aa56a, new THREE.SphereGeometry(.24, 7, 5), x - .24 + i * .16, .78 + (i % 2) * .16, .48);
      k.form(0xff9fcb, new THREE.SphereGeometry(.09, 7, 5), x, 1.08, .6);
    }
    for (const [x, y, w, h] of [[0, 2.62, 1.6, .08], [-.78, 1.4, .08, 2.5], [.78, 1.4, .08, 2.5]]) k.light(0xffd6ea, x, y, .16, w, h, .05);
  },
  Meridian_Motors(k) {
    lintel(k, 0xa6baff);
    for (const x of [-3.85, 3.85]) {
      k.tube(PALE, x, 2.85, .6, .035, 5.7);
      k.box(x < 0 ? 0x5b7bff : 0xe9edf7, x + (x < 0 ? .36 : -.36), 5.4, .6, .7, .5, .02);
    }
    k.box(DARK, 1.35, 1.1, .45, .06, 1.2, .5).light(0xdfe8ff, 1.39, 1.2, .45, .02, .8, .4);   // price board
  },
  Neon_Gym(k) {
    lintel(k, 0x7ce0ff);
    for (let i = 0; i < 4; i++) k.form(DARK, new THREE.TorusGeometry(.3, .11, 8, 16), 3.35, .11 + i * .21, .5, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 4; i++) k.form(PALE, new THREE.TorusGeometry(.34, .025, 6, 14, Math.PI), -3.5 + i * .42, .3, .5, [0, Math.PI / 2, 0]).box(PALE, -3.5 + i * .42, .15, .16, .05, .3, .05).box(PALE, -3.5 + i * .42, .15, .84, .05, .3, .05);
  },
  Underground_Fight_Club(k) {
    lintel(k, 0xff3b3b);
    k.box(STEEL, 2.75, .12, .5, 1.5, .24, .7, [-.12, 0, 0]).box(DARK, 2.75, .27, .5, .05, .04, .66, [-.12, 0, 0]).tube(PALE, 2.5, .29, .6, .03, .22, [0, 0, Math.PI / 2]).tube(PALE, 3.0, .29, .6, .03, .22, [0, 0, Math.PI / 2]);
    crate(k, -3.4, .45, .7); crate(k, -2.7, .45, .5); crate(k, -3.4, .45, .45, 0x5d4128, .7);
    k.box(DARK, 0, 2.72, .2, .16, .16, .3).form(0xff2f2f, new THREE.SphereGeometry(.13, 12, 8), 0, 2.62, .36, null, true);
  },
  Meridian_Bank(k) {
    k.box(0xb9b3a6, 0, 3.2, .5, 8, .36, .96).light(0x76ffcd, 0, 3.0, .97, 7.9, .05, .04);
    for (const x of [-3.7, -1.15, 1.15, 3.7]) k.tube(0xcfc9bb, x, 1.55, .55, .2, 2.9, null, { sides: 16, top: .17 }).box(0xb9b3a6, x, .07, .55, .54, .14, .54).box(0xb9b3a6, x, 2.94, .55, .5, .12, .5);
    k.box(STEEL, 3.0, .75, .14, .5, .6, .14).box(DARK, 3.0, .85, .22, .34, .07, .02).light(0x76ffcd, 3.0, 1.12, .22, .4, .08, .02);   // night deposit
    k.box(PALE, -3.05, 2.75, .3, .16, .14, .34, [.3, 0, 0]).light(0xff4a4a, -3.05, 2.7, .49, .03, .03, .02);                        // camera
  },
};
// The windows are lit from inside: a warm pane, darker shelves before it, a thin frame.
const PANES = { Neon_Casino: 0xb8487c, Ironcomb_Barber: 0x7db396, Prism_Strand_Salon: 0xb87393, Meridian_Motors: 0x7f92c4, Neon_Gym: 0x5f9fb8, Underground_Fight_Club: 0x571018, Meridian_Bank: 0x78b39a, Ionworks_Armory: 0xb8704a };

function windows(k, file, d) {
  const side = Math.abs(d) > 1 ? -Math.sign(d) : 0;        // a door at the end of a front has both windows on one side
  const big = file === 'Meridian_Motors', h = big ? 2.3 : 1.7, y = big ? 1.4 : 1.75;
  for (const x of side ? [d + side * 2.05, d + side * 4.75] : [-2.45, 2.45]) {
    k.light(PANES[file] ?? WARM, x, y, .1, 2.4, h, .02).light(0xffe9c8, x, y + h / 2 - .1, .115, 2.3, .06, .02);   // and a lamp along the top
    k.box(DARK, x, y + h / 2 + .05, .12, 2.6, .1, .14).box(DARK, x, y - h / 2 - .05, .14, 2.6, .1, .2);
    for (const s of [-1.25, 0, 1.25]) k.box(DARK, x + s, y, .12, s ? .1 : .05, h, .1);
    if (big) continue;
    k.box(0x3a2c33, x, y - .28, .14, 2.4, .05, .06);
    for (let i = 0; i < 7; i++) k.box(i % 2 ? 0x59404a : 0x413641, x - .98 + i * .33, y - .16 + (i % 3) * .04, .14, .17, .2 + (i % 3) * .08, .04);
  }
}
function door(k, file, d, color) {
  k.box(DARK, d, 1.2, .1, 1.44, 2.42, .1).box(file === 'Underground_Fight_Club' ? 0x6b2226 : 0x2a3346, d, 1.15, .15, 1.2, 2.3, .06);
  k.light(file === 'Underground_Fight_Club' ? 0xff5a5a : GLASS, d, file === 'Underground_Fight_Club' ? 1.85 : 1.35, .19, file === 'Underground_Fight_Club' ? .5 : .84, file === 'Underground_Fight_Club' ? .14 : 1.4, .015);
  k.light(color, d, 2.46, .17, 1.44, .05, .06).box(PALE, d + .46, 1.1, .22, .05, .4, .06);
}

/** A kit that takes parts in the frame of a wall and puts them where that wall is. */
function placed(kit, x, y, z, turn) {
  const base = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), own = new THREE.Quaternion(), euler = new THREE.Euler();
  const c = Math.cos(turn), s = Math.sin(turn);
  const at = (lx, ly, lz) => [x + c * lx + s * lz, y + ly, z - s * lx + c * lz];
  const rot = r => { own.setFromEuler(euler.set(...(r || [0, 0, 0]))).premultiply(base); euler.setFromQuaternion(own); return [euler.x, euler.y, euler.z]; };
  const k = {
    at,
    box: (color, lx, ly, lz, w, h, d, r, bright) => { kit.box(color, ...at(lx, ly, lz), w, h, d, rot(r), bright); return k; },
    light: (color, lx, ly, lz, w, h, d, r) => k.box(color, lx, ly, lz, w, h, d, r, true),
    tube: (color, lx, ly, lz, radius, h, r, more) => { kit.tube(color, ...at(lx, ly, lz), radius, h, rot(r), more); return k; },
    form: (color, geometry, lx, ly, lz, r, bright) => { kit.form(color, geometry, ...at(lx, ly, lz), rot(r), bright); return k; },
  };
  return k;
}

/** A bay is three lines and a tick on the road: open to the street. along: the axis of the kerb. */
function bay(kit, x, z, along, toKerb) {
  const line = (u, v, lu, lv) => (along === 'z' ? kit.box(PAINT, x + v, ROAD + .02, z + u, lv, .02, lu) : kit.box(PAINT, x + u, ROAD + .02, z + v, lu, .02, lv));
  line(0, toKerb * 1.15, 5.2, .1);
  for (const u of [-2.6, 2.6]) line(u, 0, .1, 2.3);
}

const words = file => FRONTS[file].sign ?? buildingName(file).toUpperCase();
function drawSheet(boards) {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET; canvas.height = TALL;
  const g = canvas.getContext('2d');
  g.fillStyle = '#0c0a16'; g.fillRect(0, 0, SHEET, TALL);
  g.lineJoin = g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '700 52px system-ui';
  if ('letterSpacing' in g) g.letterSpacing = '7px';
  boards.forEach(({ text, color, wide = FRONT_WIDTH }, row) => {
    const edge = SHEET * (1 - wide / FRONT_WIDTH) / 2 + 9, room = Math.min(900, SHEET - 2 * edge - 40);
    const css = '#' + color.toString(16).padStart(6, '0'), y = row * ROW;
    g.save();
    g.beginPath(); g.rect(0, y, SHEET, ROW); g.clip();     // the glow of one board stays out of the next
    const tube = (draw, tone, wide) => {
      for (const [width, style, blur] of [[wide, tone, 16], [wide * .7, tone, 6], [2, '#fff', 0]]) { g.lineWidth = width; g.strokeStyle = style; g.shadowColor = tone; g.shadowBlur = blur; draw(); }
    };
    tube(() => g.strokeText(text, SHEET / 2 + 3, y + ROW / 2 + 3, room), css, 5);
    g.shadowBlur = 0; g.fillStyle = '#fffaf0'; g.fillText(text, SHEET / 2 + 3, y + ROW / 2 + 3, room);
    tube(() => { g.beginPath(); g.rect(edge, y + 8, SHEET - 2 * edge, ROW - 16); g.stroke(); }, css, 3);
    g.restore();
  });
  const top = (ROWS - 1) * ROW;                            // red, white and blue bands that run round the pole
  g.save(); g.beginPath(); g.rect(0, top, SHEET, ROW); g.clip();
  for (let i = -3; i < 27; i++) {
    g.fillStyle = ['#f6f3ee', '#d8303a', '#f6f3ee', '#2f5fc4'][(i + 4) % 4];
    g.beginPath(); g.moveTo(i * 42.667, top); g.lineTo((i + 1) * 42.667, top); g.lineTo((i + 1) * 42.667 + 128, top + ROW); g.lineTo(i * 42.667 + 128, top + ROW); g.fill();
  }
  g.restore();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; map.wrapS = THREE.RepeatWrapping;
  return map;
}

export function createPlaceFronts(scene) {
  const kit = createKit(), boards = [], sheet = [], places = [];
  for (const [file, front] of Object.entries(FRONTS)) {
    const pose = signPose(file, 0), k = placed(kit, pose.x, PAVEMENT, pose.z, pose.turn), spot = spotOf(file);
    const d = (spot.x - pose.x) * Math.cos(pose.turn) - (spot.z - pose.z) * Math.sin(pose.turn);
    k.box(0x262a38, 0, 1.75, .04, FRONT_WIDTH, 3.5, .07).box(DARK, 0, pose.y - PAVEMENT, .06, FRONT_WIDTH + .2, .82, .1);
    windows(k, file, d);
    door(k, file, d, front.color);
    DRESS[file](k, d);
    for (const [x, z] of front.bays) bay(kit, x, z, front.axis === 'x' ? 'z' : 'x', -front.out);
    boards.push({ file, text: words(file), color: front.color });
    sheet.push({ ...signPose(file, .15) });
    places.push({ x: pose.x, z: pose.z, nx: Math.sin(pose.turn), nz: Math.cos(pose.turn) });
  }
  for (const id of ['volt', 'dart', 'city', 'ridge', 'vector']) bay(kit, DELIVERY[id].x, DELIVERY[id].z, 'z', 1);
  for (const { x, z, hx } of crateSolids()) {
    kit.box(WOOD, x, PAVEMENT + .6, z, hx * 2, 1.2, hx * 2);
    for (const y of [.08, .6, 1.12]) kit.box(0x54381f, x, PAVEMENT + y, z, hx * 2 + .06, .1, hx * 2 + .06);
  }
  const lines = STRIPS.map(({ x, z, face, half, jambs, jambZ }) => {
    kit.light(PINK, x, 4.1, z, face[1] ? half * 2 : .12, .12, face[1] ? .12 : half * 2);
    for (const at of jambs) kit.light(PINK, at, 1.9, jambZ, .12, 3, .12);
    return { x, z, nx: face[0], nz: face[1] };
  });
  const plates = Object.entries(BOARDS).map(([file, { x, y, z, turn, wide, color, door: wall }]) => {
    const place = { x, z, nx: Math.sin(turn), nz: Math.cos(turn) };
    boards.push({ file, text: buildingName(file).toUpperCase(), color, wide });
    sheet.push({ x, y, z, turn, wide });
    if (wall !== undefined) { door(placed(kit, x, PAVEMENT, wall, turn), file, 0, color); places.push(place); }
    return place;
  });

  // ---- the boards and the pole: one geometry on one picture ----
  const position = [], uv = [], index = [];
  sheet.forEach(({ x, y, z, turn, wide = FRONT_WIDTH }, row) => {
    const c = Math.cos(turn) * wide / 2, s = Math.sin(turn) * wide / 2, side = (1 - wide / FRONT_WIDTH) / 2, first = position.length / 3;
    const low = 1 - (row + 1) * ROW / TALL, high = 1 - row * ROW / TALL;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { position.push(x + c * (u * 2 - 1), y + (v - .5) * .62, z - s * (u * 2 - 1)); uv.push(u ? 1 - side : side, v ? high : low); }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  });
  const barber = signPose('Ironcomb_Barber', 0), pole = placed(kit, barber.x, PAVEMENT, barber.z, barber.turn).at(3.75, 1.85, .35);
  const poleAt = position.length / 3, SIDES = 14, last = 1 - ROWS * ROW / TALL;
  for (let i = 0; i <= SIDES; i++) {
    const a = i / SIDES * Math.PI * 2;
    for (const v of [0, 1]) { position.push(pole[0] + Math.sin(a) * .12, pole[1] + (v - .5) * 1.2, pole[2] + Math.cos(a) * .12); uv.push(v * .5, last + ROW / TALL * (.04 + .92 * i / SIDES)); }
    if (i) { const n = poleAt + i * 2; index.push(n - 2, n, n - 1, n, n + 1, n - 1); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const map = drawSheet(boards);
  const signs = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ name: 'Place signs', map }));
  signs.name = 'place fronts signs';
  const paint = new THREE.MeshStandardMaterial({ name: 'Place fronts', vertexColors: true, roughness: .7, metalness: .1 });
  const shine = new THREE.MeshBasicMaterial({ name: 'Place lights', vertexColors: true });
  const group = kit.build('place fronts', paint, shine), [painted, lit] = group.children;
  group.add(signs);
  scene.add(group);

  // A front is drawn when you are before its wall, near enough, and it is not behind you.
  const look = new THREE.Vector3(), seen = ({ x, z, nx, nz }, { x: cx, z: cz }) => {
    const dx = x - cx, dz = z - cz, far = Math.hypot(dx, dz);
    return far < NEAR && -dx * nx - dz * nz > -6 && (far < 14 || (dx * look.x + dz * look.z) > far * -.1);
  };
  let minutesAt = -1;
  return {
    group,
    solids: crateSolids(),
    /** minutes: the time of day. still: the player asked for less motion, so the pole stands. */
    update(camera, minutes, { dt = 0, still = false } = {}) {
      camera.getWorldDirection(look);
      const { position: eye } = camera;
      painted.visible = places.some(place => seen(place, eye));
      lit.visible = painted.visible || lines.some(line => seen(line, eye));
      signs.visible = painted.visible || plates.some(place => seen(place, eye));
      if (!lit.visible && !signs.visible) return;
      if (Math.abs(minutes - minutesAt) > 2) {
        minutesAt = minutes;
        const { night, neon } = skyAt(minutes);
        shine.color.setScalar(.75 + .65 * night);
        signs.material.color.setScalar(.65 + .5 * neon);
      }
      if (still || !dt || Math.hypot(pole[0] - eye.x, pole[2] - eye.z) > 50) return;
      const at = geometry.attributes.uv, step = dt * .12;
      const wrap = at.getX(poleAt) + step > 1 ? step - 1 : step;
      for (let i = poleAt; i < at.count; i++) at.setX(i, at.getX(i) + wrap);
      at.needsUpdate = true;
    },
    stats: () => ({ meshes: group.children.length, drawn: group.children.filter(m => m.visible).length, boards: boards.map(b => b.text),
      triangles: group.children.reduce((sum, m) => sum + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0) }),
    dispose() {
      group.removeFromParent();
      for (const m of group.children) { m.geometry.dispose(); m.material.dispose(); }
      map.dispose();
    },
  };
}
