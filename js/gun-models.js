// The guns, bats and hands: smooth side profiles with cut edges, joined into one mesh and one draw call each.
// A gun points along -z with its grip at the origin; x is the right side. Swung things point up along y.
import * as T from './three.module.js';
import { WEAPONS } from './arcade-weapons.js';

const STEEL = 0x545960, DARK = 0x2b2e33, BRIGHT = 0xa9aeb5, POLY = 0x393c41, WOOD = 0x7a4a2c, TAN = 0x8c7b5a, OLIVE = 0x555b43, BRASS = 0xb98a3a, HOLE = 0x030304;
const SKIN = 0xb98362, GLOVE = 0x34363c, SLEEVE = 0x39404e;

/** Collects shapes, each with a colour, and joins them. */
function kit() {
  const position = [], normal = [], color = [], paint = new T.Color();
  function add(geometry, hex) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, { position: p, normal: n } = g.attributes;
    paint.set(hex);
    for (let i = 0; i < p.count; i++) {
      position.push(p.getX(i), p.getY(i), p.getZ(i)); normal.push(n.getX(i), n.getY(i), n.getZ(i)); color.push(paint.r, paint.g, paint.b);
    }
    g.dispose(); geometry.dispose();
  }
  return {
    add,
    /** A side view [forward, up], as thick as `width`, its edges cut. */
    plate(points, width, hex, { x = 0, bevel = .0025 } = {}) {
      const g = new T.ExtrudeGeometry(new T.Shape(points.map(([u, v]) => new T.Vector2(u, v))),
        { depth: width - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 4 });
      add(g.translate(0, 0, bevel - width / 2).rotateY(Math.PI / 2).translate(x, 0, 0), hex);
    },
    /** A round bar along the barrel, from `back` to `front` (forward is positive). */
    bar(back, front, y, r, hex, { r2 = r, x = 0, sides = 14 } = {}) {
      add(new T.CylinderGeometry(r2, r, front - back, sides).rotateX(-Math.PI / 2).translate(x, y, -(back + front) / 2), hex);
    },
    box(x, y, forward, w, h, l, hex) { add(new T.BoxGeometry(w, h, l).translate(x, y, -forward), hex); },
    limb(from, to, r, hex, r2 = r) {
      const a = new T.Vector3(...from), b = new T.Vector3(...to), way = b.clone().sub(a), l = way.length();
      const turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), way.normalize());
      add(new T.CylinderGeometry(r2, r, l, 10).translate(0, l / 2, 0).applyQuaternion(turn).translate(...from), hex);
      add(new T.SphereGeometry(r2, 10, 7).translate(...to), hex);
    },
    ball(x, y, z, sx, sy, sz, hex) { add(new T.SphereGeometry(1, 12, 8).scale(sx, sy, sz).translate(x, y, z), hex); },
    build() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(color, 3));
      return g;
    },
  };
}

// ---- parts most guns share ----
const guard = (k, u, v = 0, l = .055) => { // trigger and its guard
  k.box(0, v - .032, u, .008, .004, l, DARK); k.box(0, v - .016, u + l / 2, .008, .034, .004, DARK);
  k.plate([[u - .006, v], [u + .004, v], [u + .008, v - .024], [u + .002, v - .024]], .006, BRIGHT, { bevel: .001 });
};
const grip = (k, hex, { width = .03, long = .105 } = {}) => {
  k.plate([[-.088, .008], [-.03, .002], [-.043, -.05], [-.05, -long], [-.106, -long + .006], [-.098, -.05]], width, hex, { bevel: .005 });
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.box(s * width / 2, -.028 - i * .011, -.067 - i * .0035, .0012, .003, .034, DARK); // checkering
};
const rail = (k, from, to, y, w = .02) => { k.box(0, y, (from + to) / 2, w, .005, to - from, DARK); for (let u = from + .008; u < to; u += .016) k.box(0, y + .004, u, w, .004, .008, STEEL); };
const sights = (k, back, front, y) => { for (const s of [-1, 1]) k.box(s * .007, y + .005, back, .005, .01, .006, DARK); k.box(0, y + .005, front, .004, .011, .006, DARK); };
const scope = (k, u, y, l, r) => {
  k.bar(u - l / 2, u + l / 2, y, r * .62, DARK); k.bar(u + l * .25, u + l / 2 + .02, y, r * .7, DARK, { r2: r }); k.bar(u - l / 2 - .03, u - l * .22, y, r * .85, DARK, { r2: r * .7 });
  k.bar(u + l / 2 + .019, u + l / 2 + .021, y, r * .85, 0x27395e); k.bar(u - l / 2 - .032, u - l / 2 - .03, y, r * .7, 0x0c1220);
  k.bar(u - .012, u + .012, y + r * .7, .009, STEEL); for (const d of [-.25, .2]) k.box(0, y - r * .8, u + l * d, .02, r * 1.1, .016, STEEL);
};
const muzzle = (k, u, y, r) => k.bar(u - .002, u + .001, y, r, HOLE);

