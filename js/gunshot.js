// Gunshots, computed once per gun and then played from memory: a crack, the blast, a low punch and the
// echo between the buildings. Everybody's shots come through here; those of others by distance and side.
// The pure part (render) runs without Web Audio, so the tests can measure it.

// crack: the sharp first milliseconds. body: brightness of the blast in Hz, decay its length in seconds.
// low: the punch in Hz. tail: how long the street answers. zap: a trace of the neon in the energy guns.
export const SHOTS = {
  pulse: { crack: 1, body: 3600, decay: .045, low: 92, punch: .9, tail: .22, length: .8, zap: .16, gain: .72 },
  courier: { crack: 1.2, body: 4600, decay: .036, low: 108, punch: .75, tail: .19, length: .7, gain: .7 },
  nova: { crack: .9, body: 4200, decay: .03, low: 125, punch: .7, tail: .15, length: .55, zap: .12, gain: .6 },
  breaker: { crack: 1.4, body: 5400, decay: .04, low: 84, punch: .95, tail: .24, length: .75, gain: .66 },
  dusk: { crack: .8, body: 2500, decay: .1, low: 60, punch: 1.3, tail: .4, length: 1.2, gain: .9 },
  ion: { crack: 1, body: 3200, decay: .07, low: 70, punch: 1.1, tail: .32, length: 1, zap: .4, gain: .8 },
  marshal: { crack: 1.3, body: 3300, decay: .07, low: 68, punch: 1.2, tail: .34, length: 1.05, gain: .85 },
  bulwark: { crack: 1.2, body: 4700, decay: .046, low: 74, punch: 1.1, tail: .26, length: .8, gain: .68 },
  longshot: { crack: 1.6, body: 4400, decay: .1, low: 52, punch: 1.35, tail: .62, length: 1.9, gain: .95 },
};
SHOTS.officer = { ...SHOTS.courier, body: 3900, low: 98 };
SHOTS.helicopter = { ...SHOTS.breaker, body: 3400, low: 70, tail: .4, length: 1.1 };

// Small mechanical sounds: knocks of [start, Hz, decay, loudness, share of noise].
export const KNOCKS = {
  dry: { gain: .4, knocks: [[0, 2100, .006, 1, .5], [.028, 900, .01, .5, .4]] },
  hit: { gain: .6, knocks: [[0, 150, .045, 1, .55], [.004, 1500, .009, .6, .9]] },
  wall: { gain: .35, knocks: [[0, 2600, .012, 1, .8], [.018, 1300, .02, .5, .9], [.06, 3100, .01, .25, .8]] },
  reload: { gain: .5, knocks: [[.02, 1300, .012, .6, .5], [.07, 420, .03, .5, .6], [.52, 300, .035, .9, .5], [.535, 1700, .012, .7, .5], [.82, 1000, .02, .7, .7], [.9, 1900, .012, 1, .5], [.905, 260, .03, .7, .3]] },
};

const TAU = Math.PI * 2;
const ECHOES = [[.083, .2], [.151, .13], [.262, .08]]; // the walls across the street

