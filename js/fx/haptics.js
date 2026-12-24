// Short vibrations on Android browsers. An extra: iOS has no navigator.vibrate and the app shell
// blocks the permission, so nothing is ever told by a buzz alone.
export const PATTERNS = { tap: 8, fire: 14, hit: [18, 30, 18], crash: 45, scrape: 12, near: 16, cash: [10, 40, 10], caught: [60, 60, 120] };
const GAP = 60, HOLD = 100; // ms: at most one call per GAP; a weaker one waits HOLD after a stronger one

export function canBuzz(win = globalThis) {
  const is = query => Boolean(win.matchMedia?.(query).matches);
  return typeof win.navigator?.vibrate === 'function' && is('(pointer: coarse)') && !is('(prefers-reduced-motion: reduce)')
    && !win.ReactNativeWebView && !win.NEON_SHELL && !win.Capacitor?.isNativePlatform?.();
}

// How long it shakes, without the pauses.
const force = pattern => [].concat(pattern).reduce((sum, ms, i) => sum + (i % 2 ? 0 : ms), 0);

export function createHaptics({ events, win = globalThis, enabled = () => true, now = () => performance.now() } = {}) {
  let last = -Infinity, strength = 0;
  function play(pattern) {
    const t = now(), f = force(pattern);
    if (t - last < GAP || (t - last < HOLD && f < strength) || !enabled() || !canBuzz(win)) return false;
    last = t; strength = f;
    try { return win.navigator.vibrate(pattern) !== false; } catch { return false; } // not allowed before a first tap
  }
  const buzz = name => play(PATTERNS[name]);
  events?.on('weapon:fire', shot => { if (shot?.ok) buzz(shot.hit ? 'hit' : 'fire'); });
  events?.on('weapon:swing', swing => { if (swing?.ok) buzz(swing.hit ? 'hit' : 'tap'); });
  events?.on('vehicle:collision', info => {
    if (info?.type === 'vehicle-scrape') buzz('scrape');
    else play(Number.isFinite(info?.impact) ? Math.min(80, Math.round(20 + info.impact * 3)) : PATTERNS.crash);
  });
  events?.on('vehicle:person', () => buzz('hit'));
  events?.on('flow:near', () => buzz('near'));
  events?.on('flow:bank', () => buzz('cash'));
  events?.on('heist:heist-complete', () => buzz('cash'));
  events?.on('police:detained', () => buzz('caught'));
  return { buzz };
}