function pistol(k, { slide = STEEL, frame = POLY, handle = POLY, long = .128 }) {
  k.plate([[-.094, .02], [-.09, .054], [long - .004, .054], [long, .048], [long, .02]], .029, slide);
  k.plate([[-.086, .02], [long - .012, .02], [long - .012, .006], [.034, 0], [-.03, -.006], [-.09, .004]], .026, frame);
  k.box(.0146, .044, .024, .001, .013, .042, BRIGHT);                             // ejection port, the barrel behind it
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.box(s * .0146, .037, -.082 + i * .007, .0012, .026, .0028, DARK);
  k.bar(long - .006, long + .002, .038, .0085, BRIGHT); muzzle(k, long + .003, .038, .0058);
  k.box(0, .013, .085, .021, .008, .045, DARK); sights(k, -.082, long - .012, .054); guard(k, .004); grip(k, handle);
  return [.038, long + .01];
}
function revolver(k) {
  k.plate([[-.07, .01], [-.075, .045], [-.05, .062], [.062, .062], [.062, -.004], [-.03, -.008]], .021, BRIGHT);
  k.bar(-.028, .034, .032, .024, STEEL); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; k.bar(.033, .035, .032 + .0155 * Math.sin(a), .0055, HOLE, { x: .0155 * Math.cos(a), sides: 8 }); }
  k.bar(.05, .215, .045, .0115, BRIGHT); k.plate([[.05, .036], [.21, .036], [.2, .018], [.05, .016]], .016, BRIGHT); k.box(0, .06, .135, .008, .008, .16, STEEL);
  k.plate([[-.07, .046], [-.084, .062], [-.078, .066], [-.062, .054]], .008, STEEL, { bevel: .001 }); // hammer
  sights(k, -.04, .205, .062); muzzle(k, .216, .045, .0065); guard(k, .008, -.004);
  k.plate([[-.09, .02], [-.035, .004], [-.042, -.05], [-.06, -.1], [-.112, -.094], [-.1, -.04]], .031, WOOD, { bevel: .007 });
  return [.045, .23];
}
const curved = (k, u, l, hex) => k.plate([[u - .028, 0], [u + .03, 0], [u + .036, -l * .5], [u + .058, -l], [u, -l - .012], [u - .02, -l * .5]], .023, hex);
function carbine(k, { body = STEEL, furniture = POLY, barrel = .5, mag = .15, optic = 'dot', stock = 'light' }) {
  k.plate([[-.12, .008], [-.12, .062], [-.1, .072], [.17, .072], [.17, .018], [.1, .004], [-.02, -.004]], .036, body);
  k.box(.0184, .046, .055, .001, .018, .065, DARK); k.bar(-.07, -.05, .05, .007, DARK, { x: .02 });
  k.plate([[.165, .018], [.165, .068], [.4, .064], [.4, .026]], .042, furniture, { bevel: .006 });
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.box(s * .0212, .046, .195 + i * .034, .001, .011, .021, HOLE);
  k.bar(.39, barrel, .046, .0095, STEEL); k.bar(barrel - .005, barrel + .055, .046, .0135, DARK); for (let i = 0; i < 3; i++) k.box(0, .046, barrel + .012 + i * .014, .028, .006, .005, HOLE);
  muzzle(k, barrel + .056, .046, .007); rail(k, -.1, .39, .074);
  if (mag) curved(k, .07, mag, DARK);
  if (stock === 'light') {
    k.bar(-.23, -.11, .045, .015, DARK); k.plate([[-.33, .068], [-.17, .066], [-.17, .026], [-.27, .016], [-.32, -.062], [-.34, -.062]], .034, furniture, { bevel: .006 });
  } else k.plate([[-.36, .066], [-.11, .064], [-.1, .012], [-.2, .004], [-.35, -.07]], .036, furniture, { bevel: .007 });
  if (optic === 'dot') { k.box(0, .086, .03, .026, .014, .06, DARK); k.plate([[.02, .09], [.058, .09], [.054, .125], [.026, .125]], .03, DARK); k.box(0, .108, .059, .021, .024, .001, 0x3a1720); k.box(0, .108, .019, .021, .024, .001, 0x141a26); }
  if (optic === 'scope') scope(k, .02, .112, .19, .023);
  guard(k, .012, .002, .062); grip(k, furniture);
  return [.046, barrel + .065];
}
const GUNS = {
  pulse: k => pistol(k, {}),
  courier: k => pistol(k, { slide: BRIGHT, frame: DARK, handle: WOOD, long: .142 }),
  marshal: revolver,
  nova(k) {
    k.plate([[-.12, .014], [-.12, .07], [.16, .07], [.17, .06], [.17, .014], [.03, 0]], .044, STEEL, { bevel: .004 });
    k.box(.0225, .052, .06, .001, .018, .055, DARK); k.bar(.16, .235, .044, .011, DARK); muzzle(k, .236, .044, .006); rail(k, -.1, .15, .073); sights(k, -.09, .15, .08);
    k.plate([[-.088, .01], [-.03, .004], [-.045, -.12], [-.098, -.115]], .032, POLY, { bevel: .005 }); k.plate([[-.09, -.11], [-.052, -.115], [-.06, -.21], [-.1, -.205]], .022, DARK);
    k.plate([[.1, .015], [.135, .015], [.13, -.07], [.105, -.07]], .028, POLY, { bevel: .006 }); guard(k, .008);
    for (const s of [-1, 1]) k.box(s * .017, .05, -.2, .005, .008, .17, DARK); k.plate([[-.285, .06], [-.27, .06], [-.27, -.04], [-.285, -.04]], .04, DARK);
    return [.044, .245];
  },
  dusk(k) {
    k.plate([[-.12, .006], [-.115, .056], [-.08, .066], [.14, .066], [.14, .006], [0, -.004]], .038, STEEL, { bevel: .005 });
    k.box(.0194, .043, .05, .001, .02, .075, DARK); k.bar(.13, .62, .05, .0125, STEEL); k.bar(.13, .55, .021, .0115, DARK); k.bar(.54, .565, .021, .0135, STEEL); muzzle(k, .621, .05, .0095);
    k.bar(.24, .42, .021, .0235, WOOD, { sides: 12 }); for (let i = 0; i < 8; i++) k.bar(.26 + i * .019, .265 + i * .019, .021, .0245, DARK, { sides: 12 });
    k.plate([[-.4, .046], [-.11, .056], [-.1, .008], [-.17, -.014], [-.39, -.085]], .038, WOOD, { bevel: .009 }); k.plate([[-.415, .046], [-.398, .046], [-.388, -.085], [-.405, -.085]], .037, DARK);
    k.plate([[-.1, .012], [-.03, .002], [-.06, -.05], [-.13, -.03]], .032, WOOD, { bevel: .008 }); k.box(0, .068, .6, .005, .008, .006, BRASS); guard(k, .008, .002, .06);
    for (let i = 0; i < 4; i++) k.bar(-.075 + i * .026, -.055 + i * .026, .03, .009, 0x8c1f1f, { x: -.026, sides: 8 }); // spare shells on the side
    return [.05, .635];
  },
  ion: k => carbine(k, { furniture: OLIVE, barrel: .6, mag: .09, optic: 'scope', stock: 'full' }),
  breaker: k => carbine(k, { barrel: .47 }),
  longshot(k) {
    k.plate([[-.42, .05], [-.2, .052], [-.12, .03], [.38, .036], [.38, .006], [.06, -.004], [-.06, -.012], [-.18, -.006], [-.4, -.075]], .042, TAN, { bevel: .009 });
    k.plate([[-.436, .05], [-.418, .05], [-.398, -.075], [-.416, -.075]], .041, DARK); k.box(0, .062, -.27, .034, .022, .13, DARK);
    k.bar(-.12, .16, .05, .0165, STEEL); k.bar(.15, .8, .05, .013, STEEL, { r2: .0095 }); k.bar(.79, .87, .05, .016, DARK); for (let i = 0; i < 3; i++) k.box(0, .05, .81 + i * .02, .034, .014, .007, HOLE); muzzle(k, .871, .05, .007);
    k.limb([.016, .05, .07], [.052, .026, .08], .0045, BRIGHT); k.ball(.056, .023, .081, .009, .009, .009, DARK); k.plate([[.02, 0], [.09, 0], [.086, -.05], [.024, -.05]], .026, DARK);
    scope(k, .03, .116, .27, .03); guard(k, -.005, -.006, .06); grip(k, TAN);
    for (const s of [-1, 1]) k.limb([s * .015, .004, -.34], [s * .03, -.006, -.18], .005, DARK); // bipod, folded
    return [.05, .885];
  },
  bulwark(k) {
    k.plate([[-.14, 0], [-.14, .07], [-.11, .085], [.2, .085], [.2, .01], [0, -.006]], .056, STEEL, { bevel: .005 });
    k.bar(.19, .62, .05, .0135, DARK); for (let i = 0; i < 9; i++) k.bar(.24 + i * .024, .25 + i * .024, .05, .021, STEEL); k.bar(.61, .68, .05, .017, DARK, { r2: .02 }); muzzle(k, .681, .05, .01);
    k.plate([[.2, .03], [.2, .004], [.43, .012], [.43, .034]], .05, POLY, { bevel: .006 }); k.bar(.44, .47, .05, .02, STEEL);
    k.box(-.03, -.052, .07, .085, .105, .125, OLIVE); k.box(-.03, .002, .07, .088, .007, .128, DARK); for (let i = 0; i < 6; i++) k.bar(.035, .085, .02 + i * .009, .0045, BRASS, { x: -.055 + i * .004, sides: 7 });
    k.limb([0, .085, -.06], [0, .128, -.09], .006, DARK); k.limb([0, .128, -.09], [0, .128, -.2], .009, DARK); k.box(0, .09, 0, .042, .012, .16, DARK); sights(k, -.09, .57, .092);
    k.plate([[-.4, .078], [-.13, .07], [-.13, .012], [-.22, .006], [-.4, -.06]], .044, POLY, { bevel: .008 });
    for (const s of [-1, 1]) { k.limb([s * .016, .035, -.46], [s * .1, -.17, -.52], .006, STEEL); k.box(s * .1, -.172, .52, .02, .006, .04, DARK); }
    guard(k, .01, .001, .062); grip(k, POLY);
    return [.05, .695];
  },
};
const SWUNG = {
  bat(k) {
    const side = [[0, -.15], [.028, -.15], [.03, -.137], [.018, -.12], [.0165, .06], [.022, .16], [.036, .32], [.0425, .44], [.041, .5], [.03, .52], [0, .525]];
    k.add(new T.LatheGeometry(side.map(([r, y]) => new T.Vector2(r, y)), 18), 0xa9743f);
    for (let i = 0; i < 11; i++) k.add(new T.TorusGeometry(.0172, .0028, 5, 14).rotateX(Math.PI / 2 + .12).translate(0, -.105 + i * .0145, 0), DARK);
    k.add(new T.CylinderGeometry(.0432, .0415, .045, 18, 1, true).translate(0, .415, 0), 0x3a1b12);
  },
  pipe(k) {
    k.add(new T.CylinderGeometry(.0195, .0195, .56, 14).translate(0, .13, 0), BRIGHT); k.add(new T.CylinderGeometry(.029, .029, .062, 8).translate(0, .4, 0), 0x55504a);
    k.add(new T.CylinderGeometry(.0205, .0205, .1, 14).rotateX(Math.PI / 2).translate(0, .4, -.06), BRIGHT); k.add(new T.CylinderGeometry(.027, .027, .022, 8).rotateX(Math.PI / 2).translate(0, .4, -.105), 0x55504a);
    for (let i = 0; i < 9; i++) k.add(new T.TorusGeometry(.0195, .0035, 5, 12).rotateX(Math.PI / 2 + .15).translate(0, -.13 + i * .017, 0), 0x3b2a20);
    k.add(new T.CylinderGeometry(.0198, .0198, .05, 14, 1, true).translate(0, .27, 0), 0x6e4630); // rust
  },
  brass(k) {
    for (let i = 0; i < 4; i++) k.add(new T.TorusGeometry(.0205, .0062, 8, 18).translate((i - 1.5) * .0385, .045 - .003 * (i - 1.5) ** 2, -.02), BRASS);
    k.plate([[.004, .062], [.03, .062], [.03, .078], [.004, .076]], .15, BRASS, { bevel: .004 }); k.plate([[.006, .004], [.03, .004], [.032, .03], [.008, .03]], .12, BRASS, { bevel: .004 });
  },
};

