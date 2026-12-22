// The save screens: the Continue line and buttons on the start screen, the panel with the three
// slots and the older autosaves, the questions before a game would be left behind, and the
// autosave mark in the HUD. The rules are in save-slots.js; this file only draws and asks.
import { SLOT_IDS, AUTO_IDS, ago, hasProgress, metaOf, played, saveBlock, summary } from './save-slots.js';
import { DISTRICTS } from './districts.js';

const UNREADABLE = 'This save could not be read.';
const name = id => 'Slot ' + (SLOT_IDS.indexOf(id) + 1);
const money = n => '$' + n.toLocaleString('en-US');
const clock = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/**
 * actions: started(), stars(), current() -> the payload of the loaded or running game,
 * load(text) and newGame({ claim, replace }) -> an error to show or null,
 * open() and close() for the panel, toast(text).
 */
export function createSaveUI({ root, slots, actions, words, damaged = false, doc = document, now = Date.now }) {
  const $ = id => doc.getElementById(id);
  const view = $('saves-view'), note = $('saves-note');
  let ask = null;       // the open question, or null for the list
  let fromStart = false; // the panel was opened only to ask, so Cancel closes it
  let markTimer = 0, warned = false;

  const el = (tag, text, cls) => {
    const node = doc.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const button = (label, run, { safe = false, danger = false, off = false } = {}) => {
    const node = el('button', label, danger ? 'save-danger' : '');
    node.type = 'button';
    node.disabled = off;
    if (safe) node.setAttribute('data-autofocus', '');
    node.addEventListener('click', run);
    return node;
  };
  const row = (...buttons) => {
    const node = el('div', '', 'save-buttons');
    node.append(...buttons);
    return node;
  };

  // ---- the start and pause screen ----
  function title() {
    const data = actions.current(), records = slots.list();
    const going = actions.started(), locked = slots.locked;
    // New game reloads the page: PLAY then starts it, and there is nothing to continue yet.
    const ready = !going && !!slots.run.claim;
    // A run that owns a slot is a game to continue, even before anything happened in it.
    const progress = !ready && (hasProgress(data) || !!slots.run.slot);
    const stored = records.slice(1).some(r => r.state !== 'empty');

    const start = $('startBtn');
    if (!going) start.textContent = progress ? 'Continue' : 'PLAY'; // paused: game-session.js says Resume

    let line = '';
    if (locked) line = 'New game and Load are off: this save is from a newer version.';
    else if (ready) line = 'Your new game is ready.';
    else if (!going && damaged) line = progress ? summary(metaOf(data)) + ' · from an older save' : 'Your last save is damaged and could not be read.';
    else if (!going && progress) line = summary(metaOf(data));
    $('continue-line').textContent = line;
    $('continue-line').hidden = !line;

    const fresh = $('new-game'), open = $('saves-open');
    fresh.hidden = !(going || progress || locked);
    fresh.disabled = locked;
    open.hidden = !slots.persistent || !(going || progress || stored || locked);
    open.disabled = locked;
    open.textContent = going ? 'Save or load' : 'Load game';
  }

  // ---- the panel ----
  function show(message = '') {
    note.textContent = message;
    render();
    const first = view.querySelector('[data-autofocus]') || $('saves-close');
    first.focus({ preventScroll: true });
    first.scrollIntoView?.({ block: 'nearest' });
  }
  function open() {
    ask = null;
    fromStart = false;
    if (actions.open()) show();
  }
  function close() {
    ask = null;
    actions.close();
    title();
  }
  // Esc, B and Back: an open question goes first. True when the panel stays.
  function back() {
    if (!ask) return false;
    if (fromStart) { ask = null; return false; }
    ask = null;
    show();
    return true;
  }
  const cancel = () => { if (!back()) close(); };

  function question(next) {
    ask = next;
    if ($('saves').hidden) {
      fromStart = true;
      if (!actions.open()) return;
    }
    show();
  }

  // ---- leaving the current game ----
  // null from an action means it is under way; a reload may still be a frame away.
  function go(action) {
    ask = null;
    const error = action();
    if (error) { if (!$('saves').hidden) show(error); else actions.toast(error); return; }
    if ($('saves').hidden) return;
    note.textContent = 'Loading…';
    for (const node of view.querySelectorAll('button')) node.disabled = true;
  }

  function keepQuestion(slot, then) {
    const meta = metaOf(actions.current());
    return {
      text: `Your current game (Day ${meta.day}, ${money(meta.money)}) is only in the autosave. Keep it in ${name(slot)}?`,
      buttons: [
        button('Keep it and go on', () => {
          if (slots.saveTo(slot, null)) then();
          else { ask = null; show(words.unsaved); }
        }, { safe: true }),
        button('Go on without it', then),
        button('Cancel', cancel),
      ],
    };
  }

  const restart = options => go(() => actions.newGame(options));

  // The new run takes a free slot; when there is none the player picks one, or goes without.
  function pickSlot(unkept) {
    const records = slots.list().filter(r => r.kind === 'slot');
    if (records.some(r => r.state === 'empty')) return restart({ claim: true });
    question({
      text: 'All slots are full. Choose one to replace, or start without a slot.'
        + (unkept ? ' Your current game will only be under Autosaves.' : ''),
      buttons: [button('Cancel', cancel, { safe: true }), button('Start without a slot', () => restart({ claim: false }))],
      cards: records.map(record => card(record, record.state === 'newer' ? [] : [
        button(`Replace ${name(record.id)}`, () => question({
          text: `Replace ${name(record.id)}? This save is lost.`,
          buttons: [button('Keep it', () => pickSlot(unkept), { safe: true }),
            button('Replace', () => restart({ claim: true, replace: record.id }), { danger: true })],
          cards: [card(record, [])],
        })),
      ])),
    });
  }

  function newGame() {
    const check = slots.keepCheck();
    if (check?.suggest) return question(keepQuestion(check.suggest, () => pickSlot(false)));
    const full = slots.list().every(r => r.kind !== 'slot' || r.state !== 'empty');
    if (!check && !full && actions.started()) {
      return question({ text: 'Start a new game? The city restarts. Saved slots are kept.',
        buttons: [button('Cancel', cancel, { safe: true }), button('New game', () => pickSlot(false))] });
    }
    pickSlot(!!check);
  }

  function load(id) {
    const text = slots.read(id); // first: keeping the current game may move records around
    if (!text) return show(UNREADABLE);
    const then = () => go(() => actions.load(text));
    const check = slots.keepCheck();
    if (!check) {
      if (!actions.started()) return then();
      return question({ text: 'Load this game? The city restarts.',
        buttons: [button('Cancel', cancel, { safe: true }), button('Load', then)] });
    }
    // Keeping must not write over the save that is about to be loaded.
    const slot = check.suggest !== id ? check.suggest
      : slots.list().find(r => r.kind === 'slot' && r.state === 'empty')?.id;
    if (slot) return question(keepQuestion(slot, then));
    question({ text: 'Your current game is only in the autosave and all slots are full. Cancel to replace one first.',
      buttons: [button('Cancel', cancel, { safe: true }), button('Go on without it', then)] });
  }

  function saveHere(id) {
    // On the title the loaded game is the stored one, so it is copied as it is.
    const stored = !actions.started() && slots.read('live');
    ask = null;
    show(slots.saveTo(id, stored ? null : actions.current()) ? `Saved to ${name(id)}.` : words.unsaved);
  }

  // ---- drawing ----
  function card(record, buttons) {
    const { id, kind, state, meta } = record;
    const node = el('article', '', 'save-card');
    node.dataset.save = id;
    const label = kind === 'slot' ? name(id) : 'Autosave';
    node.append(el('h3', state === 'empty' ? `${label} · Empty` : label));
    if (state === 'broken') node.append(el('p', 'This save is damaged.'));
    if (state === 'newer') node.append(el('p', 'Made with a newer version. Update the game to load it.'));
    if (meta) {
      const district = DISTRICTS.find(d => d.name === meta.district);
      if (district) node.style.borderLeftColor = '#' + district.color.toString(16).padStart(6, '0');
      const place = meta.place || meta.district;
      node.append(el('p', [`Day ${meta.day}, ${clock(meta.minutes)}`, place].filter(Boolean).join(' · '), 'save-main'));
      node.append(el('p', [money(meta.money), meta.debt > 0 && `${money(meta.debt)} debt`, `${meta.done} of ${meta.total} contracts`,
        meta.stars > 0 && '★'.repeat(meta.stars)].filter(Boolean).join(' · ')));
      if (meta.contract) node.append(el('p', `${meta.contract.title}, step ${meta.contract.step} of ${meta.contract.steps}`));
      node.append(el('p', `${played(meta.playtime)} played · saved ${ago(meta.savedAt, now())}`, 'save-when'));
    }
    if (buttons.length) node.append(row(...buttons));
    return node;
  }

  function slotCard(record, blocked) {
    const { id, state } = record;
    if (ask?.card === id) {
      const node = card(record, []);
      node.append(el('p', ask.text, 'save-ask'), row(...ask.buttons));
      return node;
    }
    const buttons = [];
    if (state === 'ok') buttons.push(button('Load', () => load(id), { off: slots.locked }));
    if (state === 'ok' || state === 'empty') {
      buttons.push(button('Save here', () => (state === 'empty' ? saveHere(id) : question({
        card: id, text: 'Replace this save with your current game?',
        buttons: [button('Keep it', cancel, { safe: true }), button('Replace', () => saveHere(id))],
      })), { off: !!blocked }));
    }
    if (state === 'ok' || state === 'broken') {
      buttons.push(button('Delete', () => question({
        card: id, text: 'Delete this save?',
        buttons: [button('Keep it', cancel, { safe: true }), button('Delete', () => {
          ask = null;
          show(slots.remove(id) ? `${name(id)} deleted.` : words.unsaved);
        }, { danger: true })],
      })));
    }
    return card(record, buttons);
  }

  function render() {
    view.textContent = '';
    if (ask && !ask.card) {
      const cards = el('div', '', 'save-list');
      cards.append(...(ask.cards || []));
      view.append(el('p', ask.text, 'save-ask'), row(...ask.buttons), cards);
      return;
    }
    const data = actions.current();
    const reason = saveBlock({ locked: slots.locked, persistent: slots.persistent, stars: actions.stars(),
      progress: hasProgress(data) || !!slots.run.slot });
    const why = { locked: words.newer, storage: words.unsaved, empty: 'Start playing first.',
      stars: 'Lose the police before you save to a slot.' }[reason];
    if (why && !note.textContent) note.textContent = why;
    const records = slots.list();
    const list = el('div', '', 'save-list');
    list.append(...records.filter(r => r.kind === 'slot').map(r => slotCard(r, reason)));
    view.append(list);
    const older = records.filter(r => AUTO_IDS.includes(r.id) && r.state === 'ok');
    if (older.length) {
      const autos = el('div', '', 'save-list');
      autos.append(...older.map(r => card(r, [button('Load', () => load(r.id), { off: slots.locked })])));
      view.append(el('h3', 'Older autosaves', 'save-head'), autos);
    }
    if (actions.started()) view.append(row(button('New game', newGame, { off: slots.locked })));
    // The pad's default: the first thing that can be pressed.
    if (!view.querySelector('[data-autofocus]')) view.querySelector('button:not([disabled])')?.setAttribute('data-autofocus', '');
  }

  // ---- the HUD mark ----
  function mark(kind) {
    const node = $('save-mark');
    if (!node) return;
    if (kind === 'ok') {
      if (node.dataset.state === 'failed') { node.hidden = true; node.dataset.state = ''; }
      return;
    }
    if (kind === 'saved' && node.dataset.state === 'failed') return;
    clearTimeout(markTimer);
    node.dataset.state = kind;
    node.textContent = kind === 'saved' ? 'Saved' : 'Not saving';
    node.hidden = false;
    if (kind === 'saved') markTimer = setTimeout(() => { node.hidden = true; node.dataset.state = ''; }, 1200);
    else if (!warned) { warned = true; actions.toast(words.unsaved); }
  }

  $('new-game').addEventListener('click', newGame);
  $('saves-open').addEventListener('click', open);
  $('saves-close').addEventListener('click', close);

  return { open, back, mark, title };
}
