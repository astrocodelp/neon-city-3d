// Engines, tyres and road noise, computed while they play: no files. Every class has its own voice.
//
//   saw f, square f/2, triangle 2f, noise around 6f ─► low-pass ─► engine ─┐
//   noise ─► band-pass + sine ─► tyres ────────────────────────────────────┤
//   noise ─► low-pass ─► road ─────────────────────────────────────────────┼─► voice ─► sfx bus of audio.js
//   noise ─► high-pass ─► air brake ───────────────────────────────────────┘
//
// f is the firing frequency of the engine. engineState() is pure and node-tested. Everything runs on
// the sfx bus, so volume, mute and a hidden page work by themselves. A voice that ends fades out and
// its nodes are thrown away: with nothing to hear there is nothing running.
import { specOf } from './vehicle-classes.js';
import { wear } from './car-wear.js';

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

// rpm: idle, where it shifts up and down, red line. mix: saw, sub, top, noise. dark, bright: low-pass
// in Hz at idle and flat out. squeal: tyre pitch, its sharpness, and the slip it starts at.
const voice = (cyl, [idle, up, down, red], gears, mix, [dark, bright], gain, [squeal, q, from], air = false) =>
  Object.freeze({ cyl, idle, up, down, red, gears, mix: Object.freeze(mix), dark, bright, gain, squeal, q, from, air });
export const VOICES = Object.freeze({
  compact: voice(3, [900, 5200, 2200, 6200], 5, [.5, .3, .15, .1], [560, 1900], .16, [1150, 7, .22]),
  sedan: voice(4, [800, 5000, 2000, 6200], 5, [.5, .35, .12, .08], [480, 1700], .16, [980, 7, .22]),
  taxi: voice(4, [780, 3800, 1600, 4800], 5, [.55, .4, .08, .16], [450, 1300], .17, [960, 7, .22]),
  suv: voice(6, [720, 4600, 1800, 5600], 5, [.45, .5, .1, .1], [420, 1400], .18, [820, 6, .2]),
  sports: voice(8, [950, 7200, 3600, 8200], 6, [.6, .4, .3, .1], [640, 3400], .19, [1250, 9, .28]),
  police: voice(8, [800, 5600, 2400, 6400], 5, [.5, .5, .15, .08], [480, 2100], .18, [1020, 7, .24]),
  motorcycle: voice(2, [1200, 8200, 4200, 10000], 6, [.7, .2, .35, .12], [800, 4000], .17, [1500, 10, .3]),
  ambulance: voice(5, [750, 3400, 1500, 4200], 5, [.5, .5, .06, .2], [380, 1200], .19, [760, 5, .18]),
  truck: voice(6, [600, 2200, 1100, 2700], 6, [.45, .6, .05, .3], [320, 950], .21, [560, 4, .16], true),
  fire: voice(8, [620, 2300, 1150, 2800], 6, [.45, .65, .05, .28], [320, 1200], .22, [540, 4, .16], true),
  bus: voice(6, [580, 2100, 1050, 2600], 5, [.4, .65, .04, .32], [300, 850], .21, [580, 4, .16], true),
});
export const voiceOf = vehicle => VOICES[specOf(vehicle).cls] ?? VOICES.sedan;
/** A heavy vehicle crashes lower, a motorcycle higher: play rate of the crash sample. */
export const crashRate = vehicle => clamp((1400 / specOf(vehicle).mass) ** .18, .7, 1.25);

const SHIFT = .15, HOLD = .4; // seconds without throttle in a gear change, and before the next one
export const newEngine = () => ({ rpm: 0, gear: 1, load: 0, shift: 0, hold: 0 });

/** One step of the engine: car is { speed, top, throttle: 0..1 }. Changes and returns `state`. */
export function engineState({ speed, top, throttle = 0 }, voice, dt, state) {
  const v = Math.abs(speed), { idle, up, down, red, gears } = voice;
  // Gears are spaced so that a change lands midway between the two shift points and never flutters.
  const step = (1 + down / up) / 2, reach = gear => top * step ** (gears - gear);
  state.shift = Math.max(0, state.shift - dt);
  state.hold = Math.max(0, state.hold - dt);
  if (speed < .3) state.gear = 1; // at rest and in reverse
  else if (!state.rpm) while (state.gear < gears && v > reach(state.gear)) state.gear++; // met on the move
  else if (!state.hold) {
    const rpm = up * v / reach(state.gear);
    const next = rpm >= up && state.gear < gears ? 1 : rpm < down && state.gear > 1 ? -1 : 0;
    if (next) { state.gear += next; state.shift = SHIFT; state.hold = HOLD; }
  }
  const open = state.shift ? 0 : clamp(throttle);
  // Held at top speed the engine is not working as hard as it does on the way there.
  state.load += (open * (1 - .45 * clamp((v / top - .8) / .2)) - state.load) * ease(12, dt);
  const first = reach(1), slipping = idle + open * .3 * (up - idle) * clamp(1 - v / first); // the clutch, moving off
  const rpm = clamp(Math.max(up * v / reach(state.gear), slipping), idle, speed < 0 ? up : red);
  state.rpm = state.rpm ? state.rpm + (rpm - state.rpm) * ease(5 + red / 1000, dt) : rpm;
  return state;
}

