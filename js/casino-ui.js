// The control bar for the casino. The games themselves play on the 3D machines and tables; this
// file owns the buttons, the words and the bets, and asks js/casino.js for every result.
// Money and cards are saved before anything moves, so closing in the middle loses nothing.
import { BETS, blackjackTotal, cardLabel, CASINO_STATIONS, pocketColor, pocketLabel, REELS, ROULETTE_LIMIT, ROULETTE_SPOTS, rouletteTotal, SLOT_PAYOUTS } from './casino.js';

const RULES = {
  slots: REELS.map((name, i) => 'Three ' + name + ' ×' + SLOT_PAYOUTS[i]).join(' · ') + ' · Two cherries on the left return your wager.',
  blackjack: 'Dealer stands on 17. Blackjack pays 3:2, rounded down. A tie returns your wager.',
  roulette: 'One zero. A number pays 35 to 1. Dozens and columns pay 2 to 1. Red, black, odd, even, 1 to 18 and 19 to 36 pay 1 to 1 and lose on zero. Up to $' + ROULETTE_LIMIT + ' a spin.',
};
const READY = {slots: 'Pick a wager and spin.', blackjack: 'Pick a wager and deal.', roulette: 'Place your bets.'};
// Sounds the game already has; [clip, options].
const SOUNDS = {
  lever: ['sfx.reload', {gain: .35, rate: .8}], stop: ['sfx.ui-click', {gain: .5, rate: .6}], tick: ['sfx.ui-click', {gain: .4, rate: 1.7}],
  card: ['sfx.ui-click', {gain: .22, rate: 1.35}], chip: ['sfx.ui-click', {gain: .4, rate: 1.1}], spin: ['sfx.reload', {gain: .22, rate: 1.3}],
  win: ['sfx.cash', {gain: .6}], refuse: ['sfx.ui-error', {gain: .35}],
};
const dollars = amount => '$' + amount.toLocaleString('en-US');

