// What kind of street is where, how fast traffic drives there and from which speed the player gets a
// ticket. Pure, so traffic, tickets, the HUD and the tests share one answer. All speeds in m/s.
import { projectToRoad, verticalAt, horizontalAt } from './city-layout.js';

export const STREET = Object.freeze({ ring: 16, centre: 10, homes: 7.5, parking: 3.5 });
export const JUNCTION = 8.5;      // straight on through a junction
export const RING_THROUGH = 15;   // the same along the ring
export const BUSY = 0.8;          // share of the street's speed where people crowd
const TICKET = Object.freeze({ ring: 20, centre: 16, homes: 13, parking: 8 });
const RING = 140, HOMES = 95;     // the ring's lines; homes lie further out than this along x

// Streets with their middle in one of these are crowded: the four round the clubs of the Neon Strip.
export const CROWDED = [{ x0: -30, x1: 30, z0: 26, z1: 86 }];
// Parking lots: { x0, x1, z0, z1 } each. City traffic has no lane there, so this is for the player.
export const LOTS = [];

const within = (list, x, z) => list.some(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);
const typeAt = (vertical, line, middleX) => (Math.abs(line) === RING ? 'ring' : Math.abs(vertical ? line : middleX) > HOMES ? 'homes' : 'centre');

/** 'ring', 'homes' or 'centre' for a stretch between two junctions. */
export function streetType({ from, to }) {
  const vertical = from.x === to.x;
  return typeAt(vertical, vertical ? from.x : from.z, (from.x + to.x) / 2);
}

/** How fast traffic drives on that stretch. */
export function limitOf(edge) {
  const { from, to } = edge;
  return STREET[streetType(edge)] * (within(CROWDED, (from.x + to.x) / 2, (from.z + to.z) / 2) ? BUSY : 1);
}

/** The kind of street at a place. In a junction the faster street counts, off the road the nearest. */
export function streetAt(x, z) {
  if (within(LOTS, x, z)) return 'parking';
  // Stretches with their middle beyond HOMES start at the junctions of x = 84.
  const middle = Math.abs(x) > 84 ? 112 : 0;
  const v = verticalAt(x, z), h = horizontalAt(x, z);
  const a = v === undefined ? null : typeAt(true, v, 0), b = h === undefined ? null : typeAt(false, h, middle);
  if (a && b) return TICKET[a] > TICKET[b] ? a : b;
  if (a || b) return a || b;
  const near = projectToRoad({ x, z });
  return typeAt(near.axis === 'z', near.at, middle);
}

/** Above this speed the police write a ticket. */
export const limitAt = (x, z) => TICKET[streetAt(x, z)];
