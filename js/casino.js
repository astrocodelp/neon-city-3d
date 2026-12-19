export const CASINO = 'Neon_Casino';
export const CASINO_STATIONS = [
  {game: 'slots', label: 'Slots', x: -3.3, z: -2.5},
  {game: 'blackjack', label: 'Blackjack', x: -2.7, z: .8},
  {game: 'poker', label: 'Poker', x: 2.7, z: .8},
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

// Payout multipliers include the original wager.
export const POKER_PAYTABLE = [
  ['Royal flush', 250], ['Straight flush', 50], ['Four of a kind', 25],
  ['Full house', 9], ['Flush', 6], ['Straight', 4], ['Three of a kind', 3],
  ['Two pair', 2], ['Jacks or better', 1], ['No payout', 0],
];

export function pokerResult(cards) {
  const values = cards.map(card => card % 13).sort((a, b) => a - b);
  const groups = values.map(rank => values.filter(value => value === rank).length);
  const unique = new Set(values).size;
  const flush = cards.every(card => Math.floor(card / 13) === Math.floor(cards[0] / 13));
  const straight = unique === 5 && (values[4] - values[0] === 4 || values.join(',') === '0,1,2,3,12');
  if (flush && straight) return POKER_PAYTABLE[values[0] === 8 ? 0 : 1];
  if (groups.includes(4)) return POKER_PAYTABLE[2];
  if (groups.includes(3) && groups.includes(2)) return POKER_PAYTABLE[3];
  if (flush) return POKER_PAYTABLE[4];
  if (straight) return POKER_PAYTABLE[5];
  if (groups.includes(3)) return POKER_PAYTABLE[6];
  if (groups.filter(count => count === 2).length === 4) return POKER_PAYTABLE[7];
  if (values.some((rank, i) => rank >= 9 && groups[i] === 2)) return POKER_PAYTABLE[8];
  return POKER_PAYTABLE[9];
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
  if (round.game === 'poker' && round.cards.length === 5 && !round.dealer.length) return round;
  if (round.game === 'blackjack' && round.cards.length >= 2 && round.dealer.length === 2 &&
      blackjackTotal(round.cards) < 21 && blackjackTotal(round.dealer) !== 21) return round;
  return null;
}

export function createCasino({state, save, random = Math.random, onResult = () => {}}) {
  let round = null;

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
    restore(value) { round = readRound(value); },
    play(game, bet) {
      if (round) return {message: 'Finish your current hand first.'};
      if (!BETS.includes(bet) || !['slots', 'blackjack', 'poker'].includes(game)) return {message: 'Choose a game and wager.'};
      if (state.money < bet) return {message: 'You need more in-game cash for that wager.'};
      if (game === 'slots') {
        const symbols = [reel(random), reel(random), reel(random)];
        const payout = symbols.every(symbol => symbol === symbols[0]) ? bet * SLOT_PAYOUTS[symbols[0]]
          : symbols[0] === 0 && symbols[1] === 0 ? bet : 0;
        return commit(null, payout - bet, payout ? '$' + payout + ' returned' : 'No payout', {symbols, won: payout > 0});
      }
      const deck = shuffle(random);
      const hand = {game, bet, deck, cards: [], dealer: []};
      if (game === 'blackjack') {
        hand.cards.push(deck.pop());
        hand.dealer.push(deck.pop());
        hand.cards.push(deck.pop());
        hand.dealer.push(deck.pop());
        if (blackjackTotal(hand.cards) === 21 || blackjackTotal(hand.dealer) === 21) return settleBlackjack(hand, bet);
      } else {
        hand.cards = deck.splice(-5);
      }
      return commit(hand, -bet, game === 'blackjack' ? 'Hit or stand.' : 'Select cards to hold, then draw.');
    },
    blackjack(action) {
      if (round?.game !== 'blackjack' || !['hit', 'stand'].includes(action)) return {message: 'Deal a blackjack hand first.'};
      const hand = structuredClone(round);
      if (action === 'stand') return settleBlackjack(hand);
      hand.cards.push(hand.deck.pop());
      return blackjackTotal(hand.cards) >= 21 ? settleBlackjack(hand) : commit(hand, 0, 'Hit or stand.');
    },
    draw(held) {
      if (round?.game !== 'poker') return {message: 'Deal a poker hand first.'};
      const hand = structuredClone(round);
      hand.cards = hand.cards.map((card, index) => held.has(index) ? card : hand.deck.pop());
      const [label, multiplier] = pokerResult(hand.cards);
      const payout = hand.bet * multiplier;
      return commit(null, payout, label + ' · $' + payout + ' returned', {hand, won: multiplier > 0});
    },
  };
}
