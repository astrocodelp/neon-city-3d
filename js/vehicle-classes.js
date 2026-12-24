// What kind of vehicle each model is: size, weight, handling, crash and traffic numbers.
// Pure data and small helpers, no imports, so traffic, police, picture and sound can all share it.
// A vehicle without a known model gets NONE: the numbers every car had before there were classes.

// Metres, kg, seconds. L W H body, wb wheelbase, R wheel radius. For collisions a vehicle is `n` discs
// of radius `r`, evenly spaced from -half to +half along its middle line.
// top, reverse in m/s; accel, brake in m/s2; coast and steer are rates (1/s); grip scales the turning;
// tight is the smallest turning circle in metres (0: the grip alone decides); slide 0 cannot slide.
// tough scales the damage taken. laneW is the width with mirrors that traffic keeps free.
const sized = (cls, [L, W, H, wb, R, mass], [r, half, n, laneW], [accel, top, brake, reverse, coast], [grip, tight, slide, steer], tough,
  [acc, topSpeed, slow, fast, turnK, headway, gap]) => Object.freeze({
  cls, L, W, H, wb, R, mass, r, half, n, laneW, accel, top, brake, reverse, coast, grip, tight, slide, steer, tough,
  // pace: the share of the street's speed a driver wants, between slow and fast.
  traffic: Object.freeze({ acc, top: topSpeed, slow, fast, turnK, headway, gap }),
  discs: Object.freeze(Array.from({ length: n }, (_, i) => half * (2 * i / (n - 1) - 1))),
});

export const NONE = sized(null, [4.8, 1.84, 1.46, 2.8, .33, 1400], [1.1, 1.25, 3, 2.4],
  [12, 25, 30, 9, 1.25], [1, 0, 1, 10], 1, [2, 11, 1, 1, 1, 1.2, 2.5]);

const table = {
  compact: [[3.9, 1.74, 1.52, 2.47, .31, 1050], [.98, 1, 3, 2.04],
    [11.5, 23, 30, 8, 1.25], [1.04, 0, .9, 11], 1.1, [2.2, 16, .88, 1.04, 1, 1.2, 2.5]],
  sedan: [[4.7, 1.84, 1.46, 2.8, .33, 1400], [1.1, 1.25, 3, 2.14],
    [12, 25, 30, 9, 1.25], [1, 0, 1, 10], 1, [2, 16, .88, 1.04, 1, 1.2, 2.5]],
  suv: [[4.75, 1.95, 1.78, 2.82, .39, 2100], [1.1, 1.3, 3, 2.25],
    [10.5, 25, 27, 8, 1.2], [.92, 0, .85, 8.5], .85, [1.9, 16, .88, 1.02, .95, 1.3, 2.7]],
  sports: [[4.45, 1.94, 1.2, 2.66, .34, 1350], [1.08, 1.17, 3, 2.24],
    [16, 32, 34, 9, 1.1], [1.12, 0, 1.15, 12], 1.1, [3.2, 20, 1.05, 1.21, 1.15, 1, 2.5]],
  taxi: [[4.7, 1.84, 1.62, 2.8, .33, 1500], [1.1, 1.25, 3, 2.14],
    [11.5, 25, 29, 9, 1.25], [.98, 0, .95, 9.5], 1, [2.3, 17, .95, 1.1, 1.05, 1, 2.2]],
  police: [[4.75, 1.88, 1.62, 2.8, .34, 1750], [1.1, 1.25, 3, 2.18],
    [14, 29, 33, 9, 1.15], [1.08, 0, 1.1, 11], .85, [2.4, 17, .95, 1.05, 1.05, 1.2, 2.5]],
  motorcycle: [[2.2, .8, 1.15, 1.45, .31, 220], [.45, .65, 3, 1.1],
    [17, 31, 30, 3, 1.4], [1.1, 0, .6, 13], 1.5, [3.4, 19, 1, 1.18, 1.15, 1, 2.2]],
  ambulance: [[5.9, 2.1, 2.55, 3.6, .38, 3500], [1.1, 1.85, 4, 2.4],
    [9.5, 25, 26, 7, 1.1], [.82, 4.6, .5, 7], .75, [1.8, 15, .9, 1, .9, 1.4, 2.8]],
  truck: [[7.4, 2.3, 3.05, 4.2, .46, 7500], [1.2, 2.5, 5, 2.6],
    [6, 19, 20, 5, .9], [.7, 6.2, 0, 5], .55, [1.2, 12.5, .85, .98, .8, 1.6, 3]],
  fire: [[7.8, 2.4, 3.1, 4.3, .48, 11000], [1.22, 2.68, 5, 2.7],
    [7, 21, 21, 5, .9], [.7, 6.6, 0, 5], .5, [1.3, 13, .85, .98, .8, 1.6, 3]],
  bus: [[8.6, 2.4, 3.1, 4.6, .48, 9000], [1.25, 3.05, 5, 2.7],
    [5, 17, 18, 5, .9], [.66, 7, 0, 4.5], .55, [1.1, 11.5, .85, .95, .8, 1.6, 3]],
};
export const CLASSES = Object.freeze(Object.fromEntries(Object.entries(table).map(([cls, rows]) => [cls, sized(cls, ...rows)])));

