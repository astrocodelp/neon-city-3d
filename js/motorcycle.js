// What makes a motorcycle different from a car: it turns by leaning, and its rider can come off.
// Pure rules, no three.js. js/game.js wires them; js/vehicle-fleet.js draws the lean and the fallen bike.

export const isBike = vehicle => vehicle?.model === 'Bike';

const PULL = 14.7;         // m/s2 with which a leaning bike turns: more than gravity, a street is narrow
export const LEAN = .87;   // radians, about 50 degrees: as far as it goes over
const UPRIGHT = .35;       // share of the brakes that is lost at full lean
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

/** One step of the lean, + is left. It takes time to throw a bike over, more so when it is fast. */
export function leanStep(bike, steer, dt) {
  const v = Math.abs(bike.speed), want = clamp(steer, -1, 1) * LEAN * Math.min(1, v / 4);
  bike.lean = (bike.lean || 0) + (want - (bike.lean || 0)) * (1 - Math.exp(-10 / (1 + v * .02) * dt));
  if (Math.abs(bike.lean) < 1e-4) bike.lean = 0;
  return bike.lean;
}

/** Turning rate in rad/s: at a walk the handlebar decides (`bar`), at speed only the lean does. slide: how much a sliding rear wheel adds. */
export function leanTurn(bike, bar, slide = 1) {
  const v = Math.abs(bike.speed), most = slide * PULL * Math.tan(Math.abs(bike.lean || 0)) / Math.max(v, 1);
  if (v < 4) return bar;
  // Straightening up from one side while the bar already points to the other: the lean still leads.
  return Math.sign(bike.lean || 0) * Math.sign(bike.speed || 1) * Math.min(most, Math.max(Math.abs(bar), most * .5));
}

/** The stick that rides to a point `off` radians to the left and `far` metres away. */
export const leanFor = (bike, off, far) => Math.atan(2 * bike.speed ** 2 * Math.sin(off) / far / PULL) / LEAN;

/** What the brakes still do while it leans. */
export const leanBrake = bike => 1 - UPRIGHT * Math.min(1, Math.abs(bike.lean || 0) / LEAN);

const HOLDS = 6, THROWN = 14; // m/s: below the first a rider always stays on, from the second never
/** Does this crash throw the rider off? Along a wall it is easier to stay on. */
export function throwsRider(impact, { scrape = false, random = Math.random } = {}) {
  const hard = scrape ? impact * .6 : impact;
  return hard > HOLDS && random() < (hard - HOLDS) / (THROWN - HOLDS);
}
/** Health the player loses by it, on top of the crash. */
export const fallDamage = impact => Math.round(clamp(3 + (impact - HOLDS) * .8, 3, 22));

/** The bike goes on without its rider: over on one side, sliding the way it went. */
export function tipOver(bike, vx, vz, side = 1) {
  bike.fallen = side < 0 ? -1 : 1; bike.speed = 0; bike.lean = 0;
  if (Math.hypot(vx, vz) > .5) bike.push = { vx, vz };
  return bike;
}

const DOWN = .28, LIE = 1, UP = 1.9; // seconds
/** How far the thrown player's eyes are down, 0 to 1, t seconds after the fall; null when they stand again. */
export function tumbleAt(t) {
  if (t >= UP) return null;
  const k = t < DOWN ? t / DOWN : t < LIE ? 1 : 1 - (t - LIE) / (UP - LIE);
  return k * k * (3 - 2 * k);
}

/** Who of the crowd becomes the rider that fell: the furthest walker nobody needs or sees. */
export function spareWalker(people, player, seen, near = 25) {
  let best = null, far = near;
  for (const p of people) {
    if (p.police || p.incapacitated || p.dead || p.intent || p.duty || p.ticketing || p.def || !p.route) continue;
    const { x, z } = p.holder.position, d = Math.hypot(x - player.x, z - player.z);
    if (d > far && !seen(p)) { best = p; far = d; }
  }
  return best;
}
