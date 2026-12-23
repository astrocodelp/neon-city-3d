// Draws the quay east of The Harbor (js/harbor-plan.js): deck, cranes, containers, a freighter and
// the open water. Four draw calls: everything painted, everything lit, the office sign, the water.
import * as THREE from './three.module.js';
import { createBoard, createKit } from './prop-kit.js';
import { shineMaterial } from './ring-dress.js';
import { QUAY, WATER_Y, PARAPETS, PARAPET, POSTS, CRANES, CRANE_LEGS, CONTAINERS, CONTAINER, HUT, QUAY_LAMPS, harborOpen } from './harbor-plan.js';

const DECK = 0.4;                                         // as high as the pavements
const STONE = 0x6f7681, COPING = 0x8d949c, DARK = 0x1a1f27, STEEL = 0x59636f, CRANE = 0xd07a24, WHITE = 0xd3d9dc, AMBER = 0xffb25a, YELLOW = 0xe0b43a;
const PAINT = [0xa8402f, 0x2c5f8f, 0x3f7a55, 0xb58b45, 0x6d7a86, 0x6b3b66];

function container(k, color, x, y, z, turned, ribs = 9) {
  const { long, wide, high } = CONTAINER, spin = turned ? null : [0, Math.PI / 2, 0];
  const at = (a, b) => (turned ? [x + a, z + b] : [x + b, z - a]);
  const body = ribs ? new THREE.Color(color).multiplyScalar(0.72).getHex() : color;   // the grooves lie in shade
  k.box(body, x, y + high / 2, z, long - 0.06, high - 0.06, wide - 0.06, spin);
  for (let i = 0; i < ribs; i++) for (const s of [-1, 1]) {
    const [rx, rz] = at((i + 0.5) / ribs * (long - 0.5) - (long - 0.5) / 2, s * wide / 2);
    k.box(color, rx, y + high / 2, rz, 0.34, high - 0.35, 0.07, spin);
  }
  for (const s of [-1, 1]) {                              // the bars of the doors
    const [rx, rz] = at(s * (long / 2), 0);
    if (ribs) for (const b of [-0.5, 0.5]) k.box(STEEL, turned ? rx : rx + b, y + high / 2, turned ? rz + b : rz, 0.06, high - 0.3, 0.06);
  }
}

function crane(k, { z, reach }) {
  const [near, far] = CRANE_LEGS.x, d = CRANE_LEGS.z, mid = (near + far) / 2, tip = far + reach;
  for (const x of [near, far]) {
    for (const s of [-1, 1]) {
      k.box(CRANE, x, 8.9, z + s * d, 0.75, 17, 0.75).box(DARK, x, 0.75, z + s * d, 1, 0.8, 1.9);
      k.box(STEEL, x, 5.7, z, 0.2, 0.2, 12, [s * 0.7, 0, 0]);
    }
    k.box(CRANE, x, 10.2, z, 0.6, 0.7, d * 2).box(CRANE, x, 17, z, 0.8, 0.9, d * 2 + 0.8);
  }
  for (const s of [-1, 1]) {
    k.box(CRANE, (near - 3 + tip) / 2, 18, z + s * 1.5, tip - near + 3, 0.9, 0.35).box(CRANE, mid, 17, z + s * d, far - near, 0.7, 0.5);
    for (const [x, end] of [[far + reach * 0.5, 26], [tip - 1, 26]]) {   // stays from the mast to the boom
      const w = x - mid, h = end - 18.4;
      k.box(STEEL, mid + w / 2, 18.4 + h / 2, z + s * 1.5, Math.hypot(w, h), 0.12, 0.12, [0, 0, -Math.atan2(h, w)]);
    }
    k.box(CRANE, mid, 22, z + s * 1.5, 0.5, 8.4, 0.5);
  }
  for (let x = near; x < tip; x += 3) k.box(CRANE, x, 18, z, 0.2, 0.3, 3);
  k.box(CRANE, mid, 26, z, 0.7, 0.6, 3.6).box(0x39424d, near + 1.4, 19.6, z, 4.4, 2.4, 2.6);
  const hook = far + reach * 0.42;
  k.box(DARK, hook, 17.2, z, 2.2, 0.7, 3).box(WHITE, hook + 2.6, 16, z, 1.6, 1.8, 1.7).light(0xbfe9ff, hook + 3.42, 16.1, z, 0.05, 0.9, 1.4);
  for (const x of [-0.9, 0.9]) for (const s of [-1, 1]) k.box(DARK, hook + x, 13.7, z + s * 0.9, 0.05, 6.6, 0.05);
  k.box(YELLOW, hook, 10.4, z, 5.4, 0.35, 1.2);
  container(k, PAINT[z < -90 ? 3 : 0], hook, 7.6, z, true);
  k.light(0xffdcaa, 159.6, 17.4, z, 1.6, 0.14, 0.7);
  for (const [x, y] of [[tip, 18.7], [mid, 26.5]]) k.light(0xff3a30, x, y, z, 0.35, 0.35, 0.35);
}