const made = new Map();
/** The joined shape of one weapon and where its muzzle is: { geometry, muzzle: [up, forward] | null }. Shared by all copies. */
export function weaponShape(id) {
  if (!made.has(id)) { const k = kit(), tip = (GUNS[id] || SWUNG[id])(k) ?? null; made.set(id, { geometry: k.build(), muzzle: tip }); }
  return made.get(id);
}
let metal = null;
const metalOf = () => (metal ??= new T.MeshStandardMaterial({ vertexColors: true, metalness: .5, roughness: .42 }));
/** One weapon as one mesh. Never dispose its geometry or material: every copy shares them. */
export function model(id) {
  const mesh = new T.Mesh(weaponShape(id).geometry, metalOf());
  mesh.name = id;
  return mesh;
}

/** An auto-injector, needle forward. */
export function syringe() {
  if (!made.has('syringe')) {
    const k = kit(), WHITE = 0xe8ecef, GREEN = 0x2fe08a;
    k.bar(-.075, .02, 0, .0135, WHITE); k.bar(.02, .062, 0, .0125, GREEN); k.bar(.062, .074, 0, .0135, WHITE, { r2: .006 });
    k.bar(.074, .112, 0, .0014, BRIGHT, { sides: 6 }); k.bar(-.112, -.075, 0, .0045, STEEL); k.bar(-.118, -.112, 0, .013, GREEN);
    k.box(0, 0, -.074, .052, .012, .005, WHITE); for (let i = 0; i < 4; i++) k.box(0, .0133, -.055 + i * .018, .012, .0015, .003, DARK);
    made.set('syringe', { geometry: k.build(), muzzle: null });
  }
  const mesh = new T.Mesh(made.get('syringe').geometry, metalOf());
  mesh.name = 'syringe';
  return mesh;
}

