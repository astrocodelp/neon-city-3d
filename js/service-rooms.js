// The rooms behind the new doors: the gym, The Pit, Meridian Bank and the two markets. Built in code on the kit of
// the casino, a few draw calls each. createServiceRoom(file) -> THREE.Group; its userData carries `solids`, `light`,
// `stage.update` and what else the game may call: `step` (the robbery), `react` (the bout), `cast` (who stands in it).
import * as THREE from './three.module.js';
import { buildingName } from './building-names.js';
import { MARKET, SHOPS, SUNBURST } from './commerce.js';
import { BANK, GYM, PIT, RING, SERVICES } from './services.js';
import { BANK_ART, GYM_ART, LABEL_NAMES, marketArt, PIT_ART } from './service-art.js';
import { createWorkshop, DARK, HALF_X, HALF_Z, STEEL } from './service-kit.js';
import { createArmPose } from './street/pose.js';

const { PI } = Math, smooth = THREE.MathUtils.smoothstep;
const calm = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const BRASS = 0xc99a4b, CHROME = 0xc4ccd4, WOOD = 0x7a4f31;

/** A line of small lamps under the ceiling: the housing, the lit tube and its light on the walls. */
function tubes(shop, list, y, color, hang = .25) {
  for (const [x, z, long, turn = 0] of list) {
    shop.kit.box('gloss', x, y, z, .2, .08, long, DARK, { ry: turn });
    shop.kit.box('glow', x, y - .05, z, .12, .03, long - .1, color, { ry: turn });
    for (const s of [-.35, .35]) shop.kit.tube('metal', x + s * long * Math.sin(turn), y + hang / 2, z + s * long * Math.cos(turn), .008, hang, STEEL, 6);
    for (const s of [-.3, 0, .3]) shop.halo(x + s * long * Math.sin(turn), y - .08, z + s * long * Math.cos(turn), color, .5);
  }
}
function pipe(shop, y, z, color, radius = .09) {
  shop.kit.tube('metal', 0, y, z, radius, HALF_X * 2, color, 10, { rz: PI / 2 });
  for (let x = -5; x <= 5; x += 2) shop.kit.tube('metal', x, y, z, radius + .02, .06, STEEL, 10, { rz: PI / 2 });
}

// ---- the gym ----
function barbell(kit, x, y, z, plates, alongZ = false, half = 1.05) {
  const turn = alongZ ? { rx: PI / 2 } : { rz: PI / 2 };
  kit.tube('metal', x, y, z, .016, half * 2, CHROME, 8, turn);
  for (const side of [-1, 1]) plates.forEach(([radius, color], i) => {
    const off = side * (half - .12 - i * .065), at = [x + (alongZ ? 0 : off), y, z + (alongZ ? off : 0)];
    kit.tube('gloss', ...at, radius, .055, color, 20, turn);
    kit.tube('metal', ...at, radius * .28, .06, CHROME, 12, turn);
  });
}
function dumbbell(kit, x, y, z, size, color) { // lies along x
  kit.tube('metal', x, y, z, .015, .3, CHROME, 8, { rz: PI / 2 });
  for (const s of [-1, 1]) { kit.tube('gloss', x + s * .13, y, z, size, .1, 0x2b3038, 6, { rz: PI / 2 }); kit.tube('gloss', x + s * .185, y, z, size * .8, .012, color, 6, { rz: PI / 2 }); }
}
function bench(kit, x, z, along = 'z', back = 0) {
  const lie = along === 'z', w = lie ? .3 : 1.25, d = lie ? 1.25 : .3;
  kit.box('soft', x, .46, z, w, .1, d, 0x22303c); kit.box('soft', x, .515, z, w - .04, .02, d - .04, 0x2d4152);
  for (const s of [-.45, .45]) { kit.box('metal', x + (lie ? 0 : s), .22, z + (lie ? s : 0), lie ? .4 : .06, .05, lie ? .06 : .4, STEEL); kit.box('metal', x + (lie ? 0 : s), .33, z + (lie ? s : 0), .07, .22, .07, STEEL); kit.box('metal', x + (lie ? 0 : s), .025, z + (lie ? s : 0), lie ? .5 : .07, .05, lie ? .07 : .5, STEEL); }
  if (back) kit.box('soft', x, .8, z + back * .5, .3, .7, .09, 0x22303c, { rx: -back * .25 });
}
function treadmill(shop, x, z) { // the runner looks at the right wall
  const { kit } = shop;
  kit.box('gloss', x, .13, z, 1.75, .16, .78, 0x2a3038); kit.box('soft', x - .06, .215, z, 1.5, .02, .54, 0x11151a);
  for (const s of [-1, 1]) {
    kit.box('metal', x - .05, .23, z + s * .33, 1.62, .03, .1, 0x7d8894);
    kit.box('metal', x + .74, .78, z + s * .35, .07, 1.2, .06, STEEL, { rz: -.12 });
    kit.tube('metal', x + .47, 1.06, z + s * .35, .022, .56, CHROME, 8, { rz: PI / 2 });
  }
  kit.box('gloss', x + .8, 1.4, z, .1, .44, .74, 0x20262e, { rz: -.25 });
  kit.panel('sign', .56, .34, shop.region('screen'), { x: x + .735, y: 1.42, z, ry: -PI / 2, rx: 0 });
  kit.box('glow', x - .87, .13, z, .012, .03, .5, 0x35c5e8);
  shop.solid(x, z, 1.8, .82);
}

