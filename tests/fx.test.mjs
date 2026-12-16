import test from 'node:test';
import assert from 'node:assert/strict';
import { addTrauma, decayTrauma, shakeMagnitude, sampleShake, createCameraShake, SHAKE } from '../js/fx/camera-shake.js';
import { speedFactor, fovKick, speedLineAlpha, toKmh, approach, SPEED_THRESHOLD, MAX_FOV_KICK } from '../js/fx/driving-feel.js';
import { createCountUp } from '../js/fx/count-up.js';

test('trauma is clamped, decays linearly to zero and never goes negative', () => {
  assert.equal(addTrauma(0.8, 0.5), 1);
  assert.equal(addTrauma(0.2, -1), 0.2, 'negative adds are ignored');
  assert.ok(Math.abs(decayTrauma(1, 0.25, 2) - 0.5) < 1e-12);
  assert.equal(decayTrauma(0.1, 10), 0);
  let t = 1; let frames = 0;
  while (t > 0) { t = decayTrauma(t, 1 / 60); frames++; }
  assert.ok(Math.abs(frames / 60 - 1 / SHAKE.decayPerSecond) < 0.05, 'decay time matches 1 / rate');
});

test('shake grows with trauma squared and is bounded by the configured maxima', () => {
  assert.equal(shakeMagnitude(0.5), 0.25);
  assert.deepEqual(sampleShake(0, 3), { yaw: 0, pitch: 0, roll: 0 });
  let peak = 0;
  for (let i = 0; i < 2000; i++) {
    const s = sampleShake(1, i / 60);
    assert.ok(Math.abs(s.yaw) <= SHAKE.maxYaw && Math.abs(s.pitch) <= SHAKE.maxPitch && Math.abs(s.roll) <= SHAKE.maxRoll);
    peak = Math.max(peak, Math.abs(s.yaw));
  }
  assert.ok(peak > SHAKE.maxYaw * 0.5, 'full trauma really moves the camera');
  const small = Math.max(...Array.from({ length: 500 }, (_, i) => Math.abs(sampleShake(0.3, i / 60).yaw)));
  assert.ok(small < peak * 0.2);
});

test('createCameraShake honours reduced motion and settles to rest', () => {
  let reduced = true;
  const s = createCameraShake({ reduced: () => reduced });
  s.add(1);
  assert.equal(s.trauma, 0, 'no trauma is recorded while reduced motion is on');
  assert.deepEqual(s.update(0.016), { yaw: 0, pitch: 0, roll: 0 });
  reduced = false;
  s.add(0.9);
  assert.ok(Math.abs(s.update(0.016).yaw) + Math.abs(s.update(0.016).pitch) > 0);
  for (let i = 0; i < 200; i++) s.update(1 / 30);
  assert.equal(s.trauma, 0);
  assert.deepEqual(s.update(0.016), { yaw: 0, pitch: 0, roll: 0 });
});

test('FOV kick and speed lines start above 18 m/s and saturate', () => {
  assert.equal(SPEED_THRESHOLD, 18);
  assert.equal(speedFactor(0), 0);
  assert.equal(speedFactor(18), 0);
  assert.equal(fovKick(17.9), 0);
  assert.equal(speedLineAlpha(10), 0);
  assert.ok(fovKick(22) > 0 && fovKick(22) < fovKick(27));
  assert.equal(fovKick(60), MAX_FOV_KICK);
  assert.equal(fovKick(-30), MAX_FOV_KICK, 'reversing fast counts too');
  assert.ok(speedLineAlpha(24) > 0 && speedLineAlpha(24) <= 0.55);
  assert.equal(toKmh(10), 36);
  assert.equal(toKmh(-10), 36);
});

test('approach converges without overshoot and is frame-rate independent', () => {
  let a = 0, b = 0;
  for (let i = 0; i < 60; i++) a = approach(a, 10, 1 / 60);
  for (let i = 0; i < 30; i++) b = approach(b, 10, 1 / 30);
  assert.ok(Math.abs(a - b) < 1e-9);
  assert.ok(a < 10);
});

test('count-up animates gains, snaps losses and accumulates a floating +$X', () => {
  const c = createCountUp({ duration: 1000, popMs: 1500 });
  assert.deepEqual(c.update(500, 0), { display: 500, gain: 0, popping: false }, 'first value is shown as is');
  let r = c.update(600, 100);
  assert.equal(r.gain, 100); assert.equal(r.popping, true);
  assert.ok(r.display >= 500 && r.display < 600, 'counting, not jumped');
  r = c.update(600, 600); assert.ok(r.display > 500 && r.display < 600);
  r = c.update(600, 1100); assert.equal(r.display, 600);
  r = c.update(660, 1200);
  assert.equal(r.gain, 160, 'gains inside the pop window accumulate');
  r = c.update(660, 1200 + 1600);
  assert.equal(r.display, 660); assert.equal(r.popping, false); assert.equal(r.gain, 0);
  r = c.update(560, 3000);
  assert.equal(r.display, 560, 'spending snaps');
  assert.equal(r.gain, 0);
});
