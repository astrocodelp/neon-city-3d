import test from 'node:test';
import assert from 'node:assert/strict';
import { VOICES, voiceOf, engineState, newEngine, squealOf, crashRate, createVehicleSound } from '../js/vehicle-sound.js';
import { CLASSES, MODELS } from '../js/vehicle-classes.js';

const modelOf = cls => Object.keys(MODELS).find(m => MODELS[m].cls === cls);

test('every class has a voice, and vehicles of an unknown model get one too', () => {
  assert.deepEqual(Object.keys(VOICES).sort(), Object.keys(CLASSES).sort());
  assert.equal(voiceOf({ model: 'no-such-model' }), VOICES.sedan);
  assert.equal(voiceOf(null), VOICES.sedan);
  assert.ok(crashRate({ model: modelOf('truck') }) < crashRate({ model: modelOf('sedan') }));
  assert.ok(crashRate({ model: modelOf('sedan') }) < crashRate({ model: modelOf('motorcycle') }));
});

test('from rest to top speed the gears rise, the engine stays within its range and never flutters', () => {
  for (const [cls, voice] of Object.entries(VOICES)) for (const dt of [1 / 60, .05, .25]) {
    const top = CLASSES[cls].top, state = newEngine();
    let gear = 1, since = 9, changes = 0;
    const run = (seconds, speedAt, throttle, dir) => {
      for (let t = 0; t < seconds; t += dt) {
        engineState({ speed: speedAt(t), top, throttle }, voice, dt, state);
        since += dt;
        assert.ok(state.rpm >= voice.idle - 1e-6 && state.rpm <= voice.red + 1e-6, `${cls} ${state.rpm} rpm`);
        assert.ok(state.load >= 0 && state.load <= 1);
        if (state.gear !== gear) {
          assert.equal(Math.sign(state.gear - gear), dir, `${cls} gear ${gear} to ${state.gear}`);
          assert.ok(since >= .4 - dt, `${cls} changed gear after ${since} s`);
          gear = state.gear; since = 0; changes++;
        }
      }
    };
    run(12, t => top * Math.min(1, t / 10), 1, 1);
    assert.equal(gear, voice.gears, `${cls} reaches its last gear`);
    assert.ok(Math.abs(state.rpm - voice.up) < voice.up * .02, `${cls} ${state.rpm} rpm flat out`);
    const before = changes;
    run(5, t => top * (.6 + .01 * Math.sin(t * 9)), 0, -1);
    run(6, t => top * Math.max(0, .6 - t / 5), 0, -1);
    assert.equal(gear, 1, `${cls} is back in first at rest`);
    assert.ok(changes - before <= voice.gears - 1, `${cls} does not hunt between gears`);
    run(3, () => 0, 0, -1);
    assert.ok(state.rpm < voice.idle * 1.02);
  }
});

test('load follows the pedal, lets go during a gear change and eases off at top speed', () => {
  const v = VOICES.sedan, state = newEngine();
  for (let i = 0; i < 40; i++) engineState({ speed: 3, top: 25, throttle: 1 }, v, .05, state);
  assert.ok(state.load > .95);
  let least = 1;
  for (let i = 0; i < 12; i++) { engineState({ speed: 9, top: 25, throttle: 1 }, v, .05, state); least = Math.min(least, state.load); }
  assert.ok(least < .3, `throttle closes in the change: ${least}`);
  for (let i = 0; i < 90; i++) engineState({ speed: 25, top: 25, throttle: 1 }, v, .05, state);
  assert.ok(state.load < .7);
  // Met on the move: the right gear at once, no run through all of them.
  assert.ok(engineState({ speed: 20, top: 25, throttle: 0 }, v, .05, newEngine()).gear >= 3);
});

test('tyres: silent when rolling or standing, louder with the slide, and heavy brakes complain at speed only', () => {
  const v = VOICES.sedan;
  assert.equal(squealOf(v, { speed: 20 }), 0);
  assert.equal(squealOf(v, { speed: .5, slip: .5 }), 0);
  assert.ok(squealOf(v, { speed: 15, slip: .3 }) < squealOf(v, { speed: 15, slip: .45 }));
  assert.equal(squealOf(v, { speed: 3, braking: true }), 0);
  assert.ok(squealOf(v, { speed: 20, braking: true }) > .3);
});

