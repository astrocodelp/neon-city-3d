// Optional desktop/Steam bridge. The browser build has no native object and this module is a
// no-op there; the Electron preload exposes `globalThis.neonDesktop` only in the desktop package.
// Keeping the mapping here makes the Steam integration testable without the Steamworks SDK.

export const STEAM_ACHIEVEMENTS = Object.freeze({
  explorer: 'NEON_EXPLORER',
  shift: 'NEON_CLOCKED_IN',
  homeowner: 'NEON_HOMEOWNER',
  contracts: 'NEON_CONTRACT_CLOSER',
  'street-work': 'NEON_STREET_PROFESSIONAL',
  contacts: 'NEON_GOOD_COMPANY',
  arcade: 'NEON_ARCADE_REGULAR',
  skill: 'NEON_PRACTICE_PAYS',
});

export function presenceText({ district = 'Neon City', driving = false, stars = 0 } = {}) {
  const wanted = stars > 0 ? ` · ${stars} star${stars === 1 ? '' : 's'} wanted` : '';
  return `${driving ? 'Driving' : 'On foot'} · ${district}${wanted}`;
}

export function createPlatform({ native = globalThis.neonDesktop ?? null } = {}) {
  const steam = native?.steam || null;
  const ai = native?.ai || null;
  const unlocked = new Set();
  let available = false;
  let started = false;

  async function init() {
    if (started) return available;
    started = true;
    if (!steam) return false;
    try { available = Boolean(await steam.available()); } catch { available = false; }
    return available;
  }

  function unlockAchievement(id) {
    const apiName = STEAM_ACHIEVEMENTS[id];
    if (!apiName || !available || !steam) return false;
    if (unlocked.has(apiName)) return true;
    try {
      const ok = steam.unlock(apiName);
      if (ok === false) return false;
      unlocked.add(apiName);
      return true;
    } catch { return false; }
  }

  // `progressionData` is the object from createProgression().data.
  function syncAchievements(progressionData) {
    const earned = progressionData?.earned || {};
    let changed = 0;
    for (const id of Object.keys(STEAM_ACHIEVEMENTS)) {
      if (!earned[id]) continue;
      const apiName = STEAM_ACHIEVEMENTS[id];
      const already = unlocked.has(apiName);
      if (unlockAchievement(id) && !already) changed++;
    }
    return changed;
  }

  function setRichPresence(text) {
    if (!available || !steam) return false;
    try { steam.setRichPresence(String(text).slice(0, 128)); return true; } catch { return false; }
  }

  function installAIModel() {
    if (!ai || typeof ai.install !== 'function') return Promise.resolve(false);
    try { return Promise.resolve(ai.install()).then(Boolean).catch(() => false); } catch { return Promise.resolve(false); }
  }

  return {
    kind: native ? 'desktop' : 'web',
    init,
    unlockAchievement,
    syncAchievements,
    setRichPresence,
    installAIModel,
    get available() { return available; },
    get steam() { return steam; },
    get aiDlcAppId() { return typeof ai?.dlcAppId === 'string' ? ai.dlcAppId : ''; },
  };
}
