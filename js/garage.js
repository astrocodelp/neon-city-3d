// Economy: car upgrades bought at the Torque Works garage and the $25,000 debt that is the story goal.
// Pure logic (no DOM, no three.js), node-tested. The wallet is any object with a numeric `money`
// (game.js passes its `state`), so spending can never go below zero.
import { specOf } from './vehicle-classes.js';

export const DEBT_GOAL = 25000;
export const BASE_MAX_SPEED = 25;   // m/s, an ordinary car; js/vehicle-classes.js knows the others

// Three tiers each. `value` is the stat at that tier: top speed in m/s, steering rate multiplier,
// share of collision damage absorbed.
export const UPGRADES = {
  maxSpeed: { label: 'Engine', stat: 'Top speed', unit: ' m/s', tiers: [{ price: 700, value: 28 }, { price: 1400, value: 31 }, { price: 2600, value: 34 }] },
  grip: { label: 'Tyres', stat: 'Grip', unit: 'x', tiers: [{ price: 500, value: 1.1 }, { price: 1000, value: 1.2 }, { price: 1800, value: 1.3 }] },
  armor: { label: 'Armor', stat: 'Armor', unit: '%', tiers: [{ price: 600, value: 0.2 }, { price: 1200, value: 0.4 }, { price: 2200, value: 0.6 }] },
};
export const UPGRADE_IDS = Object.keys(UPGRADES);
export const PAYMENTS = [500, 2500];   // quick-pay amounts offered at the bank and the garage

const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));

export function createEconomy(saved) {
  let debt = DEBT_GOAL, cleared = false, congrats = false;
  const tier = Object.fromEntries(UPGRADE_IDS.map(id => [id, 0]));

  function restore(data) {
    if (!data || typeof data !== 'object') return false;
    if (Number.isFinite(data.debt)) debt = clampInt(data.debt, 0, DEBT_GOAL);
    cleared = debt === 0;
    congrats = cleared && data.congrats === true;
    for (const id of UPGRADE_IDS) tier[id] = clampInt(data.upgrades?.[id], 0, UPGRADES[id].tiers.length);
    return true;
  }
  if (saved) restore(saved);

  /** Price of the next tier of `id`, or null when it is fully upgraded. */
  const price = id => UPGRADES[id]?.tiers[tier[id]]?.price ?? null;
  const value = (id, at = tier[id]) => (at ? UPGRADES[id].tiers[at - 1].value : id === 'maxSpeed' ? BASE_MAX_SPEED : id === 'grip' ? 1 : 0);

  function buy(wallet, id) {
    if (!UPGRADES[id]) return { ok: false, reason: 'Unknown upgrade' };
    const cost = price(id);
    if (cost === null) return { ok: false, reason: UPGRADES[id].label + ' is fully upgraded' };
    if (!(wallet.money >= cost)) return { ok: false, reason: `Need $${cost.toLocaleString('en-US')}, you have $${Math.max(0, Math.floor(wallet.money)).toLocaleString('en-US')}`, price: cost };
    wallet.money -= cost; tier[id]++;
    return { ok: true, id, tier: tier[id], price: cost, value: value(id) };
  }

  /** Pay up to `amount` (default: everything in the wallet) towards the debt. */
  function payDebt(wallet, amount = Infinity) {
    if (debt <= 0) return { ok: false, reason: 'Debt already paid', paid: 0, debt };
    const pay = Math.floor(Math.min(amount, debt, Math.max(0, wallet.money)));
    if (pay <= 0) return { ok: false, reason: 'No cash to pay with', paid: 0, debt };
    wallet.money -= pay; debt -= pay;
    const done = debt === 0 && !cleared;
    if (done) { cleared = true; congrats = true; }
    return { ok: true, paid: pay, debt, cleared: done };
  }

  return {
    get debt() { return debt; },
    get paid() { return DEBT_GOAL - debt; },
    get cleared() { return cleared; },
    /** True once between the last payment and takeCongrats(): the screen has not been shown yet. */
    get congratsPending() { return congrats; },
    takeCongrats() { const was = congrats; congrats = false; return was; },
    tier: id => tier[id],
    tiers: () => ({ ...tier }),
    price, value, buy, payDebt, restore,
    /** The stats the player's car should have with the upgrades bought so far. */
    stats: () => ({ maxSpeed: value('maxSpeed'), grip: value('grip'), armor: value('armor') }),
    /** Write the stats onto a vehicle (idempotent, so it can be called on every entry and purchase). */
    applyTo(vehicle) {
      if (!vehicle) return vehicle;
      const s = { maxSpeed: value('maxSpeed'), grip: value('grip'), armor: value('armor') };
      vehicle.maxSpeed = (vehicle.baseMaxSpeed ?? specOf(vehicle).top) + s.maxSpeed - BASE_MAX_SPEED; vehicle.grip = s.grip; vehicle.armor = s.armor;
      return vehicle;
    },
    /** Health lost in a crash after armour: points in, points out (never negative). */
    absorb: points => Math.max(0, points) * (1 - value('armor')),
    serialize: () => ({ debt, upgrades: { ...tier }, congrats }),
  };
}

/** One-line description of an upgrade for the garage buttons. */
export function describeUpgrade(economy, id) {
  const u = UPGRADES[id], next = economy.price(id), at = economy.tier(id);
  const show = v => (u.unit === '%' ? Math.round(v * 100) + '%' : u.unit === 'x' ? v.toFixed(1) + 'x' : v + u.unit);
  if (next === null) return `${u.label} · MAX · ${u.stat} ${show(economy.value(id))}`;
  return `${u.label} ${'I'.repeat(at + 1)} · $${next.toLocaleString('en-US')} · ${u.stat} ${show(economy.value(id))} → ${show(u.tiers[at].value)}`;
}
