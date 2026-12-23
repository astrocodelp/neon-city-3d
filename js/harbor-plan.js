// The quay at the sea edge, east of The Harbor, as plain numbers: where you can walk, what is solid,
// where the lamps hang. js/harbor.js builds it. The street at z = -84 runs straight onto it.
import { phase } from './city-layout.js';

export const QUAY = { x0: 150.5, x1: 166, z0: -134, z1: -34 };
export const WATER_Y = -0.06;                              // just over the ground plate of the city model
export const harborOpen = () => phase() === 1;            // the fairground stands here in phase 2

/** The two pieces of the ring wall that used to stand between the road and the sea. */
export const isHarborWall = c => harborOpen() && Math.abs(c.x - 151) < 1 && c.hx < 1 && c.z < -34 && c.z > -134;

// A knee-high wall along the road with three gaps. Posts two metres apart stop a car, not a person.
export const PARAPET = { x: 150.75, half: 0.25, top: 1.1 };
export const PARAPETS = [[-134, -115], [-109, -90.25], [-77.75, -59], [-53, -34]];
export const POSTS = [-113, -111, -89, -87, -85, -83, -81, -79, -57, -55];

export const CRANES = [{ z: -64, reach: 27 }, { z: -115, reach: 22 }];
export const CRANE_LEGS = { x: [154.8, 164.4], z: 4.6, half: 0.45 };
// Containers: [x, z, turned, level, colour]. A turned one lies across the quay.
const RED = 0xa8402f, BLUE = 0x2c5f8f, GREEN = 0x3f7a55, SAND = 0xb58b45, GREY = 0x6d7a86, PLUM = 0x6b3b66;
export const CONTAINERS = [
  [154.6, -131.6, 1, 0, BLUE], [154.6, -131.6, 1, 1, SAND], [161.2, -131.6, 1, 0, RED], [161.2, -131.6, 1, 1, RED], [161.2, -131.6, 1, 2, GREY],
  [154.6, -128.9, 1, 0, GREEN], [161.2, -128.9, 1, 0, PLUM], [161.2, -128.9, 1, 1, BLUE],
  [161.6, -100.4, 1, 0, SAND], [161.6, -93.6, 1, 0, GREY],                // room for one more between these two
  [154.8, -36.4, 1, 0, RED], [154.8, -36.4, 1, 1, GREEN], [161.4, -36.4, 1, 0, GREY], [161.4, -36.4, 1, 1, SAND], [161.4, -36.4, 1, 2, BLUE],
  [161.4, -39.2, 1, 0, GREEN], [161.4, -39.2, 1, 1, PLUM],
];
export const CONTAINER = { long: 6.06, wide: 2.44, high: 2.6 };
export const HUT = { x: 153.6, z: -99, hx: 1.6, hz: 2.6, top: 3.2 };   // the harbor master's office

/** Lamps of the quay: [x, y, z, r, g, b, power]. They light the deck, and the water mirrors them. */
export const QUAY_LAMPS = [
  ...[-122, -98, -74, -46].map(z => [165.2, 5.2, z, 1, 0.62, 0.28, 1]),
  [159.6, 19.5, -64, 1, 0.86, 0.62, 5], [159.6, 19.5, -115, 1, 0.86, 0.62, 5],
  [150.9, 6.4, -84, 0.1, 0.75, 1, 1.2],
  [176, 10, -94, 1, 0.78, 0.45, 1.5], [214, 3.2, -70, 1, 0.12, 0.1, 1.4], [252, 3.2, -98, 0.1, 1, 0.45, 1.4],
];

/** Everything solid on the quay, in the form of colliders.json. The last three keep people off the water. */
export function harborColliders() {
  if (!harborOpen()) return [];
  const box = (x, z, hx, hz, top) => ({ x, z, hx, hz, top }), { long, wide, high } = CONTAINER;
  return [
    ...PARAPETS.map(([a, b]) => box(PARAPET.x, (a + b) / 2, PARAPET.half, (b - a) / 2, PARAPET.top)),
    ...POSTS.map(z => box(PARAPET.x, z, 0.03, 0.03, 1)),
    ...CRANES.flatMap(c => CRANE_LEGS.x.flatMap(x => [-1, 1].map(s => box(x, c.z + s * CRANE_LEGS.z, CRANE_LEGS.half, CRANE_LEGS.half, 20)))),
    ...CONTAINERS.filter(c => c[3] === 0).map(([x, z, turned]) => box(x, z, (turned ? long : wide) / 2, (turned ? wide : long) / 2, high)),
    box(HUT.x, HUT.z, HUT.hx, HUT.hz, HUT.top),
    box(QUAY.x1, -84, 0.3, 50.4, 1), box(158.3, QUAY.z0, 7.8, 0.3, 1), box(158.3, QUAY.z1, 7.8, 0.3, 1),
    box(150.75, -198, 0.25, 64, 1), box(183, -33.6, 17, 0.3, 1),
  ];
}
