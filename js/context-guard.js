// Lost graphics: phones take the GPU away in the background, or when a page asks too much of it.
// Tells the two apart, waits for it to come back, and notices a page that was killed in play.
// Everything from the browser is passed in; tested in tests/context-guard.test.mjs.
import { stepPreset } from './settings.js';

const SETTLED_MS = 5000;     // in view this long, a loss is about the load
const GIVE_UP_MS = 6000;
const MAX_DROPS = 2;

/** A loss from the background is often reported only on return, so it is the time since then that counts. */
export function lossMeansTooHeavy({ shownAt, lostAt, visible }) {
  return visible && lostAt - shownAt >= SETTLED_MS;
}

/** What to remember after a crash: one preset lower, at most twice. null leaves it all as it is. */
export function afterCrash(record, presetId) {
  const lower = stepPreset(presetId, -1);
  if (record.drops >= MAX_DROPS || lower === presetId) return null;
  return { ...record, preset: lower, drops: record.drops + 1 };
}

/**
 * @param remember (open) => stores whether the game is in play right now
 * @param onLost, onRestored get { heavy }; onGiveUp comes when the graphics stay away
 */
export function createContextGuard({ canvas, doc = document, win = window, remember = () => {}, onLost, onRestored, onGiveUp, now = () => performance.now() }) {
  let playing = false, lost = false, heavy = false, shownAt = now(), timer = 0;
  const visible = () => !doc.hidden;
  const wait = () => {
    clearTimeout(timer);
    if (lost && visible()) timer = setTimeout(() => { if (lost) onGiveUp?.(); }, GIVE_UP_MS);
  };
  const lose = () => {
    lost = true;
    heavy = lossMeansTooHeavy({ shownAt, lostAt: now(), visible: visible() });
    wait();
    onLost?.({ heavy });
  };
  const restore = () => {
    lost = false;
    clearTimeout(timer);
    onRestored?.({ heavy });
  };
  const change = () => {
    if (visible()) shownAt = now();
    if (playing) remember(visible());
    wait();
  };
  const leave = () => { if (playing) remember(false); };
  canvas.addEventListener('webglcontextlost', lose);
  canvas.addEventListener('webglcontextrestored', restore);
  doc.addEventListener('visibilitychange', change);
  win.addEventListener('pagehide', leave);
  return {
    get lost() { return lost; },
    /** In play or not. A page that never says "not any more" was killed. */
    markPlaying(on) {
      if (on === playing) return;
      playing = on;
      remember(on && visible());
    },
    dispose() {
      clearTimeout(timer);
      canvas.removeEventListener('webglcontextlost', lose);
      canvas.removeEventListener('webglcontextrestored', restore);
      doc.removeEventListener('visibilitychange', change);
      win.removeEventListener('pagehide', leave);
    },
  };
}
