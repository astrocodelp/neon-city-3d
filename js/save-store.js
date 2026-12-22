// The only module that touches save storage. The browser keeps everything in localStorage; the
// desktop keeps files Steam Cloud can sync, and only the live save is mirrored in localStorage.
import { pickSave } from './platform.js';

const KEYS = {
  live: 'neon-city-save-v1', // the key every earlier build wrote
  slot1: 'neon-city-slot-1', slot2: 'neon-city-slot-2', slot3: 'neon-city-slot-3',
  auto1: 'neon-city-auto-1', auto2: 'neon-city-auto-2',
};
const BROKEN_KEY = 'neon-city-save-broken';
const PROBE_KEY = 'neon-city-probe';

// `storage` is localStorage, or null where even asking for it throws.
export function createSaveStore({ platform, storage }) {
  // Without the file bridge, slots live in localStorage. With it they live only in files:
  // a second copy would bring a deleted slot back on another machine.
  const files = !!platform?.hasSlotFiles;
  let asked = false;

  function probe() {
    try {
      storage.setItem(PROBE_KEY, '1');
      storage.removeItem(PROBE_KEY);
      return true;
    } catch { return false; }
  }
  const persistent = platform?.kind === 'desktop' || probe();

  const getItem = key => {
    try { return storage.getItem(key) || null; } catch { return null; }
  };
  const setItem = (key, text) => {
    try { storage.setItem(key, text); return true; } catch { return false; }
  };

  function readLive() {
    const local = getItem(KEYS.live), file = platform?.readSave() ?? null;
    const picked = pickSave(local, file);
    const raw = local || file;
    return { ...picked, broken: !picked.text && !!raw, raw };
  }

  function get(id) {
    if (!Object.hasOwn(KEYS, id)) return null;
    if (id === 'live') return readLive().text;
    if (!files) return getItem(KEYS[id]);
    const text = platform.readSaves()[id];
    return typeof text === 'string' && text ? text : null;
  }

  // A browser may clear a site it has not seen for a while; ask it to keep what the player saved.
  function askToPersist() {
    if (asked || platform?.kind === 'desktop') return;
    asked = true;
    globalThis.navigator?.storage?.persist?.().catch(() => {});
  }

  function set(id, text, { confirm = false } = {}) {
    if (!Object.hasOwn(KEYS, id)) return false;
    if (id !== 'live') {
      const ok = files ? platform.storeSave(id, text) : setItem(KEYS[id], text);
      if (ok && id.startsWith('slot')) askToPersist();
      return ok;
    }
    // A confirmed write goes to the file first: the other order could report a failure and
    // still load the other game at the next start, because the later savedAt wins.
    if (confirm && files) {
      if (!platform.storeSave(id, text)) return false;
      setItem(KEYS.live, text);
      return true;
    }
    const filed = !!platform?.writeSave(text);
    return setItem(KEYS.live, text) || filed;
  }

  function remove(id) {
    if (id === 'live' || !Object.hasOwn(KEYS, id)) return false;
    if (files) return platform.removeSave(id);
    try { storage.removeItem(KEYS[id]); return true; } catch { return false; }
  }

  // A copy of a save that could not be read, before anything writes over it. Best effort.
  const keepBroken = text => { if (text) setItem(BROKEN_KEY, text); };

  return { readLive, get, set, remove, keepBroken, persistent };
}
