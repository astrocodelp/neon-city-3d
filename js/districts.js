// Where the story happens in the real city (metres). Pure data, shared by game.js and jobs.js.
export const DISTRICTS = [
  { name: 'Old Town', x: -50, z: 60, r: 50, danger: 1, theme: 'Residential, community', color: 0x4a4a6a },
  { name: 'Neon Strip', x: -10, z: 38, r: 26, danger: 2, theme: 'Entertainment, nightlife', color: 0xff2d7b },
  { name: 'The Harbor', x: 66, z: -72, r: 46, danger: 2, theme: 'Industrial, docks', color: 0x3a5a7a },
  { name: 'Downtown Core', x: 0, z: 0, r: 34, danger: 1, theme: 'Corporate, finance', color: 0x00d4ff },
  { name: 'The Heights', x: -56, z: -74, r: 40, danger: 1, theme: 'Elite, mansions', color: 0xb829dd },
  { name: 'Eastside', x: 56, z: 10, r: 44, danger: 3, theme: 'Working-class, markets', color: 0xffe156 },
  { name: 'The Void', x: -84, z: -84, r: 40, danger: 4, theme: 'Abandoned, black market', color: 0x2a0a2a },
];

/** The district whose centre is nearest among those containing (x, z), or null. */
export function districtAt(x, z) {
  let best = null, bestD = Infinity;
  for (const d of DISTRICTS) {
    const dd = Math.hypot(x - d.x, z - d.z);
    if (dd < d.r && dd < bestD) { best = d; bestD = dd; }
  }
  return best;
}

/** Nearest district centre (never null): every point of the map belongs to some district. */
export function nearestDistrict(x, z) {
  return districtAt(x, z) || DISTRICTS.reduce((b, d) => (Math.hypot(x - d.x, z - d.z) < Math.hypot(x - b.x, z - b.z) ? d : b));
}
