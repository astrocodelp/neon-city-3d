import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blackjackTotal, CASINO_STATIONS, createCasino, pocketColor, ROULETTE_LIMIT, ROULETTE_SPOTS, WHEEL,
} from '../js/casino.js';
import { LAYOUT, LAYOUT_CELLS } from '../js/casino-art.js';

// A random source that makes the ball land in `pocket`.
const landing = pocket => () => (pocket + .5) / 37;
const table = (pocket, money = 500, extra = {}) => {
  const state = {money};
  return {state, casino: createCasino({state, save: () => true, random: landing(pocket), ...extra})};
};

test('slots settle the wager and payout together and reject unaffordable wagers', () => {
  const state = {money: 10};
  const casino = createCasino({state, save: () => true, random: () => .99});
  assert.match(casino.play('slots', 25).message, /need more/);
  assert.equal(state.money, 10);
  assert.deepEqual(casino.play('slots', 10).symbols, [3, 3, 3]);
  assert.equal(state.money, 240);
});

test('blackjack handles soft aces and resumes a debited hand', () => {
  assert.equal(blackjackTotal([12, 25, 8]), 12);
  const state = {money: 100};
  let saved;
  const casino = createCasino({state, save: () => { saved = JSON.stringify(casino.round); return true; }, random: () => .1});
  casino.play('blackjack', 10);
  assert.equal(state.money, 90);
  const restored = createCasino({state, save: () => true});
  restored.restore(JSON.parse(saved));
  assert.deepEqual(restored.round, casino.round);
  assert.ok(restored.blackjack('stand').hand);
  assert.equal(restored.round, null);
  const settled = state.money;
  restored.blackjack('stand');
  assert.equal(state.money, settled);
});

test('the roulette wheel is the European one with a single zero', () => {
  assert.deepEqual(WHEEL, [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]);
  const red = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
  for (let n = 0; n <= 36; n++) assert.equal(pocketColor(n), n === 0 ? 'green' : red.includes(n) ? 'red' : 'black');
  // Red and black alternate all the way round.
  for (let i = 2; i < 37; i++) assert.notEqual(pocketColor(WHEEL[i]), pocketColor(WHEEL[i - 1]));
  assert.ok(CASINO_STATIONS.some(({game}) => game === 'roulette'));
});

test('every roulette bet pays its odds on every pocket and only there', () => {
  const wins = {
    red: n => pocketColor(n) === 'red', black: n => pocketColor(n) === 'black',
    odd: n => n % 2 === 1, even: n => n > 0 && n % 2 === 0,
    low: n => n >= 1 && n <= 18, high: n => n >= 19,
    dozen1: n => n >= 1 && n <= 12, dozen2: n => n >= 13 && n <= 24, dozen3: n => n >= 25,
    column1: n => n % 3 === 1, column2: n => n % 3 === 2, column3: n => n > 0 && n % 3 === 0,
  };
  assert.equal(ROULETTE_SPOTS.size, 37 + Object.keys(wins).length);
  for (const spot of ROULETTE_SPOTS.keys()) {
    const odds = /^\d+$/.test(spot) ? 35 : /^(dozen|column)/.test(spot) ? 2 : 1;
    const covers = wins[spot] ?? (n => n === Number(spot));
    for (let pocket = 0; pocket <= 36; pocket++) {
      const {state, casino} = table(pocket);
      const result = casino.spin([{spot, amount: 10}]);
      assert.equal(result.pocket, pocket);
      assert.equal(state.money, 490 + (covers(pocket) ? 10 * (odds + 1) : 0), spot + ' on ' + pocket);
      assert.equal(result.won, covers(pocket));
    }
  }
});

test('several roulette bets settle in one save with one result', () => {
  const state = {money: 200}, saves = [], results = [];
  const casino = createCasino({state, random: landing(17), save: () => { saves.push(state.money); return true; }, onResult: result => results.push(result)});
  const result = casino.spin([{spot: '17', amount: 5}, {spot: 'black', amount: 10}, {spot: '17', amount: 5}, {spot: 'dozen1', amount: 25}]);
  assert.equal(result.total, 45);
  assert.equal(result.payout, 360 + 20);
  assert.deepEqual(result.bets, [{spot: '17', amount: 10, payout: 360}, {spot: 'black', amount: 10, payout: 20}, {spot: 'dozen1', amount: 25, payout: 0}]);
  assert.equal(result.message, '17 Black · $380 returned');
  assert.deepEqual(saves, [200 - 45 + 380]);
  assert.deepEqual(results, [result]);
  assert.equal(casino.round, null);
  // Money back that is less than the wager is not a win.
  const small = table(17).casino.spin([{spot: 'black', amount: 5}, {spot: 'red', amount: 50}]);
  assert.equal(small.payout, 10);
  assert.equal(small.won, false);
});

