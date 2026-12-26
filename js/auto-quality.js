// Auto quality: time the game's own picture behind the opaque menu, and choose a preset from it.
// Frame gaps cannot do that, because a screen never shows frames faster than it refreshes: every
// phone would look the same. Pure, tested in tests/auto-quality.test.mjs; graphics.js runs it.
import { PRESETS, PRESET_ORDER } from './settings.js';
import { ASSET_VERSION } from './asset-version.js';

export const AUTO_KEY = 'neon-city-graphics-auto-v1';
// Raise the first number when a frame gets cheaper or dearer to draw: everyone is measured again.
export const RENDER_VERSION = '2.' + ASSET_VERSION;

const SLOW_FRAME_MS = 250;   // two frames this long say enough
const MIN_SAMPLES = 3;

/**
 * Times the picture at two sizes, which tells the cost per frame from the cost per pixel.
 * @param setScale (s) => pixel ratio for that share of the full size; null gives it back to the game
 * @param finish waits for the GPU, or only the time to send the work would count
 * @param pixels () => millions of pixels in the drawing buffer
 */
export function createProbe({
  setScale, finish, pixels, now = () => performance.now(), capMs = 2000,
  stages = [{ scale: 1, prime: 4, take: 5 }, { scale: 0.6, prime: 2, take: 5 }],
}) {
  const taken = stages.map(() => []), sizes = [];
  let stage = 0, seen = 0, began = null, done = false, result = null;

  function end(complete) {
    done = true;
    setScale(null);
    const samples = taken.reduce((n, list) => n + list.length, 0);
    if (samples >= MIN_SAMPLES) result = { ...split(taken.map(median), sizes), samples, complete };
  }
  return {
    get done() { return done; },
    /** { fixedMs, perMP, samples, complete }, or null when there was too little to go on. */
    get result() { return result; },
    /** Draw one frame through the clock. */
    frame(draw) {
      if (done) { draw(); return; }
      if (began == null) { began = now(); setScale(stages[0].scale); }
      const { prime, take } = stages[stage], list = taken[stage], start = now();
      draw();
      finish();
      const ms = now() - start;
      sizes[stage] = pixels();
      if (++seen > prime) list.push(ms);
      if (list.length >= (Math.max(...list) > SLOW_FRAME_MS ? 2 : take)) {
        seen = 0;
        if (++stage === stages.length) { end(true); return; }
        setScale(stages[stage].scale);
      }
      if (now() - began >= capMs) end(false);
    },
    cancel() { if (!done) end(false); },
  };
}
const median = list => list.length ? list.slice().sort((a, b) => a - b)[list.length >> 1] : null;
function split([full, small], [fullMP, smallMP]) {
  if (small == null || fullMP - smallMP < 1e-3) return { fixedMs: full / 2, perMP: full / 2 / fullMP };
  const perMP = Math.max(0, (full - small) / (fullMP - smallMP));
  return { fixedMs: Math.max(0.15 * full, full - perMP * fullMP), perMP };
}

// What a frame costs next to Low: fixed work, and work per pixel. From a software renderer and the
// draw counts in docs/PERFORMANCE.md; replace it when a phone and a laptop have run /?bench.
export const COST = Object.freeze({
  'very-low': { fixed: 0.7, perMP: 0.6 }, low: { fixed: 1, perMP: 1 }, medium: { fixed: 1.2, perMP: 2.7 },
  high: { fixed: 1.7, perMP: 5.7 }, ultra: { fixed: 2.2, perMP: 6.5 },
});
export const HEADROOM = Object.freeze({ mobile: 0.55, desktop: 0.70 });     // phones slow down once warm

export function predictMs({ fixedMs, perMP }, from, to, megapixels) {
  return fixedMs * COST[to].fixed / COST[from].fixed + perMP * COST[to].perMP / COST[from].perMP * megapixels;
}

/**
 * The best preset that holds 60 fps, else Very low at 30. A better preset at 30 is not offered: then
 * a slower device could end up with a better picture than a faster one.
 * @param from the preset that was measured
 * @param guess what the chip's name suggests; exact: whether that name is one chip
 * @param sizes { preset id: millions of pixels it draws on this screen }
 */
export function chooseQuality({ measure, from, guess, exact, max = 'ultra', mobile = false, sizes }) {
  const at = id => PRESET_ORDER.indexOf(id);
  const fits = id => predictMs(measure, from, id, sizes[id]) <= 1000 / 60 * (mobile ? HEADROOM.mobile : HEADROOM.desktop);
  let pick = at(max);
  while (pick > 0 && !fits(PRESET_ORDER[pick])) pick--;
  // One odd measurement must not turn a known chip upside down.
  const reach = !measure.complete ? 1 : exact ? 2 : Infinity;
  pick = Math.min(at(max), Math.max(at(guess) - reach, Math.min(at(guess) + reach, pick)));
  const preset = PRESET_ORDER[pick];
  return { preset, fps: fits(preset) ? 60 : 30 };
}

const EMPTY = Object.freeze({ preset: null, fps: 60, at: 0, drops: 0, open: false });
/** What this chip and this version of the game learned before; `preset` is null when nothing yet. */
export function readAuto(storage, gpu) {
  let raw;
  try { raw = JSON.parse(storage?.getItem(AUTO_KEY) || 'null'); } catch { raw = null; }
  if (raw?.v !== 1 || raw.gpu !== gpu || raw.render !== RENDER_VERSION) return { ...EMPTY };
  return {
    preset: PRESETS[raw.preset] ? raw.preset : null, fps: raw.fps === 30 ? 30 : 60, at: Number(raw.at) || 0,
    drops: Math.max(0, Math.floor(Number(raw.drops) || 0)), open: raw.open === true,
  };
}
export function writeAuto(storage, { gpu, preset, fps, at, drops, open }) {
  try { storage?.setItem(AUTO_KEY, JSON.stringify({ v: 1, gpu, render: RENDER_VERSION, preset, fps, at, drops, open })); return true; } catch { return false; }
}
