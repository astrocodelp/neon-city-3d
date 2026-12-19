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

function readAIPacks(ai) {
  const packs = [];
  if (Array.isArray(ai?.packs)) {
    for (const pack of ai.packs) {
      if (!pack || typeof pack !== 'object') continue;
      const id = typeof pack.id === 'string' ? pack.id.trim().slice(0, 32) : '';
      const dlcAppId = String(pack.dlcAppId || '');
      if (!id || !/^\d+$/.test(dlcAppId)) continue;
      packs.push({
        id,
        name: typeof pack.name === 'string' && pack.name.trim() ? pack.name.trim().slice(0, 64) : 'AI Pack',
        size: typeof pack.size === 'string' ? pack.size.trim().slice(0, 16) : '',
        dlcAppId,
      });
    }
  }
  if (!packs.length && typeof ai?.dlcAppId === 'string' && /^\d+$/.test(ai.dlcAppId)) {
    return { packs: [{ id: 'default', name: 'AI Pack', size: '', dlcAppId: ai.dlcAppId }], legacy: true };
  }
  return { packs, legacy: false };
}

export function createPlatform({ native = globalThis.neonDesktop ?? null } = {}) {
  const steam = native?.steam || null;
  const ai = native?.ai || null;
  const { packs: aiPacks, legacy: legacyAIInstall } = readAIPacks(ai);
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

  function installAIModel(id = '') {
    if (!ai || typeof ai.install !== 'function') return Promise.resolve(false);
    const pack = id
      ? aiPacks.find(entry => entry.id === id)
      : aiPacks[0];
    if (id && !pack) return Promise.resolve(false);
    const argument = legacyAIInstall ? undefined : (pack ? pack.id : '');
    try {
      return Promise.resolve(argument === undefined ? ai.install() : ai.install(argument))
        .then(Boolean)
        .catch(() => false);
    } catch { return Promise.resolve(false); }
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
    get aiPacks() { return aiPacks.map(pack => ({ ...pack })); },
    get aiDlcAppId() { return aiPacks[0]?.dlcAppId || ''; },
  };
}
