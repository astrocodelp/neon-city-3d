// Web Audio mixer for Neon City's AI-generated audio (assets/ai/manifest.json) and the songs in assets/radio.
//
//   master ─┬─ sfx
//           ├─ voice ◄── radio FX (bandpass + grit) for dispatch calls
//           └─ duck ─┬─ music      (ducked while a voice line plays)
//                    ├─ ambience
//                    └─ radio      (car radio: music and DJ segments)
//
// Nothing loads until the manifest is first needed, and each clip is fetched and decoded on first
// play, so voices cost no bandwidth until they are heard. The AudioContext is created by unlock(),
// which must run inside a user gesture (browser autoplay policy). Before that, play() is a no-op.
// Volumes persist in localStorage. The pure parts (volumes, voice queue) are unit-tested.

export const BUSES = ['master', 'music', 'sfx', 'ambience', 'voice', 'radio'];
export const DEFAULT_VOLUMES = { master: 0.9, music: 0.5, sfx: 0.8, ambience: 0.45, voice: 1, radio: 0.7 };
export const STORE_KEY = 'neon-city-audio-v1';
export const DUCK_LEVEL = 0.28;
export const PRIORITY = { dialogue: 4, brief: 3, narrative: 2, dispatch: 2, bark: 1 };

const clamp01 = v => Math.max(0, Math.min(1, Number(v)));

// Where the browser blocks site data, even reading the property throws.
function browserStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function readVolumes(storage) {
  let saved;
  try { saved = JSON.parse(storage?.getItem(STORE_KEY) || '{}') || {}; } catch { saved = {}; }
  const out = { ...DEFAULT_VOLUMES };
  for (const bus of BUSES) if (Number.isFinite(Number(saved[bus])) && saved[bus] !== null) out[bus] = clamp01(saved[bus]);
  return out;
}
export function writeVolumes(storage, volumes) {
  try { storage?.setItem(STORE_KEY, JSON.stringify(volumes)); return true; } catch { return false; }
}

// Manifest helpers: ids are stable (see js/voice-script.js and tools/ai-asset-spec.mjs).
export function assetEntry(manifest, id) { return manifest?.assets?.[id] || null; }
export function assetsOfType(manifest, type) {
  return Object.entries(manifest?.assets || {}).filter(([, a]) => a.type === type).map(([id, a]) => ({ id, ...a }));
}

// Voice queue. play(id, item) returns { done: Promise, stop() }. Higher priority interrupts lower;
// a bark is dropped rather than queued when anything is already speaking.
export function createVoiceQueue({ play, onDuck = () => {}, onLine = () => {}, onIdle = () => {}, max = 4 }) {
  const queue = [];
  let current = null, handle = null;
  const rank = item => PRIORITY[item.priority] ?? 2;
  function say(item) {
    const next = { priority: 'narrative', ...item, ids: [].concat(item.ids || []).filter(Boolean) };
    if (!next.ids.length) return false;
    if (current && rank(next) > rank(current)) {
      for (let i = queue.length - 1; i >= 0; i--) if (rank(queue[i]) <= rank(next)) queue.splice(i, 1);
      cancel();
      queue.unshift(next);
    } else if (next.priority === 'bark' && (current || queue.length)) {
      return false;
    } else {
      if (queue.length >= max) queue.shift();
      queue.push(next);
    }
    pump();
    return true;
  }
  function cancel() {
    if (!current) return;
    current.cancelled = true;
    handle?.stop();
    current = null; handle = null;
  }
  async function pump() {
    if (current || !queue.length) return;
    const item = current = queue.shift();
    onDuck(true);
    for (const id of item.ids) {
      if (item.cancelled) break;
      onLine(id, item);
      handle = play(id, item);
      await Promise.resolve(handle?.done).catch(() => {});
      if (item.cancelled) return; // a higher-priority item already took over
    }
    if (current === item) { current = null; handle = null; }
    item.onEnd?.();
    if (!queue.length) { onDuck(false); onIdle(); }
    pump();
  }
  // stop() silences everything; stop('dialogue') only items of that priority.
  function stop(priority = null) {
    const match = item => priority === null || priority === undefined || item.priority === priority;
    for (let i = queue.length - 1; i >= 0; i--) if (match(queue[i])) queue.splice(i, 1);
    if (current && match(current)) {
      const item = current; cancel(); item.onEnd?.();
      if (!queue.length) { onDuck(false); onIdle(); }
      pump();
    }
  }
  return { say, stop, get busy() { return !!current; }, get current() { return current; }, get pending() { return queue.length; } };
}

