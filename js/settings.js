// Graphics quality: presets, the automatic pick and dynamic resolution.
// No three.js and no DOM at import time, so every rule here runs in node tests
// (tests/render-perf.test.mjs); game.js applies the numbers to the renderer.

// Medium is the shipped default and matches what the game drew before presets
// existed (20 cars, 40 pedestrians, DPR cap 1.5, 400 m far plane), so automated
// browser checks that count cars and people keep passing.
// maxPixels is the most the city may draw, in millions, whatever the screen: a 4K monitor on an
// office laptop would otherwise shade eight. High keeps the ratio of 1.5 a 4K screen at 200% had.
//
// `look` is what js/city-look.js may spend on the picture:
//   shaders      0 = stock materials, 1 = neon light, wet roads and haze in the city's materials,
//                2 = the same plus the full sky
//   bloom        the glow pass (js/post.js), or null to draw straight to the screen
//   mirror       half-size reflections of the real street in wet asphalt (needs bloom)
//   shadow       sun and moon shadow map size, 0 = none; shadowRange is half its width in metres
//   rain, glows  how many streaks and glow sprites; carLights turns on headlight and lamp glows
//   detail       small parts (window frames, sills, roof units, drains) further than this many metres are not drawn
//   carHide      cars further than this many metres are not drawn; the fog has most of them by then
//   videos       city billboards that may play at once (the rest show their still picture)
//   trees        how far street trees are drawn (reach, metres); half draws every other leaf card
export const PRESETS = Object.freeze({
  low: Object.freeze({
    id: 'low', label: 'Low',
    dprCap: 1, maxPixels: 2.1, antialias: false,
    cars: 12, peds: 24,
    far: 220, fogNear: 60, fogFar: 200,
    pedHide: 45, pedFullRate: 18,
    contactShadows: false,
    look: Object.freeze({
      shaders: 0, bloom: null, mirror: false, shadow: 0, shadowRange: 0,
      rain: 0, glows: 72, carLights: false, detail: 45, carHide: 150, videos: 0, trees: Object.freeze({ reach: 70, half: true }),
    }),
  }),
  medium: Object.freeze({
    id: 'medium', label: 'Medium',
    dprCap: 1.5, maxPixels: 3.7, antialias: true,
    cars: 20, peds: 40,
    far: 400, fogNear: 90, fogFar: 340,
    pedHide: 60, pedFullRate: 25,
    contactShadows: true,
    look: Object.freeze({
      shaders: 1, bloom: Object.freeze({ divide: 4, levels: 4, strength: 0.55, threshold: 0.9 }), mirror: false, shadow: 0, shadowRange: 0,
      rain: 500, glows: 320, carLights: true, detail: 90, carHide: 260, videos: 1, trees: Object.freeze({ reach: 150, half: false }),
    }),
  }),
  high: Object.freeze({
    id: 'high', label: 'High',
    dprCap: 2, maxPixels: 4.7, antialias: true,
    cars: 28, peds: 56,
    far: 400, fogNear: 110, fogFar: 380,
    pedHide: 80, pedFullRate: 35,
    contactShadows: true,
    look: Object.freeze({
      shaders: 2, bloom: Object.freeze({ divide: 2, levels: 6, strength: 0.5, threshold: 0.9 }), mirror: true, shadow: 2048, shadowRange: 46,
      rain: 1300, glows: 640, carLights: true, detail: 160, carHide: 300, videos: 2, trees: Object.freeze({ reach: 220, half: false }),
    }),
  }),
});
export const PRESET_ORDER = ['low', 'medium', 'high'];
export const SETTINGS_KEY = 'neon-city-graphics-v1';

/** The presets for weak devices. Ask this, never `id === 'low'`. */
export function isLowEnd(id) { return id === 'low' || id === 'very-low'; }

