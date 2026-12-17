import { blackjackTotal, cardLabel, POKER_PAYTABLE, REELS, SLOT_PAYOUTS } from './casino.js';

export function casinoPanel(root, casino, balance) {
  const lookup = selector => root.querySelector(selector);
  const chooser = lookup('#casino-game');
  const stake = lookup('#casino-bet');
  const board = lookup('#casino-board');
  const play = lookup('#casino-play');
  const hit = lookup('#casino-hit');
  const stand = lookup('#casino-stand');
  const draw = lookup('#casino-draw');
  const status = lookup('#casino-status');
  const held = new Set();
  let result = {};

  function line(label, cards, selectable = false) {
    const row = document.createElement('div');
    row.className = 'casino-row';
    const title = document.createElement('strong');
    title.textContent = label;
    row.append(title);
    cards.forEach((name, index) => {
      const chip = document.createElement(selectable ? 'button' : 'span');
      chip.className = 'casino-card';
      chip.textContent = name;
      if (selectable) {
        chip.type = 'button';
        chip.setAttribute('aria-label', 'Hold ' + name);
        chip.setAttribute('aria-pressed', String(held.has(index)));
        chip.onclick = () => {
          if (held.has(index)) held.delete(index);
          else held.add(index);
          chip.setAttribute('aria-pressed', String(held.has(index)));
        };
      }
      row.append(chip);
    });
    board.append(row);
  }

  function render() {
    const active = casino.round;
    const hand = active || result.hand;
    const game = chooser.value;
    const focused = document.activeElement;
    lookup('#casino-cash').textContent = '$' + balance().toLocaleString('en-US') + ' in-game cash';
    chooser.disabled = stake.disabled = Boolean(active);
    play.hidden = Boolean(active);
    play.textContent = game === 'slots' ? 'Spin' : 'Deal';
    hit.hidden = stand.hidden = active?.game !== 'blackjack';
    draw.hidden = active?.game !== 'poker';
    board.replaceChildren();
    if (result.symbols) line('Reels', result.symbols.map(index => REELS[index]));
    if (hand?.game === 'blackjack') {
      line('You · ' + blackjackTotal(hand.cards), hand.cards.map(cardLabel));
      if (active) line('Dealer', [cardLabel(hand.dealer[0]), 'Face down']);
      else line('Dealer · ' + blackjackTotal(hand.dealer), hand.dealer.map(cardLabel));
    } else if (hand) line('Your hand', hand.cards.map(cardLabel), Boolean(active));
    lookup('#casino-rules').textContent = game === 'slots'
      ? REELS.map((name, i) => 'Three ' + name + ' ×' + SLOT_PAYOUTS[i]).join(' · ') + ' · Two cherries on the left return your wager.'
      : game === 'blackjack'
        ? 'Dealer stands on 17. Blackjack pays 3:2, rounded down. A tie returns your wager.'
        : POKER_PAYTABLE.slice(0, -1).map(([name, multiplier]) => name + ' ×' + multiplier).join(' · ');
    if (root.contains(focused) && (focused.hidden || focused.disabled)) {
      (active ? active.game === 'poker' ? board.querySelector('button') : hit : play).focus();
    }
  }

  function apply(next) {
    const previousRound = casino.round;
    result = next();
    if (casino.round !== previousRound) held.clear();
    render();
    status.textContent = result.message;
  }
  chooser.onchange = () => { result = {}; status.textContent = ''; render(); };
  play.onclick = () => apply(() => casino.play(chooser.value, Number(stake.value)));
  hit.onclick = () => apply(() => casino.blackjack('hit'));
  stand.onclick = () => apply(() => casino.blackjack('stand'));
  draw.onclick = () => apply(() => casino.draw(held));

  return {
    refresh(game) {
      held.clear();
      result = {};
      const active = casino.round;
      if (active) {
        chooser.value = active.game;
        stake.value = active.bet;
      } else if (game) chooser.value = game;
      status.textContent = active?.game === 'poker' ? 'Select cards to hold, then draw.' : active ? 'Hit or stand.' : '';
      render();
    },
  };
}