function freighter(k) {
  const x = 177.4, z = -107, half = 7, long = 27;      // north of the street, so that the street ends in open water
  const plan = (w, l) => {
    const s = new THREE.Shape();
    s.moveTo(-w, -l); s.lineTo(w, -l); s.lineTo(w, l * 0.55); s.quadraticCurveTo(w, l * 0.86, 0, l); s.quadraticCurveTo(-w, l * 0.86, -w, l * 0.55); s.closePath();
    return s;
  };
  const slab = (color, w, l, y, h) => k.form(color, new THREE.ExtrudeGeometry(plan(w, l), { depth: h, bevelEnabled: false, curveSegments: 6 }), x, y, z, [-Math.PI / 2, 0, 0]);
  slab(0x8e2f2a, half - 0.15, long - 0.3, -0.3, 1.3);
  slab(0x1d3350, half, long, 1, 4.4);
  slab(WHITE, half + 0.06, long + 0.1, 5.2, 0.25);
  slab(0x47505a, half - 0.2, long - 0.4, 5.45, 0.06);
  // cargo: rows of three, higher in the middle
  for (let row = 0; row < 5; row++) for (let col = 0; col < 5; col++) {
    const levels = 1 + (row * 5 + col * 3) % 3;
    for (let n = 0; n < levels; n++) container(k, PAINT[(row * 2 + col * 5 + n * 3) % 6], x + (col - 2) * 2.5, 5.55 + n * 2.6, z - 13.5 + row * 6.3, false, 0);
  }
  const stern = z + long - 5;                             // the bridge stands at the south end
  k.box(WHITE, x, 10, stern, 11.6, 9, 6.4).box(WHITE, x, 15.6, stern, 14, 2.4, 5).box(DARK, x, 17, stern, 14.3, 0.3, 5.4);
  k.tube(0xa8402f, x, 19, stern + 1, 1, 4.2, null, { top: 0.85 }).tube(WHITE, x, 20, stern + 1, 1.02, 0.7);
  k.tube(STEEL, x, 20.4, stern - 1.4, 0.12, 7).light(0xffffff, x, 24, stern - 1.4, 0.3, 0.3, 0.3);
  for (const s of [-1, 1]) for (let y = 7.2; y < 14; y += 2.3) for (let n = -2; n <= 2; n++) {
    if ((n * 3 + Math.round(y) + s) % 4) k.light(0xffd9a0, x + n * 2.1, y, stern + s * 3.22, 0.9, 0.7, 0.04).light(0xffd9a0, x + s * 5.82, y, stern + n * 1.2, 0.04, 0.7, 0.6);
  }
  k.light(0x9fd4ff, x, 15.8, stern - 2.52, 12.6, 0.8, 0.05).light(0x9fd4ff, x - 7.02, 15.8, stern, 0.05, 0.8, 4);
  k.box(STEEL, 168.2, 2.9, -90, 6, 0.14, 1, [0, 0, 0.88]);     // the gangway
}

