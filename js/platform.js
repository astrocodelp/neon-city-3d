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

// The same limit the desktop main process enforces on the save file.
const SAVE_LIMIT = 1024 * 1024;
// A name Steam keeps refusing (not yet created in Steamworks) is not retried for ever.
const UNLOCK_ATTEMPTS = 5;

// The newer of the browser's copy and the desktop file. `newer` means one of them was written by
// a later version of the game, so nothing may be saved over it.
export function pickSave(localText, fileText) {
  let best = null, newer = false;
  for (const text of [localText, fileText]) {
    if (!text) continue;
    let data;
    try { data = JSON.parse(text); } catch { continue; }
    if (!data || !Number.isFinite(data.version)) continue;
    newer ||= data.version > 1;
    const time = Date.parse(data.savedAt) || 0;
    if (!best || time > best.time) best = { text, time };
  }
  return { text: best?.text ?? null, newer };
}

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
      const download = pack.download === true;
      if (!id || !(download || /^\d+$/.test(dlcAppId))) continue;
      packs.push({
        id,
        name: typeof pack.name === 'string' && pack.name.trim() ? pack.name.trim().slice(0, 64) : 'AI Pack',
        size: typeof pack.size === 'string' ? pack.size.trim().slice(0, 16) : '',
        dlcAppId,
        ...(download ? { download } : {}),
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
  const failures = new Map();
  let available = false;
  let started = false;

  async function init() {
    if (started) return available;
    started = true;
    if (!steam) return false;
    try { available = Boolean(await steam.available()); } catch { available = false; }
    return available;
  }

  function failed(apiName) {
    unlocked.delete(apiName);
    failures.set(apiName, (failures.get(apiName) || 0) + 1);
    return false;
  }

  function unlockAchievement(id) {
    const apiName = STEAM_ACHIEVEMENTS[id];
    if (!apiName || !available || !steam) return false;
    if (unlocked.has(apiName)) return true;
    if (failures.get(apiName) >= UNLOCK_ATTEMPTS) return false;
    try {
      const result = steam.unlock(apiName);
      if (result === false) return failed(apiName);
      unlocked.add(apiName);
      // The desktop bridge answers with a promise: a late refusal is retried on the next sync.
      if (typeof result?.then === 'function') {
        result.then(ok => { if (ok === false) failed(apiName); }, () => failed(apiName));
      }
      return true;
    } catch { return failed(apiName); }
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

  // The Keratsini DLC. 'none' in the browser and in a build that knows nothing of it.
  async function dlcState() {
    try { const state = await native?.dlc?.state?.(); return ['ready', 'store'].includes(state) ? state : 'none'; } catch { return 'none'; }
  }
  async function openDlc() {
    try { return await native?.dlc?.open?.() === true; } catch { return false; }
  }

  // The calls below are safe no-ops in the browser, where there is no native bridge.
  function quit() {
    try { native?.app?.quit?.(); } catch { /* the shell is closing */ }
  }

  function toggleFullscreen() {
    try { native?.app?.toggleFullscreen?.(); } catch { /* optional */ }
  }

  function readSave() {
    try {
      const text = native?.save?.read?.();
      return typeof text === 'string' && text ? text : null;
    } catch { return null; }
  }

  function writeSave(json) {
    if (typeof native?.save?.write !== 'function') return false;
    if (typeof json !== 'string' || !json || json.length > SAVE_LIMIT) return false;
    try { native.save.write(json); return true; } catch { return false; }
  }

  // Slots and older autosaves as files. An older shell has only read and write.
  const hasSlotFiles = typeof native?.save?.readAll === 'function';

  function readSaves() {
    try { return native.save.readAll() || {}; } catch { return {}; }
  }

  function storeSave(id, json) {
    if (typeof json !== 'string' || !json || json.length > SAVE_LIMIT) return false;
    try { return native.save.store(id, json) === true; } catch { return false; }
  }

  function removeSave(id) {
    try { return native.save.remove(id) === true; } catch { return false; }
  }

  return {
    kind: native ? 'desktop' : 'web',
    init,
    unlockAchievement,
    syncAchievements,
    setRichPresence,
    installAIModel,
    dlcState,
    openDlc,
    quit,
    toggleFullscreen,
    readSave,
    writeSave,
    hasSlotFiles,
    readSaves,
    storeSave,
    removeSave,
    get available() { return available; },
    get steam() { return steam; },
    get aiPacks() { return aiPacks.map(pack => ({ ...pack })); },
    get aiDlcAppId() { return aiPacks[0]?.dlcAppId || ''; },
  };
}
