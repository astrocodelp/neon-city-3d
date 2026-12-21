// The roulette table: a turned wooden bowl with a numbered rotor, frets, deflectors and a ball,
// and a printed layout that takes chips where the player points.
import * as THREE from './three.module.js';
import { WHEEL } from './casino.js';
import { drawLayout, drawTote, LAYOUT, LAYOUT_CELLS, layoutTexture, toteTexture, wheelTexture } from './casino-art.js';
import { chipGeometry, createChips } from './casino-chips.js';
import { createTimeline, easeInOut, easeOut, mergeParts, place } from './casino-kit.js';

const TAU = Math.PI * 2, POCKET = TAU / WHEEL.length;
const TOP = .92, HUB = {x: 1.7, y: TOP + .02, z: -.66};
const PRINT = {x: 2.24, z: -1.2, w: 2.1, d: .84};               // the printed felt, back left corner and size
const MARGIN = {x: 40 / 1480, z: 40 / 560};
const CELL = {w: PRINT.w * (1 - 2 * MARGIN.x) / LAYOUT.units, d: PRINT.d * (1 - 2 * MARGIN.z) / LAYOUT.rows};
const ORIGIN = {x: PRINT.x + PRINT.w * MARGIN.x, z: PRINT.z + PRINT.d * MARGIN.z};
const REST = {radius: .243, y: .018}, TRACK = {radius: .372, y: .085};
export const spotCentre = spot => {
  const cell = LAYOUT_CELLS.find(entry => entry.spot === spot);
  return {x: ORIGIN.x + (cell.x + cell.w / 2) * CELL.w, z: ORIGIN.z + (cell.y + cell.h / 2) * CELL.d};
};

function table(corner) {
  const x0 = 1.12, x1 = 4.5, z0 = -1.42, z1 = .1, r = corner, shape = new THREE.Shape();
  shape.moveTo(x0 + r, -z1); shape.lineTo(x1 - .12, -z1); shape.quadraticCurveTo(x1, -z1, x1, -z1 + .12);
  shape.lineTo(x1, -z0 - .12); shape.quadraticCurveTo(x1, -z0, x1 - .12, -z0);
  shape.lineTo(x0 + r, -z0); shape.quadraticCurveTo(x0, -z0, x0, -z0 - r);
  shape.lineTo(x0, -z1 + r); shape.quadraticCurveTo(x0, -z1, x0 + r, -z1);
  return shape;
}