function smallCraft(k) {
  const boat = (x, z, hull) => {
    k.box(hull, x, 0.45, z, 2.8, 1.3, 7).box(hull, x, 0.75, z - 4.1, 1.9, 0.9, 1.9, [0, Math.PI / 4, 0]).box(WHITE, x, 1.2, z, 2.95, 0.14, 7.1);
    k.box(WHITE, x, 2.2, z + 1, 1.9, 1.9, 2.4).box(DARK, x, 3.25, z + 1, 2.2, 0.16, 2.8).light(0xffd9a0, x, 2.5, z - 0.22, 1.5, 0.6, 0.05).light(0xffd9a0, x - 0.97, 2.5, z + 1, 0.05, 0.6, 1.6);
    k.tube(STEEL, x, 4.6, z + 1.6, 0.05, 2.7).light(0xffffff, x, 6, z + 1.6, 0.16, 0.16, 0.16);
  };
  boat(168.4, -49, 0x2f6d72);
  boat(168.4, -40, 0x8e2f2a);
  for (const [x, z, color, lamp] of [[214, -70, 0xb23329, 0xff3a30], [252, -98, 0x2f7d4f, 0x46ff96]]) {
    k.tube(color, x, 0.4, z, 1.3, 1.1).tube(color, x, 1.9, z, 0.8, 2, null, { top: 0.25, sides: 8 }).light(lamp, x, 3.2, z, 0.45, 0.45, 0.45);
  }
  // a breakwater with its light, where the haze begins
  for (let i = 0; i < 26; i++) k.box(0x454c55, 268 + (i % 3) * 1.6, 0.4, -166 + i * 4.6, 6 + (i * 7) % 4, 2.6 + (i * 5) % 3 * 0.5, 6, [0.1 * (i % 3), i * 1.3, 0.12]);
  k.tube(WHITE, 268, 6.4, -46, 1.9, 11, null, { top: 1.3 }).tube(0xa8402f, 268, 7, -46, 1.72, 2.2, null, { top: 1.6 }).tube(DARK, 268, 12.1, -46, 1.9, 0.3).tube(0xfff0c8, 268, 13, -46, 0.8, 1.5, null, { bright: true }).tube(0xa8402f, 268, 14.3, -46, 1.3, 1.1, null, { top: 0.1 });
}