function gym(quality) {
  const shop = createWorkshop('Neon Gym', {
    ...GYM_ART, height: 3.9, ceiling: 0x2b323b, ambient: 0x23272e, background: 0x0a1016,
    lamps: [[-3.2, 3.3, -1.4, 0xe9f6ff, 1.75], [-3.2, 3.3, 2.0, 0xe9f6ff, 1.6], [0, 3.3, .6, 0xe9f6ff, 1.5], [3.2, 3.3, -1.4, 0xe9f6ff, 1.75], [3.2, 3.3, 2.0, 0xffe2d2, 1.6],
      [0, 2.75, -4.2, 0x7ce0ff, 1.5], [5.2, 2.7, 1.8, 0xff7a90, .9], [-5.2, .4, -1, 0x7ce0ff, .35]],
    sky: [0xdcefff, 0x46505c, 1.0], key: [-2.6, 3.0, 0, 0xeaf6ff, 20], fill: [2.6, 3.0, 1.0, 0xffeadb, 18],
  }, quality);
  const { kit, solid, picture } = shop;
  shop.walls({ hole: { side: 'left', from: -1.9, to: 3.5, low: .45, high: 2.6 }, dado: { y: 1.12, color: 0x2f93ad } }).exit(0x5f6b78, 0x18222c);

  // steel beams and the lights between them
  for (const x of [-4.4, -1.5, 1.5, 4.4]) { kit.box('gloss', x, 3.72, 0, .12, .05, HALF_Z * 2, 0x48525e); kit.box('gloss', x, 3.86, 0, .12, .05, HALF_Z * 2, 0x48525e); kit.box('gloss', x, 3.79, 0, .03, .16, HALF_Z * 2, 0x3b444f); }
  tubes(shop, [[-3.0, -1.7, 2.4], [-3.0, 1.9, 2.4], [0, -1.7, 2.4], [0, 1.9, 2.4], [3.0, -1.7, 2.4], [3.0, 1.9, 2.4]], 3.45, 0xf1faff, .35);
  pipe(shop, 3.5, 3.9, 0x6d7a87, .16);

  // the mirror wall: an opening, and the room again behind it
  for (const z of [-3.55, -1.72, .08, 1.95]) kit.box('metal', -HALF_X + .02, 1.525, z, .05, 2.2, .06, CHROME);
  for (const y of [.43, 2.62]) kit.box('metal', -HALF_X + .02, y, -.8, .05, .05, 5.5, CHROME);
  kit.box('glow', -HALF_X + .04, 2.68, -.8, .03, .03, 5.4, 0x7ce0ff);

  // dumbbells on two sloping shelves before the mirror
  const tones = [0x35c5e8, 0xffd166, 0xff7a90, 0x8ee07a];
  for (const [y, x] of [[.42, -4.98], [.8, -5.16]]) {
    kit.box('gloss', x, y, -2.1, .46, .05, 2.5, 0x39434f, { rz: -.22 });
    for (let i = 0; i < 7; i++) dumbbell(kit, x, y + .1, -3.15 + i * .35, .062 + i * .006, tones[i % 4]);
  }
  for (const z of [-3.3, -.9]) { kit.box('metal', -5.12, .45, z, .07, .9, .07, STEEL); kit.box('metal', -5.05, .03, z, .62, .06, .09, STEEL); }
  solid(-5.08, -2.1, .66, 2.55);
  // flat bench under a loaded bar
  bench(kit, -3.55, 1.45);
  for (const s of [-.62, .62]) { kit.box('metal', -3.55 + s, .58, .62, .07, 1.16, .07, 0x2f93ad); kit.box('metal', -3.55 + s, .03, .75, .09, .06, .62, STEEL); kit.box('metal', -3.55 + s, 1.16, .55, .07, .12, .05, CHROME); }
  kit.box('metal', -3.55, .1, .5, 1.24, .06, .06, STEEL);
  barbell(kit, -3.55, 1.13, .64, [[.215, 0xd94f4f], [.17, 0xf0c04a], [.12, 0xe8edf2]]);
  solid(-3.55, 1.25, 1.45, 1.75); solid(-3.55, .64, 2.2, .45, { shade: .4 });
  // the rack at the back left: a frame, a bar on its hooks, spare plates on pegs
  for (const x of [-3.75, -2.35]) for (const z of [-3.95, -2.95]) kit.box('metal', x, 1.2, z, .08, 2.4, .08, 0x2f93ad);
  for (const z of [-3.95, -2.95]) kit.box('metal', -3.05, 2.38, z, 1.48, .08, .08, 0x2f93ad);
  for (const x of [-3.75, -2.35]) { kit.box('metal', x, 2.38, -3.45, .08, .08, 1.0, 0x2f93ad); kit.box('metal', x, .04, -3.45, .1, .08, 1.2, STEEL); kit.box('metal', x, 1.4, -2.87, .06, .14, .1, CHROME); }
  barbell(kit, -3.05, 1.47, -2.85, [[.215, 0x35c5e8], [.215, 0x35c5e8], [.15, 0xe8edf2]]);
  for (const [y, r, c] of [[.55, .2, 0xd94f4f], [1.0, .16, 0xf0c04a]]) for (const x of [-3.88, -2.22]) kit.tube('gloss', x, y, -3.95, r, .07, c, 20, { rz: PI / 2 });
  solid(-3.05, -3.4, 2.2, 1.35);

  // the front desk
  kit.box('gloss', 0, .5, -3.35, 2.5, 1, .56, 0x263340);
  for (let i = -5; i <= 5; i++) kit.box('soft', i * .225, .52, -3.055, .17, .86, .03, i % 2 ? 0x8a5a36 : 0x9a6840);
  kit.box('gloss', 0, 1.03, -3.35, 2.66, .06, .72, 0xe9eef2); kit.box('glow', 0, .97, -3.03, 2.5, .025, .02, 0x7ce0ff);
  kit.box('gloss', .8, 1.2, -3.38, .42, .28, .04, 0x151b22, { rx: -.2 }); kit.box('gloss', .8, 1.07, -3.42, .2, .03, .16, 0x151b22);
  for (let i = 0; i < 3; i++) kit.box('soft', -.95, 1.09 + i * .06, -3.35, .42, .055, .32, i % 2 ? 0xe9f4f8 : 0x4fb7d2);
  picture('towel', -.95, 1.15, -3.186, .22, .1);
  for (let i = 0; i < 3; i++) { kit.tube('gloss', .28 + i * .12, 1.16, -3.42, .04, .2, tones[i], 12); kit.tube('gloss', .28 + i * .12, 1.28, -3.42, .032, .05, 0x20262e, 12); }
  solid(0, -3.35, 2.7, .74);
  // the wall behind it: the name in light, a shelf of cups
  kit.box('metal', 0, 2.72, -HALF_Z + .05, 4.3, .94, .06, 0x5f6b78); picture('name', 0, 2.72, -HALF_Z + .09, 4.2, .84);
  for (let i = -3; i <= 3; i++) shop.halo(i * .5, 2.78, -HALF_Z + .3, 0x7ce0ff, .8);
  kit.box('soft', 0, 1.62, -HALF_Z + .16, 2.7, .05, .3, WOOD);
  for (let i = 0; i < 6; i++) kit.turn('metal', -1.1 + i * .44, 1.645, -HALF_Z + .17, [[0, 0], [.055, 0], [.05, .05], [.015, .08], [.015, .13], [.07, .2 + i % 3 * .04], [.075, .27 + i % 3 * .04], [0, .24]], i % 2 ? 0xe0b04f : 0xc9d2da, 14);
  for (let i = 0; i < 9; i++) kit.box('soft', -1.16 + i * .29, 1.36, -HALF_Z + .15, .22, .24, .22, i % 2 ? 0x2f93ad : 0xe9f4f8);
  kit.box('soft', 0, 1.22, -HALF_Z + .16, 2.7, .04, .3, WOOD);

  // running machines on the right, the bag corner in front of them
  treadmill(shop, 4.62, -3.75); treadmill(shop, 4.62, -2.65); treadmill(shop, 4.62, -1.55);
  for (const x of [2.95, 4.55]) kit.box('metal', x, 3.32, 1.6, .1, .1, 2.9, 0x2f3843);
  for (const z of [.2, 3.0]) { kit.box('metal', 3.75, 3.32, z, 1.7, .1, .1, 0x2f3843); for (const x of [2.95, 4.55]) kit.tube('metal', x, 3.62, z, .02, .56, STEEL, 8); }
  const bags = [[2.95, .95, 0xb8323f, .19], [4.55, 2.25, 0x2a333d, .21]].map(([x, z, color, r]) => {
    const bag = shop.mover(own => {
      own.turn('soft', 0, 0, 0, [[0, -2.18], [r * .8, -2.17], [r, -2.08], [r, -.98], [r * .8, -.9], [0, -.88]], color, 20);
      for (const y of [-1.1, -1.95]) own.tube('soft', 0, y, 0, r + .006, .09, 0xe9eef2, 20);
      for (let i = 0; i < 4; i++) { const a = i * PI / 2 + .4; own.tube('soft', Math.cos(a) * r * .42, -.66, Math.sin(a) * r * .42, .008, .5, STEEL, 5, { rz: Math.cos(a) * .32, rx: -Math.sin(a) * .32 }); }
      own.tube('soft', 0, -.2, 0, .014, .44, STEEL, 6);
    }, x, 3.3, z);
    solid(x, z, r * 2, r * 2, { height: 2.2, shade: .5 });
    return { bag, twin: null, power: 0, phase: 0 };
  });
  // the shelf of medicine balls, the clock and the posters
  for (const y of [.35, .85]) { kit.box('metal', 5.45, y, 3.6, .4, .04, 1.3, STEEL); for (let i = 0; i < 4; i++) kit.add('soft', new THREE.SphereGeometry(.14, 14, 10), { x: 5.44, y: y + .16, z: 3.15 + i * .3 }, tones[(i + (y > .5 ? 1 : 0)) % 4]); }
  for (const z of [2.97, 4.23]) kit.box('metal', 5.45, .55, z, .4, 1.1, .04, 0x39434f);
  solid(5.45, 3.6, .44, 1.34);
  const RIGHT = HALF_X - .03, turnR = -PI / 2;
  for (const [name, z] of [['lift', -2.65], ['box', 1.6], ['rules', 3.6]]) { kit.box('metal', RIGHT, 2.15, z, .04, 1.36, .93, 0x20262e); picture(name, RIGHT - .025, 2.15, z, .86, 1.3, turnR); }
  kit.box('gloss', RIGHT - .02, 2.75, 0, .08, .4, .8, 0x0b0b0d); picture('timer', RIGHT - .065, 2.75, 0, .74, .32, turnR);
  // lockers and a seat beside the door, water on the other side
  for (let i = 0; i < 6; i++) {
    const x = -5.35 + i * .48;
    kit.box('gloss', x, 1.0, HALF_Z - .22, .46, 2.0, .42, i % 2 ? 0x2f93ad : 0x3aa6c2);
    for (let k = 0; k < 3; k++) kit.box('gloss', x, 1.72 - k * .05, HALF_Z - .435, .22, .015, .01, 0x174a59);
    kit.box('metal', x + .15, 1.05, HALF_Z - .44, .025, .14, .02, CHROME);
  }
  solid(-4.15, HALF_Z - .22, 2.95, .46, { height: 2 });
  bench(kit, -4.3, 3.55, 'x'); solid(-4.3, 3.55, 1.3, .42);
  kit.box('gloss', 2.3, .5, HALF_Z - .24, .4, 1.0, .4, 0xe9eef2); kit.tube('gloss', 2.3, 1.22, HALF_Z - .24, .15, .42, 0x66bfe0, 16); kit.box('gloss', 2.3, .78, HALF_Z - .45, .2, .12, .03, 0x20262e);
  solid(2.3, HALF_Z - .24, .42, .42);

  const { room, meshes } = shop.finish({
    /** An hour of training: the bags swing. */
    react() { if (!calm()) for (const [i, b] of bags.entries()) { b.power = .34 - i * .1; b.phase = i * 1.3; } },
    stage: { update(dt) {
      for (const b of bags) {
        if (b.power > .002) { b.phase += dt * 3.4; b.power *= Math.exp(-dt * .35); }
        const swing = Math.sin(b.phase) * b.power;
        b.bag.rotation.set(swing * .4, 0, swing); b.twin.rotation.copy(b.bag.rotation);
      }
    } },
  });
  // What stands behind the glass is the same room the other way round.
  const behind = new THREE.Group();
  behind.name = 'Mirror'; behind.scale.x = -1; behind.position.x = -2 * HALF_X;
  for (const mesh of Object.values(meshes)) behind.add(new THREE.Mesh(mesh.geometry, mesh.material));
  for (const b of bags) { b.twin = b.bag.clone(); behind.add(b.twin); }
  room.add(behind);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.15), new THREE.MeshBasicMaterial({ color: 0x0d2a36, transparent: true, opacity: .2, depthWrite: false }));
  glass.rotation.y = PI / 2; glass.position.set(-HALF_X + .005, 1.525, -.8);
  room.add(glass);
  return room;
}

