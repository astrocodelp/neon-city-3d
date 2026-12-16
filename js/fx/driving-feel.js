// Pure maths for the driving feel: FOV kick, speed lines and the speedometer.
export const SPEED_THRESHOLD = 18;   // m/s (65 km/h): below this there is no kick
export const SPEED_FULL = 30;        // m/s at which the effects reach their maximum
export const MAX_FOV_KICK = 11;      // degrees

const clamp01 = v => Math.max(0, Math.min(1, v));
const smoothstep = v => { v = clamp01(v); return v * v * (3 - 2 * v); };

// 0 at or below the threshold, 1 at SPEED_FULL (eased).
export function speedFactor(speed, threshold = SPEED_THRESHOLD, full = SPEED_FULL) {
  return smoothstep((Math.abs(speed) - threshold) / Math.max(0.001, full - threshold));
}
export const fovKick = (speed, max = MAX_FOV_KICK) => max * speedFactor(speed);
export const speedLineAlpha = (speed, max = 0.55) => max * speedFactor(speed);
export const toKmh = speed => Math.round(Math.abs(speed) * 3.6);
// Frame-rate independent exponential smoothing toward a target.
export const approach = (current, target, dt, rate = 6) => current + (target - current) * (1 - Math.exp(-rate * Math.max(0, dt)));
