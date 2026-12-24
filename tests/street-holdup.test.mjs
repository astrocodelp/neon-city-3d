import test from 'node:test';
import assert from 'node:assert/strict';
import { ALARM, ARRIVE, CITY_GAP, HOT, NERVE, PLAY_GAP, STORM, TARGETS, createHoldup, createStreetRecords, lockFor, pickAction, planFor } from '../js/street/holdup.js';
import { createWanted } from '../js/wanted-system.js';

const ALL = Object.keys(TARGETS), FILES = ['Daybreak_Market', 'Meridian_Motors', 'Ionworks_Armory'], TEMPERS = ['calm', 'jumpy', 'stubborn'];
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A player: taps when the nerve they see (with an error) is under their limit, a moment later.
const BOTS = { attentive: [46, 5, 0.3], average: [46, 17, 0.5], careless: [52, 30, 0.7] };
function play(file, temper, bot, random, leaveAtTell) {
  const [limit, error, delay] = BOTS[bot], holdup = createHoldup({ random });
  holdup.start(file, { temper, till: 200 });
  const dt = 1 / 60;
  let due = null, t = 0, last = -9, leave = null;
  while (t < 60) {
    t += dt;
    const events = holdup.tick(dt, { inside: true });
    if (events.includes('alarm')) return { clean: false, share: holdup.share };
    if (events.includes('full')) break;
    if (leaveAtTell && events.includes('tell')) leave = t + 0.8;
    if (leave !== null && t >= leave) break;
    if (due === null && holdup.nerve + (random() * 2 - 1) * error < limit) due = t + delay * (0.7 + 0.6 * random());
    if (due !== null && t >= due && t - last >= 0.35) {
      holdup.press(t);
      last = t;
      due = null;
      if (holdup.state === 'alarm') return { clean: false, share: holdup.share };
    }
  }
  return { clean: true, share: holdup.share };
}
function score(file, temper, bot, leaveAtTell = false) {
  const random = rng(7), runs = 1500;
  let clean = 0, share = 0;
  for (let i = 0; i < runs; i++) {
    const out = play(file, temper, bot, random, leaveAtTell);
    clean += out.clean;
    share += out.share;
  }
  return { clean: clean / runs * 100, share: share / runs * 100 };
}
const near = (value, want, what) => assert.ok(Math.abs(value - want) <= 5, `${what}: ${value.toFixed(1)} should be about ${want}`);

test('an attentive player empties the till clean, the Armory less surely', () => {
  const want = [[100, 100, 100], [100, 99, 100], [92, 94, 73]];
  FILES.forEach((file, i) => TEMPERS.forEach((temper, j) => near(score(file, temper, 'attentive').clean, want[i][j], `${file} ${temper}`)));
});

test('the new tills: a market like the other, two small ones that forgive, a teller you leave in time', () => {
  for (const temper of TEMPERS) {
    assert.deepEqual(score('Sunburst_Market', temper, 'average'), score('Daybreak_Market', temper, 'average'));
    for (const file of ['Prism_Strand_Salon', 'Ironcomb_Barber']) assert.ok(score(file, temper, 'average').clean > 95, file);
    const all = score('Neon_Bank', temper, 'average'), tell = score('Neon_Bank', temper, 'average', true);
    assert.ok(all.clean < 10, 'the whole teller drawer trips the alarm ' + all.clean);
    assert.ok(tell.clean > 99 && tell.share > 45 && tell.share < 75, JSON.stringify(tell));
  }
  assert.ok(score('Ironcomb_Barber', 'jumpy', 'careless').clean < 80, 'but not everything');
});

test('leaving at the tell is always clean and keeps most of the till', () => {
  const range = [[84, 93], [75, 85], [68, 78]];
  FILES.forEach((file, i) => TEMPERS.forEach(temper => {
    const out = score(file, temper, 'average', true);
    assert.ok(out.clean > 99, `${file} ${temper} clean ${out.clean}`);
    assert.ok(out.share > range[i][0] - 6 && out.share < range[i][1] + 5, `${file} ${temper} share ${out.share}`);
  }));
});

test('staying for the whole till is a gamble, worst with a jumpy clerk and a careless hand', () => {
  for (const file of FILES) {
    const [calm, jumpy, stubborn] = TEMPERS.map(temper => score(file, temper, 'average').clean);
    assert.ok(jumpy < calm && jumpy < stubborn, `${file}: ${calm} ${jumpy} ${stubborn}`);
    assert.ok(score(file, 'jumpy', 'careless').clean < 10);
  }
  assert.ok(score('Ionworks_Armory', 'calm', 'average').clean < score('Daybreak_Market', 'calm', 'average').clean - 15);
});