test('roulette refuses bad, unaffordable and oversized bets without drawing a pocket', () => {
  let drawn = 0, saved = 0;
  const state = {money: 30};
  const casino = createCasino({state, save: () => { saved++; return true; }, random: () => { drawn++; return .5; }});
  for (const list of [undefined, [], [{spot: '37', amount: 5}], [{spot: 'red', amount: 7}], [{spot: 'red', amount: -5}], [{spot: 'red', amount: 0}], [null]]) {
    assert.match(casino.spin(list).message, /Place a chip/);
  }
  assert.match(casino.spin([{spot: 'red', amount: 25}, {spot: '7', amount: 10}]).message, /need more/);
  state.money = 1000;
  assert.match(casino.spin([{spot: 'red', amount: ROULETTE_LIMIT}, {spot: '7', amount: 5}]).message, /table limit/);
  assert.deepEqual([state.money, drawn, saved], [1000, 0, 0]);
  casino.play('blackjack', 5);
  if (casino.round) assert.match(casino.spin([{spot: 'red', amount: 5}]).message, /Finish your current hand/);
});

test('the printed layout has one clear cell for every roulette bet', () => {
  assert.deepEqual(LAYOUT_CELLS.map(cell => cell.spot).sort(), [...ROULETTE_SPOTS.keys()].sort());
  for (const [i, a] of LAYOUT_CELLS.entries()) {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= LAYOUT.units && a.y + a.h <= LAYOUT.rows + 1e-9);
    for (const b of LAYOUT_CELLS.slice(i + 1)) {
      assert.ok(a.x + a.w <= b.x + 1e-9 || b.x + b.w <= a.x + 1e-9 || a.y + a.h <= b.y + 1e-9 || b.y + b.h <= a.y + 1e-9, a.spot + ' overlaps ' + b.spot);
    }
  }
});

test('an open poker hand in an old save is refunded once and cleared', () => {
  const deck = Array.from({length: 52}, (_, index) => index);
  const old = {game: 'poker', bet: 25, cards: deck.slice(0, 5), deck: deck.slice(5), dealer: []};
  const state = {money: 75};
  let file = {money: 75, casino: old};
  const open = () => {
    const casino = createCasino({state, save: () => { file = structuredClone({money: state.money, casino: casino.round}); return true; }, random: () => .1});
    state.money = file.money;
    casino.restore(file.casino);
    return casino;
  };
  const casino = open();
  assert.equal(state.money, 100);
  assert.equal(casino.round, null);
  assert.equal(casino.takeRefund(), 25);
  assert.equal(casino.takeRefund(), 0);
  // Not saved yet: the file still holds the hand and the old balance, so loading again agrees.
  assert.equal(open().takeRefund(), 25);
  assert.equal(state.money, 100);
  open().play('slots', 5);
  assert.equal(file.casino, null);
  const after = state.money;
  assert.equal(open().takeRefund(), 0);
  assert.equal(state.money, after);
  // A broken entry is dropped without paying anything.
  state.money = 10;
  casino.restore({game: 'poker', bet: 9999});
  assert.equal(state.money, 10);
});

test('onResult reports settled wins and losses for secret triggers', () => {
  const wins = [];
  const winner = createCasino({ state: {money: 100}, save: () => true, random: () => 0.99, onResult: result => wins.push(result) });
  winner.play('slots', 10);
  assert.equal(wins.at(-1).won, true);
  const losses = [];
  const values = [0.5, 0.1, 0.9];
  const loser = createCasino({ state: {money: 100}, save: () => true, random: () => values.shift(), onResult: result => losses.push(result) });
  loser.play('slots', 10);
  assert.equal(losses.at(-1).won, false);
});

test('storage failure preserves the active hand and wallet', () => {
  let canSave = false;
  const state = {money: 100}, results = [];
  const casino = createCasino({state, save: () => canSave, random: () => .1, onResult: result => results.push(result)});
  casino.play('blackjack', 10);
  assert.equal(state.money, 100);
  assert.equal(casino.round, null);
  const spin = casino.spin([{spot: 'red', amount: 10}]);
  assert.match(spin.message, /could not be saved/);
  assert.equal(spin.pocket, undefined);
  assert.equal(state.money, 100);
  assert.deepEqual(results, []);
  canSave = true;
  casino.play('blackjack', 10);
  const previous = structuredClone(casino.round);
  assert.equal(previous.game, 'blackjack');
  canSave = false;
  casino.blackjack('stand');
  assert.equal(state.money, 90);
  assert.deepEqual(casino.round, previous);
});
