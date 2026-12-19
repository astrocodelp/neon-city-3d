import test from 'node:test';
import assert from 'node:assert/strict';
import { blackjackTotal, createCasino, pokerResult } from '../js/casino.js';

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

test('poker ranks the wheel, royal flush and high pair, and draws only unheld cards', () => {
  assert.deepEqual(pokerResult([0, 14, 28, 42, 12]), ['Straight', 4]);
  assert.deepEqual(pokerResult([8, 9, 10, 11, 12]), ['Royal flush', 250]);
  assert.deepEqual(pokerResult([9, 22, 0, 2, 4]), ['Jacks or better', 1]);
  const state = {money: 100};
  const casino = createCasino({state, save: () => true, random: () => 0});
  casino.play('poker', 10);
  const cards = casino.round.cards;
  const {hand} = casino.draw(new Set([0, 3]));
  assert.equal(hand.cards[0], cards[0]);
  assert.equal(hand.cards[3], cards[3]);
  for (const index of [1, 2, 4]) assert.ok(!cards.includes(hand.cards[index]));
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
  const state = {money: 100};
  const casino = createCasino({state, save: () => canSave, random: () => 0});
  casino.play('poker', 10);
  assert.equal(state.money, 100);
  assert.equal(casino.round, null);
  canSave = true;
  casino.play('poker', 10);
  const previous = structuredClone(casino.round);
  canSave = false;
  casino.draw(new Set());
  assert.equal(state.money, 90);
  assert.deepEqual(casino.round, previous);
});