const deadHandle = () => ({ done: Promise.resolve(false), stop() {}, setRate() {}, setGain() {} });

export function createAudio({
  manifestUrl = 'assets/ai/manifest.json',
  storage = browserStorage(),
  Ctx = globalThis.AudioContext || globalThis.webkitAudioContext,
  fetchImpl = globalThis.fetch?.bind(globalThis),
  onLine = () => {}, onIdle = () => {},
  isHidden = () => !!globalThis.document?.hidden,
  localAssets = {},   // clips that are not in the generated manifest, same shape
} = {}) {
  const volumes = readVolumes(storage);
  const levels = {};   // temporary per-bus factors (pause screen); never saved
  const level = name => volumes[name] * (levels[name] ?? 1);
  const buffers = new Map();
  const songs = new Set(); // decoded music, oldest first: a song is some 30 MB, so only two are kept
  let ctx = null, manifestPromise = null, manifest = null;
  const bus = {};
  let duck = null, radioFx = null;

  const entry = id => localAssets[id] || assetEntry(manifest, id);

  function graph() {
    if (ctx || !Ctx) return ctx;
    ctx = new Ctx();
    bus.master = ctx.createGain(); bus.master.connect(ctx.destination);
    duck = ctx.createGain(); duck.connect(bus.master);
    for (const name of BUSES.slice(1)) {
      bus[name] = ctx.createGain();
      bus[name].connect(['music', 'ambience', 'radio'].includes(name) ? duck : bus.master);
    }
    for (const name of BUSES) bus[name].gain.value = level(name);
    // Police-radio colour: band-limit to 400-3000 Hz and add light saturation.
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 400;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3000;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(2.2 * x) / Math.tanh(2.2); }
    shaper.curve = curve;
    hp.connect(lp).connect(shaper).connect(bus.voice);
    radioFx = hp;
    return ctx;
  }

  function loadManifest() {
    manifestPromise ||= (fetchImpl ? fetchImpl(manifestUrl).then(r => (r.ok ? r.json() : { assets: {} })) : Promise.resolve({ assets: {} }))
      .catch(() => ({ assets: {} }))
      .then(m => (manifest = m && m.assets ? m : { assets: {} }));
    return manifestPromise;
  }

  function buffer(id) {
    if (entry(id)?.type === 'music') {
      songs.delete(id); songs.add(id);
      if (songs.size > 2) {
        const [oldest] = songs;
        songs.delete(oldest); buffers.delete(oldest); // one that still plays keeps its own copy until it ends
      }
    }
    if (!buffers.has(id)) {
      const p = loadManifest().then(() => {
        const a = entry(id);
        if (!a) throw new Error('No audio asset ' + id);
        return fetchImpl(a.file);
      }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
        .then(data => new Promise((resolve, reject) => ctx.decodeAudioData(data, resolve, reject)));
      p.catch(() => { if (buffers.get(id) === p) buffers.delete(id); });
      buffers.set(id, p);
    }
    return buffers.get(id);
  }

  // play(id, { bus, gain, rate, loop, offset, fx:'radio', fadeIn }) -> handle
  function play(id, opts = {}) {
    if (!ctx || !id) return deadHandle();
    const out = opts.fx === 'radio' ? radioFx : bus[opts.bus || 'sfx'] || bus.sfx;
    const gain = ctx.createGain();
    const target = opts.gain ?? 1;
    gain.gain.value = opts.fadeIn ? 0 : target;
    gain.connect(out);
    let source = null, stopped = false, resolveDone;
    const done = new Promise(r => { resolveDone = r; });
    buffer(id).then(buf => {
      if (stopped) return resolveDone(false);
      source = ctx.createBufferSource();
      source.buffer = buf; source.loop = !!opts.loop;
      source.playbackRate.value = opts.rate ?? 1;
      source.connect(gain);
      source.onended = () => { gain.disconnect(); resolveDone(true); };
      if (opts.fadeIn) gain.gain.setTargetAtTime(target, ctx.currentTime, opts.fadeIn / 3);
      source.start(0, Math.max(0, (opts.offset || 0) % Math.max(0.01, buf.duration)));
    }).catch(() => { gain.disconnect(); resolveDone(false); });
    return {
      done,
      get duration() { return source?.buffer?.duration || 0; },
      stop(fade = 0.08) {
        if (stopped) return; stopped = true;
        if (!source) { gain.disconnect(); return resolveDone(false); }
        const t = ctx.currentTime;
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(gain.gain.value, t);
        gain.gain.linearRampToValueAtTime(0, t + fade);
        try { source.stop(t + fade + 0.02); } catch { /* already stopped */ }
      },
      setRate(r) { if (source) source.playbackRate.setTargetAtTime(r, ctx.currentTime, 0.1); },
      setGain(g) { gain.gain.setTargetAtTime(g, ctx.currentTime, 0.12); },
    };
  }

  const voices = createVoiceQueue({
    play: (id, item) => play(id, { bus: 'voice', fx: item.radio ? 'radio' : null, gain: item.gain ?? 1 }),
    onDuck: on => { if (duck && ctx) duck.gain.setTargetAtTime(on ? DUCK_LEVEL : 1, ctx.currentTime, on ? 0.08 : 0.4); },
    onLine: (id, item) => onLine(id, item, entry(id)),
    onIdle: () => onIdle(),
  });

  return {
    BUSES,
    unlock() {
      const c = graph();
      // Not only 'suspended': iOS says 'interrupted' after a call or an app switch.
      if (c && c.state !== 'running' && !isHidden()) c.resume?.()?.catch?.(() => {});
      loadManifest();
      return !!c;
    },
    get unlocked() { return !!ctx && ctx.state !== 'closed'; },
    // Stops the context's clock, so loops and the radio wait where they are. Optional calls: stub contexts.
    suspend() { if (ctx && ctx.state !== 'closed') ctx.suspend?.()?.catch?.(() => {}); },
    resume() { if (ctx && ctx.state !== 'closed' && !isHidden()) ctx.resume?.()?.catch?.(() => {}); },
    setLevel(name, factor) {
      if (!BUSES.includes(name) || (levels[name] ?? 1) === factor) return;
      levels[name] = factor;
      if (bus[name] && ctx) bus[name].gain.setTargetAtTime(level(name), ctx.currentTime, 0.1);
    },
    get context() { return ctx; },
    output(name) {
      return ctx && bus[name] ? {context: ctx, destination: bus[name]} : null;
    },
    loadManifest,
    get manifest() { return manifest; },
    has: id => !!entry(id),
    entry,
    preload(ids) { if (ctx) for (const id of ids) buffer(id).catch(() => {}); },
    play,
    loop: (id, opts = {}) => play(id, { ...opts, loop: true }),
    say: (ids, opts = {}) => voices.say({ ...opts, ids }),
    stopVoice: priority => voices.stop(priority),
    get speaking() { return voices.busy; },
    volumes: () => ({ ...volumes }),
    setVolume(name, value) {
      if (!BUSES.includes(name)) return false;
      volumes[name] = clamp01(value);
      if (bus[name] && ctx) bus[name].gain.setTargetAtTime(level(name), ctx.currentTime, 0.05);
      writeVolumes(storage, volumes);
      return true;
    },
  };
}