export function presetFor(id) { return PRESETS[id] || PRESETS.medium; }
export function stepPreset(id, delta) {
  const i = PRESET_ORDER.indexOf(presetFor(id).id);
  return PRESET_ORDER[Math.max(0, Math.min(PRESET_ORDER.length - 1, i + delta))];
}

// First guess from the unmasked GPU string, before a single frame has been timed.
// Software rasterisers and phone GPUs start Low; known discrete or Apple Pro GPUs start High.
export function guessPreset(gpu = '', { mobile = false } = {}) {
  const s = String(gpu);
  if (/swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(s)) return 'low';
  if (mobile || /mali|adreno|powervr|apple gpu|intel\(r\) hd|intel hd|uhd graphics 6/i.test(s)) return 'low';
  if (/rtx|gtx 1[06-9]|radeon rx|radeon pro|arc a[0-9]|apple m[1-9] (pro|max|ultra)/i.test(s)) return 'high';
  return 'medium';
}

// After a short warm-up: keep the guess when frames are comfortable, step down when the
// median frame misses 30 fps, step up only from a guess that ran well under budget.
export function pickFromWarmup(guess, p50Ms) {
  if (!Number.isFinite(p50Ms) || p50Ms <= 0) return presetFor(guess).id;
  if (p50Ms > 33) return stepPreset(guess, -2);
  if (p50Ms > 20) return stepPreset(guess, -1);
  if (p50Ms < 9) return stepPreset(guess, +1);
  return presetFor(guess).id;
}

// Device pixel ratio: the layout budget in render-budget.js, capped by the preset, scaled by
// the dynamic-resolution controller. cssPixels (millions) is the size of the page, for maxPixels.
// A phone's Low keeps 1.25: at 1.0 a dense small screen is visibly blurred.
const MOBILE_LOW_CAP = 1.25;
export function pixelRatio(baseRatio, preset, scale = 1, { mobile = false, cssPixels = 0 } = {}) {
  const { id, dprCap, maxPixels } = presetFor(preset?.id || preset);
  let capped = Math.min(baseRatio || 1, mobile && id === 'low' ? MOBILE_LOW_CAP : dprCap);
  if (cssPixels > 0) capped = Math.min(capped, Math.sqrt(maxPixels / cssPixels));
  return Math.max(0.5, Math.round(capped * scale * 100) / 100);
}

// Reads ?quality=low|medium|high|auto, ?dynres=0|1 and a saved choice. Automated browsers
// (navigator.webdriver) default to a fixed Medium with dynamic resolution off, so harnesses
// that set their own pixel ratio and count cars and people see the same scene every run.
export function readSettings({ search = '', storage = null, webdriver = false } = {}) {
  const q = new URLSearchParams(search);
  let saved;
  try { saved = JSON.parse(storage?.getItem(SETTINGS_KEY) || 'null'); } catch { saved = null; }
  const asked = q.get('quality');
  const choice = PRESETS[asked] || asked === 'auto' ? asked
    : webdriver ? 'medium'
    : PRESETS[saved?.choice] || saved?.choice === 'auto' ? saved.choice : 'auto';
  const dynParam = q.get('dynres');
  const dynamic = dynParam != null ? dynParam !== '0'
    : webdriver ? false
    : typeof saved?.dynamic === 'boolean' ? saved.dynamic : true;
  // A finished auto-pick is remembered, so the next visit starts on the right counts.
  const autoPreset = PRESETS[saved?.autoPreset] ? saved.autoPreset : null;
  return { choice, dynamic, autoPreset };
}
export function saveSettings(storage, settings) {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify({ choice: settings.choice, dynamic: !!settings.dynamic, autoPreset: settings.autoPreset || null }));
    return true;
  } catch { return false; }
}
// The preset to build the scene with at boot.
export function bootPreset(settings, gpu, opts) {
  if (settings.choice !== 'auto') return presetFor(settings.choice).id;
  return settings.autoPreset || guessPreset(gpu, opts);
}

