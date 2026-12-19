// Hidden secrets and the tiny state machine that tracks them. The game supplies context
// and effects; this module stays pure so every trigger can be tested without a browser.
export const EASTER_STORAGE_KEY = 'neon-city-easter-eggs-v1';

export const EASTER_EGGS = [
  { id: 'interstellar', title: 'Interstellar', description: 'Walk beyond the city limits on foot and keep going.' },
  { id: 'konami', title: 'Old School', description: 'The old code still works.' },
  { id: 'rosebud', title: 'Motherlode', description: 'A classic cheat for a classic city.' },
  { id: 'iddqd', title: 'Untouchable', description: 'Thirty seconds of questionable life choices.' },
  { id: 'moon-boots', title: 'Moon Boots', description: 'Jump like you mean it.' },
  { id: 'time-tourist', title: '11:11', description: 'Stand still when the clock aligns.' },
  { id: 'studio-secrets', title: 'After Hours', description: 'Visit Astrocode HQ after midnight.' },
  { id: 'lucky-seven', title: 'Lucky Seven', description: 'Win three casino rounds in a row.' },
  { id: 'pixel-legend', title: 'Pixel Legend', description: 'Score 775 in Pixel Arena.' },
  { id: 'close-encounter', title: 'Close Encounter', description: 'Wait by the harbor at night.' },
  { id: 'secret-handshake', title: 'The Neon Remembers', description: 'Say the phrase to the right person.' },
];

const DEFINITIONS = new Map(EASTER_EGGS.map(egg => [egg.id, egg]));
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];
const WORDS = ['rosebud', 'iddqd'];

function readUnlocked(storage) {
  try {
    const value = JSON.parse(storage?.getItem?.(EASTER_STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value.filter(id => DEFINITIONS.has(id)) : [];
  } catch { return []; }
}

export function createEasterEggSystem({ onUnlock = () => {}, storage = null, now = () => Date.now() } = {}) {
  const unlocked = new Set(readUnlocked(storage));
  const effects = { godUntil: 0, lowGravityUntil: 0, timeFreezeUntil: 0, rainbowUntil: 0, pixelUntil: 0 };
  const codes = [];
  let word = '';
  let jumps = [];
  let outside = 0;
  let ufo = 0;
  let casinoStreak = 0;

  function persist() {
    try { storage?.setItem?.(EASTER_STORAGE_KEY, JSON.stringify([...unlocked])); } catch { /* storage optional */ }
  }

  function unlock(id) {
    const egg = DEFINITIONS.get(id);
    if (!egg || unlocked.has(id)) return false;
    unlocked.add(id);
    const t = Number(now()) || 0;
    if (id === 'iddqd') effects.godUntil = t + 30000;
    if (id === 'moon-boots') effects.lowGravityUntil = t + 45000;
    if (id === 'time-tourist') effects.timeFreezeUntil = t + 11000;
    if (id === 'konami') effects.rainbowUntil = t + 45000;
    if (id === 'pixel-legend') effects.pixelUntil = t + 30000;
    persist();
    onUnlock(egg);
    return true;
  }

  function key(code, keyValue) {
    if (typeof code !== 'string') return;
    codes.push(code);
    if (codes.length > KONAMI.length) codes.shift();
    if (codes.length === KONAMI.length && KONAMI.every((value, i) => codes[i] === value)) {
      unlock('konami');
      codes.length = 0;
    }
    if (typeof keyValue === 'string' && /^[a-z]$/i.test(keyValue)) {
      word = (word + keyValue.toLowerCase()).slice(-16);
      for (const candidate of WORDS) {
        if (word.endsWith(candidate)) { unlock(candidate); word = ''; break; }
      }
    }
  }

  function jump() {
    const t = Number(now()) || 0;
    jumps.push(t);
    jumps = jumps.filter(time => t - time <= 15000);
    if (jumps.length >= 20) unlock('moon-boots');
  }

  function tick(ctx = {}) {
    const dt = Math.max(0, Number(ctx.dt) || 0);
    if (ctx.active && ctx.outdoors && ctx.onFoot && ctx.outsideMap && ctx.distance > 180) {
      outside += dt;
      if (outside >= 3) unlock('interstellar');
    } else {
      outside = 0;
    }
    if (ctx.active && ctx.outdoors && ctx.onFoot && !ctx.moving && ctx.minutes === 11 * 60 + 11) {
      unlock('time-tourist');
    }
    if (ctx.active && ctx.venue === 'Astrocode_HQ' && ctx.minutes >= 0 && ctx.minutes < 60) {
      unlock('studio-secrets');
    }
    const night = ctx.minutes >= 22 * 60 || ctx.minutes < 4 * 60;
    if (ctx.active && ctx.outdoors && ctx.onFoot && night && ctx.harborDistance < 14) {
      ufo += dt;
      if (ufo >= 5) unlock('close-encounter');
    } else {
      ufo = 0;
    }
    if (ctx.active && (ctx.pixelScore || 0) >= 775) unlock('pixel-legend');
  }

  function casinoResult(result = {}) {
    if (result.won) {
      casinoStreak++;
      if (casinoStreak >= 3) unlock('lucky-seven');
    } else {
      casinoStreak = 0;
    }
  }

  function phrase(text) {
    if (String(text).trim().toLowerCase() === 'the neon remembers') unlock('secret-handshake');
  }

  const active = until => (Number(now()) || 0) < until;
  return {
    unlock,
    key,
    jump,
    tick,
    casinoResult,
    phrase,
    has: id => unlocked.has(id),
    godMode: () => active(effects.godUntil),
    lowGravity: () => active(effects.lowGravityUntil),
    timeFrozen: () => active(effects.timeFreezeUntil),
    rainbow: () => active(effects.rainbowUntil),
    pixelParty: () => active(effects.pixelUntil),
    get count() { return unlocked.size; },
    get total() { return EASTER_EGGS.length; },
    get ids() { return [...unlocked]; },
    get definitions() { return EASTER_EGGS; },
    get progress() { return { outside, ufo, casinoStreak, jumps: jumps.length }; },
  };
}