// ---- The Pit ----
function pit(quality) {
  const shop = createWorkshop('The Pit', {
    ...PIT_ART, height: 3.8, ceiling: 0x3a302c, ambient: 0x1d1716, background: 0x0a0606,
    lamps: [[RING.x, 2.9, RING.z - .8, 0xffe6c4, 3.1], [RING.x, 2.9, RING.z + .9, 0xffe6c4, 2.9], [0, 2.8, -4.1, 0xff6a5a, 1.5], [0, 2.9, -2.4, 0xffc28a, .9], [4.6, 2.7, -.6, 0xffb070, 1.5], [4.6, 2.7, 2.6, 0xffb070, 1.3], [1.0, 3.0, 3.4, 0xffb070, 1.0], [-5.2, 2.4, 4.0, 0xff6a5a, .5]],
    sky: [0xffdcc0, 0x4a3230, .8], key: [RING.x + .6, 3.2, RING.z + 1.5, 0xffe9cc, 13], fill: [3.0, 2.9, .2, 0xffb27a, 17],
  }, quality);
  const { kit, solid, picture } = shop, { x: cx, z: cz, half, deck } = RING;
  shop.walls({ skirt: 0x1d1816 }).exit(0x6b5a4c, 0x2a1c18);

  // pipes and beams of a cellar
  for (const x of [-3.9, 0, 3.9]) kit.box('gloss', x, 3.68, 0, .3, .26, HALF_Z * 2, 0x41352f);
  pipe(shop, 3.42, -4.3, 0x7d4a38, .1); pipe(shop, 3.42, -4.05, 0x59646e, .06); pipe(shop, 3.4, 4.35, 0x7d4a38, .12);
  for (const x of [-5.55, 5.55]) kit.tube('metal', x, 1.7, -4.55, .1, 3.4, 0x7d4a38, 10);

  // the ring: a deck with skirts, a canvas, pads and four ropes a side
  kit.box('gloss', cx, deck / 2, cz, half * 2 - .1, deck - .06, half * 2 - .1, 0x1c0e0f);
  kit.box('gloss', cx, deck - .03, cz, half * 2 + .06, .06, half * 2 + .06, 0x5b1d20);
  kit.panel('sign', half * 2 - .06, half * 2 - .06, shop.region('mat'), { x: cx, y: deck + .004, z: cz, rx: -PI / 2 }, 0xb9aa96);
  for (const [dx, dz, turn] of [[0, 1, 0], [1, 0, PI / 2], [0, -1, PI], [-1, 0, -PI / 2]]) picture('skirt', cx + dx * (half - .03), deck / 2 - .02, cz + dz * (half - .03), half * 2 - .12, deck - .14, turn, 0xd8c8c8);
  const corner = half - .22, tones = [0xb33a3a, 0xe4dccb, 0xe4dccb, 0x3a62a8];
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], i) => {
    const x = cx + sx * corner, z = cz + sz * corner;
    kit.tube('metal', x, deck + .7, z, .05, 1.4, STEEL, 12); kit.tube('metal', x, deck + 1.41, z, .07, .05, BRASS, 12);
    kit.box('soft', x - sx * .1, deck + .85, z - sz * .1, .24, .95, .12, tones[i], { ry: sx * sz * PI / 4 });
    for (let k = 0; k < 4; k++) kit.box('metal', x - sx * .06, deck + .42 + k * .28, z - sz * .06, .1, .05, .1, CHROME, { ry: PI / 4 });
  });
  for (let k = 0; k < 4; k++) for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
    const y = deck + .42 + k * .28, a = corner - .08, mid = new THREE.Vector3(cx + (ax + bx) / 2 * a, y - .05, cz + (az + bz) / 2 * a);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(cx + ax * a, y, cz + az * a), mid, new THREE.Vector3(cx + bx * a, y, cz + bz * a));
    kit.add('soft', new THREE.TubeGeometry(curve, 8, .021, 7), {}, [0xb33a3a, 0xe4dccb, 0x3a62a8, 0xb33a3a][k]);
  }
  solid(cx, cz, half * 2 + .06, half * 2 + .06, { shade: .85 });
  // steps up to it
  for (let i = 0; i < 3; i++) { const high = deck * (3 - i) / 4; kit.box('soft', cx + half + .13 + i * .2, high / 2, cz + .9, .2, high, .8, 0x5f4029); kit.box('soft', cx + half + .13 + i * .2, high, cz + .9, .22, .035, .84, 0x8d6242); }
  solid(cx + half + .33, cz + .9, .62, .82);
  // lamps over the canvas, with their light in the dust
  for (const dz of [-1.0, 1.0]) {
    kit.tube('metal', cx, 3.5, cz + dz, .015, .5, STEEL, 6);
    kit.turn('gloss', cx, 3.02, cz + dz, [[.42, 0], [.2, .17], [.07, .22], [.05, .3], [0, .3]], 0x2f4a3f, 24);
    kit.turn('glow', cx, 3.02, cz + dz, [[0, .03], [.3, .03], [.36, .01]], 0xfff0d2, 20);
    kit.add('beam', new THREE.CylinderGeometry(.38, 1.45, 2.3, 28, 1, true), { x: cx, y: 1.86, z: cz + dz }, 0xffe2b4);
    for (const dx of [-.2, .2]) shop.halo(cx + dx, 3.0, cz + dz, 0xffe2b4, 1.4);
  }

  // the desk of the host
  kit.box('metal', 0, .5, -3.35, 2.5, 1, .56, 0x4a4038);
  for (const x of [-.82, 0, .82]) { kit.box('metal', x, .5, -3.062, .74, .84, .02, 0x5d5047); kit.box('metal', x, .5, -3.05, .6, .7, .01, 0x3b322c); }
  kit.box('soft', 0, 1.03, -3.35, 2.66, .06, .72, 0x6d452b); kit.box('glow', 0, .98, -3.02, 2.5, .02, .02, 0xff5a5a);
  kit.box('metal', -.75, 1.15, -3.4, .42, .18, .3, 0x7a2f2f); kit.box('metal', -.75, 1.25, -3.4, .12, .03, .05, BRASS);
  kit.turn('metal', .8, 1.06, -3.35, [[0, 0], [.13, 0], [.12, .03], [.04, .05], [.13, .1], [.05, .2], [0, .21]], BRASS, 20);
  kit.box('soft', .25, 1.075, -3.28, .3, .02, .22, 0xeae1cd); kit.tube('gloss', .37, 1.1, -3.24, .008, .16, 0x20262e, 6, { rz: 1.2 });
  solid(0, -3.35, 2.7, .74);
  kit.box('gloss', 0, 2.68, -HALF_Z + .05, 4.3, 1.0, .08, 0x1b0b0c); picture('name', 0, 2.68, -HALF_Z + .1, 4.2, .88);
  for (let i = -3; i <= 3; i++) shop.halo(i * .45, 2.76, -HALF_Z + .3, 0xff5a5a, .9);
  // gloves on hooks, the board of winners, the bill of tonight
  kit.box('soft', 0, 1.72, -HALF_Z + .05, 2.6, .12, .05, WOOD);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const x = -1.05 + i * .52 + s * .085, color = i % 2 ? 0x2f5aa0 : 0xb33a3a;
    kit.add('soft', new THREE.SphereGeometry(.088, 12, 10), { x, y: 1.4, z: -HALF_Z + .15, sy: 1.25 }, color);
    kit.tube('soft', x, 1.54, -HALF_Z + .14, .055, .12, 0xe4dccb, 10);
  }
  kit.box('soft', 3.2, 2.0, -HALF_Z + .04, 1.5, 1.14, .05, WOOD); picture('board', 3.2, 2.0, -HALF_Z + .07, 1.42, 1.06);
  picture('card', -3.0, 1.95, -HALF_Z + .02, .84, 1.36, 0, 0xd8ccb8);
  for (const [z, name] of [[-2.6, 'card'], [2.9, 'card']]) picture(name, HALF_X - .02, 1.95, z, .8, 1.3, -PI / 2, 0xcfc2ae);
  picture('spray', HALF_X - .015, 2.15, .6, 2.3, .92, -PI / 2, 0xa89a90);
  picture('spray', -3.9, 2.2, HALF_Z - .015, 2.2, .88, PI, 0x8a7d74);

  // where the crowd stands: planks on crates along the wall
  kit.box('soft', 5.0, .33, .75, 1.35, .08, 4.3, 0x80573a); for (let i = 0; i < 4; i++) kit.box('soft', 4.44 + i * .37, .375, .75, .33, .012, 4.28, i % 2 ? 0x8d6242 : 0x744e33);
  for (const z of [-1.1, .75, 2.6]) kit.box('soft', 5.0, .15, z, 1.2, .29, .5, 0x5f4029);
  solid(5.0, .75, 1.4, 4.4);
  const crate = (x, y, z, turn = 0, size = .62) => {
    kit.box('soft', x, y + size / 2, z, size, size, size, 0x80573a, { ry: turn });
    for (let i = 0; i < 4; i++) { const a = turn + i * PI / 2; picture('crate', x + Math.sin(a) * (size / 2 + .004), y + size / 2, z + Math.cos(a) * (size / 2 + .004), size, size, a, 0xd0c4b4); }
  };
  crate(4.95, 0, -3.85, .1); crate(4.25, 0, -4.05, -.15); crate(4.65, .62, -3.95, .3, .55); solid(4.6, -3.95, 1.5, .95);
  for (const [x, z, color] of [[-4.95, -3.9, 0x39566b], [-4.2, -4.1, 0x7a2f2f]]) {
    kit.tube('metal', x, .44, z, .29, .88, color, 20); for (const y of [.03, .3, .6, .87]) kit.tube('metal', x, y, z, .3, .03, STEEL, 20);
    solid(x, z, .6, .6);
  }
  crate(4.6, 0, 4.15, .2, .6); solid(4.6, 4.15, .8, .8);
  // caged lamps on the walls
  for (const [x, z] of [[HALF_X - .1, -1.4], [HALF_X - .1, 2.05], [-1.95, HALF_Z - .1], [1.95, HALF_Z - .1], [-HALF_X + .1, -3.0], [-HALF_X + .1, 3.6]]) {
    kit.tube('glow', x, 2.75, z, .06, .16, 0xffc98a, 10); for (const y of [2.67, 2.75, 2.83]) kit.add('metal', new THREE.TorusGeometry(.078, .007, 5, 12), { x, y, z, rx: PI / 2 }, STEEL); kit.tube('metal', x, 2.87, z, .08, .06, STEEL, 10);
    shop.halo(x, 2.75, z, 0xffb070, 1.2);
  }

  // four gloves in one call: two of the other corner, two of yours
  const shape = new THREE.SphereGeometry(.115, 16, 12);
  shape.scale(.92, .95, 1.2);
  const gloves = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({ roughness: .4 }), 4);
  gloves.name = 'Gloves'; gloves.frustumCulled = false;
  [0x2f5aa0, 0x2f5aa0, 0xc23a3a, 0xc23a3a].forEach((c, i) => gloves.setColorAt(i, new THREE.Color(c)));
  const at = new THREE.Matrix4(), spot = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), none = new THREE.Matrix4().makeScale(0, 0, 0);
  let knox = null, crowd = [], fighting = false, punch = 0, hand = 0, act = null, since = 0, cheer = 0;
  shop.room.add(gloves);
  return shop.finish({
    cast(people) { knox = people.find(p => p.role === 'boxer') ?? null; crowd = people.filter(p => p !== knox); },
    /** kind: start | hit | miss | won | lost | out. */
    react(kind) {
      if (kind === 'out') { fighting = false; return; }
      fighting = true;
      since = 0; act = kind;
      if (kind !== 'start') { punch = 1; hand ^= 1; }
      if (kind === 'hit') cheer = .9;
      if (kind === 'won') cheer = 3;
    },
    stage: { update(dt, camera) {
      shop.materials.beam.opacity = fighting ? .02 : .06; // you stand in the light yourself
      since += dt; punch = Math.max(0, punch - dt * 3.2); cheer = Math.max(0, cheer - dt);
      crowd.forEach((p, i) => { p.handsUp = cheer > i * .12; });
      if (knox) {
        const { model } = knox, soft = calm() ? .35 : 1, beat = Math.min(1, since / .75), swing = Math.sin(beat * PI) * soft;
        knox.guard ??= createArmPose(model, 'guard');
        const rocked = act === 'hit' || act === 'won', down = act === 'won' ? smooth(since, .3, 1.1) : 0;
        model.position.set(RING.boxer.x + (act === 'miss' || act === 'lost' ? swing * .34 : 0), deck, RING.boxer.z - (rocked ? swing * .26 : 0) - down * .25);
        model.rotation.set(rocked ? -swing * .24 : 0, act === 'miss' || act === 'lost' ? -swing * .5 : 0, act === 'miss' ? -swing * .16 : 0);
        knox.guard.apply(1 - down * .85); // tired arms, still on both feet
        knox.after = () => knox.guard.restore();
        for (const [i, bone] of ['PalmL', 'PalmR'].entries()) {
          const palm = (knox[bone] ??= model.getObjectByName(bone));
          if (!palm) { gloves.setMatrixAt(i, none); continue; }
          palm.getWorldPosition(spot); palm.getWorldQuaternion(turn);
          gloves.setMatrixAt(i, at.compose(spot, turn, size.set(1, 1, 1)));
        }
      }
      for (const i of [0, 1]) {
        if (!fighting || !camera) { gloves.setMatrixAt(2 + i, none); continue; }
        const out = i === hand && punch ? Math.sin(Math.min(1, (1 - punch) * 1.35) * PI) : 0, side = i ? 1 : -1;
        const edge = Math.min(.3, Math.tan(camera.fov * PI / 360) * camera.aspect * .5); // a phone held upright sees less
        spot.set(side * (edge - out * edge * .66), -.3 + out * .17 + Math.sin(since * 3 + i * 2) * .008, -.62 - out * .5);
        camera.updateMatrixWorld();
        spot.applyMatrix4(camera.matrixWorld);
        gloves.setMatrixAt(2 + i, at.compose(spot, camera.quaternion, size.setScalar(.8)));
      }
      gloves.instanceMatrix.needsUpdate = true;
    } },
  }).room;
}