export function render(id, rate = 48000, random = Math.random) {
  const shot = SHOTS[id];
  const out = shot ? blast(shot, rate, random) : knock(KNOCKS[id].knocks, rate, random);
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const fade = Math.round(rate * .03);
  for (let i = 0; i < out.length; i++) out[i] *= .95 / peak * Math.min(1, (out.length - i) / fade);
  return out;
}
function blast(shot, rate, random) {
  const out = new Float32Array(Math.round(rate * shot.length)), dry = new Float32Array(out.length);
  let slow = 0, one = 0, two = 0, dark = 0, phase = 0, sing = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, noise = random() * 2 - 1;
    slow += (noise - slow) * .35;
    const crack = (noise - slow) * Math.exp(-t / .0035) * shot.crack;
    const open = 1 - Math.exp(-TAU * (260 + shot.body * Math.exp(-t / .05)) / rate);
    one += (noise - one) * open; two += (one - two) * open;
    const body = two * 2.6 * Math.exp(-t / shot.decay);
    phase += TAU * shot.low * (1 + 2.4 * Math.exp(-t / .014)) / rate;
    const punch = Math.sin(phase) * Math.exp(-t / .06) * shot.punch;
    sing += TAU * (240 + 2100 * Math.exp(-t / .03)) / rate;
    const zap = shot.zap ? Math.sin(sing) * Math.exp(-t / .035) * shot.zap : 0;
    dry[i] = Math.tanh(2.4 * (crack + body + punch + zap)); // driven hard: loud without being long
    dark += (noise - dark) * (.03 + .09 * Math.exp(-t / .12));
    out[i] = dry[i] + dark * .9 * Math.min(1, t / .02) * Math.exp(-t / shot.tail);
  }
  for (const [delay, gain] of ECHOES) {
    const from = Math.round(delay * rate);
    let soft = 0;
    for (let i = from; i < out.length; i++) { soft += (dry[i - from] - soft) * .16; out[i] += soft * gain; }
  }
  return out;
}
function knock(list, rate, random) {
  const end = Math.max(...list.map(([at, , decay]) => at + decay * 7));
  const out = new Float32Array(Math.round(rate * (end + .03)));
  for (const [at, hz, decay, loud, rough] of list) {
    let low = 0;
    for (let i = Math.round(at * rate); i < out.length; i++) {
      const t = i / rate - at, noise = random() * 2 - 1;
      low += (noise - low) * Math.min(1, hz * 5 / rate);
      out[i] += loud * Math.exp(-t / decay) * (Math.sin(TAU * hz * t) * (1 - rough) + low * 1.6 * rough);
    }
  }
  return out;
}

/** How a shot sounds from there. Coordinates in metres, yaw of the camera. */
export function heard(from, ear, yaw) {
  const dx = from.x - ear.x, dz = from.z - ear.z, away = Math.hypot(dx, (from.y ?? 1.3) - 1.3, dz);
  const side = away ? (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / away : 0;
  return { gain: 1 / (1 + away / 16), dull: 700 + 15000 * Math.exp(-away / 22), delay: away / 343, pan: .8 * side };
}

/** output: () => { context, destination } | null, from js/audio.js. */
export function createGunshots(output) {
  const takes = new Map();
  let rate = 0, bus = null;
  function ready() {
    const out = output();
    if (!out) return null;
    if (bus?.context !== out.context || rate !== out.context.sampleRate) {
      takes.clear();
      rate = out.context.sampleRate;
      bus = out.context.createDynamicsCompressor(); // a firefight must not distort
      bus.threshold.value = -9; bus.ratio.value = 6; bus.attack.value = .002; bus.release.value = .12;
      bus.connect(out.destination);
    }
    return out.context;
  }
  function take(ctx, id) {
    if (!takes.has(id)) {
      const data = render(id, rate), buffer = ctx.createBuffer(1, data.length, rate);
      buffer.getChannelData(0).set(data);
      takes.set(id, buffer);
    }
    return takes.get(id);
  }
  return {
    /** Computes a sound ahead of its first use. */
    prepare(id) { const ctx = ready(); if (ctx && (SHOTS[id] || KNOCKS[id])) take(ctx, id); },
    /** where: from heard(); without it the sound is the player's own. */
    play(id, where = null, delay = 0) {
      const spec = SHOTS[id] || KNOCKS[id], ctx = spec && ready();
      if (!ctx) return false;
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = take(ctx, id);
      source.playbackRate.value = .96 + Math.random() * .08; // no two shots alike
      gain.gain.value = spec.gain * (.94 + Math.random() * .12) * (where?.gain ?? 1);
      let last = source;
      if (where) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass'; filter.frequency.value = where.dull;
        last = last.connect(filter);
        if (ctx.createStereoPanner) { const pan = ctx.createStereoPanner(); pan.pan.value = where.pan; last = last.connect(pan); }
      }
      last.connect(gain).connect(bus);
      source.onended = () => gain.disconnect();
      source.start(ctx.currentTime + delay + (where?.delay ?? 0));
      return true;
    },
  };
}