// A context that records its nodes.
function fake() {
  const nodes = [], sources = [];
  const ctx = {
    currentTime: 0, sampleRate: 1000,
    createBuffer: (_c, n) => ({ data: new Float32Array(n), getChannelData() { return this.data; } }),
  };
  const param = () => ({ value: 0, sets: 0, setTargetAtTime(v, t, c) { assert.ok(Number.isFinite(v) && t >= ctx.currentTime && c > 0); this.value = v; this.sets++; } });
  const node = () => { const n = { gain: param(), frequency: param(), Q: param(), out: new Set(), connect(t) { assert.ok(t); n.out.add(t); }, disconnect() { n.out.clear(); n.gone = true; } }; nodes.push(n); return n; };
  const source = () => { const n = node(); sources.push(n); n.start = () => { n.live = true; }; n.stop = t => { n.live = false; n.until = t; n.onended?.(); }; return n; };
  Object.assign(ctx, { createGain: node, createBiquadFilter: node, createOscillator: source, createBufferSource: source });
  const volumes = { master: 1, sfx: 1 }, destination = {};
  const audio = { speaking: false, volumes: () => volumes, output: () => ({ context: ctx, destination }) };
  return { ctx, audio, volumes, sources, live: () => sources.filter(s => s.live).length, step(sound, state, seconds = .3) { for (let t = 0; t < seconds; t += .05) { ctx.currentTime += .05; sound.update(state); } } };
}
const car = (cls, at = {}) => ({ model: modelOf(cls), x: 0, z: 0, speed: 0, health: 100, ...at });

test('no audio, no sound object: the recorded loops take over', () => {
  assert.equal(createVehicleSound({ audio: { output: () => null } }), null);
});

test('leaving, pausing and turning the volume down stop every node, and coming back starts again', () => {
  const f = fake(), sound = createVehicleSound({ audio: f.audio });
  assert.equal(f.live(), 0);
  const vehicle = car('bus', { speed: 12 });
  f.step(sound, { vehicle, forward: true });
  assert.equal(f.live(), 5);
  for (const silence of [{ quiet: true, vehicle }, { vehicle: null }]) {
    f.step(sound, silence);
    assert.equal(f.live(), 0);
    assert.equal(sound.voices, 0);
    f.step(sound, { vehicle });
    assert.equal(f.live(), 5);
  }
  f.volumes.sfx = 0;
  f.step(sound, { vehicle });
  assert.equal(f.live(), 0);
  f.volumes.sfx = 1;
  f.step(sound, { vehicle });
  f.step(sound, { vehicle: car('sports') });
  assert.equal(f.live(), 5, 'another car replaces the voice');
  sound.stop();
  assert.equal(f.live(), 0);
  assert.ok(f.sources.every(s => s.until >= .3), 'after a fade');
});

test('traffic: the nearest moving cars, no more than asked, and never the car of the player', () => {
  const f = fake(), sound = createVehicleSound({ audio: f.audio });
  const mine = car('sedan', { v: 9 });
  const cars = [mine, ...[5, 9, 14, 20, 40].map(x => car('taxi', { x, v: 8 })), car('bus', { x: 2, v: 0 })];
  f.step(sound, { vehicle: mine, traffic: cars, listener: mine });
  assert.equal(sound.voices, 4);
  f.step(sound, { vehicle: mine, traffic: cars, listener: mine, voices: 1 });
  assert.equal(sound.voices, 2);
  f.step(sound, { traffic: cars, listener: { x: 0, z: 100 } });
  assert.equal(sound.voices, 0);
  f.step(sound, { traffic: cars, listener: null });
  assert.equal(f.live(), 0);
  // A car nearly as close does not take the voice over: no flutter between two of them.
  const pair = [car('taxi', { x: 8, v: 8 }), car('taxi', { x: -9, v: 8 })], started = () => f.sources.length;
  f.step(sound, { traffic: pair, listener: { x: 0, z: 0 }, voices: 1 });
  const n = started();
  f.step(sound, { traffic: pair, listener: { x: -1.5, z: 0 }, voices: 1 }, 1);
  assert.equal(started(), n);
});

test('an update between two ticks does nothing', () => {
  const f = fake(), sound = createVehicleSound({ audio: f.audio }), state = { vehicle: car('sedan', { speed: 10 }) };
  f.step(sound, state);
  const rpm = sound.engine.rpm;
  state.vehicle.speed = 14;
  for (let i = 0; i < 50; i++) sound.update(state);
  assert.equal(sound.engine.rpm, rpm);
});