// Dynamic resolution. Decisions use the median frame time of the last `window` frames, so a
// single hitch (tile load, GC, tab switch) cannot move the scale. Above `high` ms the scale steps
// down by `step` (floor `min`). It steps back up (ceiling 1) when the median is below the
// up-threshold: `low` ms, or, on a vsync-capped display where frames can never be shorter than
// the refresh interval, just above that interval (estimated as a low percentile of a longer
// window), always kept under `high`. Without that, a 60 Hz display (16.7 ms frames) would never
// scale back up after a drop. A cooldown separates changes (longer for steps up), and a step up
// that is undone within `huntMs` blocks further steps up for `holdMs` (doubling each time, up to
// `maxHoldMs`), so it does not hunt. A `floor` under `min` opens only when the median has stayed
// above `slowMs` for `slowHoldMs` while already at `min`.
export function createDynamicResolution({
  min = 0.6, max = 1, step = 0.1, high = 18, low = 12, alpha = 0.1, cooldownMs = 1000,
  upCooldownMs = 2000, window = 30, refreshWindow = 240, huntMs = 4000, holdMs = 20000, maxHoldMs = 300000,
  floor = min, slowMs = 33, slowHoldMs = 3000,
} = {}) {
  const recent = [], long = [];
  let lastUp = -Infinity, holdUntil = -Infinity, hold = holdMs, slowSince = null;
  const quantile = (arr, q) => { const s = arr.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
  const ctl = {
    scale: max, ema: null, lastChange: -Infinity, enabled: true,
    /** Median frame time of the recent window (ms), or null before the first frame. */
    get typical() { return recent.length ? quantile(recent, 0.5) : null; },
    /** Estimated display refresh interval (ms): a low percentile of the long window. */
    get refreshMs() { return long.length ? quantile(long, 0.1) : null; },
    /** Median frame time below which the scale may step up. */
    get upThreshold() { const r = ctl.refreshMs; return r == null ? low : Math.max(low, Math.min(high - 1, r * 1.1)); },
    // Returns the new scale when it changed, otherwise null.
    update(frameMs, now) {
      if (!Number.isFinite(frameMs) || frameMs <= 0) return null;
      // A tab switch or a stall is not a rendering cost; do not let it drag the average.
      const ms = Math.min(frameMs, 100);
      ctl.ema = ctl.ema == null ? ms : ctl.ema + alpha * (ms - ctl.ema);
      recent.push(ms); if (recent.length > window) recent.shift();
      long.push(ms); if (long.length > refreshWindow) long.shift();
      const typical = ctl.typical;
      if (typical > slowMs && ctl.scale <= min + 1e-9) slowSince ??= now;
      else slowSince = null;
      if (!ctl.enabled || now - ctl.lastChange < cooldownMs) return null;
      let next = ctl.scale;
      const bottom = slowSince != null && now - slowSince >= slowHoldMs ? floor : min;
      if (typical > high && ctl.scale > bottom + 1e-9) {
        next = Math.max(bottom, ctl.scale - step);
        if (now - lastUp < huntMs) { holdUntil = now + hold; hold = Math.min(maxHoldMs, hold * 2); }   // that step up did not fit
      } else if (typical < ctl.upThreshold && ctl.scale < max - 1e-9 && now - ctl.lastChange >= upCooldownMs && now >= holdUntil) {
        next = Math.min(max, ctl.scale + step);
      }
      next = Math.round(next * 100) / 100;
      if (next === ctl.scale) return null;
      if (next > ctl.scale) lastUp = now;
      ctl.scale = next; ctl.lastChange = now;
      return next;
    },
    reset() { ctl.scale = max; ctl.ema = null; ctl.lastChange = -Infinity; recent.length = 0; long.length = 0; lastUp = -Infinity; holdUntil = -Infinity; hold = holdMs; slowSince = null; },
  };
  return ctl;
}
