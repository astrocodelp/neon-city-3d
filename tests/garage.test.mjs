// Garage upgrades, prices and the $25,000 debt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { UPGRADES, UPGRADE_IDS, DEBT_GOAL, BASE_MAX_SPEED, createEconomy, describeUpgrade } from '../js/garage.js';
import { createVehicleSystem } from '../js/vehicle-system.js';

test('three upgrades with three rising tiers, prices and stats', () => {
  assert.deepEqual(UPGRADE_IDS.sort(), ['armor', 'grip', 'maxSpeed']);
  for (const id of UPGRADE_IDS) {
    const t = UPGRADES[id].tiers;
    assert.equal(t.length, 3, id);
    for (let i = 1; i < 3; i++) { assert.ok(t[i].price > t[i - 1].price, id + ' price rises'); assert.ok(t[i].value > t[i - 1].value, id + ' stat rises'); }
  }
  assert.ok(UPGRADES.maxSpeed.tiers[0].value > BASE_MAX_SPEED);
  assert.ok(UPGRADES.armor.tiers[2].value < 1, 'armour never makes a car invulnerable');
  assert.equal(DEBT_GOAL, 25000);
});

test('buying a tier charges its price, raises the stat and goes tier by tier', () => {
  const e = createEconomy(), wallet = { money: 10000 };
  assert.deepEqual(e.stats(), { maxSpeed: 25, grip: 1, armor: 0 });
  const a = e.buy(wallet, 'maxSpeed');
  assert.equal(a.ok, true); assert.equal(a.price, 700); assert.equal(wallet.money, 9300);
  assert.equal(e.tier('maxSpeed'), 1); assert.equal(e.stats().maxSpeed, 28);
  assert.equal(e.price('maxSpeed'), 1400);
  assert.equal(e.buy(wallet, 'maxSpeed').ok, true); assert.equal(e.buy(wallet, 'maxSpeed').ok, true);
  assert.equal(wallet.money, 10000 - 700 - 1400 - 2600);
  const maxed = e.buy(wallet, 'maxSpeed');
  assert.equal(maxed.ok, false); assert.match(maxed.reason, /fully upgraded/);
  assert.equal(e.price('maxSpeed'), null);
  assert.equal(e.stats().maxSpeed, 34);
  assert.equal(e.buy(wallet, 'wings').ok, false);
});

test('the wallet can never be overspent', () => {
  const e = createEconomy(), wallet = { money: 599 };
  const r = e.buy(wallet, 'armor');
  assert.equal(r.ok, false); assert.match(r.reason, /\$600/); assert.equal(wallet.money, 599); assert.equal(e.tier('armor'), 0);
  wallet.money = 600;
  assert.equal(e.buy(wallet, 'armor').ok, true); assert.equal(wallet.money, 0);
  assert.equal(e.buy(wallet, 'armor').ok, false); assert.equal(wallet.money, 0);
  wallet.money = NaN;
  assert.equal(e.buy(wallet, 'grip').ok, false);
});

test('upgrades write the stats onto a vehicle and armour absorbs crash damage', () => {
  const e = createEconomy({ upgrades: { maxSpeed: 2, grip: 3, armor: 1 } });
  const car = { maxSpeed: 12 };
  e.applyTo(car); e.applyTo(car);   // idempotent
  assert.deepEqual([car.maxSpeed, car.grip, car.armor], [31, 1.3, 0.2]);
  assert.equal(e.absorb(10), 8); assert.equal(e.absorb(-5), 0);
  assert.equal(createEconomy().absorb(10), 10);
  // the vehicle system really uses them: a faster car reaches a higher top speed and turns harder
  const drive = v => {
    const sys = createVehicleSystem(); sys.enter(v, { x: v.x, z: v.z });
    let last; for (let i = 0; i < 600; i++) last = sys.step({ forward: true }, 1 / 60);
    const h = v.heading; for (let i = 0; i < 30; i++) sys.step({ forward: true, left: true }, 1 / 60);
    return { speed: last.speed, turned: v.heading - h };
  };
  const base = drive({ id: 'a', x: 0, z: 0, heading: 0, speed: 0 });
  const fast = drive(e.applyTo({ id: 'b', x: 0, z: 0, heading: 0, speed: 0 }));
  assert.ok(fast.speed > base.speed + 4, `${fast.speed} vs ${base.speed}`);
  assert.ok(Math.abs(fast.turned) > Math.abs(base.turned));
});

test('debt starts at $25,000, payments never exceed cash or debt, paying it off ends the goal once', () => {
  const e = createEconomy(), wallet = { money: 1000 };
  assert.equal(e.debt, 25000); assert.equal(e.cleared, false);
  assert.equal(e.payDebt({ money: 0 }, 500).ok, false);
  const p = e.payDebt(wallet, 400);
  assert.deepEqual([p.ok, p.paid, p.debt, wallet.money], [true, 400, 24600, 600]);
  const all = e.payDebt(wallet);
  assert.deepEqual([all.paid, wallet.money, e.debt], [600, 0, 24000]);
  wallet.money = 99999;
  const last = e.payDebt(wallet);
  assert.equal(last.paid, 24000); assert.equal(last.cleared, true);
  assert.equal(wallet.money, 99999 - 24000); assert.equal(e.debt, 0); assert.equal(e.cleared, true);
  assert.equal(e.congratsPending, true);
  assert.equal(e.takeCongrats(), true); assert.equal(e.takeCongrats(), false);
  const again = e.payDebt(wallet);
  assert.equal(again.ok, false); assert.equal(again.paid, 0);
  assert.equal(wallet.money, 99999 - 24000, 'no money lost after the debt is gone');
});

test('save round-trip keeps debt, tiers and a pending congratulations; bad data is clamped', () => {
  const e = createEconomy(), w = { money: 5000 };
  e.buy(w, 'grip'); e.buy(w, 'armor'); e.buy(w, 'armor'); e.payDebt(w, 1000);
  const saved = JSON.parse(JSON.stringify(e.serialize()));
  const f = createEconomy(saved);
  assert.equal(f.debt, e.debt); assert.deepEqual(f.tiers(), { maxSpeed: 0, grip: 1, armor: 2 });
  const bad = createEconomy({ debt: -50, upgrades: { maxSpeed: 99, grip: -3, armor: 'x' } });
  assert.equal(bad.debt, 0); assert.deepEqual(bad.tiers(), { maxSpeed: 3, grip: 0, armor: 0 });
  assert.equal(createEconomy({ debt: 1e9 }).debt, DEBT_GOAL);
  assert.equal(createEconomy(null).debt, DEBT_GOAL);
  const cleared = createEconomy({ debt: 0, congrats: true });
  assert.equal(cleared.cleared, true); assert.equal(cleared.congratsPending, true);
  assert.equal(createEconomy({ debt: 100, congrats: true }).congratsPending, false);
});

test('garage button text names the next tier, its price and the stat change', () => {
  const e = createEconomy();
  assert.equal(describeUpgrade(e, 'maxSpeed'), 'Engine I · $700 · Top speed 25 m/s → 28 m/s');
  assert.equal(describeUpgrade(e, 'armor'), 'Armor I · $600 · Armor 0% → 20%');
  e.buy({ money: 9999 }, 'grip');
  assert.equal(describeUpgrade(e, 'grip'), 'Tyres II · $1,000 · Grip 1.1x → 1.2x');
  for (let i = 0; i < 2; i++) e.buy({ money: 9999 }, 'grip');
  assert.equal(describeUpgrade(e, 'grip'), 'Tyres · MAX · Grip 1.3x');
});
