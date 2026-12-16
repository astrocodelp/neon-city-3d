// Trauma-based camera shake. Trauma (0..1) is added by events and decays linearly; the visible
// shake grows with trauma squared so small hits are subtle and big crashes are violent.
// Everything here is pure maths except createCameraShake, which just holds one number.
export const SHAKE = { decayPerSecond: 1.7, maxYaw: 0.03, maxPitch: 0.026, maxRoll: 0.022, frequency: 19 };

export const addTrauma = (trauma, amount) => Math.min(1, Math.max(0, trauma + Math.max(0, amount)));
export const decayTrauma = (trauma, dt, rate = SHAKE.decayPerSecond) => Math.max(0, trauma - rate * Math.max(0, dt));
export const shakeMagnitude = trauma => trauma * trauma;

// Smooth deterministic noise in [-1, 1] from a few incommensurate sines.
const noise = (t, seed) => (Math.sin(t * 1.0 + seed) + Math.sin(t * 2.3 + seed * 1.7) * 0.5 + Math.sin(t * 4.1 + seed * 0.6) * 0.25) / 1.75;

// Radian offsets to add to the camera's yaw, pitch and roll.
export function sampleShake(trauma, time, cfg = SHAKE) {
  const m = shakeMagnitude(trauma);
  if (m <= 0) return { yaw: 0, pitch: 0, roll: 0 };
  const t = time * cfg.frequency;
  return { yaw: cfg.maxYaw * m * noise(t, 1.3), pitch: cfg.maxPitch * m * noise(t, 7.9), roll: cfg.maxRoll * m * noise(t, 4.2) };
}

export function createCameraShake({ reduced = () => false, cfg = SHAKE } = {}) {
  let trauma = 0, time = 0;
  return {
    add(amount) { if (!reduced()) trauma = addTrauma(trauma, amount); },
    // Advance and return this frame's offset (zero while motion is reduced).
    update(dt) {
      time += dt;
      trauma = decayTrauma(trauma, dt, cfg.decayPerSecond);
      return reduced() ? { yaw: 0, pitch: 0, roll: 0 } : sampleShake(trauma, time, cfg);
    },
    get trauma() { return trauma; },
    reset() { trauma = 0; },
  };
}