test('doing nothing trips the alarm after about ten seconds, mashing within one', () => {
  for (const file of ALL) for (const temper of TEMPERS) for (const mash of [false, true]) {
    const holdup = createHoldup({ random: rng(3) });
    holdup.start(file, { temper, till: 200 });
    let t = 0;
    while (holdup.state !== 'alarm' && t < 30) {
      t += 0.02;
      if (mash) holdup.press(t);
      holdup.tick(0.02, { inside: true });
    }
    assert.ok(mash ? t < 1 : t > 7.5 && t < 13, `${file} ${temper} ${mash ? 'mashing' : 'idle'}: ${t.toFixed(2)} s`);
  }
});

test('taps closer than the gap are ignored', () => {
  const holdup = createHoldup({ random: () => 0.5 });
  holdup.start('Daybreak_Market', { temper: 'calm', till: 200 });
  assert.equal(holdup.press(0), true);
  assert.equal(holdup.press(NERVE.gap - 0.01), false);
  assert.equal(holdup.press(NERVE.gap + 0.01), true);
});

test('you can leave in every state, and what is in the bag is yours once', () => {
  const holdup = createHoldup({ random: () => 0.5 });
  const run = () => holdup.start('Daybreak_Market', { temper: 'calm', till: 200 });
  run();
  for (let i = 0; i < 30; i++) holdup.tick(0.1, { inside: true });
  const out = holdup.exit();
  assert.ok(out.amount > 20 && out.alarmed === false && Number.isInteger(out.amount));
  assert.equal(holdup.state, 'idle');

  run();
  holdup.tick(1, { inside: true, distance: 3 });
  assert.equal(holdup.state, 'leaving');
  assert.equal(holdup.press(1), false, 'the clerk stops packing when you step away');
  assert.equal(holdup.exit().amount, 0);

  run();
  while (holdup.state !== 'alarm') holdup.tick(0.5, { inside: true });
  const loud = holdup.exit();
  assert.equal(loud.alarmed, true);
  assert.equal(holdup.state, 'alarm', 'still hot outside');
  assert.equal(holdup.exit(), null, 'paid once');
  assert.deepEqual(holdup.tick(0.1, { inside: true }), ['cornered'], 'going back in to hide does not work');
  assert.equal(holdup.state, 'cornered');
  holdup.exit();
  assert.equal(holdup.state, 'alarm');
  holdup.clear();
  assert.equal(holdup.state, 'idle');
});

test('staying after the alarm: cornered, then they come in', () => {
  const holdup = createHoldup({ random: () => 0.5 });
  holdup.start('Ionworks_Armory', { temper: 'calm', till: 400 });
  const seen = [];
  let t = 0, alarmAt = 0, cornerAt = 0;
  while (!seen.includes('storm') && t < 80) {
    t += 0.1;
    for (const event of holdup.tick(0.1, { inside: true })) {
      seen.push(event);
      if (event === 'alarm') alarmAt = t;
      if (event === 'cornered') cornerAt = t;
    }
  }
  assert.ok(Math.abs(cornerAt - alarmAt - ARRIVE) < 0.3 && Math.abs(t - cornerAt - STORM) < 0.3);
  assert.equal(seen.filter(event => event === 'alarm').length, 1);
});

test('the alarm star lasts fifteen unseen seconds, and police outside hold it', () => {
  const wanted = createWanted();
  wanted.addHeat(HOT, 'store-robbery');
  assert.equal(wanted.stars, 1);
  for (let t = 0; t < 14.5; t += 0.25) wanted.update(0.25, { seenByPolice: false });
  assert.equal(wanted.stars, 1);
  wanted.update(0.25, {});
  wanted.update(0.25, {});
  assert.equal(wanted.stars, 0);
  wanted.addHeat(HOT);
  for (let t = 0; t < 30; t += 0.25) { wanted.update(0.25, {}); wanted.update(0, { seenByPolice: true }); }
  assert.equal(wanted.stars, 1);
});

test('once a day and once in twelve minutes of play; a reload changes nothing', () => {
  const records = createStreetRecords();
  assert.equal(records.first, true);
  records.mark('Daybreak_Market', { day: 4, playtime: 100 });
  const at = (day, playtime) => lockFor(records.get('Daybreak_Market'), { day, playtime });
  assert.equal(at(4, 9999), 'day');
  assert.equal(at(5, 100 + PLAY_GAP - 1), 'wait', 'sleeping does not reopen it');
  assert.equal(at(5, 100 + PLAY_GAP), null);
  const saved = JSON.parse(JSON.stringify(records.serialize()));
  records.restore(null);
  assert.equal(records.get('Daybreak_Market'), null);
  records.restore(saved);
  assert.deepEqual(records.serialize(), saved);
  assert.deepEqual(planFor('Daybreak_Market', null, { day: 7 }), planFor('Daybreak_Market', null, { day: 7 }));
  assert.equal(planFor('Daybreak_Market', null, { day: 7, first: true }).temper, 'calm');
});