/** How hard the tyres complain, 0 to 1. slip is the angle of a slide; braking: the brakes are on. */
export function squealOf(voice, { slip = 0, braking = false, speed = 0 }) {
  const v = Math.abs(speed), brakes = braking ? .4 * clamp((v - 3) / 9) : 0;
  return v < 1.5 ? 0 : clamp((Math.max(Math.abs(slip), brakes) - voice.from) / .3);
}

const TICK = .045, SMOOTH = .05;           // seconds between two settings, and how fast they are reached
const HEAR = 28, LOOK_EVERY = .25;         // metres, seconds
const speedOf = c => c.v ?? c.speed ?? 0;

/**
 * Null when this browser cannot do it; js/ai-media.js then plays the two recorded loops.
 * update() may be called every frame: it returns at once until the next tick is due.
 */
export function createVehicleSound({ audio, random = Math.random }) {
  const out = audio.output('sfx'), ctx = out?.context;
  if (!ctx?.createOscillator || !ctx.createBuffer) return null;
  let noise;
  try {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0, seed = 7; i < data.length; i++) data[i] = (seed = Math.imul(seed, 1664525) + 1013904223 | 0) / 2147483648;
  } catch { return null; }

  // One vehicle's nodes. Its parameters glide, so nothing clicks, and it is thrown away at the end.
  function rig(v, mine) {
    const last = new Map(), sources = [];
    const join = (node, ...to) => { for (const t of to) node.connect(t); return node; };
    const gain = (value, to) => { const g = join(ctx.createGain(), to); g.gain.value = value; return g; };
    const filter = (type, frequency, q, to) => {
      const f = join(ctx.createBiquadFilter(), to);
      f.type = type; f.frequency.value = frequency; f.Q.value = q;
      return f;
    };
    const tone = (type, level, to) => {
      const o = join(ctx.createOscillator(), gain(level, to));
      o.type = type; sources.push(o);
      return o.frequency;
    };
    // The first value is set at once, while the voice is still silent.
    function set(param, value, smooth = SMOOTH) {
      const was = last.get(param);
      if (was !== undefined && Math.abs(value - was) <= Math.abs(was) * .004) return;
      if (was === undefined) param.value = value; else param.setTargetAtTime(value, ctx.currentTime, smooth);
      last.set(param, value);
    }
    const end = gain(0, out.destination), level = gain(0, end);
    const low = filter('lowpass', v.dark, .7, level), [saw, sub, top, rough] = v.mix;
    const notes = [[tone('sawtooth', saw, low), 1]];
    if (mine) notes.push([tone('square', sub, low), .5], [tone('triangle', top, low), 2]);
    const grit = gain(rough, low), band = filter('bandpass', 300, 1, grit), hissing = [band];
    let tyres, wail, road, air;
    if (mine) {
      tyres = gain(0, end); wail = tone('sine', .3, tyres);
      const scrub = filter('bandpass', v.squeal, v.q, gain(4, tyres)); // so narrow a band is weak by itself
      road = gain(0, end); air = gain(0, end);
      hissing.push(scrub, filter('lowpass', v.squeal * .6, .5, road), filter('highpass', 3000, .7, air));
    }
    const source = join(ctx.createBufferSource(), ...hissing);
    source.buffer = noise; source.loop = true; sources.push(source);
    source.onended = () => end.disconnect();
    for (const s of sources) s.start();
    const state = newEngine();
    let volume = 0;
    return {
      state,
      /** One tick: turn the engine to what the car does. */
      run(car, dt, hurt = 0) {
        engineState(car, v, dt, state);
        const rev = clamp((state.rpm - v.idle) / (v.up - v.idle)), work = .45 * rev + .55 * state.load * (.4 + .6 * rev);
        // A worn engine runs unevenly and now and then misses a stroke.
        const miss = hurt && random() < hurt * .3 ? .35 : 1;
        const f = state.rpm / 60 * v.cyl / 2 * (1 - hurt * .07 * random());
        for (const [param, factor] of notes) set(param, f * factor);
        set(band.frequency, f * 6);
        set(low.frequency, v.dark * (v.bright / v.dark) ** work);
        set(grit.gain, rough * (.5 + state.load + hurt));
        set(level.gain, v.gain * (.68 + .12 * rev + .2 * state.load) * miss, .03);
      },
      tyres(amount, v0) {
        set(tyres.gain, .16 * amount);
        if (amount) set(wail, v.squeal * (1 + .06 * Math.sin(ctx.currentTime * 31)));
        set(road.gain, .25 * clamp(v0 / 25, 0, 1.3), .1);
      },
      /** The brakes of a heavy vehicle let their air go. */
      sigh() {
        const t = ctx.currentTime;
        air.gain.setTargetAtTime(.09, t, .015);
        air.gain.setTargetAtTime(0, t + .08, .09);
      },
      volume(value, smooth = .1) {
        if (Math.abs(value - volume) < .004) return;
        volume = value;
        end.gain.setTargetAtTime(value, ctx.currentTime, smooth);
      },
      stop(smooth = SMOOTH) {
        end.gain.setTargetAtTime(0, ctx.currentTime, smooth);
        for (const s of sources) s.stop(ctx.currentTime + 9 * smooth);
      },
    };
  }

  let mine = null, car = null, rolled = false;
  let clock = ctx.currentTime, looked = -Infinity;
  const near = new Map(); // traffic car -> { r, v: its last speed, voice }

  function drive(vehicle) {
    if ((vehicle ?? null) === car) return;
    mine?.stop();
    car = vehicle ?? null; rolled = false;
    mine = car && rig(voiceOf(car), true);
  }
  function hush() {
    drive(null);
    for (const { r } of near.values()) r.stop();
    near.clear();
    looked = -Infinity;
  }
  // The nearest moving vehicles. One that is already heard keeps its voice until another is clearly closer.
  function choose(cars, at, most) {
    const best = [];
    if (at && most) for (const c of cars) {
      if (c === car || c.playerDriving) continue;
      const known = near.has(c), dx = c.x - at.x, dz = c.z - at.z, d = Math.hypot(dx, dz) - (known ? 4 : 0);
      if (d > HEAR || Math.abs(speedOf(c)) < (known ? .2 : .8)) continue;
      let i = best.length;
      while (i && best[i - 1].d > d) i--;
      if (i < most) { best.splice(i, 0, { c, d }); best.length = Math.min(best.length, most); }
    }
    for (const [c, { r }] of near) if (!best.some(b => b.c === c)) { r.stop(.07); near.delete(c); }
    for (const { c } of best) if (!near.has(c)) near.set(c, { r: rig(voiceOf(c), false), v: speedOf(c), voice: voiceOf(c) });
  }

  return {
    drive, stop: hush,
    get voices() { return near.size + (mine ? 1 : 0); },
    get engine() { return mine?.state ?? null; },
    /**
     * vehicle: the one the player drives, or null. forward, back, brake: what the player holds.
     * traffic: the city's cars, listener: { x, z }, voices: how many of them may be heard.
     * quiet: paused, indoors, in a menu. Everything fades out and stops.
     */
    update({ vehicle = null, forward = false, back = false, brake = false, traffic = [], listener = null, voices = 3, quiet = false } = {}) {
      const { master, sfx } = audio.volumes();
      if (quiet || !(master * sfx)) { if (mine || near.size) hush(); return; }
      const now = ctx.currentTime, dt = Math.min(.25, now - clock);
      if (vehicle !== car) drive(vehicle);
      else if (dt < TICK) return;
      clock = now;
      const loud = audio.speaking ? .6 : 1; // people come first
      if (mine) {
        const speed = car.speed || 0, v = Math.abs(speed), spec = specOf(car);
        const throttle = (speed < 0 ? back : forward) && !brake ? 1 : 0;
        const braking = car.braking ?? (brake || (speed < 0 ? forward : back));
        mine.run({ speed, top: car.maxSpeed || spec.top, throttle }, dt, wear(car.health));
        mine.tyres(squealOf(voiceOf(car), { slip: car.slip, braking, speed }), v);
        if (v > 3) rolled = true;
        else if (rolled && v < .3) { rolled = false; if (voiceOf(car).air) mine.sigh(); }
        mine.volume(loud);
      }
      if (!listener || now - looked >= LOOK_EVERY) { looked = now; choose(traffic, listener, voices); }
      for (const [c, n] of near) {
        const speed = speedOf(c), d2 = (c.x - listener.x) ** 2 + (c.z - listener.z) ** 2;
        n.r.run({ speed, top: specOf(c).traffic.top, throttle: speed > n.v + .02 ? .8 : .25 }, dt);
        n.v = speed;
        n.r.volume((mine ? .8 : 1.2) * loud * clamp(1.15 - d2 / (HEAR + 4) ** 2) / (1 + d2 / 60));
      }
    },
  };
}