function make(tag, props = {}, children = []) {
  const {data = {}, attrs = {}, ...rest} = props;
  const element = Object.assign(document.createElement(tag), rest);
  Object.assign(element.dataset, data);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

// `stage` returns the 3D stage of the room the player is in, or null; `eyes` is the player's camera.
export function casinoPanel(root, casino, balance, {stage = () => null, eyes, audio = () => null} = {}) {
  const button = (id, text, props = {}) => make('button', {id: 'casino-' + id, type: 'button', textContent: text, ...props});
  const chooser = make('select', {id: 'casino-game', attrs: {'aria-label': 'Game'}},
    CASINO_STATIONS.map(({game, label}) => make('option', {value: game, textContent: label})));
  const cash = make('p', {id: 'casino-cash'});
  const info = button('info', 'Rules', {attrs: {'aria-expanded': 'false', 'aria-controls': 'casino-rules'}});
  const shut = button('close', 'Close', {attrs: {'aria-label': 'Close casino games'}});
  const rules = make('p', {id: 'casino-rules', hidden: true});
  const scene = make('div', {id: 'casino-scene', attrs: {'aria-hidden': 'true'}});
  const status = make('output', {id: 'casino-status', attrs: {'aria-live': 'polite'}});
  const board = make('p', {id: 'casino-board'});
  const past = make('ol', {id: 'casino-history', attrs: {'aria-label': 'Last results'}});
  const chips = BETS.map((value, i) => make('button', {type: 'button', id: 'casino-chip-' + value, className: 'casino-chip', textContent: '$' + value, data: {tone: i}, attrs: {'aria-label': 'Chip $' + value}}));
  const tray = make('div', {className: 'casino-chips', attrs: {role: 'group', 'aria-label': 'Wager'}}, chips);
  const spots = make('select', {id: 'casino-spot', attrs: {'aria-label': 'Bet on'}});
  const outside = [], numbers = [];
  for (const [value, {label, pays}] of ROULETTE_SPOTS) (pays === 35 ? numbers : outside).push(make('option', {value, textContent: label.split(',')[0] + (pays === 35 ? '' : ' · ' + pays + ':1')}));
  spots.append(make('optgroup', {label: 'Outside bets'}, outside), make('optgroup', {label: 'Numbers · 35:1'}, numbers));
  spots.value = 'red';
  const put = button('place', 'Place'), undo = button('undo', 'Undo'), wipe = button('clear', 'Clear');
  const betting = make('div', {className: 'casino-betting'}, [spots, put, undo, wipe]);
  const play = button('play', 'Spin'), hit = button('hit', 'Hit'), stand = button('stand', 'Stand');
  const bar = make('div', {className: 'casino-bar'}, [
    make('div', {className: 'casino-words'}, [status, board, past]),
    make('div', {className: 'casino-controls'}, [tray, betting, make('div', {className: 'casino-actions'}, [hit, stand, play])]),
  ]);
  const top = make('header', {}, [make('h2', {id: 'casino-title', textContent: 'Prism Casino'}), chooser, cash, info, shut]);
  root.replaceChildren(top, rules, scene, bar);

  let stake = BETS[0], result = {}, wanted = null;
  let busy = false, held = 0;             // `held` keeps a payout off the cash line until it is shown
  let placed = [], last = [];             // roulette chips in the order they went down
  const sound = (name, gain = 1) => { const [clip, options] = SOUNDS[name]; audio()?.play?.(clip, {...options, gain: options.gain * gain}); };
  const game = () => chooser.value;
  const table = name => stage()?.games[name];
  const bets = () => {
    const merged = new Map();
    for (const {spot, amount} of placed) merged.set(spot, (merged.get(spot) ?? 0) + amount);
    return [...merged].map(([spot, amount]) => ({spot, amount}));
  };
  const say = text => { status.textContent = text; };

  function hands(hand, open) {
    const shown = open ? hand.dealer : [hand.dealer[0]];
    return 'You ' + blackjackTotal(hand.cards) + ': ' + hand.cards.map(cardLabel).join(' ') +
      ' · Dealer ' + blackjackTotal(shown) + ': ' + shown.map(cardLabel).join(' ') + (open ? '' : ' and one face down');
  }
  function summary() {
    if (busy) return '';
    if (game() === 'slots') return result.symbols ? result.symbols.map(symbol => REELS[symbol]).join(' · ') : 'Three alike wins up to ×' + Math.max(...SLOT_PAYOUTS) + '.';
    if (game() === 'blackjack') return casino.round ? hands(casino.round, false) : result.hand ? hands(result.hand, true) : 'Blackjack pays 3:2. Dealer stands on 17.';
    const list = bets();
    return list.length ? dollars(rouletteTotal(list)) + ' down: ' + list.map(({spot, amount}) => ROULETTE_SPOTS.get(spot).label.split(',')[0] + ' ' + dollars(amount)).join(', ')
      : result.bets ? 'Bets on that spin: ' + dollars(result.total) + '.'
      // A controller cannot touch the felt, so it is only told what it can do.
      : document.body.classList.contains('pad') ? 'Pick a chip and a bet, then press Place.' : 'Pick a chip and tap the felt, or choose a bet and press Place.';
  }

  function render() {
    const active = casino.round, name = game(), focused = document.activeElement;
    root.dataset.game = name;
    root.classList.toggle('busy', busy);
    cash.textContent = dollars(balance() - held) + ' in-game cash';
    chooser.disabled = Boolean(active) || busy;
    for (const [i, chip] of chips.entries()) {
      chip.setAttribute('aria-pressed', String(BETS[i] === stake));
      chip.disabled = Boolean(active) || busy;
    }
    betting.hidden = name !== 'roulette';
    tray.hidden = name === 'blackjack' && Boolean(active);
    spots.disabled = put.disabled = busy;
    undo.disabled = busy || !placed.length;
    // With nothing on the felt this button brings the last bets back.
    const again = !placed.length && last.length > 0;
    wipe.textContent = again ? 'Rebet' : 'Clear';
    wipe.disabled = busy || (!placed.length && !again);
    play.hidden = !busy && Boolean(active);
    play.textContent = busy ? 'Skip' : name === 'blackjack' ? 'Deal ' + dollars(stake) : name === 'slots' ? 'Spin ' + dollars(stake)
      : placed.length ? 'Spin ' + dollars(rouletteTotal(placed)) : 'Spin';
    hit.hidden = stand.hidden = busy || active?.game !== 'blackjack';
    const text = summary();
    if (board.textContent !== text) board.textContent = text;
    past.hidden = name !== 'roulette';
    const history = table('roulette')?.history ?? [];
    past.replaceChildren(...history.slice(0, 8).map(pocket => make('li', {textContent: pocket, data: {tone: pocketColor(pocket)}, attrs: {'aria-label': pocketLabel(pocket)}})));
    rules.textContent = RULES[name];
    if (!root.hidden && (focused === document.body || root.contains(focused)) && (focused.hidden || focused.disabled || !focused.getClientRects().length)) (hit.hidden ? play : hit).focus({preventScroll: true});
  }

  // Show a saved result on the machine, then say it. `before` is the cash line until then.
  function present(name, message, before, animate) {
    const seat = stage();
    const done = () => {
      busy = false;
      held = 0;
      if (name === 'roulette' && Number.isInteger(result.pocket)) table(name)?.record(result.pocket);
      say(message);
      render();
    };
    if (!seat) return done();
    busy = true;
    held = balance() - before;
    say(name === 'roulette' ? 'The ball is rolling.' : name === 'slots' ? 'The reels are turning.' : 'Dealing.');
    animate(seat.games[name], seat, done);
    // Reduced motion: the picture jumps to the end in the same moment.
    if (seat.still || root.hidden) seat.games[name].settle();
    render();
  }

  function spinSlots() {
    const before = balance() - stake;
    result = casino.play('slots', stake);
    if (!result.symbols) return refuse();
    const {symbols, won, message} = result;
    present('slots', message, before, (machine, seat, done) => machine.play({symbols, won, motion: !seat.still, sound}, done));
  }
  function spinRoulette() {
    const list = bets(), before = balance() - rouletteTotal(list);
    result = casino.spin(list);
    if (!Number.isInteger(result.pocket)) return refuse();
    const {pocket, message} = result, settled = result.bets;
    last = placed;
    placed = [];
    present('roulette', message, before, (wheel, seat, done) => wheel.play({pocket, bets: settled, motion: !seat.still, sound}, done));
  }
  function blackjack(act, spent) {
    const before = balance() - spent, previous = casino.round;
    result = act();
    const open = Boolean(result.hand), hand = result.hand ?? casino.round;
    if (!open && casino.round === previous) return refuse();
    const payout = open ? balance() - before : 0;
    const text = open ? result.message : 'You have ' + blackjackTotal(hand.cards) + '. ' + result.message;
    present('blackjack', text, before, (felt, seat, done) => felt.play({hand, open, payout, sound}, done));
  }
  // Nothing changed hands: say why and leave the table as it was.
  function refuse() {
    sound('refuse');
    say(result.message);
    render();
  }

  function place(spot) {
    if (busy || !ROULETTE_SPOTS.has(spot)) return;
    const total = rouletteTotal(placed) + stake;
    if (total > ROULETTE_LIMIT) { sound('refuse'); return say('The table limit is $' + ROULETTE_LIMIT + ' a spin.'); }
    if (total > balance()) { sound('refuse'); return say('You need more in-game cash for that wager.'); }
    if (!placed.length) result = {};
    placed.push({spot, amount: stake});
    sound('chip');
    table('roulette')?.setBets(bets());
    say(dollars(stake) + ' on ' + ROULETTE_SPOTS.get(spot).label + '.');
    render();
  }

  for (const [i, chip] of chips.entries()) chip.onclick = () => { stake = BETS[i]; render(); };
  put.onclick = () => place(spots.value);
  undo.onclick = () => { placed.pop(); table('roulette')?.setBets(bets()); say(placed.length ? 'Last chip taken back.' : 'The felt is clear.'); render(); };
  wipe.onclick = () => {
    if (placed.length) { placed = []; say('The felt is clear.'); }
    else if (rouletteTotal(last) > balance()) { sound('refuse'); return say('You need more in-game cash for that wager.'); }
    else { placed = [...last]; result = {}; say('Same bets again.'); }
    table('roulette')?.setBets(bets());
    render();
  };
  play.onclick = () => {
    if (busy) return stage()?.games[game()].settle();
    if (game() === 'slots') spinSlots();
    else if (game() === 'roulette') spinRoulette();
    else blackjack(() => casino.play('blackjack', stake), stake);
  };
  hit.onclick = () => blackjack(() => casino.blackjack('hit'), 0);
  stand.onclick = () => blackjack(() => casino.blackjack('stand'), 0);
  chooser.onchange = () => { result = {}; say(READY[game()]); stage()?.enter(game(), eyes); render(); };
  info.onclick = () => { rules.hidden = !rules.hidden; info.setAttribute('aria-expanded', String(!rules.hidden)); };
  scene.onpointermove = event => { if (event.pointerType === 'mouse') { const spot = busy ? null : stage()?.pick(event.clientX, event.clientY); table('roulette')?.hover(spot); scene.style.cursor = spot ? 'pointer' : ''; } };
  scene.onpointerleave = () => table('roulette')?.hover(null);
  scene.onclick = event => { const spot = stage()?.pick(event.clientX, event.clientY); if (spot) { spots.value = spot; place(spot); } };

  // The stage keeps its subject clear of the bar and the header.
  const measure = () => { if (!root.hidden) stage()?.setFrame(innerWidth, innerHeight, top.offsetHeight, bar.offsetHeight); };
  const observer = new ResizeObserver(measure);
  observer.observe(bar);
  observer.observe(top);
  addEventListener('resize', measure);
  // The session owns opening and closing this panel; follow its `hidden` flag wherever it comes from.
  new MutationObserver(() => {
    const seat = stage();
    if (root.hidden) return seat?.leave();
    measure();
    seat?.enter(game(), eyes);
    const refund = casino.takeRefund();
    if (refund) say('Your open hand from the old card table was closed. ' + dollars(refund) + ' is back in your cash.');
    render();
    (hit.hidden ? play : hit).focus({preventScroll: true});
  }).observe(root, {attributes: true, attributeFilter: ['hidden']});

  return {
    refresh(next) {
      const active = casino.round;
      wanted = active?.game ?? next ?? wanted ?? 'slots';
      if (chooser.value !== wanted || active) result = {};
      chooser.value = wanted;
      rules.hidden = true;
      info.setAttribute('aria-expanded', 'false');
      if (active) {
        stake = active.bet;
        table('blackjack')?.show(active);
      }
      table('roulette')?.setBets(bets());
      say(active ? 'You have ' + blackjackTotal(active.cards) + '. Hit or stand.' : result.message ?? READY[wanted]);
      render();
    },
  };
}