// ---- Meridian Bank ----
function bank(quality) {
  const shop = createWorkshop('Meridian Bank', {
    ...BANK_ART, height: 4.1, ceiling: 0xd9d3c2, ambient: 0x25302d, background: 0x060d0b,
    lamps: [[0, 3.5, 2.0, 0xffedcc, 2.3], [-3.6, 3.2, 1.2, 0xffe6c0, 1.5], [3.6, 3.2, 1.2, 0xffe6c0, 1.5], [0, 2.9, -3.2, 0xffd890, 1.9], [3.1, 2.7, -2.6, 0xfff0d8, 1.5], [-3.1, 2.2, -.6, 0x76ffcd, .5], [3.1, 2.2, -.6, 0x76ffcd, .5]],
    sky: [0xfff4e0, 0x3c524a, 1.05], key: [-2.4, 3.1, 1.6, 0xffeccb, 18], fill: [2.6, 3.1, 1.0, 0xffeccb, 18],
  }, quality);
  const { kit, solid, picture } = shop, STONE = 0x8d9b94, GREEN = 0x1f3f39, Z = -1.36;
  shop.walls({ dado: { y: .95, color: BRASS }, skirt: GREEN }).exit(BRASS, 0x17302b);

  // coffered ceiling, a ring of light over the compass
  for (const x of [-3.84, -1.28, 1.28, 3.84]) kit.box('soft', x, 4.02, 1.7, .16, .16, 6.1, 0xb8b09c);
  for (const z of [-.2, 1.6, 3.4]) kit.box('soft', 0, 4.02, z, HALF_X * 2, .159, .16, 0xb8b09c);
  for (const [r, y] of [[.95, 3.3], [.6, 3.52]]) { kit.add('metal', new THREE.TorusGeometry(r, .035, 8, 40), { x: 0, y, z: 2.05, rx: PI / 2 }, BRASS); kit.add('glow', new THREE.TorusGeometry(r, .022, 6, 40), { x: 0, y: y - .035, z: 2.05, rx: PI / 2 }, 0xfff0cf); }
  for (let i = 0; i < 8; i++) { const a = i * PI / 4; kit.tube('metal', Math.cos(a) * .95, 3.68, 2.05 + Math.sin(a) * .95, .006, .76, BRASS, 5); shop.halo(Math.cos(a) * .95, 3.26, 2.05 + Math.sin(a) * .95, 0xffe2b0, .8); }

  // fluted columns along the sides
  for (const side of [-1, 1]) for (const z of [-.45, 2.1, 4.35]) {
    const x = side * 5.46;
    kit.tube('soft', x, 2.05, z, .19, 3.6, 0xd6d3c4, 18); for (let i = 0; i < 9; i++) { const a = i * PI * 2 / 9; kit.box('soft', x + Math.cos(a) * .185, 2.05, z + Math.sin(a) * .185, .03, 3.3, .03, 0xb9b5a4, { ry: -a }); }
    for (const [y, r] of [[.1, .27], [.24, .235], [3.78, .235], [3.9, .27]]) kit.tube('metal', x, y, z, r, y < .2 || y > 3.85 ? .2 : .08, BRASS, 18);
    solid(x, z, .46, .46, { height: 3 });
  }
  // the front with the counters: the way to the vault in the middle, the teller on the right
  const panel = (x0, x1, y0, y1) => kit.box('gloss', (x0 + x1) / 2, (y0 + y1) / 2, Z, x1 - x0, y1 - y0, .44, STONE);
  panel(-HALF_X, -1.42, 0, 4.1); panel(1.42, 1.9, 0, 4.1); panel(4.5, HALF_X, 0, 4.1); panel(1.9, 4.5, 2.62, 4.1); panel(1.9, 4.5, 0, 1.0); panel(-1.42, 1.42, 2.8, 4.1);
  kit.box('gloss', 0, 3.36, Z + .25, 4.7, .82, .08, GREEN); picture('name', 0, 3.36, Z + .3, 4.55, .72);
  kit.box('metal', 0, 2.79, Z + .24, 11.4, .07, .06, BRASS); kit.box('metal', 0, 3.95, Z + .24, 11.4, .07, .06, BRASS);
  for (const x of [-1.5, 1.5]) { kit.box('metal', x, 1.4, Z + .24, .16, 2.8, .1, BRASS); kit.box('glow', x + Math.sign(x) * .11, 1.4, Z + .24, .025, 2.7, .05, 0x76ffcd); }
  for (const side of [-1, 1]) {
    const x = side * 3.2, z = -.72;
    kit.box('gloss', x, .5, z, 2.6, 1.0, .84, GREEN);
    for (let i = -2; i <= 2; i++) { kit.box('metal', x + i * .5, .5, z + .425, .42, .74, .02, BRASS); kit.box('gloss', x + i * .5, .5, z + .432, .38, .7, .02, 0x2b554c); }
    kit.box('gloss', x, 1.04, z, 2.74, .08, .98, 0xe6e2d5); kit.box('metal', x, .985, z + .47, 2.7, .03, .03, BRASS); kit.box('glow', x, .06, z + .43, 2.5, .025, .02, 0x76ffcd);
    solid(x, z, 2.76, .98);
  }
  solid(-3.55, -2.9, 3.8, 3.5, { height: 3, shade: 0 }); solid(3.55, -2.9, 3.8, 3.5, { height: 3, shade: 0 });
  // teller window: brass bars, glass, and the room behind it
  for (let i = 0; i <= 13; i++) kit.tube('metal', 1.95 + i * .1945, 1.94, Z + .12, .011, 1.36, BRASS, 6);
  for (const y of [1.3, 2.6]) kit.box('metal', 3.2, y, Z + .12, 2.6, .035, .05, BRASS);
  kit.add('glass', new THREE.PlaneGeometry(2.6, 1.6), { x: 3.2, y: 1.82, z: Z + .06 }, 0xbfeee0);
  kit.box('gloss', 3.2, 2.42, Z + .225, 1.0, .32, .02, GREEN); picture('teller', 3.2, 2.42, Z + .24, .9, .23);
  kit.box('gloss', 4.1, 1.24, -.7, .4, .3, .06, 0x18211f, { rx: -.15 }); kit.box('metal', 4.1, 1.1, -.72, .16, .05, .2, STEEL);
  kit.box('soft', 2.4, 1.1, -.66, .3, .04, .22, 0xe8f2e8); kit.tube('gloss', 2.72, 1.13, -.5, .012, .2, BRASS, 6, { rz: 1.0 });
  picture('rates', 5.2, 2.0, Z + .235, .62, .82);
  for (let i = 0; i < 4; i++) kit.box('gloss', 2.35 + i * .56, 1.0, -HALF_Z + .3, .52, 2.0, .5, i % 2 ? 0x33544c : 0x2b4a43);
  for (let i = 0; i < 4; i++) for (const y of [.35, .85, 1.35, 1.78]) kit.box('metal', 2.35 + i * .56, y, -HALF_Z + .56, .16, .03, .03, BRASS);
  kit.box('soft', 5.55, 1.9, -3.1, .05, 1.0, 1.2, BRASS);
  // the terminal of the accounts on the left
  kit.box('gloss', -2.62, 1.12, -.74, .5, .06, .34, 0x18211f); kit.box('gloss', -2.62, 1.36, -.84, .72, .48, .07, 0x18211f, { rx: -.12 });
  kit.panel('sign', .64, .4, shop.region('screen'), { x: -2.62, y: 1.365, z: -.796, rx: -.12 }); kit.box('soft', -2.62, 1.095, -.46, .5, .025, .17, 0x2e3a37);
  picture('access', -2.62, 2.42, Z + .24, .9, .23); kit.box('gloss', -2.62, 2.42, Z + .225, 1.0, .32, .02, GREEN);
  picture('view', -4.35, 1.98, Z + .24, 1.1, .86); kit.box('metal', -4.35, 1.98, Z + .228, 1.2, .96, .02, BRASS);
  for (const x of [-3.75, -1.9]) { kit.tube('metal', x, 1.2, -.7, .035, .24, BRASS, 12); kit.add('glow', new THREE.SphereGeometry(.1, 14, 10), { x, y: 1.4, z: -.7 }, 0xffe9bd); shop.halo(x, 1.4, -.7, 0xffe2b0, .8); }

  // the vault: a round door in a steel frame, deposit boxes and a table behind it
  for (const side of [-1, 1]) { kit.box('metal', side * 1.44, 1.4, Z - .1, .1, 2.8, .6, 0x5d6a72); kit.panel('sign', 2.4, 2.75, shop.region('boxes'), { x: side * 1.62, y: 1.4, z: -3.5, ry: -side * PI / 2 }, 0xd0d0c8); kit.box('soft', side * 1.68, 2.05, -3.4, .08, 4.1, 2.8, 0x37413e); }
  kit.panel('sign', 3.3, 2.75, shop.region('boxes'), { x: 0, y: 1.4, z: -HALF_Z + .03 }, 0xdcdcd4);
  kit.box('soft', 0, 2.86, -3.2, 3.4, .08, 3.2, 0x59635f); kit.box('glow', 0, 2.8, -3.2, 1.9, .02, .16, 0xfff0cf); kit.box('gloss', 0, 2.42, -HALF_Z + .08, 1.7, .36, .05, 0x20180c); picture('reserve', 0, 2.42, -HALF_Z + .11, 1.6, .3);
  kit.box('gloss', 0, .47, -3.94, 2.84, .94, 1.0, GREEN); kit.box('metal', 0, .97, -3.94, 2.94, .06, 1.1, STEEL); kit.box('metal', 0, .9, -3.42, 2.84, .05, .03, BRASS);
  solid(0, -3.94, 2.84, 1.03);
  // a place to sit and wait
  for (const side of [-1, 1]) {
    const x = side * 4.55;
    kit.box('soft', x, .3, 3.1, .74, .24, 1.7, 0x2c5b50); kit.box('soft', x, .46, 3.1, .68, .12, 1.64, 0x3a7567); kit.box('soft', x + side * .32, .72, 3.1, .16, .56, 1.7, 0x2c5b50);
    for (const s of [-.75, .75]) for (const dx of [-.28, .28]) kit.tube('metal', x + dx, .09, 3.1 + s, .025, .18, BRASS, 8);
    solid(x + side * .03, 3.1, .82, 1.74);
    kit.turn('gloss', side * 1.95, 0, 4.25, [[0, 0], [.2, 0], [.26, .42], [.24, .44], [0, .4]], 0xd8d2c0, 18);
    for (let i = 0; i < 11; i++) { const a = i * PI * 2 / 11; kit.add('soft', new THREE.ConeGeometry(.055, .95, 4), { x: side * 1.95 + Math.cos(a) * .15, y: .82 + i % 3 * .06, z: 4.25 + Math.sin(a) * .15, rx: Math.sin(a) * .32, rz: -Math.cos(a) * .32 }, i % 2 ? 0x2f6f4b : 0x3f8a5c); }
    solid(side * 1.95, 4.25, .5, .5);
  }

  // what moves in a robbery
  const door = shop.mover(own => {
    const plate = (r, d, z, color, seg = 44) => own.tube('metal', 0, 0, z, r, d, color, seg, { rx: PI / 2 });
    own.box('metal', 0, 0, 0, 2.82, 2.74, .16, 0x6a767e);
    for (const [x, y] of [[-1.25, -1.2], [1.25, -1.2], [-1.25, 1.2], [1.25, 1.2]]) own.tube('metal', x, y, .1, .06, .06, CHROME, 10, { rx: PI / 2 });
    plate(1.27, .14, .12, 0xaab4ba); plate(1.16, .1, .19, 0x4c565d); plate(1.09, .06, .25, BRASS); plate(1.03, .08, .28, 0x8c979e); plate(.7, .08, .34, 0xb4bdc3); plate(.62, .08, .37, 0x4c565d);
    for (let i = 0; i < 24; i++) { const a = i * PI / 12; own.tube('metal', Math.cos(a) * 1.215, Math.sin(a) * 1.215, .2, .022, .04, CHROME, 8, { rx: PI / 2 }); }
  }, 0, 1.37, Z);
  const wheel = shop.mover(own => {
    own.add('metal', new THREE.TorusGeometry(.42, .036, 10, 40), {}, BRASS); own.tube('metal', 0, 0, 0, .12, .12, BRASS, 18, { rx: PI / 2 });
    for (let i = 0; i < 3; i++) own.tube('metal', 0, 0, 0, .022, .96, BRASS, 8, { rz: i * PI / 3 });
  });
  const bolts = shop.mover(own => { for (let i = 0; i < 6; i++) { const a = i * PI / 3 + PI / 6; own.box('metal', Math.cos(a) * .86, Math.sin(a) * .86, 0, .36, .13, .1, CHROME, { rz: a }); } });
  wheel.position.z = .48; bolts.position.z = .36; door.add(wheel, bolts);
  const lamp = shop.mover(own => own.box('glow', 0, 0, 0, .3, .035, .03, 0xffffff), -2.62, 1.13, -.545), led = lamp.children[0];
  led.material = new THREE.MeshBasicMaterial({ color: 0xff4a3a, toneMapped: false });
  const bundle = (color, metal) => new THREE.InstancedMesh(new THREE.BoxGeometry(.17, .06, .3), new THREE.MeshStandardMaterial({ color, roughness: metal ? .28 : .8, metalness: metal ? .75 : 0 }), 24);
  const stacks = [['cash', -.81, bundle(0x79b98c, false)], ['gold', .81, bundle(0xffc04a, true)]].map(([id, x, mesh]) => {
    mesh.name = id; mesh.frustumCulled = false; shop.room.add(mesh);
    return { id, x, mesh, left: -1 };
  });
  const sack = shop.mover(own => {
    own.add('soft', new THREE.CapsuleGeometry(.17, .42, 5, 14), { rz: PI / 2, y: .16, sy: 1, sx: .9 }, 0x2d3a44); own.box('soft', 0, .33, 0, .46, .02, .03, 0xd7dee2);
    for (const s of [-1, 1]) own.add('soft', new THREE.TorusGeometry(.13, .014, 6, 16, PI), { y: .28, z: s * .08 }, 0x151b20);
  }, 0, 1.0, -3.78);
  const beacon = shop.mover(own => { own.add('glow', new THREE.RingGeometry(.34, .42, 36), { rx: -PI / 2 }, 0xffe156); own.add('glow', new THREE.OctahedronGeometry(.085), { y: 1.62, sy: 1.6 }, 0xffe156); });
  beacon.visible = sack.visible = false;
  const at = new THREE.Matrix4(), done = { terminal: 0, vault: 0, cash: 0, gold: 0 };
  let clock = 0;
  function pile(stack, share) {
    const left = Math.ceil(24 * (1 - share));
    if (left === stack.left) return;
    stack.left = left;
    for (let i = 0; i < 24; i++) stack.mesh.setMatrixAt(i, i < left ? at.makeTranslation(stack.x + (i % 4 - 1.5) * .185, 1.03 + Math.floor(i / 8) * .064, -3.98 + (i % 8 > 3 ? .33 : 0)) : at.makeScale(0, 0, 0));
    stack.mesh.instanceMatrix.needsUpdate = true;
  }
  function pose() {
    led.material.color.setHex(done.terminal >= 1 ? 0x4dffc0 : 0xff4a3a);
    wheel.rotation.z = -6.6 * smooth(done.vault, 0, .5);
    bolts.scale.setScalar(1 - .2 * smooth(done.vault, .3, .5)); bolts.scale.z = 1;
    door.position.z = Z - .74 * smooth(done.vault, .5, .64);
    door.position.x = -3.05 * smooth(done.vault, .62, 1);
    for (const stack of stacks) pile(stack, done[stack.id]);
  }
  pose();
  return shop.finish({
    /** The door is a wall until it has cleared the way. It never closes again on a visit. */
    blocks: (x, z) => done.vault < 1 && Math.abs(x) < 1.7 && z < Z + .75,
    /** view: { spot: { x, z } | null, terminal, vault, cash, gold } with shares from 0 to 1. */
    step(view) {
      for (const id of Object.keys(done)) done[id] = Math.max(done[id], Math.min(1, view?.[id] ?? 0));
      beacon.visible = !!view?.spot; sack.visible = !!view && done.vault >= 1;
      if (view?.spot) beacon.position.set(view.spot.x, .03, view.spot.z);
      pose();
    },
    stage: { update(dt) { clock += dt; if (beacon.visible && !calm()) beacon.rotation.y = clock * 1.4; } },
    light(scene) { const safe = new THREE.PointLight(0xffdc9a, 9, 4.5); safe.position.set(0, 2.5, -3.0); scene.add(safe); },
  }).room;
}

