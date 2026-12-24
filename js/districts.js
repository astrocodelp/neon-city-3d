// Where the story happens in the real city (metres). Pure data, shared by game.js and jobs.js.
import { AREAS } from './city-layout.js';

export const DISTRICTS = [
  { name: 'Old Town', x: -50, z: 60, r: 50, danger: 1, theme: 'Residential, community', color: 0x4a4a6a },
  { name: 'Neon Strip', x: -10, z: 38, r: 28.5, danger: 2, theme: 'Entertainment, nightlife', color: 0xff2d7b },
  { name: 'The Harbor', x: 66, z: -72, r: 46, danger: 2, theme: 'Industrial, docks', color: 0x3a5a7a },
  { name: 'Downtown Core', x: 0, z: 0, r: 34, danger: 1, theme: 'Corporate, finance', color: 0x00d4ff },
  { name: 'The Heights', x: -56, z: -74, r: 40, danger: 1, theme: 'Elite, mansions', color: 0xb829dd },
  { name: 'Eastside', x: 56, z: 10, r: 44, danger: 3, theme: 'Working-class, markets', color: 0xffe156 },
  { name: 'The Void', x: -84, z: -84, r: 40, danger: 4, theme: 'Abandoned, black market', color: 0x2a0a2a },
];

// The districts round the core come from the city plan and are boxes. Their colours match the neon of their side.
const EDGE_COLORS = { 'Skyline Row': 0x4f8dff, 'Foundry Row': 0xff8a3c, Westgate: 0xffc46b, Eastgate: 0xff5fb4 };
export const OUTER_DISTRICTS = AREAS.map(a => ({
  name: a.name, x: (a.x0 + a.x1) / 2, z: (a.z0 + a.z1) / 2, box: a, danger: a.danger, theme: a.theme, line: a.line, color: EDGE_COLORS[a.name] ?? 0x66ccff,
}));
// The quay lies past the ring road, and it is still The Harbor.
const QUAY = { x0: 146, x1: 168, z0: -135, z1: -33 };
// So does the park, in Westgate.
const PARK = { x0: -207, x1: -146, z0: 33, z1: 135 };
const inBox = (x, z, b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;

/** The district at (x, z), or null: the nearest centre among the story circles, then the outer boxes. */
export function districtAt(x, z) {
  let best = null, bestD = Infinity;
  for (const d of DISTRICTS) {
    const dd = Math.hypot(x - d.x, z - d.z);
    if (dd < d.r && dd < bestD) { best = d; bestD = dd; }
  }
  if (best) return best;
  if (inBox(x, z, QUAY)) return DISTRICTS.find(d => d.name === 'The Harbor');
  if (inBox(x, z, PARK)) return OUTER_DISTRICTS.find(d => d.name === 'Westgate') ?? null;
  return OUTER_DISTRICTS.find(d => inBox(x, z, d.box)) ?? null;
}

const away = (x, z, d) => (d.box ? Math.hypot(Math.max(d.box.x0 - x, 0, x - d.box.x1), Math.max(d.box.z0 - z, 0, z - d.box.z1))
  : Math.max(0, Math.hypot(x - d.x, z - d.z) - d.r));
/** Nearest district (never null): every point of the map belongs to some district. */
export function nearestDistrict(x, z) {
  return districtAt(x, z) || [...DISTRICTS, ...OUTER_DISTRICTS].reduce((b, d) => (away(x, z, d) < away(x, z, b) ? d : b));
}
