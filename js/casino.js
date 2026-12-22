export const CASINO = 'Neon_Casino';
export const CASINO_STATIONS = [
  {game: 'slots', label: 'Slots', x: -3.3, z: -2.5},
  {game: 'blackjack', label: 'Blackjack', x: -2.7, z: .8},
  {game: 'roulette', label: 'Roulette', x: 2.7, z: .8},
];

export function casinoStationAt({x, z}) {
  return CASINO_STATIONS.find(station => Math.hypot(station.x - x, station.z - z) < 1.35);
}

export const BETS = [5, 10, 25, 50];
const ranks = '23456789TJQKA';
const suits = '♠♥♦♣';
const cashLimit = 999999;

export const cardLabel = card => (ranks[card % 13] === 'T' ? '10' : ranks[card % 13]) + suits[Math.floor(card / 13)];

export function blackjackTotal(cards) {
  let total = 0, aces = 0;
  for (const card of cards) {
    const rank = card % 13;
    total += rank === 12 ? 11 : Math.min(10, rank + 2);
    if (rank === 12) aces++;
  }
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return total;
}

// European roulette: one zero. The order is the printed order around the wheel, clockwise.
export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const pocketColor = pocket => pocket === 0 ? 'green' : RED.has(pocket) ? 'red' : 'black';
export const pocketLabel = pocket => pocket + ' ' + {green: 'Green', red: 'Red', black: 'Black'}[pocketColor(pocket)];

// Every place on the felt that takes chips. `pays` is the odds to one; zero loses all outside bets.
const outside = {
  low: ['1 to 18', 1, n => n >= 1 && n <= 18],
  even: ['Even', 1, n => n > 0 && n % 2 === 0],
  red: ['Red', 1, n => RED.has(n)],
  black: ['Black', 1, n => n > 0 && !RED.has(n)],
  odd: ['Odd', 1, n => n % 2 === 1],
  high: ['19 to 36', 1, n => n >= 19],
};
[['1st', 0], ['2nd', 1], ['3rd', 2]].forEach(([name, i]) => {
  outside['dozen' + (i + 1)] = [name + ' dozen, ' + (i * 12 + 1) + ' to ' + (i * 12 + 12), 2, n => n > i * 12 && n <= i * 12 + 12];
});
for (let i = 1; i <= 3; i++) outside['column' + i] = ['Column ' + i + ', ' + i + ' to ' + (33 + i), 2, n => n > 0 && n % 3 === i % 3];
export const ROULETTE_SPOTS = new Map([
  ...Object.entries(outside).map(([id, [label, pays, covers]]) => [id, {label, pays, covers}]),
  ...Array.from({length: 37}, (_, number) => [String(number), {label: pocketLabel(number), pays: 35, covers: n => n === number}]),
]);
export const ROULETTE_LIMIT = 100; // all chips in one spin

export const rouletteTotal = bets => bets.reduce((sum, bet) => sum + bet.amount, 0);

// Chips come in BETS values, so one place holds any multiple of the smallest chip.
function readBets(bets) {
  if (!Array.isArray(bets) || !bets.length || bets.length > ROULETTE_SPOTS.size) return null;
  const merged = new Map();
  for (const bet of bets) {
    if (!bet || !ROULETTE_SPOTS.has(bet.spot) || !Number.isInteger(bet.amount) || bet.amount <= 0 || bet.amount % BETS[0]) return null;
    merged.set(bet.spot, (merged.get(bet.spot) ?? 0) + bet.amount);
  }
  return [...merged].map(([spot, amount]) => ({spot, amount}));
}

export const REELS = ['Cherry', 'Bell', 'Diamond', 'Seven'];
export const SLOT_PAYOUTS = [4, 8, 12, 24];
const reel = random => {
  const value = random();
  return value < .5 ? 0 : value < .8 ? 1 : value < .95 ? 2 : 3;
};

