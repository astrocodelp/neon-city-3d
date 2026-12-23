// What stands along the outer edge of the ring, as plain numbers: street lamps, a neon line over
// the wall and bollards where a street runs out on all four sides, and a far skyline where the city model has none (the north has its
// own). js/ring-edge.js builds it, tools/gen_city_lights.mjs lights the road with it.
import { phase } from './city-layout.js';
import { harborColliders, harborOpen, QUAY_LAMPS } from './harbor-plan.js';
import { PARK_LAMPS, parkColliders, parkOpen } from './park-plan.js';

const WALL = 151, TOP = 2.68;                              // the wall round the ring, see colliders.json
export const LAMP_COLOR = [0.02, 0.7, 1], LAMP_Y = 6;      // the same as the lamps in the model
export const SIDES = [
  { id: 'north', turn: 2, neon: [1, 0.1, 0.45] }, { id: 'east', turn: 1, neon: [0.45, 0.25, 1] },
  { id: 'south', turn: 0, neon: [0.02, 0.7, 1] }, { id: 'west', turn: 3, neon: [1, 0.45, 0.12] },
];

/** A place `along` the side and `out` from the city centre as [x, z]. Quarter turns from the south. */
export const place = ({ turn }, along, out) => [[along, out], [out, -along], [-along, -out], [-out, along]][turn];

/** The wall stands between the streets, 43.5 m a piece; a lamp stands behind each end and its middle. */
export const WALLS = [-112, -56, 0, 56, 112];
/** On the quay (js/harbor.js) there is no wall and nothing between the road and the sea. */
const isQuay = (side, along) => side.id === 'east' && along > 30 && harborOpen();
/** Riverside Park (js/park.js) is open too. `half` is half the width of the thing that would stand there. */
const isPark = (side, along, half = 0) => side.id === 'west' && along + half > 33 && along - half < 135 && parkOpen();
export function edgeLamps() {
  return SIDES.flatMap(side => WALLS.flatMap(w => [w - 14, w + 14]).map(along => {
    const [x, z] = place(side, along, WALL - 2.4);         // the arm reaches over the wall
    return { side, along, x, z };
  }));
}
export function edgeNeon() { return SIDES.flatMap(side => WALLS.filter(along => !isQuay(side, along) && !isPark(side, along)).map(along => ({ side, along, half: 21.6, out: WALL - 0.8, y: TOP - 0.12 }))); }

/** Bollards across the gaps between the walls: they stop cars, and people walk through. */
export function edgeBollards() {
  const gaps = [[-150, -135], [-89, -79], [-33, -23], [23, 33], [79, 89], [135, 150]];
  return SIDES.flatMap(side => gaps.flatMap(([from, to]) => {
    const count = Math.round((to - from) / 2);
    return Array.from({ length: count + 1 }, (_, i) => ({ side, along: from + (to - from) * i / count, out: WALL }));
  }));
}

/** Lights for city-lights.json: [x, y, z, r, g, b, power, kind], kind 0 neon and 1 lamp. */
export function edgeLights() {
  const round = n => Math.round(n * 10) / 10 + 0;
  return [
    ...edgeLamps().map(l => [round(l.x), LAMP_Y, round(l.z), ...LAMP_COLOR, 8.6, 1]),
    ...edgeNeon().flatMap(n => [-16, -8, 0, 8, 16].map(d => { const [x, z] = place(n.side, n.along + d, n.out); return [round(x), 2.6, round(z), ...n.side.neon, 5, 0]; })),
    ...(harborOpen() ? QUAY_LAMPS.filter(l => l[1] < 7).map(([x, y, z, r, g, b]) => [x, y, z, r, g, b, 6, 1]) : []),
    ...(parkOpen() ? PARK_LAMPS.map(([x, y, z, r, g, b]) => [x, y, z, r, g, b, 6, 1]) : []),
  ];
}

/**
 * Northern towers that arrive with their own tile, as [x0, x1, z0, z1, top]. Their neon roofs are in
 * the tile that is always there, so a stand-in a little smaller keeps the roofs from floating.
 */
export const STAND_INS = [
  [-87.8, -73.7, -176.9, -159.1, 30], [-65.3, -48.4, -177.3, -158.7, 72.5], [85.5, 100.5, -176.3, -159.7, 34.2],
  [-131.9, -114.5, -214.8, -199.2, 28.5], [-38.7, -24.2, -215.4, -198.6, 42], [107.9, 126, -214.6, -199.4, 58.5],
  [-111.3, -95.2, -255.2, -236.8, 61.8], [-38.2, -18, -255.6, -236.4, 34.8], [34.7, 52.4, -253.5, -238.5, 25.2], [81, 100.8, -255.8, -236.2, 39.2],
];

/** Far towers: { side, along, out, half, deep, top, roof }. Two rows, the far one taller. */
export function edgeTowers() {
  const sides = phase() === 1 ? ['east', 'south', 'west'] : phase() === 2 ? ['west'] : [];
  const wave = n => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); }; // the same city every time
  return SIDES.filter(s => sides.includes(s.id)).flatMap(side => [0, 1].flatMap(row => Array.from({ length: 13 }, (_, k) => {
    const n = side.turn * 100 + row * 40 + k, near = !row;
    return {
      side, along: -156 + k * 26 + wave(n) * 7 - 3.5 + row * 11, out: (near ? 171 : 210) + wave(n + 0.3) * 6,
      half: 7 + wave(n + 0.1) * 3, deep: 7 + wave(n + 0.2) * 3, top: Math.round((near ? 20 + wave(n + 0.4) * 34 : 36 + wave(n + 0.4) * 40) * 10) / 10,
      roof: wave(n + 0.5) > 0.6,
    };
  }))).filter(t => !isQuay(t.side, t.along + t.half) && !isPark(t.side, t.along, t.half));
}
/** The towers, the quay and the park as walls in the form of colliders.json, for whoever walks out past the bollards. */
export function edgeColliders() {
  return harborColliders().concat(parkColliders(), edgeTowers().map(({ side, along, out, half, deep, top }) => {
    const [x, z] = place(side, along, out), turned = side.turn % 2;
    return { x, z, hx: turned ? deep : half, hz: turned ? half : deep, top };
  }));
}
