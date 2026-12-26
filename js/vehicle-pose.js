// How a vehicle sits on its wheels: they turn and steer, the body leans out of a bend, dips under the
// brakes and settles. Pure numbers, no three.js. The body frame is x forward, y up, z to the right.
//   roll   about x, + the right side goes down        pitch  about z, + the nose goes up
//   steer  about y, + the front wheels point left     spin   radians rolled      heave  metres up

const SPRING = 9, DAMP = 0.5;                  // of the body on its springs: rad/s, and how fast it calms down
const FAST = 2;                                // m/s; slower than this the steering angle is not read from the path
export const SUSPENSION = Object.freeze({
  //          roll per m/s2, most, pitch per m/s2, most, furthest a wheel moves
  compact: [.007, .07, .0035, .045, .07], sedan: [.006, .06, .003, .04, .07], taxi: [.006, .06, .003, .04, .07],
  police: [.005, .05, .0028, .035, .06], suv: [.009, .09, .004, .055, .1], sports: [.0035, .035, .002, .025, .04],
  ambulance: [.01, .09, .004, .05, .09], truck: [.008, .075, .003, .035, .08], fire: [.008, .075, .003, .035, .08],
  bus: [.008, .075, .003, .035, .08], motorcycle: [0, .87, .007, .11, .05],
});
const clamp = (n, most) => Math.max(-most, Math.min(most, n));

export const createPose = () => ({ spin: 0, rear: 0, steer: 0, roll: 0, pitch: 0, heave: 0, rollV: 0, pitchV: 0, kick: 0, kickV: 0, way: 0 });

/** A spring with a damper, solved exactly, so 30 and 120 pictures a second end in the same place. */
function settle(pose, key, target, dt) {
  const w = SPRING, z = DAMP, wd = w * Math.sqrt(1 - z * z), fade = Math.exp(-z * w * dt), x = pose[key] - target, v = pose[key + 'V'];
  const c = Math.cos(wd * dt), s = Math.sin(wd * dt) / wd;
  pose[key] = target + fade * (x * c + (v + z * w * x) * s);
  pose[key + 'V'] = fade * (v * c - (z * w * v + w * w * x) * s);
}

/**
 * input: v m/s, a m/s2, turn rad/s (+ left), steer (the player's stick, or null), slide 0 to 1,
 * bump: a jolt in metres, still: true for reduced motion.
 */
export function stepPose(pose, { v = 0, a = 0, turn = 0, steer = null, slide = 0, bump = 0, still = false }, spec, dt) {
  if (!(dt > 0)) return pose;
  const bike = spec.cls === 'motorcycle', [k, mostRoll, q, mostPitch, travel] = SUSPENSION[spec.cls] ?? SUSPENSION.sedan, calm = still ? .4 : 1;
  pose.spin += v / spec.R * dt;
  if (slide <= .6) pose.rear += v / spec.R * dt;                       // the handbrake holds the rear wheels
  const speed = Math.max(Math.abs(v), FAST) * (v < 0 ? -1 : 1), most = spec.L > 7 ? .75 : .55;
  let angle = Math.atan(spec.wb * turn / speed);
  if (steer !== null) { const slow = Math.max(0, 1 - Math.abs(v) / 6); angle += (steer * .5 - angle) * Math.max(slow, .35); }
  pose.steer += (clamp(angle, most) - pose.steer) * (1 - Math.exp(-10 * dt));
  const lean = bike ? -clamp(Math.atan(v * turn / 14.7), mostRoll) : clamp(v * turn * k, mostRoll);
  settle(pose, 'roll', lean * calm, dt);
  settle(pose, 'pitch', clamp(a * q, mostPitch) * calm, dt);
  if (bump) pose.kickV += bump * SPRING * 2;
  settle(pose, 'kick', 0, dt);
  pose.kick = clamp(pose.kick, travel);
  pose.way += Math.abs(v) * dt;
  const shake = still ? 0 : .012 * Math.min(1, Math.abs(v) / 20);
  pose.heave = pose.kick * calm + shake * (Math.sin(pose.way * 1.7) * .6 + Math.sin(pose.way * 4.1) * .4);
  return pose;
}
