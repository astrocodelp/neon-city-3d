// Where every business of the city is. This is the only place its address is written: doors, signs, bays,
// workers, both maps, the GPS list and the tests read it. The homes are in the list too. Pure data, no imports.
// File ids are never changed, saves hang on them. Names are in js/building-names.js.

/**
 * A front is 8 m of an existing facade. wall: the facade line; axis: the direction that crosses it; out: the way from
 * the wall to the street (-1 or 1); along: the middle of the front on the other axis. The door is 2 m before the wall.
 * bays: two painted places at the kerb; loading: the spot for goods in the alley of the block; old: the door before the move.
 */
export const FRONTS = {
  Neon_Casino: { x: -20.5, z: 61, wall: -18.5, axis: 'x', out: -1, along: 64, area: 'Neon Strip', sign: 'PRISM CASINO', color: 0xffbc64,
    bays: [[-22.5, 57.5], [-22.5, 64.5]], loading: [-16, 57], old: [-22.6, 15] },
  Daybreak_Market: { x: 76.9, z: -12, wall: 74.9, axis: 'x', out: 1, along: -12, area: 'Eastside', sign: 'DAYBREAK MARKET', color: 0xf8c875,
    bays: [[78.5, -15.5], [78.5, -8.5]], loading: [73, 0], old: [21.1, 36] },
  Sunburst_Market: { x: 46, z: 92, wall: 94, axis: 'z', out: -1, along: 46, area: 'Foundry Row', sign: 'SUNBURST MARKET', color: 0xffa04d,
    bays: [[42.5, 89.5], [49.5, 89.5]], loading: [55, 95] },
  Ionworks_Armory: { x: 75.5, z: -46, wall: 73.5, axis: 'x', out: 1, along: -46, area: 'The Harbor', sign: null, color: 0xf99572,
    bays: [[78.5, -49.5], [78.5, -42.5]], loading: [73, -55], old: [-20.1, -20] },
  Ironcomb_Barber: { x: -76.5, z: 44, wall: -74.5, axis: 'x', out: -1, along: 44, area: 'Old Town', sign: 'IRONCOMB BARBER', color: 0x95e4be,
    bays: [[-78.5, 40.5], [-78.5, 47.5]], loading: [-73, 56], old: [22.6, 10] },
  Prism_Strand_Salon: { x: -36, z: -66, wall: -38, axis: 'x', out: 1, along: -66, area: 'The Heights', sign: 'PRISM STRAND SALON', color: 0xff9fcb,
    bays: [[-33.5, -69.5], [-33.5, -62.5]], loading: [-39, -57], old: [-20.1, 34.5] },
  Meridian_Motors: { x: 92, z: 66, wall: 94, axis: 'x', out: -1, along: 66, area: 'Eastgate', sign: 'MERIDIAN MOTORS', color: 0xa6baff,
    bays: [], loading: [95, 57], old: [22.6, -18] },        // its kerb is the delivery kerb below
  Neon_Gym: { x: -132, z: 46, wall: -130, axis: 'x', out: -1, along: 46, area: 'Westgate', sign: 'NEON GYM', color: 0x7ce0ff,
    bays: [[-134.5, 42.5], [-134.5, 49.5]], loading: [-129, 55] },
  Underground_Fight_Club: { x: -92.5, z: -104, wall: -94.5, axis: 'x', out: 1, along: -104, area: 'The Void', sign: 'THE PIT', color: 0xff5a5a,
    bays: [[-89.5, -107.5], [-89.5, -100.5]], loading: [-95, -111] },
  Meridian_Bank: { x: 46, z: -131.5, wall: -129.5, axis: 'z', out: -1, along: 46, area: 'Skyline Row', sign: 'MERIDIAN BANK', color: 0x76ffcd,
    bays: [[42.5, -134.5], [49.5, -134.5]], loading: [55, -129] },
};
export const FRONT_WIDTH = 8;

// Places that stay in the middle of the city: contract tasks are in their rooms, or you live there.
const STAYS = {
  BEK_Studios: [0, 22], Nexus_Cafe: [10, 22], Neon_Bank: [10, 35], After_Dark_Nightclub: [-22.6, 10],
  Neon_Motors_Garage: [-22.6, -10], Police_Station: [-36, 10], Astrocode_HQ: [5.5, -92],
  Player_Apartment: [-22.6, 46], Skyline_Loft: [22.6, 46], Garden_Flat: [-22.6, -46], Switchback_Suite: [22.6, -46],
};

/** The letter on both maps. The same kind of place has the same letter; the name is there on a tap. */
export const MARKERS = {
  Player_Apartment: 'H', Skyline_Loft: 'L', Garden_Flat: 'G', Switchback_Suite: 'S',
  Daybreak_Market: 'M', Sunburst_Market: 'M', Prism_Strand_Salon: 'Y', Ironcomb_Barber: 'B', Ionworks_Armory: 'A', Meridian_Motors: 'V',
  Neon_Casino: 'C', Neon_Bank: '$', Meridian_Bank: '$', Neon_Gym: 'W', Underground_Fight_Club: 'F',
  BEK_Studios: 'I', Nexus_Cafe: 'E', After_Dark_Nightclub: 'D', Neon_Motors_Garage: 'X', Police_Station: 'P', Astrocode_HQ: 'O',
};

/** Cars you bought and never moved wait here, at the kerb of the dealer. The hauler stands round the corner. */
export const DELIVERY = {
  city: { x: 89.5, z: 57, heading: 0 }, ridge: { x: 89.5, z: 64, heading: 0 }, vector: { x: 89.5, z: 71, heading: 0 },
  dart: { x: 89.5, z: 50, heading: 0 }, volt: { x: 89.5, z: 45, heading: 0 }, hauler: { x: 102, z: 78.3, heading: -Math.PI / 2 },
};

/** Every door file, homes included. */
export const FILES = [...Object.keys(STAYS), ...Object.keys(FRONTS)];

/** { x, z } of the door. A file nobody knows is a mistake in the code, so it throws. */
export function spotOf(file) {
  if (Object.hasOwn(FRONTS, file)) return { x: FRONTS[file].x, z: FRONTS[file].z };
  if (!Object.hasOwn(STAYS, file)) throw new Error('no place called ' + file);
  const [x, z] = STAYS[file];
  return { x, z };
}

/** Where the sign board of a front hangs: `gap` metres before the wall, turned to the street. */
export function signPose(file, gap = 0.12) {
  const { wall, axis, out, along } = FRONTS[file];
  const at = wall + out * gap;
  return axis === 'x' ? { x: at, y: 4.6, z: along, turn: out * Math.PI / 2 } : { x: along, y: 4.6, z: at, turn: out > 0 ? 0 : Math.PI };
}