function shuffle(random) {
  const deck = Array.from({length: 52}, (_, index) => index);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function readRound(round) {
  if (!round || !BETS.includes(round.bet) || !Array.isArray(round.deck) ||
      !Array.isArray(round.cards) || !Array.isArray(round.dealer)) return null;
  const cards = [...round.deck, ...round.cards, ...round.dealer];
  if (cards.length !== 52 || new Set(cards).size !== 52 ||
      cards.some(card => !Number.isInteger(card) || card < 0 || card >= 52)) return null;
  if (round.game === 'blackjack' && round.cards.length >= 2 && round.dealer.length === 2 &&
      blackjackTotal(round.cards) < 21 && blackjackTotal(round.dealer) !== 21) return round;
  return null;
}

export function createCasino({state, save, random = Math.random, onResult = () => {}}) {
  let round = null, refunded = 0;

  function commit(nextRound, change, message, result = {}) {
    const balance = state.money, previous = round;
    round = nextRound;
    state.money = Math.min(cashLimit, balance + change);
    if (save()) {
      const payload = {message, ...result};
      if (Object.hasOwn(result, 'won')) onResult(payload);
      return payload;
    }
    round = previous;
    state.money = balance;
    return {message: 'Progress could not be saved. Cash and cards are unchanged.'};
  }

  function settleBlackjack(hand, debit = 0) {
    const player = blackjackTotal(hand.cards);
    let dealer = blackjackTotal(hand.dealer);
    const natural = hand.cards.length === 2 && player === 21;
    const dealerNatural = hand.dealer.length === 2 && dealer === 21;
    if (player <= 21 && !natural && !dealerNatural) {
      while (dealer < 17) {
        hand.dealer.push(hand.deck.pop());
        dealer = blackjackTotal(hand.dealer);
      }
    }
    const multiplier = player > 21 || (dealerNatural && !natural) ? 0
      : natural && !dealerNatural ? 2.5 : dealer > 21 || player > dealer ? 2 : player === dealer ? 1 : 0;
    const payout = Math.floor(hand.bet * multiplier);
    const label = player > 21 ? 'Bust' : multiplier === 2.5 ? 'Blackjack'
      : multiplier === 2 ? 'You win' : multiplier === 1 ? 'Push' : 'Dealer wins';
    return commit(null, payout - debit, label + ' · $' + payout + ' returned', {hand, won: multiplier >= 2});
  }

  return {
    get round() { return round; },
    restore(value) {
      round = readRound(value);
      refunded = 0;
      // Older saves can hold a paid poker hand; that table is gone. The wager goes back into the
      // wallet that was loaded with it, and the next save writes both without the hand.
      if (value?.game === 'poker' && BETS.includes(value.bet)) {
        refunded = value.bet;
        state.money = Math.min(cashLimit, state.money + refunded);
      }
    },
    // The refund from restore(), once, so the first visit can say what happened.
    takeRefund() {
      const amount = refunded;
      refunded = 0;
      return amount;
    },
    play(game, bet) {
      if (round) return {message: 'Finish your current hand first.'};
      if (!BETS.includes(bet) || !['slots', 'blackjack'].includes(game)) return {message: 'Choose a game and wager.'};
      if (state.money < bet) return {message: 'You need more in-game cash for that wager.'};
      if (game === 'slots') {
        const symbols = [reel(random), reel(random), reel(random)];
        const payout = symbols.every(symbol => symbol === symbols[0]) ? bet * SLOT_PAYOUTS[symbols[0]]
          : symbols[0] === 0 && symbols[1] === 0 ? bet : 0;
        return commit(null, payout - bet, payout ? '$' + payout + ' returned' : 'No payout', {symbols, won: payout > 0});
      }
      const deck = shuffle(random);
      const hand = {game, bet, deck, cards: [], dealer: []};
      hand.cards.push(deck.pop());
      hand.dealer.push(deck.pop());
      hand.cards.push(deck.pop());
      hand.dealer.push(deck.pop());
      if (blackjackTotal(hand.cards) === 21 || blackjackTotal(hand.dealer) === 21) return settleBlackjack(hand, bet);
      return commit(hand, -bet, 'Hit or stand.');
    },
    blackjack(action) {
      if (round?.game !== 'blackjack' || !['hit', 'stand'].includes(action)) return {message: 'Deal a blackjack hand first.'};
      const hand = structuredClone(round);
      if (action === 'stand') return settleBlackjack(hand);
      hand.cards.push(hand.deck.pop());
      return blackjackTotal(hand.cards) >= 21 ? settleBlackjack(hand) : commit(hand, 0, 'Hit or stand.');
    },
    // One spin settles every bet with one debit and one payout. The pocket is drawn here, before
    // anything moves on screen.
    spin(list) {
      if (round) return {message: 'Finish your current hand first.'};
      const bets = readBets(list);
      if (!bets) return {message: 'Place a chip on the table first.'};
      const total = rouletteTotal(bets);
      if (total > ROULETTE_LIMIT) return {message: 'The table limit is $' + ROULETTE_LIMIT + ' a spin.'};
      if (state.money < total) return {message: 'You need more in-game cash for that wager.'};
      const pocket = Math.min(36, Math.floor(random() * 37));
      const settled = bets.map(bet => {
        const {pays, covers} = ROULETTE_SPOTS.get(bet.spot);
        return {...bet, payout: covers(pocket) ? bet.amount * (pays + 1) : 0};
      });
      const payout = settled.reduce((sum, bet) => sum + bet.payout, 0);
      return commit(null, payout - total, pocketLabel(pocket) + ' · ' + (payout ? '$' + payout + ' returned' : 'No payout'),
        {pocket, bets: settled, total, payout, won: payout > total});
    },
  };
}