function quay(k) {
  const { x0, x1, z0, z1 } = QUAY, long = z1 - z0, mid = (z0 + z1) / 2;
  k.box(STONE, (x0 + x1) / 2, DECK - 0.6, mid, x1 - x0, 1.2, long);
  k.box(COPING, x1 - 0.35, DECK + 0.12, mid, 0.8, 0.24, long);
  for (const x of CRANE_LEGS.x) for (const s of [-0.25, 0.25]) k.box(DARK, x + s, DECK + 0.012, mid, 0.09, 0.03, long - 2);
  k.box(YELLOW, x1 - 1.05, DECK + 0.008, mid, 0.16, 0.02, long - 1);
  for (let z = z0 + 6; z < z1; z += 13) {
    k.tube(DARK, x1 - 0.5, DECK + 0.5, z, 0.2, 0.6).tube(DARK, x1 - 0.5, DECK + 0.85, z, 0.32, 0.16);
    k.tube(DARK, x1 + 0.2, 0, z + 5, 0.55, 0.35, [0, 0, Math.PI / 2]);
  }
  for (const [a, b] of PARAPETS) k.box(STONE, PARAPET.x, 0.52, (a + b) / 2, 0.5, 1.04, b - a).box(COPING, PARAPET.x, 1.1, (a + b) / 2, 0.66, 0.14, b - a + 0.1);
  for (const z of POSTS) k.tube(DARK, PARAPET.x, 0.62, z, 0.12, 1.2, null, { sides: 8 }).light(AMBER, PARAPET.x, 1.16, z, 0.25, 0.1, 0.25);
  // a rail round both ends and on along the shore to the south
  for (const [x, z, w, d] of [[(x0 + x1) / 2, z0 + 0.1, x1 - x0, 0], [(x0 + x1) / 2, z1 - 0.1, x1 - x0, 0], [183, z1 + 0.4, 34, 0]]) {
    for (const y of [0.95, 1.4]) k.box(STEEL, x, y, z, w || 0.06, 0.06, d || 0.06);
    for (let i = 0; i <= w; i += 2) k.box(STEEL, x - w / 2 + i, 0.9, z, 0.07, 1.05, 0.07);
  }
  k.box(STONE, 183, -0.2, z1 + 0.6, 34, 1.2, 1.2);
  for (const [x, y, z] of QUAY_LAMPS.slice(0, 4)) {
    k.tube(DARK, x - 0.3, DECK + 2.6, z, 0.09, 5.2).box(DARK, x - 0.9, y + 0.25, z, 1.4, 0.1, 0.14).light(AMBER, x - 1.3, y + 0.15, z, 0.7, 0.1, 0.26);
  }
  // loose goods, so the deck is not bare
  for (const [x, z, n] of [[158, -106.5, 3], [159.4, -106.2, 2], [153, -47.5, 3], [156.4, -124.8, 2]]) for (let i = 0; i < n; i++) k.box(i % 2 ? 0x8a6540 : 0x7a5233, x + i * 0.06, DECK + 0.45 + i * 0.86, z, 1.1, 0.8, 1.1, [0, i * 0.12, 0]);
  for (const [x, z] of [[163.4, -86], [163.6, -58.8], [163.4, -44]]) for (let i = 0; i < 3; i++) k.form(0x9b8350, new THREE.TorusGeometry(0.5 - i * 0.06, 0.09, 5, 12), x, DECK + 0.1 + i * 0.15, z, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) k.tube(i % 2 ? 0x2c5f8f : 0xb23329, 152.5 + (i % 2) * 0.7, DECK + 0.45, -57.6 - (i >> 1) * 0.7, 0.3, 0.9);
  // the harbor master's office
  const { x, z, hx, hz } = HUT;
  k.box(0x39566a, x, DECK + 1.4, z, hx * 2, 2.8, hz * 2).box(DARK, x, DECK + 2.9, z, hx * 2 + 0.5, 0.2, hz * 2 + 0.5).box(DARK, x + hx + 0.02, DECK + 1.05, z + 1.6, 0.06, 2.1, 0.95);
  k.light(0xffd9a0, x + hx + 0.03, DECK + 1.6, z - 0.7, 0.05, 1, 2.6).light(0xffd9a0, x, DECK + 1.6, z + hz + 0.03, 1.9, 1, 0.05).light(0xffd9a0, x, DECK + 1.6, z - hz - 0.03, 1.9, 1, 0.05);
}

/** The quay in one group, or null in a phase that has something else here. */
export function createHarbor(scene) {
  if (!harborOpen()) return null;
  const kit = createKit();
  quay(kit);
  for (const [x, z, turned, level, color] of CONTAINERS) container(kit, color, x, DECK + level * CONTAINER.high, z, turned);
  for (const c of CRANES) crane(kit, c);
  freighter(kit);
  smallCraft(kit);
  // city-shaders.js knows both by name: it lights the one from the quay lamps and makes the other move
  const group = kit.build('harbor', new THREE.MeshStandardMaterial({ name: 'NC4 Harbor Works', vertexColors: true, roughness: 0.7, metalness: 0.05 }), shineMaterial());
  const board = createBoard(3.6, 0.5, { color: '#ffd98a', back: '#10202c' });
  board.set('HARBOR OFFICE');
  board.mesh.rotation.y = Math.PI / 2;
  board.mesh.position.set(HUT.x + HUT.hx + 0.08, DECK + 2.5, HUT.z - 0.1);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({
    name: 'NC4 Harbor Water', color: 0x0d3340, roughness: 0.16, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40,
  }));
  water.name = 'harbor water';
  water.scale.set(420, 1, 520);
  water.position.set(151.6 + 210, WATER_Y, QUAY.z1 + 0.2 - 260);
  group.add(board.mesh, water);
  group.userData.cityTile = true;                          // city-look.js: static, painted like the city
  scene.add(group);
  return {
    group,
    // Only from the eastern half, and the haze hides the rest before that.
    update({ position }) {
      group.visible = position.x > 24;
      board.mesh.visible = Math.hypot(position.x - HUT.x, position.z - HUT.z) < 60;
    },
  };
}