test('a recent robbery halves the till and starts the alarm higher', () => {
  const full = planFor('Meridian_Motors', null, { day: 9 });
  const [low, high] = TARGETS.Meridian_Motors.till;
  assert.ok(full.till >= low && full.till <= high && full.head === 0);
  const again = planFor('Meridian_Motors', { day: 8, times: 1 }, { day: 9 });
  assert.equal(again.till, Math.floor(full.till / 2));
  assert.equal(again.head, ALARM.again);
  const later = planFor('Meridian_Motors', { day: 5, times: 9 }, { day: 9 });
  assert.equal(later.till, full.till);
  assert.equal(later.head, ALARM.most);
});

// The greedy farm: always the richest open till, no travel, no arrest, and enough sleep for every till to be full.
function farm(value) {
  const records = createStreetRecords();
  let money = 0, day = 1, playtime = 0;
  for (; playtime < 72000; playtime += 5) {
    day += 4;
    const open = ALL.filter(file => !records.lock(file, { day, playtime }))
      .map(file => [value(file, records.get(file), day), file]).sort((a, b) => b[0] - a[0])[0];
    if (!open) continue;
    money += open[0];
    records.mark(open[1], { day, playtime });
  }
  return money / (playtime / 60);
}
test('a player who sleeps as often as they can earns under $100 a minute', () => {
  const real = farm((file, record, day) => planFor(file, record, { day }).till);
  const average = farm(file => (TARGETS[file].till[0] + TARGETS[file].till[1]) / 2);
  assert.ok(real > 40 && real < 100, String(real));
  assert.ok(Math.abs(average - 77) < 2, String(average));
});

test('one hold-up puts the whole city on guard for five minutes of play', () => {
  const records = createStreetRecords();
  assert.equal(records.lock('Neon_Bank', { day: 2, playtime: 0 }), null, 'a new game is open at once');
  records.mark('Daybreak_Market', { day: 2, playtime: 0 });
  assert.equal(records.lock('Neon_Bank', { day: 2, playtime: CITY_GAP - 1 }), 'city');
  assert.equal(records.lock('Neon_Bank', { day: 9, playtime: CITY_GAP - 1 }), 'city', 'sleeping does not help');
  assert.equal(records.lock('Daybreak_Market', { day: 2, playtime: 50 }), 'day', 'the shop itself says so first');
  assert.equal(records.lock('Neon_Bank', { day: 2, playtime: CITY_GAP + 1 }), null);
  records.mark('Neon_Bank', { day: 2, playtime: 1000 });
  assert.equal(records.lock('Neon_Bank', { day: 9, playtime: 1000 + 2399 }), 'wait', 'a bank needs forty minutes');
  assert.equal(records.lock('Neon_Bank', { day: 9, playtime: 1000 + 2400 }), null);
});

test('saves of before the city was on guard load, also in the middle of a wait', () => {
  const records = createStreetRecords();
  records.restore({ v: 1, robbed: { Ionworks_Armory: { day: 4, times: 2, played: 900 } }, hint: true });
  assert.equal(records.lock('Ionworks_Armory', { day: 5, playtime: 1000 }), 'wait');
  assert.equal(records.lock('Ionworks_Armory', { day: 5, playtime: 900 + PLAY_GAP }), null);
  assert.equal(records.lock('Daybreak_Market', { day: 5, playtime: 1000 }), null);
  // A time from the future counts from now on, so it can never lock for hours.
  records.restore({ v: 1, robbed: {}, hint: true, last: 9e9 });
  assert.equal(records.lock('Daybreak_Market', { day: 5, playtime: 1000 }), 'city');
  assert.equal(records.lock('Daybreak_Market', { day: 5, playtime: 1000 + CITY_GAP }), null);
  for (const last of ['x', -4, null, NaN]) { records.restore({ last }); assert.equal(records.serialize().last, 0); }
});

