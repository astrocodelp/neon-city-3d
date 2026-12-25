// Repeatable phone cheats and their persistent discovery checklist. Effects are stable command
// strings for game.js to dispatch; optional durations are milliseconds. No DOM or game state lives
// here, so the secret panel and Node tests can share the same catalog and matcher.
export const CHEAT_STORAGE_KEY = 'neon-city-cheat-codes-v1';

export const CHEAT_CODES = Object.freeze([
  {
    code: 'HELICOPTER',
    id: 'helicopter',
    title: 'Air Support',
    hint: 'The sky has a siren too. Ask for the kind of company that arrives with rotors.',
    effect: 'spawn-police-helicopter',
  },
  {
    code: 'FULLSEND',
    id: 'full-send',
    title: 'All In',
    hint: 'Bring every siren downtown and make sure your pockets are ready for them.',
    effect: 'max-wanted-and-weapons',
  },
  {
    code: 'HEALME',
    id: 'heal-me',
    title: 'Patch Job',
    hint: 'A back-alley reboot for a body running on fumes.',
    effect: 'restore-health',
  },
  {
    code: 'GIMMECASH',
    id: 'gimme-cash',
    title: 'Suspicious Deposit',
    hint: 'An unmarked envelope can solve a surprisingly long list of problems.',
    effect: 'grant-money',
  },
  {
    code: 'GHOSTMODE',
    id: 'ghost-mode',
    title: 'Dead Channel',
    hint: "For half a minute, let the city's worst intentions pass straight through you.",
    effect: 'god-mode',
    duration: 30000,
  },
  {
    code: 'MOONJUMP',
    id: 'moon-jump',
    title: 'Lunar Soles',
    hint: 'Trade street weight for starlight and see what the rooftops look like up close.',
    effect: 'low-gravity',
    duration: 45000,
  },
  {
    code: 'TIMEWARP',
    id: 'time-warp',
    title: 'Stolen Second',
    hint: 'The second hand owes you a favor. Call it in.',
    effect: 'time-freeze',
    duration: 15000,
  },
  {
    code: 'RAINBOWROAD',
    id: 'rainbow-road',
    title: 'Prism Protocol',
    hint: 'Every spectrum is hiding under the asphalt. Give it a reason to surface.',
    effect: 'rainbow',
    duration: 45000,
  },
  {
    code: 'NIGHTRIDER',
    id: 'night-rider',
    title: 'Midnight Tune-Up',
    hint: 'A midnight mechanic who fixes the dents and leaves something extra under the hood.',
    effect: 'repair-and-boost-vehicle',
    duration: 60000,
  },
  {
    code: 'TRIPLEMAX',
    id: 'triple-max',
    title: 'Three-Star Welcome',
    hint: 'Three flashes on the scanner is enough to make any intersection interesting.',
    effect: 'set-wanted-3',
  },
  {
    code: 'CLEARHEAT',
    id: 'clear-heat',
    title: 'Clean Record',
    hint: "Shred the scanner's memory before the next dispatch goes out.",
    effect: 'clear-wanted',
  },
  {
    code: 'SPEEDDEMON',
    id: 'speed-demon',
    title: 'Redline',
    hint: 'Your engine has another redline beyond the one printed on the dial.',
    effect: 'vehicle-speed-boost',
    duration: 60000,
  },
].map(cheat => Object.freeze(cheat)));

const BY_CODE = new Map(CHEAT_CODES.map(cheat => [cheat.code, cheat]));
const BY_ID = new Map(CHEAT_CODES.map(cheat => [cheat.id, cheat]));

export function normalizeCode(input) {
  return String(input ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function maskedCode(code) {
  return normalizeCode(code).replace(/[A-Z0-9]/g, '•');
}

function checklistEntry(cheat, discovered) {
  return {
    id: cheat.id,
    title: cheat.title,
    hint: cheat.hint,
    effect: cheat.effect,
    ...('duration' in cheat ? { duration: cheat.duration } : {}),
    code: discovered ? cheat.code : maskedCode(cheat.code),
    found: discovered,
    discovered,
  };
}

// A safe initial checklist for static rendering. A cheat system's `entries` getter supplies the
// live version, replacing the mask with the code only for ids discovered by that system.
export const CHEAT_LISTING = Object.freeze(
  CHEAT_CODES.map(cheat => Object.freeze(checklistEntry(cheat, false))),
);

function readDiscovered(storage, storageKey) {
  try {
    const value = JSON.parse(storage?.getItem?.(storageKey) || '[]');
    return Array.isArray(value) ? value.filter(id => BY_ID.has(id)) : [];
  } catch {
    return [];
  }
}

export function createCheatSystem({
  onActivate = () => {},
  storage = null,
  storageKey = CHEAT_STORAGE_KEY,
} = {}) {
  const discovered = new Set(readDiscovered(storage, storageKey));

  function persist() {
    try {
      storage?.setItem?.(storageKey, JSON.stringify([...discovered]));
    } catch {
      // Persistence is optional; private browsing and denied storage must not block cheats.
    }
  }

  function match(input) {
    return BY_CODE.get(normalizeCode(input)) || null;
  }

  function discover(id) {
    if (!BY_ID.has(id) || discovered.has(id)) return false;
    discovered.add(id);
    persist();
    return true;
  }

  function activate(input) {
    const normalized = normalizeCode(input);
    const cheat = match(normalized);
    if (!cheat) {
      return {
        ok: false,
        reason: normalized
          ? 'Unknown cheat code. Check the spelling and try again.'
          : 'Enter a cheat code.',
      };
    }

    discover(cheat.id);
    onActivate(cheat);
    return { ok: true, cheat };
  }

  return {
    activate,
    match,
    discover,
    isDiscovered: id => discovered.has(id),
    get entries() {
      return CHEAT_CODES.map(cheat => checklistEntry(cheat, discovered.has(cheat.id)));
    },
  };
}