export function createRoulette({kit, room, solid, chips, q, low, colors: {GOLD, BRASS, WALNUT, LEATHER}}) {
  const flat = {rx: -Math.PI / 2}, outline = table(.5), steps = low ? 6 : 12;
  const extrude = depth => new THREE.ExtrudeGeometry(outline, {depth, bevelEnabled: false, curveSegments: steps});
  kit.add('gloss', extrude(.17), {...flat, y: TOP - .19}, WALNUT);
  kit.add('soft', new THREE.ShapeGeometry(outline, steps), {...flat, y: TOP - .008}, 0x0c4133);
  const edge = outline.getPoints(steps).map(p => new THREE.Vector3(p.x, 0, -p.y));
  edge.pop();
  const rim = new THREE.CatmullRomCurve3(edge, true, 'catmullrom', .06);
  kit.add('soft', new THREE.TubeGeometry(rim, low ? 90 : 160, .062, low ? 6 : 8, true), {y: TOP + .012}, LEATHER);
  kit.add('metal', new THREE.TubeGeometry(rim, low ? 90 : 160, .013, low ? 3 : 5, true), {y: TOP - .06}, GOLD);
  kit.add('metal', new THREE.TubeGeometry(rim, low ? 90 : 160, .011, low ? 3 : 5, true), {y: TOP - .185}, BRASS);
  for (const [x, z] of [[1.72, -.66], [3.85, -.66]]) {
    kit.turn('gloss', x, 0, z, [[0, 0], [.36, 0], [.36, .05], [.18, .1], [.11, .2], [.1, .42], [.2, .62], [.3, .74]], WALNUT, 22);
    kit.add('metal', new THREE.TorusGeometry(.355, .014, 6, 28), {x, y: .05, z, rx: Math.PI / 2}, GOLD);
    kit.add('metal', new THREE.TorusGeometry(.105, .013, 6, 18), {x, y: .32, z, rx: Math.PI / 2}, GOLD);
  }
  solid(2.81, -.66, 3.38, 1.52);

  const print = layoutTexture(low ? .6 : 1);
  const layout = new THREE.Mesh(place(new THREE.PlaneGeometry(PRINT.w, PRINT.d), {x: PRINT.x + PRINT.w / 2, y: TOP, z: PRINT.z + PRINT.d / 2, rx: -Math.PI / 2}),
    new THREE.MeshStandardMaterial({map: print, color: 0xb4b0a8, roughness: .95, transparent: true}));
  layout.name = 'casino-roulette-felt';
  room.add(layout);
  // Croupier's side: racks of chips and a rake.
  for (let row = 0; row < 7; row++) for (let i = 0; i < 4 + (row * 3) % 5; i++) {
    kit.add('chips', chipGeometry(row % 4), {x: 2.42 + row * .085, y: TOP + (i + .5) * .0085, z: -1.3, ry: i * 1.3 + row});
  }
  kit.tube('gloss', 3.72, TOP + .012, -1.29, .008, .8, 0x7a3a1c, 8, {rz: Math.PI / 2});
  kit.box('gloss', 3.3, TOP + .015, -1.29, .02, .022, .15, 0x7a3a1c);

  // ---- the bowl, fixed to the table ----
  const round = low ? 60 : 72, {x, y, z} = HUB;
  kit.turn('gloss', x, y, z, [[.445, -.02], [.468, .02], [.47, .1], [.455, .125], [.43, .13]], 0x3a1a0e, round);
  kit.turn('metal', x, y, z, [[.432, .128], [.424, .135], [.414, .128]], GOLD, round);
  kit.turn('gloss', x, y, z, [[.414, .13], [.396, .098], [.372, .078], [.352, .074], [.318, .046], [.3, .034]], 0x4f2813, round);
  kit.turn('metal', x, y, z, [[.303, .036], [.298, .038], [.294, .03]], GOLD, round);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU;
    kit.add('metal', new THREE.OctahedronGeometry(.017), {x: x + Math.cos(a) * .336, y: y + .066, z: z + Math.sin(a) * .336, ry: -a + (i % 2 ? Math.PI / 2 : 0), sx: 1.7, sy: .5, sz: .75}, 0xf0dcae);
  }
  // ---- the rotor ----
  const rotor = new THREE.Group();
  rotor.position.set(x, y, z);
  // Angles run from +z towards +x. Seen from above the pockets follow each other clockwise,
  // as on a real wheel, so pocket k is centred on -(k + .5) * POCKET.
  const ring = new THREE.BufferGeometry(), points = [], coords = [], index = [], spokes = WHEEL.length * (low ? 1 : 2);
  const bands = [[.294, .031, 1], [.262, .027, .5], [.258, .012, .48], [.224, .008, 0]];
  for (let k = 0; k <= spokes; k++) for (const [r, h, v] of bands) {
    const a = k / spokes * TAU;
    points.push(-Math.sin(a) * r, h, Math.cos(a) * r);
    coords.push(k / spokes, v);
  }
  for (let k = 0; k < spokes; k++) for (let b = 0; b < bands.length - 1; b++) {
    const i = k * bands.length + b, j = i + bands.length;
    index.push(i, i + 1, j, j, i + 1, j + 1);
  }
  ring.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  ring.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2));
  ring.setIndex(index);
  ring.computeVertexNormals();
  const numbers = new THREE.Mesh(ring, new THREE.MeshStandardMaterial({map: wheelTexture(q), roughness: .38}));
  const parts = [];
  for (let k = 0; k < WHEEL.length; k++) {
    const a = k * POCKET;
    parts.push(place(new THREE.BoxGeometry(.0032, .017, .038), {x: Math.sin(a) * .243, y: .017, z: Math.cos(a) * .243, ry: a}));
  }
  const lathe = (profile, segments = round) => parts.push(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), segments));
  lathe([[.226, .006], [.222, .012], [.216, .012]]);
  lathe([[.05, .058], [.046, .075], [.02, .09], [.017, .13], [.03, .142], [.03, .156], [.012, .168], [.014, .186], [0, .2]], 20);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU;
    parts.push(place(new THREE.CylinderGeometry(.006, .008, .085, 8), {x: Math.sin(a) * .05, y: .148, z: Math.cos(a) * .05, rx: Math.PI / 2, rz: -a}));
    parts.push(place(new THREE.SphereGeometry(.013, 10, 8), {x: Math.sin(a) * .094, y: .148, z: Math.cos(a) * .094}));
  }
  const brass = new THREE.Mesh(mergeParts(parts.map(part => part.index ? part : part.toNonIndexed())), new THREE.MeshStandardMaterial({color: GOLD, metalness: 1, roughness: .2}));
  const cone = new THREE.Mesh(new THREE.LatheGeometry([[.217, .012], [.13, .036], [.05, .06], [0, .062]].map(([r, h]) => new THREE.Vector2(r, h)), round), new THREE.MeshStandardMaterial({color: 0x4a2212, roughness: .24}));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.0125, 16, 12), new THREE.MeshStandardMaterial({color: 0xfffdf4, roughness: .12}));
  ball.name = 'casino-ball';
  rotor.name = 'casino-rotor';
  rotor.add(numbers, brass, cone, ball);
  room.add(rotor);

  // Tote board on a post at the far end.
  const tote = toteTexture();
  kit.tube('metal', 4.36, 1.2, -1.31, .014, .6, GOLD, 8);
  kit.box('metal', 4.36, 1.74, -1.31, .36, .58, .05, GOLD);
  const board = new THREE.Mesh(place(new THREE.PlaneGeometry(.32, .533), {x: 4.36, y: 1.74, z: -1.283}), new THREE.MeshBasicMaterial({map: tote, toneMapped: false}));
  room.add(board);

  // Pointer highlight and the winner's marker.
  const glow = (color, opacity) => {
    const mesh = new THREE.Mesh(place(new THREE.PlaneGeometry(1, 1), flat), new THREE.MeshBasicMaterial({color, transparent: true, opacity, depthWrite: false, toneMapped: false}));
    mesh.visible = false;
    room.add(mesh);
    return mesh;
  };
  const hover = glow(0xfff0b0, .34), marked = glow(0xffe27a, .5);
  function cover(mesh, spot) {
    const cell = LAYOUT_CELLS.find(entry => entry.spot === spot);
    mesh.visible = Boolean(cell);
    if (!cell) return;
    const at = spotCentre(spot);
    mesh.position.set(at.x, TOP + .003, at.z);
    mesh.scale.set(cell.w * CELL.w, 1, cell.h * CELL.d);
  }
  const pieces = createChips(room, chips, 'roulette', 40);
  const timeline = createTimeline(), pay = createTimeline();
  const history = [];
  let ballRadius = REST.radius, ballHeight = REST.y;
  function setBall(angle, radius, height) {
    ballRadius = radius;
    ballHeight = height;
    ball.position.set(Math.sin(angle) * radius, height + .0125, Math.cos(angle) * radius);
  }
  const pocketAngle = pocket => -(WHEEL.indexOf(pocket) + .5) * POCKET;
  setBall(pocketAngle(0), REST.radius, REST.y);
  rotor.rotation.y = -pocketAngle(0);
  drawTote(tote, history);

  function drawBets(bets, winners = null, u = 0) {
    pieces.begin();
    for (const {spot, amount, payout = 0} of bets) {
      const at = spotCentre(spot);
      if (!winners || payout) pieces.pile(amount, at.x, TOP + .002, at.z, 20);
      // Winnings slide over from the croupier's side.
      if (winners && payout > amount) pieces.pile(payout - amount, at.x + .045, TOP + .002, at.z - (1 - u) * (at.z + 1.3), 30);
    }
    pieces.end();
  }

  let watching = false, upright = false;
  return {
    timeline, history,
    get watching() { return watching; },
    watch(on) { watching = on; },
    // Wide screens look across the table; tall ones look along it, so the numbers stay large.
    focus({portrait, short}) {
      if (upright !== portrait) { upright = portrait; drawLayout(print, upright); }
      const yaw = portrait ? Math.PI / 2 : 0;
      if (watching) {
        const r = short ? .36 : .45;
        return {yaw, pitch: -1.16, points: [[x - r, y + .03, z - r], [x + r, y + .03, z - r], [x - r, y + .03, z + r], [x + r, y + .03, z + r]]};
      }
      const left = PRINT.x + (portrait || short ? 0 : -.5), right = PRINT.x + PRINT.w;
      return {yaw, pitch: portrait ? -1.36 : short ? -1.3 : -1.1, points: [[left, TOP, PRINT.z], [right, TOP, PRINT.z], [left, TOP, PRINT.z + PRINT.d], [right, TOP, PRINT.z + PRINT.d]]};
    },
    setBets(bets) { pay.clear(); watching = false; marked.visible = false; drawBets(bets); },
    hover(spot) { cover(hover, spot); },
    // The place under a point on the table top, or null.
    spotAt(px, pz) {
      const u = (px - ORIGIN.x) / CELL.w, v = (pz - ORIGIN.z) / CELL.d;
      return LAYOUT_CELLS.find(cell => u >= cell.x && u < cell.x + cell.w && v >= cell.y && v < cell.y + cell.h)?.spot ?? null;
    },
    height: TOP,
    // The pocket the ball is lying in, worked out from where the ball really is on the rotor.
    pocket() {
      const a = (TAU - Math.atan2(ball.position.x, ball.position.z)) % TAU;
      return WHEEL[Math.floor(a / POCKET) % WHEEL.length];
    },
    get resting() { return ballRadius === REST.radius && ballHeight === REST.y; },
    show(pocket) { setBall(pocketAngle(pocket), REST.radius, REST.y); },
    record(pocket) { history.unshift(pocket); history.length = Math.min(history.length, 12); drawTote(tote, history); },
    play({pocket, bets, motion, sound}, onDone) {
      pay.clear();
      marked.visible = false;
      drawBets(bets);
      watching = motion;
      const target = pocketAngle(pocket), from = rotor.rotation.y;
      // The rotor stops with the winning number upright, on the far side from the player.
      const facing = upright ? -Math.PI / 2 : Math.PI;
      const spin = TAU * 2 + (((facing - target - from) % TAU) + TAU) % TAU, span = 5.2;
      const lead = TAU * 9;
      timeline.start(() => {
        cover(marked, String(pocket));
        if (bets.some(bet => bet.payout)) sound('win');
        if (!motion) drawBets(bets, true, 1);
        else {      // look at the number for a moment, then back to the felt for the chips
          pay.start();
          pay.at(1.1, () => { watching = false; });
          pay.tween(1.7, 1, u => drawBets(bets, true, easeOut(u)));
        }
        onDone();
      });
      timeline.at(.1, () => sound('spin'));
      timeline.tween(0, span, u => { rotor.rotation.y = from + spin * (u === 1 ? 1 : 1 - (1 - u) ** 1.9); });
      timeline.tween(0, span - .4, u => {
        // The ball runs the track against the rotor, drops, hops over the frets and rests.
        const angle = target + lead * (1 - easeOut(u)) * (1 - u * .18);
        const drop = Math.max(0, Math.min(1, (u - .56) / .2)), hop = Math.max(0, (u - .74) / .26);
        const radius = TRACK.radius + (REST.radius - TRACK.radius) * easeInOut(drop);
        const lift = hop > 0 && hop < 1 ? Math.abs(Math.sin(hop * Math.PI * 3.5)) * .045 * (1 - hop) ** 1.6 : 0;
        setBall(u === 1 ? target : angle, u === 1 ? REST.radius : radius + lift * .5, u === 1 ? REST.y : TRACK.y + (REST.y - TRACK.y) * drop + lift);
      });
      for (const [t, gain] of [[3.55, 1], [3.95, .8], [4.3, .6], [4.6, .4]]) timeline.at(t, () => sound('tick', gain));
    },
    update(dt) {
      timeline.update(dt);
      pay.update(dt);
    },
    settle() { timeline.finish(); pay.finish(); watching = false; hover.visible = false; },
  };
}
