// Riverside Park, west of Westgate, as plain numbers: where you can walk and drive, what is solid,
// where the lamps hang. js/park.js builds it. The street at z = 84 runs straight onto its gate, and
// it is the mirror image of the quay in the east (js/harbor-plan.js).
import { phase } from './city-layout.js';

export const PARK = { x0: -206, x1: -150.5, z0: 34, z1: 134 };
export const parkOpen = () => phase() === 1;

/** The two pieces of the ring wall that used to stand between the road and the grass. */
export const isParkWall = c => parkOpen() && Math.abs(c.x + 151) < 1 && c.hx < 1 && c.z > PARK.z0 && c.z < PARK.z1;

const box = (x, z, hx, hz, top = 1) => ({ x, z, hx, hz, top });
const between = (x0, x1, z0, z1, top = 1) => box((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, top);

// ---------- the edge along the road ----------
// A knee-high wall. Two gaps let cars into the parking lot, posts two metres apart keep them out of the gate.
export const KNEE = { x: -150.75, half: 0.25, top: 1.1 };
export const KNEE_WALLS = [[34, 44], [50, 62], [68, 77.5], [90.5, 134]];
export const GATE = { x: -151, z: 84, posts: [79, 81, 83, 85, 87, 89] };

// ---------- the parking lot, at the height of the road ----------
/** Where a car goes slowly: traffic and the speed limits read this. */
export const LOTS = [{ x0: -164.5, x1: -151, z0: 36, z1: 76 }];
export const LOT_ENTRANCES = [[44, 50], [62, 68]];         // along z, both on the ring road
export const BAYS = { x: -161.9, long: 5, wide: 2.8, z: [48, 50.8, 53.6, 62.4, 65.2, 68] };
export const LOT_WALLS = [[-165.25, -164.75, 34, 56], [-165.25, -164.75, 60, 76.45], [-165.25, -151, 75.95, 76.45], [-165.25, -151, 34.2, 35.9]];   // the last one is a hedge
export const LOT_POSTS = [57, 58.8];                       // people go through to the court, cars do not
export const LAMP_FEET = [42, 70];                         // two lamps of the ring road stand just inside the wall

// ---------- court, lake, deck, paths ----------
export const COURT = { x: -175, z: 58, w: 15, l: 28, hoops: [44.2, 71.8], rim: 3.05 };
export const LAKE = { x: -184, z: 108, rx: 15, rz: 18 };
export const LAKE_PATH = { inner: [17.4, 20.5], outer: [20, 23.2] };       // half axes of the loop round the lake
export const DECK = { x0: -189, x1: -179, z0: 86, z1: 89.6 };
export const WALK = { x0: PARK.x0 + 0.6, x1: PARK.x1, z0: 82, z1: 86 };    // from the gate to the river
/** Benches: [x, z, the way they face]. 0 looks along +z. */
export const BENCHES = [
  [-184, 52, Math.PI / 2], [-184, 64, Math.PI / 2], [-203.4, 78, -Math.PI / 2], [-203.4, 90, -Math.PI / 2],
  [-162.6, 100, -Math.PI / 2], [-162.6, 116, -Math.PI / 2],
];
/** Trees: [x, z, height, kind]. Kinds: 0 round, 1 tall, 2 willow by the water. */
export const TREES = [
  [-154.5, 94.5, 7.4, 0], [-154.8, 106, 8.6, 1], [-155.2, 118.5, 7.2, 0], [-154.6, 129.8, 8.2, 1], [-166, 131.2, 6.8, 0],
  [-202, 131, 7.6, 0], [-203.6, 97.6, 7.2, 2], [-172, 78.4, 6.8, 0], [-190.5, 75.5, 8.2, 1], [-191.5, 58, 7.4, 0],
  [-199.5, 66, 8.8, 1], [-190, 41, 7.4, 0], [-200.5, 47, 7, 2], [-168.8, 38.2, 7.8, 1],
];
/** Every lamp: [x, y, z, r, g, b, power]. The first eight stand on the paths, the last two over the court. */
const WARM = [1, 0.66, 0.34], COOL = [0.72, 0.86, 1];
export const PARK_LAMPS = [
  ...[[-157, 80.9], [-171, 87.2], [-196, 80.9], [-163.8, 108], [-172.4, 129.4], [-195.6, 129.4], [-204.4, 108], [-184, 80.9]].map(([x, z]) => [x, 4.1, z, ...WARM, 1]),
  [-183.4, 7.2, 58, ...COOL, 2.2], [-166.6, 7.2, 66, ...COOL, 2.2],
];

const round = n => Math.round(n * 10) / 10;
/** A point of the loop round the lake, in the middle of the path. */
export function lakePathAt(angle) {
  const [rx, rz] = [0, 1].map(i => (LAKE_PATH.inner[i] + LAKE_PATH.outer[i]) / 2);
  return [round(LAKE.x + rx * Math.cos(angle)), round(LAKE.z + rz * Math.sin(angle))];
}
/** Closed walks for people, in the form of js/ped-paths.js: round the lake, and from the gate to the river and
 * the court. `max` is how many of them the park holds, or everybody near the player would walk round the lake. */
export const PARK_LOOPS = !parkOpen() ? [] : [{ dir: 1, block: 'park', max: 8, pts: [
  -158, 85, -168, 85, ...Array.from({ length: 20 }, (_, i) => lakePathAt((-45 + i / 19 * 295) * Math.PI / 180)).flat(), -187, 83.4, -158, 83,
] }, { dir: 1, block: 'park', max: 5, pts: [
  -156, 85.5, -201, 85.5, -201, 77.5, -198.6, 77.5, -198.6, 82.6, -175.8, 82.6, -175.8, 73.6, -174.2, 73.6, -174.2, 82.6, -156, 82.6,
] }];

// The lake in boxes whose edges lie outside the ellipse everywhere: nobody steps into the water.
export function lakeSolids() {
  const cuts = [0, 6, 9, 11.5, 13.5, 15, 16.2, 17.2, LAKE.rz], out = [];
  cuts.slice(0, -1).forEach((from, i) => {
    const to = cuts[i + 1], hx = LAKE.rx * Math.sqrt(1 - (from / LAKE.rz) ** 2) + 0.1;
    if (!from) out.push(box(LAKE.x, LAKE.z, hx, to));
    else for (const s of [-1, 1]) out.push(box(LAKE.x, LAKE.z + s * (from + to) / 2, hx, (to - from) / 2));
  });
  return out;
}

/** Everything solid in the park, in the form of colliders.json. Low walls stop people and cars, not a look. */
export function parkColliders() {
  if (!parkOpen()) return [];
  return [
    ...KNEE_WALLS.map(([a, b]) => box(KNEE.x, (a + b) / 2, KNEE.half, (b - a) / 2, KNEE.top)),
    ...GATE.posts.map(z => box(KNEE.x, z, 0.03, 0.03)),
    ...LOT_WALLS.map(([x0, x1, z0, z1]) => between(x0, x1, z0, z1, 1.1)),
    ...LOT_POSTS.map(z => box(-165, z, 0.03, 0.03)),
    ...LAMP_FEET.map(z => box(-152.3, z, 0.12, 0.12, 6)),
    ...COURT.hoops.map(z => box(COURT.x, z, 0.3, 0.3, 4)),
    ...BENCHES.map(([x, z]) => box(x, z, 0.35, 1)),
    ...TREES.map(([x, z]) => box(x, z, 0.28, 0.28, 4)),
    ...PARK_LAMPS.map(([x, , z]) => box(x, z, 0.1, 0.1, 4)),
    ...lakeSolids(),
    // the river, then the rails at both ends, then the bank on both sides of the park
    between(-230.3, -205.7, 33.6, 134.4), between(-206.1, KNEE.x, 33.7, 34.3), between(-206.1, KNEE.x, 133.7, 134.3),
    between(-230.3, -229.4, -225, 33.6), between(-230.3, -229.4, 134.4, 225),
  ];
}