// ---- the player's own hands ----
const FORE = { nova: .118, dusk: .33, ion: .29, breaker: .29, longshot: .27, bulwark: .3 }; // where the left hand holds
/** Gloved hands and sleeves around a weapon; matte, so not part of the metal. */
export function hands(id) {
  const k = kit(), swung = !!WEAPONS[id].melee;
  if (id === 'brass') { // a fist seen from behind
    k.ball(0, .018, .022, .043, .038, .04, SKIN); for (let i = 0; i < 4; i++) k.limb([(i - 1.5) * .021, .036, -.004], [(i - 1.5) * .021, .012, -.018], .0115, SKIN);
    k.limb([-.042, .02, .03], [-.02, -.002, -.012], .012, SKIN); k.limb([.005, .005, .05], [.05, -.1, .36], .03, SLEEVE, .046);
  } else {
    // Right hand: the palm behind the grip, three fingers round its front, one along the frame, the thumb over the left.
    const at = swung ? [0, -.03, 0] : [0, -.045, .072], hold = swung ? .02 : .019;
    k.ball(at[0] + .016, at[1], at[2] + .012, .017, .042, .031, GLOVE);
    for (let i = 0; i < 3; i++) {
      const y = at[1] + .014 - i * .021, z = at[2] + (swung ? 0 : i * .006);
      k.limb([hold + .004, y, z], [hold - .004, y - .002, z - .034], .0098, GLOVE); k.limb([hold - .004, y - .002, z - .034], [-hold, y - .001, z - .03], .0092, SKIN); k.limb([-hold, y - .001, z - .03], [-hold - .002, y, z - .008], .0085, SKIN);
    }
    if (swung) k.limb([hold, at[1] + .035, 0], [-hold, at[1] + .034, -.03], .0095, GLOVE); else k.limb([.02, -.008, .06], [.0165, -.004, -.004], .0088, SKIN);
    k.limb([.012, at[1] + .034, at[2] + .02], [-.02, at[1] + .042, at[2] - .02], .0105, GLOVE);
    if (swung) { k.limb([.02, at[1] - .01, .02], [.045, at[1] - .07, .05], .025, GLOVE, .029); k.limb([.045, at[1] - .065, .048], [.13, at[1] - .4, .16], .034, SLEEVE, .05); }
    else { k.limb([.018, at[1] - .012, at[2] + .035], [.03, at[1] - .035, at[2] + .075], .025, GLOVE, .028); k.limb([.03, at[1] - .035, at[2] + .07], [.075, at[1] - .16, at[2] + .4], .034, SLEEVE, .05); }
    if (FORE[id]) {
      const z = -FORE[id], y = id === 'dusk' ? -.006 : id === 'nova' ? -.03 : .006, w = id === 'dusk' ? .02 : .022;
      k.ball(-.004, y - .012, z + .006, .031, .016, .042, GLOVE);
      for (let i = 0; i < 4; i++) { const f = z - .03 + i * .02; k.limb([.012, y - .012, f], [w + .008, y + .008, f], .0095, GLOVE); k.limb([w + .008, y + .008, f], [w + .003, y + .03, f], .0085, SKIN); }
      k.limb([-.024, y - .008, z + .02], [-w - .004, y + .03, z - .008], .0105, GLOVE);
      k.limb([-.012, y - .02, z + .04], [-.05, y - .06, z + .11], .026, GLOVE, .029); k.limb([-.05, y - .06, z + .105], [-.2, y - .2, z + .42], .034, SLEEVE, .05);
    } else if (!swung) { // a pistol in both hands
      k.ball(-.02, -.056, .058, .014, .036, .03, GLOVE); for (let i = 0; i < 3; i++) k.limb([-.024, -.038 - i * .02, .045], [.012, -.037 - i * .02, .026], .0098, GLOVE);
      k.limb([-.026, -.03, .07], [-.02, -.002, .015], .0105, GLOVE); k.limb([-.024, -.07, .075], [-.055, -.1, .12], .025, GLOVE, .028); k.limb([-.055, -.1, .115], [-.2, -.21, .4], .034, SLEEVE, .05);
    }
  }
  return new T.Mesh(k.build(), new T.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: .85 }));
}