// ---- the markets ----
function market(file, quality) {
  const accent = SHOPS[file].color, night = file === MARKET;
  const shop = createWorkshop(buildingName(file), {
    ...marketArt({ name: buildingName(file), accent, night }), height: 3.5, ceiling: 0x8d8778, ambient: 0x2c2822, background: 0x0d0a07,
    lamps: [[-2.8, 2.9, -.4, 0xfff0d6, 1.7], [-2.8, 2.9, 2.6, 0xfff0d6, 1.4], [2.6, 2.9, -.2, 0xfff0d6, 1.6], [2.6, 2.9, 2.8, 0xfff0d6, 1.4], [-2.4, 1.5, -3.8, 0xcfeeff, 1.0], [2.5, 2.7, -3.9, accent, 1.3]],
    sky: [0xfff2dc, 0x6b5a48, 1.15], key: [-2.2, 2.8, 1.2, 0xfff0d6, 17], fill: [2.4, 2.8, .8, 0xfff0d6, 17],
  }, quality);
  const { kit, solid, picture } = shop, FRAME = night ? 0x35505f : 0x8c4a2c, tones = [0xe8513f, 0x3f9b55, 0xf3b23c, 0x3a7fc4, 0xe9e2cf, 0x8a52b5];
  shop.walls({ dado: { y: 1.2, color: accent }, skirt: FRAME }).exit(FRAME, 0x2a221c);
  for (const s of [-1, 1]) { kit.box('gloss', 0, 1.29, s * (HALF_Z - .025), HALF_X * 2, .06, .05, FRAME); kit.box('gloss', s * (HALF_X - .025), 1.29, 0, .05, .06, HALF_Z * 2, FRAME); }
  tubes(shop, [[-2.8, -.9, 2.6], [-2.8, 2.5, 2.2], [2.6, -.3, 2.4], [2.6, 2.7, 2.0]], 3.22, 0xfff3dc, .2);
  // a string of small lamps across the room
  for (const z of [.9, 3.5]) for (let i = 0; i < 17; i++) { const x = -5.4 + i * .675, y = 3.18 - .2 * Math.sin(i / 16 * PI); kit.add('glow', new THREE.OctahedronGeometry(.032), { x, y: y - .05, z }, i % 2 ? accent : 0xfff0c0); if (i) kit.box('soft', x - .3375, y + .02, z, .69, .008, .008, 0x2a221c); if (i % 2) shop.halo(x, y - .05, z, accent, .32); }

  // two aisles of shelves, goods on both sides
  for (const z of [-1.7, 1.0]) {
    const x = -2.8;
    kit.box('gloss', x, .08, z, 2.72, .16, .86, FRAME); kit.box('soft', x, .85, z, 2.7, 1.4, .05, 0xd8ccb4); kit.box('gloss', x, 1.58, z, 2.76, .06, .12, accent);
    for (const s of [-1, 1]) kit.box('gloss', x + s * 1.35, .82, z, .05, 1.5, .84, FRAME);
    for (const [row, y] of [.18, .62, 1.06].entries()) for (const side of [-1, 1]) {
      kit.box('gloss', x, y, z + side * .22, 2.66, .035, .4, 0xe8e0cf); kit.box('gloss', x, y - .01, z + side * .425, 2.66, .055, .012, accent);
      for (let i = 0; i < 9; i++) {
        const kind = (Math.floor(i / 3) + row * 3 + (side > 0 ? 0 : 4) + (z > 0 ? 2 : 0)) % LABEL_NAMES.length, px = x - 1.16 + i * .29, can = kind % 3 === 1;
        if (can) { kit.tube('gloss', px, y + .13, z + side * .27, .09, .22, tones[kind % 6], 12); picture(LABEL_NAMES[kind], px, y + .13, z + side * .363, .12, .15, side > 0 ? 0 : PI); }
        else { const tall = .26 + kind % 2 * .06; kit.box('gloss', px, y + .02 + tall / 2, z + side * .26, .22, tall, .2, 0xeae2d0); picture(LABEL_NAMES[kind], px, y + .02 + tall / 2, z + side * .3625, .215, tall, side > 0 ? 0 : PI); }
      }
    }
    solid(x, z, 2.8, .9);
  }
  kit.box('gloss', -2.8, 2.5, -.35, 1.08, .4, .05, FRAME); for (const s of [-1, 1]) { picture('aisle', -2.8, 2.5, -.35 + s * .028, 1.02, .35, s > 0 ? 0 : PI); kit.tube('metal', -2.8 + s * .45, 3.08, -.35, .008, .78, STEEL, 5); }

  // cold drinks along the back wall
  for (const x of [-4.55, -2.75, -.95]) {
    kit.box('gloss', x, 1.2, -HALF_Z + .22, 1.78, 2.3, .4, 0x2b3338); kit.panel('sign', 1.6, 1.86, shop.region('fridge'), { x, y: 1.2, z: -HALF_Z + .425 });
    kit.box('glow', x, 2.24, -HALF_Z + .43, 1.6, .1, .02, accent); kit.box('metal', x, 1.2, -HALF_Z + .44, .05, 1.9, .03, 0xaab4ba); for (const s of [-.08, .08]) kit.box('metal', x + s, 1.2, -HALF_Z + .47, .02, .5, .03, CHROME);
  }
  solid(-2.75, -HALF_Z + .22, 5.4, .46);
  kit.box('gloss', -2.2, 2.92, -HALF_Z + .06, 4.4, .92, .08, 0x1a120c); picture('name', -2.2, 2.92, -HALF_Z + .11, 4.3, .82);
  for (let i = -3; i <= 3; i++) shop.halo(-2.2 + i * .5, 2.96, -HALF_Z + .3, accent, .7);

  // the counter: a till, sweets, a warm case; shelves behind the clerk
  kit.box('soft', 2.5, .5, -2.36, 3.06, 1, .8, WOOD);
  for (let i = -6; i <= 6; i++) kit.box('soft', 2.5 + i * .235, .52, -1.95, .2, .88, .025, i % 2 ? 0x8a5a36 : 0x9f6b42);
  kit.box('gloss', 2.5, 1.03, -2.36, 3.18, .07, .93, 0xefe7d6); kit.box('glow', 2.5, .975, -1.92, 3.0, .02, .02, accent); solid(2.5, -2.36, 3.2, .95);
  kit.box('gloss', 2.96, 1.16, -2.3, .46, .18, .4, 0x2b3338); kit.box('gloss', 2.96, 1.34, -2.4, .4, .24, .05, 0x20262a, { rx: -.25 }); kit.box('glow', 2.96, 1.36, -2.365, .32, .15, .01, 0x8fe0c0, { rx: -.25 });
  kit.box('metal', 1.45, 1.1, -2.3, .7, .06, .5, STEEL); kit.box('metal', 1.45, 1.52, -2.3, .7, .05, .5, FRAME); kit.box('glow', 1.45, 1.49, -2.3, .6, .015, .3, 0xffc070);
  for (const [dx, dz] of [[-.33, -.23], [.33, -.23], [-.33, .23], [.33, .23]]) kit.box('metal', 1.45 + dx, 1.3, -2.3 + dz, .025, .42, .025, STEEL);
  kit.add('glass', new THREE.PlaneGeometry(.66, .4), { x: 1.45, y: 1.3, z: -2.05 }, 0xfff0d6);
  for (let i = 0; i < 8; i++) kit.add('soft', new THREE.SphereGeometry(.07, 10, 8), { x: 1.24 + i % 4 * .14, y: 1.17, z: -2.42 + Math.floor(i / 4) * .2, sy: .7 }, i % 3 ? 0xd9964a : 0xb8703a);
  for (let i = 0; i < 6; i++) kit.tube('gloss', 3.45 + i % 3 * .14, 1.17, -2.5 + Math.floor(i / 3) * .2, .055, .2, tones[i], 10);
  picture('offer', 2.2, 1.2, -1.94, .36, .24, 0, 0xffffff, -.1); kit.box('soft', 2.2, 1.2, -1.96, .38, .26, .02, WOOD, { rx: -.1 });
  for (const y of [1.25, 1.75, 2.25]) { kit.box('soft', 2.95, y, -HALF_Z + .18, 4.1, .05, .34, WOOD); for (let i = 0; i < 17; i++) { const kind = (i + Math.round(y * 4)) % 6, px = 1.05 + i * .236; if (i % 5 === 3) kit.tube('gloss', px, y + .16, -HALF_Z + .2, .05, .27, tones[kind], 10); else kit.box('gloss', px, y + .13, -HALF_Z + .2, .17, .2 + kind % 3 * .03, .14, tones[kind]); } }
  kit.box('soft', 2.95, 1.0, -HALF_Z + .1, 4.1, .6, .12, 0x9f8d70);

  // fruit in sloping crates by the right wall, the painted wall opposite
  const fruit = [0xf08a24, 0xd23b32, 0xf2cf3a, 0x86b83c, 0xe4603a, 0x7a3b86];
  for (let k = 0; k < 6; k++) {
    const x = 5.2 - Math.floor(k / 3) * .02, z = .55 + (k % 3) * .82, y = k < 3 ? .5 : .98, back = k < 3 ? 0 : .28;
    kit.box('soft', x + back - .22, y, z, .5, .05, .76, WOOD, { rz: .3 }); for (const s of [-1, 1]) kit.box('soft', x + back - .22, y + .08, z + s * .38, .5, .14, .03, 0x9f6b42, { rz: .3 }); kit.box('soft', x + back - .47, y + .01, z, .03, .17, .78, 0x9f6b42, { rz: .3 });
    for (let i = 0; i < (shop.low ? 12 : 20); i++) kit.add('soft', new THREE.SphereGeometry(.068, shop.low ? 7 : 10, shop.low ? 5 : 8), { x: x + back - .38 + Math.floor(i / 5) * .11, y: y + .055 + Math.floor(i / 5) * .034 + i % 2 * .012, z: z - .28 + i % 5 * .14 }, fruit[(k * 2 + (k > 2 ? 1 : 0)) % 6]);
  }
  for (const z of [.1, 2.65]) kit.box('soft', 5.25, .55, z, .9, 1.1, .05, WOOD);
  solid(5.2, 1.37, 1.1, 2.7);
  kit.box('soft', -HALF_X + .03, 2.2, .3, .05, 1.72, 2.42, WOOD); picture('mural', -HALF_X + .06, 2.2, .3, 2.32, 1.62, PI / 2);
  kit.box('soft', HALF_X - .03, 2.35, 1.4, .05, 1.32, 1.86, WOOD); picture('mural', HALF_X - .06, 2.35, 1.4, 1.76, 1.22, -PI / 2);
  // baskets and a chest of ice by the door
  for (let i = 0; i < 5; i++) kit.box('gloss', -1.9, .1 + i * .07, 4.25, .46, .06, .32, i % 2 ? accent : 0xc9482f); solid(-1.9, 4.25, .5, .4);
  kit.box('gloss', 3.6, .45, 4.3, 1.5, .9, .7, 0xe8f2f6); kit.box('gloss', 3.6, .93, 4.3, 1.54, .06, .74, 0x8fb8c8); kit.box('glow', 3.6, .55, 3.945, 1.2, .1, .01, 0x9fe4ff); solid(3.6, 4.3, 1.56, .78);
  return shop.finish({}).room;
}

export const hasServiceRoom = file => Object.hasOwn(SERVICES, file) || file === MARKET || file === SUNBURST;
export function createServiceRoom(file, { quality } = {}) {
  if (file === GYM) return gym(quality);
  if (file === PIT) return pit(quality);
  if (file === BANK) return bank(quality);
  return market(file, quality);
}