const BANK = 'Meridian_Bank';
/** Walks the four places in this order, keeps the clerk calm, and leaves after the last. */
function vault(order, { till = 700, head = 0 } = {}) {
  const holdup = createHoldup({ random: () => 0.5 }), seen = [];
  holdup.start(BANK, { temper: 'calm', till, head });
  let t = 0, at = null;
  for (const id of order) {
    at = id;
    for (let n = 0; n < 60 / 0.05 && holdup.done[id] < 1; n++) {
      if (holdup.nerve < 45) holdup.press(t);
      t += 0.05;
      seen.push(...holdup.tick(0.05, { inside: true, distance: 2, reach: spot => spot === at }));
    }
  }
  return { holdup, seen, t };
}
test('the bank: the screen, the door, then cash or gold in any order', () => {
  const { till, seconds, spots } = TARGETS[BANK];
  assert.equal(spots.cash.share + spots.gold.share, 1);
  assert.deepEqual(till, [620, 820]);
  const all = vault(['terminal', 'vault', 'gold', 'cash']);
  assert.ok(Math.abs(all.t - seconds) < 1, 'thirty seconds of work: ' + all.t);
  assert.deepEqual(all.seen.filter(e => e.startsWith('done:')), ['done:terminal', 'done:vault', 'done:gold', 'done:cash']);
  assert.ok(all.holdup.full && all.seen.includes('full'));
  assert.equal(all.holdup.exit().amount, 700);
  for (const [id, share] of [['cash', 420], ['gold', 280]]) {
    const one = vault(['terminal', 'vault', id]);
    assert.equal(one.holdup.packing, true);
    assert.deepEqual([one.holdup.spot, one.holdup.bag], [id === 'cash' ? 'gold' : 'cash', share], 'you may leave after either');
  }
});

test('the bank: nothing opens out of turn or from afar, the nerve runs on the way, and the head start is real', () => {
  const holdup = createHoldup({ random: () => 0.5 });
  holdup.start(BANK, { temper: 'calm', till: 700 });
  assert.equal(holdup.spot, 'terminal');
  for (let i = 0; i < 20; i++) holdup.tick(0.1, { inside: true, distance: 4.9, reach: id => id === 'gold' || id === 'vault' });
  assert.deepEqual(holdup.done, { terminal: 0, vault: 0, cash: 0, gold: 0 });
  assert.ok(holdup.nerve < NERVE.start - 10 && holdup.packing, 'four metres from the middle is still the bank');
  holdup.tick(0.1, { inside: true, distance: 5.1 });
  assert.equal(holdup.packing, false);
  assert.equal(holdup.spot, null);
  assert.equal(holdup.exit().amount, 0);
  assert.equal(planFor(BANK, null, { day: 3 }).head, 20);
  assert.equal(planFor(BANK, { day: 1, times: 1 }, { day: 9 }).head, 20 + ALARM.again);
  const shop = createHoldup({ random: () => 0.5 });
  shop.start('Daybreak_Market', { temper: 'calm', till: 200 });
  assert.deepEqual([shop.spot, shop.done, shop.atSpot], [null, null, false]);
});

test('a damaged save gives a clean street', () => {
  const records = createStreetRecords();
  for (const junk of [null, 5, 'x', {}, { robbed: [] }, { robbed: { Daybreak_Market: { day: -1, times: 1 } } },
    { robbed: { Daybreak_Market: { day: 2, times: 'many' }, Nowhere: { day: 2, times: 1 } }, hint: 'yes' }]) {
    records.restore(junk);
    assert.deepEqual(records.serialize(), { v: 1, robbed: {}, hint: false, last: 0 }, JSON.stringify(junk));
  }
  records.restore({ robbed: { Daybreak_Market: { day: 3, times: 500, played: 'x' } }, hint: true });
  assert.deepEqual(records.serialize(), { v: 1, robbed: { Daybreak_Market: { day: 3, times: 99, played: 0 } }, hint: true, last: 0 });
});

test('the street action: the till indoors, a caller within reach outdoors', () => {
  assert.equal(pickAction({}), null);
  assert.equal(pickAction({ indoor: true, counter: 'offer' }).id, 'holdup');
  assert.equal(pickAction({ indoor: true, counter: 'offer', vault: true }).label[1], 'Rob the bank');
  assert.equal(pickAction({ indoor: true, counter: 'running' }).id, 'push');
  assert.equal(pickAction({ indoor: true, counter: 'offer', hidden: true }), null);
  assert.equal(pickAction({ counter: 'offer' }), null);
  assert.equal(pickAction({ caller: { distance: 4, how: 'pay' } }), null);
  assert.match(pickAction({ caller: { distance: 3, how: 'pay' } }).label[0], /^G · Pay \$40/);
  assert.equal(pickAction({ caller: { distance: 3, how: 'scare' } }).label[1], 'Scare them off');
});
