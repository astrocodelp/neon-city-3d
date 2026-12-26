// Wanted level: one `heat` value (0-100) mapped to 0-5 stars. Pure rules, no three.js and no DOM,
// so it is unit-tested in node (tests/wanted.test.mjs). It is the single source of truth for police
// attention: combat-system, heists and the HUD all read it instead of keeping their own heat.
//
// Star thresholds (heat >= value):  1 star 10 | 2 stars 40 | 3 stars 60 | 4 stars 80 | 5 stars 95
// (2 stars = 40 lines up with the siren and dispatch threshold in ai-media.js.)
// Crimes add heat (see CRIMES). A crime nobody official saw (`seen: false`) adds half.
// Heat only falls while the player is NOT seen by police, and only once the search has started
// (after SEARCH_AFTER unseen seconds). Once unseen for SEARCH_AFTER seconds the
// state is 'search' (cruisers go to the last known position); after CLEAR_AFTER unseen seconds in
// total the stars clear. Any crime or sighting restarts the unseen clock.
export const STAR_THRESHOLDS = [10, 40, 60, 80, 95];
export const MAX_HEAT = 100;
export const SEARCH_AFTER = 6;   // s unseen before pursuit becomes search
export const CLEAR_AFTER = 15;   // s unseen before the stars clear
export const DECAY_PER_SEC = 2;  // heat lost per unseen second

/** wanted:change reasons that wipe the sheet (arrest, death, load): the stars did not fade because the player escaped. */
export const WANTED_RESET_REASONS = ['detained', 'flatlined', 'load', 'reset'];
export const isWantedReset = reason => WANTED_RESET_REASONS.includes(reason);

export const CRIMES = {
  'vehicle-theft': 40,
  assault: 15,
  'assault-officer': 40,
  death: 45,
  'ped-hit': 12,
  'heist-stage': 6,
};

// Fine for a DETAINED arrest: a share of the cash and a minimum, both growing with the stars,
// and never more than half of the cash.
const DETAIN = { 2: [0.1, 50], 3: [0.15, 100], 4: [0.2, 150], 5: [0.25, 250] };
export function detainedFine(money, stars = 2) {
  const cash = Math.max(0, Math.floor(money) || 0), [share, least] = DETAIN[Math.max(2, Math.min(5, stars | 0))];
  return Math.min(Math.floor(cash / 2), Math.max(least, Math.round(cash * share)));
}

export const starsForHeat = heat => STAR_THRESHOLDS.reduce((n, t) => n + (heat >= t ? 1 : 0), 0);

export function createWanted({ now = () => 0, onChange = () => {} } = {}) {
  let heat = 0, unseen = 0, lastStars = 0, lastState = 'clear', lastCrime = null;
  const stars = () => starsForHeat(heat);
  const state = () => (stars() === 0 ? 'clear' : unseen >= SEARCH_AFTER ? 'search' : 'pursuit');
  // `changed` only fires when the star count or state moves, never per frame.
  function notify(reason) {
    const s = stars(), st = state();
    if (s === lastStars && st === lastState) return;
    const prev = lastStars, prevState = lastState;
    lastStars = s; lastState = st;
    onChange({ stars: s, prev, state: st, prevState, reason, heat, at: now() });
  }
  function addHeat(amount, reason = 'heat') {
    amount = Number(amount);
    if (!Number.isFinite(amount) || amount === 0) return heat;
    heat = Math.max(0, Math.min(MAX_HEAT, heat + amount));
    if (amount > 0 && heat > 0) unseen = 0;
    notify(reason);
    return heat;
  }
  // `scale` 0..1: part of the crime's heat, so a second hit on one person counts less than the first.
  function addCrime(type, { seen = true, scale = 1 } = {}) {
    const base = CRIMES[type];
    if (!base) return heat;
    lastCrime = type;
    return addHeat(base * (seen ? 1 : 0.5) * Math.max(0, Math.min(1, scale)), type);
  }
  // seenByPolice: an officer or cruiser has line of sight to the player this frame.
  function update(dt, { seenByPolice = false } = {}) {
    dt = Math.max(0, Math.min(Number(dt) || 0, 0.25));
    if (heat <= 0) { unseen = 0; return; }
    if (seenByPolice) unseen = 0;
    else {
      unseen += dt;
      // Grace period: the first SEARCH_AFTER unseen seconds hold the stars (cruisers are still closing in).
      if (unseen > SEARCH_AFTER) heat = Math.max(0, heat - DECAY_PER_SEC * Math.min(dt, unseen - SEARCH_AFTER));
      if (unseen >= CLEAR_AFTER) heat = 0;
    }
    if (heat === 0) unseen = 0;
    notify('update');
  }
  function reset(reason = 'reset') { heat = 0; unseen = 0; lastCrime = null; notify(reason); }
  const serialize = () => ({ heat: Math.round(heat * 10) / 10, unseen: Math.round(unseen * 10) / 10 });
  function restore(data) {
    if (!data || typeof data !== 'object') return false;
    heat = Math.max(0, Math.min(MAX_HEAT, Number(data.heat) || 0));
    unseen = heat > 0 ? Math.max(0, Math.min(CLEAR_AFTER, Number(data.unseen) || 0)) : 0;
    lastStars = stars(); lastState = state(); // restoring is silent: no dispatch call for old crimes
    return true;
  }
  /** The level somebody else keeps: in a crew room the host's game does. */
  function mirror(data) { heat = Math.max(0, Math.min(MAX_HEAT, Number(data.heat) || 0)); unseen = heat ? Math.max(0, Number(data.unseen) || 0) : 0; notify('mirror'); }
  return {
    mirror, addCrime, addHeat, update, reset, serialize, restore,
    // Lower heat without counting it as a crime or touching the unseen clock (e.g. cover after a heist stage).
    reduce(amount) { heat = Math.max(0, heat - Math.max(0, Number(amount) || 0)); notify('reduce'); },
    set(value) { heat = Math.max(0, Math.min(MAX_HEAT, Number(value) || 0)); if (heat > 0) unseen = 0; notify('set'); },
    get heat() { return heat; },
    get stars() { return stars(); },
    get state() { return state(); },
    get unseenFor() { return unseen; },
    get lastCrime() { return lastCrime; },
  };
}