// Saves, jobs and tests know the first seven names. noun is what prompts say.
export const MODELS = Object.freeze({
  NormalCar1: { cls: 'sedan', noun: 'sedan' },
  NormalCar2: { cls: 'sedan', noun: 'sedan' },
  SUV: { cls: 'suv', noun: 'SUV' },
  SportsCar: { cls: 'sports', noun: 'sports car' },
  SportsCar2: { cls: 'sports', noun: 'sports car' },
  Taxi: { cls: 'taxi', noun: 'taxi' },
  Cop: { cls: 'police', noun: 'police car' },
  Compact: { cls: 'compact', noun: 'compact' },
  Bike: { cls: 'motorcycle', noun: 'motorcycle' },
  BoxTruck: { cls: 'truck', noun: 'truck' },
  CityBus: { cls: 'bus', noun: 'bus' },
  Ambulance: { cls: 'ambulance', noun: 'ambulance' },
  FireTruck: { cls: 'fire', noun: 'fire engine' },
});

// Traffic car k is DECK[k % 32]. The first 8 show seven classes, the first 12 add police and bus, the
// first 20 have all eleven. Heavy ones are spread out: four in 20, six in 32.
export const DECK = Object.freeze([
  'NormalCar1', 'Compact', 'Taxi', 'SUV', 'Bike', 'SportsCar', 'BoxTruck', 'NormalCar2',
  'Cop', 'CityBus', 'Compact', 'SUV',
  'Ambulance', 'NormalCar1', 'Taxi', 'SportsCar2', 'Bike', 'Compact', 'FireTruck', 'SUV',
  'NormalCar2', 'Compact', 'Taxi', 'NormalCar1', 'BoxTruck', 'SportsCar', 'Bike', 'CityBus',
  'SUV', 'Compact', 'Taxi', 'NormalCar1',
]);

const LONG = 5.5; // metres; anything longer is reached and driven round differently
const known = model => (typeof model === 'string' && Object.hasOwn(MODELS, model) ? MODELS[model] : null);

/** The class numbers of a vehicle, or of nothing at all. Never throws. */
export const specOf = vehicle => CLASSES[known(vehicle?.model)?.cls] ?? NONE;
export const nounOf = vehicle => known(vehicle?.model)?.noun ?? 'car';
/** Weight and handling in words, for the dealer: "1,050 kg · quick steering". */
export function factsOf(vehicle) {
  const { mass, steer, tight } = specOf(vehicle);
  const handling = tight ? 'wide turns' : steer > 12 ? 'very quick steering' : steer > 10 ? 'quick steering' : steer < 9 ? 'steady steering' : 'easy steering';
  return `${mass.toLocaleString('en-US')} kg · ${handling}`;
}
/** Offsets of the collision discs along the vehicle, + is forward. Shared per class: do not change it. */
export const discs = vehicle => specOf(vehicle).discs;

/** The point of its middle line nearest to (x, z), written into `out`. Traffic has hx, hz, others a heading. */
export function axisPoint(vehicle, x, z, out) {
  const hx = vehicle.hx ?? Math.sin(vehicle.heading), hz = vehicle.hz ?? Math.cos(vehicle.heading);
  const { half } = specOf(vehicle);
  const t = Math.max(-half, Math.min(half, (x - vehicle.x) * hx + (z - vehicle.z) * hz));
  out.x = vehicle.x + t * hx; out.z = vehicle.z + t * hz;
  return out;
}

/** Distance from a disc of `a` to the middle line of `b` at which they touch: 2.18 m for two old cars. */
export const touchGap = (a, b) => Math.round((specOf(a).r + specOf(b).r - .02) * 1000) / 1000;

/** From how far the player may get in, measured from the vehicle's centre. */
export function interactionRadius(vehicle) {
  const { L } = specOf(vehicle);
  return L > LONG ? L / 2 + 1.9 : 4;
}

/** Where a driver may step out: left, right, behind, in front. */
export function exitOffsets(vehicle) {
  const { cls, L, W } = specOf(vehicle), sin = Math.sin(vehicle.heading), cos = Math.cos(vehicle.heading);
  const side = cls ? W / 2 + 1.78 : 2.7, end = cls ? L / 2 + 1.65 : 4;
  return [[-cos * side, sin * side], [cos * side, -sin * side], [-sin * end, -cos * end], [sin * end, cos * end]];
}

export const BOUNCE = .16; // share of the speed a car keeps, backwards, after a wall

/** Mass m1 runs into m2: the share of its speed it keeps, and the share the other one gets. */
export const impactShare = (m1, m2) => ({
  keep: Math.max(-BOUNCE, (m1 - BOUNCE * m2) / (m1 + m2)),
  push: m1 * (1 + BOUNCE) / (m1 + m2),
});

/** How a traffic car of this model drives. The id decides the driver, so no random number is used. */
export function driverOf(model, id) {
  const { cls, L, laneW, traffic: { acc, top, slow, fast, turnK, headway, gap } } = specOf({ model });
  return { cls, len: L, laneW, acc, top, pace: slow + (fast - slow) * ((id * .618034) % 1), turnK, headway, gap };
}
