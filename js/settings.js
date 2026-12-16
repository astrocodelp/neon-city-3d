// Graphics quality: presets, the automatic pick and dynamic resolution.
// No three.js and no DOM at import time, so every rule here runs in node tests
// (tests/render-perf.test.mjs); game.js applies the numbers to the renderer.

// Medium is the shipped default and matches what the game drew before presets
// existed (20 cars, 40 pedestrians, DPR cap 1.5, 400 m far plane), so automated
// browser checks that count cars and people keep passing.
export const PRESETS = Object.freeze({
  low: Object.freeze({
    id: 'low', label: 'Low',
    dprCap: 1, antialias: false,
    cars: 12, peds: 24,
    far: 220, fogNear: 60, fogFar: 200,
    pedHide: 45, pedFullRate: 18,
    contactShadows: false,
  }),
  medium: Object.freeze({
    id: 'medium', label: 'Medium',
    dprCap: 1.5, antialias: true,
    cars: 20, peds: 40,
    far: 400, fogNear: 90, fogFar: 340,
    pedHide: 60, pedFullRate: 25,
    contactShadows: true,
  }),
  high: Object.freeze({
    id: 'high', label: 'High',
    dprCap: 2, antialias: true,
    cars: 28, peds: 56,
    far: 400, fogNear: 110, fogFar: 380,
    pedHide: 80, pedFullRate: 35,
    contactShadows: true,
  }),
});
export const PRESET_ORDER = ['low', 'medium', 'high'];
export const SETTINGS_KEY = 'neon-city-graphics-v1';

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
// the dynamic-resolution controller.
export function pixelRatio(baseRatio, preset, scale = 1) {
  const capped = Math.min(baseRatio || 1, presetFor(preset?.id || preset).dprCap);
  return Math.max(0.5, Math.round(capped * scale * 100) / 100);
}

// Reads ?quality=low|medium|high|auto, ?dynres=0|1 and a saved choice. Automated browsers
// (navigator.webdriver) default to a fixed Medium with dynamic resolution off, so harnesses
// that set their own pixel ratio and count cars and people see the same scene every run.
export function readSettings({ search = '', storage = null, webdriver = false } = {}) {
  const q = new URLSearchParams(search);
  let saved = null;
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

// Dynamic resolution. An exponential moving average of frame time above `high` ms steps the
// scale down by `step` (floor `min`), below `low` ms steps it back up (ceiling 1). A cooldown
// between changes stops it hunting, and every resize reallocates the drawing buffer.
export function createDynamicResolution({ min = 0.6, max = 1, step = 0.1, high = 18, low = 12, alpha = 0.1, cooldownMs = 1000 } = {}) {
  const ctl = {
    scale: max, ema: null, lastChange: -Infinity, enabled: true,
    // Returns the new scale when it changed, otherwise null.
    update(frameMs, now) {
      if (!Number.isFinite(frameMs) || frameMs <= 0) return null;
      // A tab switch or a stall is not a rendering cost; do not let it drag the average.
      const ms = Math.min(frameMs, 100);
      ctl.ema = ctl.ema == null ? ms : ctl.ema + alpha * (ms - ctl.ema);
      if (!ctl.enabled || now - ctl.lastChange < cooldownMs) return null;
      let next = ctl.scale;
      if (ctl.ema > high && ctl.scale > min + 1e-9) next = Math.max(min, ctl.scale - step);
      else if (ctl.ema < low && ctl.scale < max - 1e-9) next = Math.min(max, ctl.scale + step);
      next = Math.round(next * 100) / 100;
      if (next === ctl.scale) return null;
      ctl.scale = next; ctl.lastChange = now;
      return next;
    },
    reset() { ctl.scale = max; ctl.ema = null; ctl.lastChange = -Infinity; },
  };
  return ctl;
}
