// Street jobs and the economy in the browser: the job HUD, the "Street jobs" board and results
// screen inside the contracts panel (H), the debt goal and the garage / bank menus. The rules live
// in jobs.js and garage.js (both node-tested); this file only connects them to the DOM and to the
// game through the hooks below, so game.js stays thin.
import { createJobRunner, createJobStore, offerJobs, generateJob, refineJobText, retryJob, canReplay, TEMPLATES, modelLabel } from './jobs.js';
import { createEconomy, UPGRADES, UPGRADE_IDS, DEBT_GOAL, PAYMENTS, describeUpgrade } from './garage.js';
import { rng } from './traffic-sim.js';
import { isTypingTarget } from './input.js';
import { isBank } from './services.js';
import { MODELS } from './vehicle-classes.js';

// One shared formatter: toLocaleString builds a new one on every call.
const NUMBER = new Intl.NumberFormat('en-US');
export const fmt = n => NUMBER.format(Math.round(n));
export const money = n => '$' + fmt(n);
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const MEDAL_TEXT = { gold: 'GOLD', silver: 'SILVER', bronze: 'BRONZE' };
// The panel buttons after the five contracts take keys 6-9 (data-choice-index 5-8).
const FIRST_JOB_KEY = 5;
const TAILED = new Set(['compact', 'sedan', 'suv', 'sports', 'taxi']);

/**
 * @param {object} o
 * @param {{money:number}} o.state   the player's wallet (game.js `state`)
 * @param {Storage} [o.storage]      where best times live (localStorage; injectable)
 * @param {() => number} [o.getStars] wanted stars, 0 until js/wanted-system.js is wired in
 * @param {() => {x:number,z:number}} o.getPlayer
 * @param {() => object} o.getContext  { inVehicle, vehicleModel, health, heat }
 * @param {() => object[]} [o.getTraffic] traffic-sim cars, for tail jobs
 * @param {(a,b) => number} [o.estimate] route length in metres (GPS router)
 * @param {() => string|null} [o.canStart] reason jobs cannot start now (a heist is running...)
 * @param {object} [o.hooks] notify(text) cash() fail() save() refreshHud() onStart(job) onEnd(result) venueStatus(text) summary() nano
 */
export function createJobsGame({
  state, storage, getStars = () => 0, getPlayer, getContext, getTraffic = () => [], estimate,
  canStart = () => null, hooks = {}, doc = document,
}) {
  const notify = text => hooks.notify?.(text);
  const store = createJobStore(storage);
  const economy = createEconomy();
  const runner = createJobRunner({ getStars });
  let board = [], boardKey = '', tail = null, lastJob = null, lastTemplate = null;
  let pending = null;                 // the finished run waiting for its results screen
  let shownResults = false, shownCongrats = false;
  let confirmAbandon = false;         // second press needed to give up the contract
  let debtKey = '';
  const texts = new Map();            // job id -> { title, pitch, source } from Gemini Nano

  // ---- DOM: debt HUD, job HUD, garage menu --------------------------------------------------
  if (!doc.querySelector('link[data-jobs-css]')) {
    const link = doc.createElement('link');
    link.rel = 'stylesheet'; link.href = 'jobs.css'; link.dataset.jobsCss = '';
    doc.head.append(link);
  }
  const make = (tag, className, text) => {
    const e = doc.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const setText = (e, text) => { if (e && e.textContent !== text) e.textContent = text; };
  const debtEl = make('div', 'hud-stat debt');
  debtEl.id = 'debt-hud';
  debtEl.title = 'Pay your debt at the Meridian Trust or the Torque Works garage';
  (doc.querySelector('#hud .hud-row .wanted') || doc.querySelector('#hud .hud-row .heat'))?.after(debtEl);
  const hud = make('section', 'job-hud');
  hud.id = 'job-hud'; hud.hidden = true; hud.setAttribute('aria-label', 'Active street job');
  const hudKicker = make('div', 'job-kicker'), hudTitle = make('h2'), hudObjective = make('p', 'job-objective');
  const hudMeta = make('div', 'job-meta'), hudTime = make('span'), hudPace = make('span'), hudDist = make('span');
  const hudBar = make('div', 'job-bar'), hudFill = make('div');
  hudMeta.append(hudTime, hudPace, hudDist); hudBar.append(hudFill);
  hud.append(hudKicker, hudTitle, hudObjective, hudMeta, hudBar);
  doc.body.append(hud);

  function updateHud() {
    const key = economy.cleared ? 'paid' : String(economy.debt);
    if (key !== debtKey) {
      debtKey = key;
      // The total is its own span: a narrow top bar has room for the label or the total, not both.
      if (economy.cleared) debtEl.textContent = 'DEBT PAID';
      else {
        const total = make('span', 'debt-total', ` / ${money(DEBT_GOAL)}`);
        debtEl.replaceChildren(money(economy.debt), total);
      }
    }
    debtEl.classList.toggle('paid', economy.cleared);
    const v = runner.active ? runner.view() : null;
    if (hud.hidden !== !v) hud.hidden = !v;
    if (!v) return;
    const p = getPlayer();
    setText(hudKicker, `STREET JOB · ${v.label.toUpperCase()}`);
    setText(hudTitle, v.title);
    setText(hudObjective, `${v.stageIndex + 1}/${v.stageCount} · ${v.objective}${v.holdSeconds ? ` (${Math.ceil(v.holdSeconds * (1 - v.progress))} s)` : ''}`);
    setText(hudTime, `${clock(v.elapsed)} / ${clock(runner.job.limit)}`);
    setText(hudPace, v.medalNow ? `${MEDAL_TEXT[v.medalNow]} pace` : 'No medal pace');
    const pace = v.medalNow ? 'medal-' + v.medalNow : '';
    if (hudPace.className !== pace) hudPace.className = pace;
    const t = markerTarget();
    setText(hudDist, v.lostFor > 1 ? `Lost it · ${Math.max(0, 10 - Math.floor(v.lostFor))} s` : t ? `${Math.round(dist(p, t))} m` : '');
    if (hudBar.hidden !== !v.holdSeconds) hudBar.hidden = !v.holdSeconds;
    const width = Math.round(v.progress * 100) + '%';
    if (hudFill.style.width !== width) hudFill.style.width = width;
  }

  // ---- garage / bank menu inside #venue ------------------------------------------------------
  const venue = doc.querySelector('#venue');
  const menu = make('div', 'garage-menu');
  menu.id = 'garage-menu'; menu.hidden = true; menu.setAttribute('role', 'group');
  venue?.append(menu);
  let menuKind = null;
  const say = text => hooks.venueStatus?.(text);
  function buildMenu(focusKey) {
    menu.replaceChildren();
    if (!menuKind) return;
    menu.setAttribute('aria-label', menuKind === 'garage' ? 'Garage upgrades and debt' : 'Bank: pay your debt');
    let n = 0;
    const add = (key, label, handler, disabled) => {
      const b = make('button', '', `${++n} · ${label}`);
      b.type = 'button'; b.dataset.key = key; b.disabled = !!disabled; b.setAttribute('aria-keyshortcuts', String(n));
      b.addEventListener('click', handler);
      menu.append(b);
    };
    menu.append(make('div', 'garage-debt', economy.cleared ? 'Debt paid. The city is yours.' : `Debt ${money(economy.debt)} / ${money(DEBT_GOAL)} · Cash ${money(state.money)}`));
    if (menuKind === 'garage') {
      for (const id of UPGRADE_IDS) {
        const price = economy.price(id);
        add('up-' + id, describeUpgrade(economy, id), () => buyUpgrade(id), price === null || state.money < price);
      }
    }
    if (!economy.cleared) {
      for (const amount of PAYMENTS) add('pay-' + amount, `Pay ${money(amount)} of the debt`, () => payDebt(amount), state.money < Math.min(amount, economy.debt) || state.money < 1);
      add('pay-all', 'Pay all you can', () => payDebt(Infinity), state.money < 1);
    }
    if (focusKey) menu.querySelector(`[data-key="${focusKey}"]:not([disabled])`)?.focus({ preventScroll: true });
  }
  function buyUpgrade(id) {
    const r = economy.buy(state, id);
    say(r.ok ? `${UPGRADES[id].label} tier ${r.tier} installed · −${money(r.price)}` : r.reason);
    if (r.ok) { hooks.cash?.(); hooks.applyUpgrades?.(); hooks.save?.(); }
    hooks.refreshHud?.(); updateHud(); buildMenu('up-' + id);
  }
  function payDebt(amount) {
    const r = economy.payDebt(state, amount);
    say(r.ok ? (r.cleared ? 'Debt cleared! Step outside for the news.' : `Paid ${money(r.paid)} · ${money(r.debt)} to go`) : r.reason);
    if (r.ok) { hooks.cash?.(); hooks.save?.(); }
    if (r.cleared) notify('DEBT CLEARED · the city is yours. Keep playing.');
    hooks.refreshHud?.(); updateHud(); buildMenu(r.ok ? undefined : 'pay-all');
    if (r.ok) menu.querySelector('button:not([disabled])')?.focus({ preventScroll: true });
  }
  // Keys 1-9 press the menu buttons: game-session.js ignores digits indoors, and the pointer is usually locked.
  doc.addEventListener('keydown', e => {
    if (menu.hidden || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingTarget(e.target) || hooks.inputBlocked?.()) return; // paused, help or a panel owns the digits
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    const button = m && menu.querySelectorAll('button')[Number(m[1]) - 1];
    if (button && !button.disabled) { e.preventDefault(); button.click(); }
  });
  /** Call every frame while indoors with the door's file name (or null outdoors). */
  function syncVenue(file) {
    const kind = file === 'Neon_Motors_Garage' ? 'garage' : isBank(file) ? 'bank' : null;
    if (kind === menuKind && menu.hidden === !kind) {
      if (kind && menu.dataset.cash !== String(state.money)) { menu.dataset.cash = String(state.money); const f = doc.activeElement?.dataset?.key; buildMenu(menu.contains(doc.activeElement) ? f : undefined); }
      return;
    }
    menuKind = kind; menu.hidden = !kind; menu.dataset.cash = String(state.money);
    buildMenu();
  }

  // ---- job board ----------------------------------------------------------------------------
  function refreshBoard() {
    const p = getPlayer();
    const key = `${store.peekSeed()}:${Math.round(p.x / 30)},${Math.round(p.z / 30)}`;
    if (key === boardKey) return board;
    boardKey = key;
    board = offerJobs(store.peekSeed(), { origin: { x: p.x, z: p.z }, estimate, allowTail: followable().length > 0 });
    for (const job of board) {
      if (texts.has(job.id)) Object.assign(job, texts.get(job.id));
      else if (hooks.nano?.status?.().ready) {
        refineJobText(job, hooks.nano).then(t => { texts.set(job.id, t); Object.assign(job, t); hooks.rerender?.(); });
      }
    }
    return board;
  }
  // The one to follow is a car: nobody shadows a bus, and a police car or an ambulance has other plans.
  const followable = () => getTraffic().filter(car => TAILED.has(MODELS[car.model]?.cls ?? 'sedan'));
  function nearestTraffic() {
    const p = getPlayer();
    let best = null, d = Infinity;
    for (const car of followable()) { const k = dist(p, car); if (k < d) { d = k; best = car; } }
    return best;
  }
  function start(job) {
    const why = canStart() || (runner.active ? 'Finish or abandon the current job first.' : null);
    if (why) { notify(why); return false; }
    const live = { ...job };
    if (!runner.start(live, { ...getPlayer(), ...getContext() })) { notify('That job is not available.'); return false; }
    tail = live.template === 'tail' ? nearestTraffic() : null;
    if (live.template === 'tail' && !tail) { runner.abandon(); runner.clear(); notify('No traffic to follow right now.'); return false; }
    store.nextSeed();
    lastJob = live; lastTemplate = live.template; pending = null;
    hooks.onStart?.(live);
    notify(`JOB · ${live.title}. ${live.pitch}`);
    updateHud();
    return true;
  }
  function nextJob() {
    const p = getPlayer(), page = store.peekSeed();
    const rand = rng(page * 31 + 7);
    const options = TEMPLATES.filter(t => t !== lastTemplate && (t !== 'tail' || followable().length));
    const template = options[Math.floor(rand() * options.length)];
    return start(generateJob(page * 10 + 3, { origin: { x: p.x, z: p.z }, template, estimate }));
  }
  const retry = () => (lastJob ? start(retryJob(lastJob, getPlayer(), store.peekSeed() * 10 + 3, { estimate })) : nextJob());
  function abandon() {
    const r = runner.abandon();
    if (!r) return false;
    store.record(r); runner.clear(); tail = null; pending = null;
    notify('Job abandoned.');
    hooks.onEnd?.(r); updateHud();
    return true;
  }
  const FAIL_TEXT = { detained: 'Busted: you were arrested.', flatlined: 'You were wasted.' };
  /** End the running job as a failure (arrest, death). Call before wanted.reset. */
  function fail(code) {
    const event = runner.fail(code, FAIL_TEXT[code]);
    if (!event) return false;
    finish(event); updateHud();
    return true;
  }
  function addDamage(points) { runner.addDamage(points); }

  function tailDistance() {
    if (!tail || !getTraffic().includes(tail)) return null;
    return dist(getPlayer(), tail);
  }
  function markerTarget() {
    const v = runner.active ? runner.view() : null;
    if (!v) return null;
    if (v.kind === 'tail') return tail && getTraffic().includes(tail) ? { x: tail.x, z: tail.z, radius: 3 } : null;
    return v.target;
  }
  /** The GPS goal for the active job (null for tails: the marker follows the car instead). */
  function guide() {
    const v = runner.active ? runner.view() : null;
    if (!v || !v.target) return null;
    return { target: { x: v.target.x, z: v.target.z }, action: v.objective, key: 'Job' };
  }

  function tick(dt) {
    if (!runner.active) return null;
    const p = getPlayer();
    const event = runner.update(dt, { ...p, ...getContext(), tailDistance: tailDistance() });
    if (event?.type === 'stage') notify(`${event.stage.label.toUpperCase()} · stage ${event.index + 1} of ${runner.job.stages.length}`);
    else if (event) finish(event);
    updateHud();
    return event;
  }
  function finish(event) {
    const r = event.result, job = lastJob;
    const record = store.record(r);
    tail = null; runner.clear();
    if (r.status === 'complete') {
      state.money += r.reward;
      hooks.cash?.();
      notify(`JOB DONE · ${r.title} · ${r.medal ? MEDAL_TEXT[r.medal] : 'no medal'} · +${money(r.reward)}${record.newBest ? ' · new best' : ''}`);
    } else {
      hooks.fail?.();
      notify(`JOB FAILED · ${event.reason}`);
    }
    pending = { ...r, newBest: record.newBest, previous: record.previous, job, best: store.best(r.template) };
    hooks.onEnd?.(r); hooks.save?.(); hooks.refreshHud?.();
  }

  // ---- contracts panel (H): results and congratulations on top, the board below --------------
  function resultsSection(h) {
    const r = pending, done = r.status === 'complete';
    const s = make('section', 'job-section job-results');
    s.setAttribute('aria-label', 'Job results');
    s.append(make('h3', '', done ? 'JOB COMPLETE' : 'JOB FAILED'));
    s.append(make('div', 'job-medal ' + (done ? r.medal || 'none' : 'failed'), done ? (r.medal ? MEDAL_TEXT[r.medal] + ' MEDAL' : 'NO MEDAL') : (r.reason === 'time' ? 'OUT OF TIME' : r.reason === 'abandoned' ? 'ABANDONED' : r.reason === 'detained' ? 'ARRESTED' : r.reason === 'flatlined' ? 'FLATLINED' : 'FAILED')));
    s.append(make('p', 'job-sub', `${r.title} · ${r.district}`));
    const dl = make('dl');
    const row = (k, v) => { dl.append(make('dt', '', k), make('dd', '', v)); };
    row('Time', `${r.time.toFixed(1)} s`);
    row('Damage', `${r.damage} (−${(r.damage * 0.5).toFixed(1)} s)`);
    row('Stars evaded', String(r.evaded));
    if (done) {
      row('Score', `${r.score.toFixed(1)} s${r.newBest ? ' · NEW BEST' : ''}`);
      row('Best', r.best ? `${r.best.score.toFixed(1)} s${r.best.medal ? ' · ' + MEDAL_TEXT[r.best.medal] : ''}` : '—');
      row('Payout', money(r.reward));
    } else row('Payout', money(0));
    s.append(dl);
    const actions = make('div', 'job-actions');
    const next = h.button('Next job', 'choice', () => { if (nextJob()) h.hide(); else h.rerender(); }, FIRST_JOB_KEY);
    next.dataset.autofocus = '';
    actions.append(next);
    actions.append(h.button(!lastJob || canReplay(lastJob, getPlayer()) ? 'Retry this job' : 'Another job like this', 'choice', () => { if (retry()) h.hide(); else h.rerender(); }, FIRST_JOB_KEY + 1));
    s.append(actions);
    shownResults = true;
    return s;
  }
  function congratsSection(h) {
    const s = make('section', 'job-section job-congrats');
    s.setAttribute('aria-label', 'Debt cleared');
    s.append(make('h3', '', 'DEBT CLEARED'));
    s.append(make('p', '', `You paid off all ${money(DEBT_GOAL)}. Nobody owns you now, and the city is still wide open.`));
    for (const line of hooks.summary?.() || []) s.append(make('p', 'job-sub', line));
    s.append(make('p', 'job-sub', `Street jobs done: ${store.stats.completed} · earned on the street: ${money(store.stats.earned)}`));
    s.append(make('p', '', 'Keep playing: the contracts, the street jobs and your best times are all still here.'));
    const actions = make('div', 'job-actions');
    const go = h.button('Keep playing', 'choice', () => h.hide(), FIRST_JOB_KEY);
    if (!pending) go.dataset.autofocus = '';
    actions.append(go);
    s.append(actions);
    shownCongrats = true;
    return s;
  }
  function jobCard(h, job, index) {
    const best = store.best(job.template);
    const card = make('article', 'job-card');
    const top = make('div', 'job-card-top');
    top.append(make('h4', '', job.title), make('strong', 'job-pay', `${money(job.rewards.bronze)} – ${money(job.rewards.gold)}`));
    card.append(top, make('p', '', job.pitch));
    const facts = [job.label, job.district, `par ${clock(job.par)}`, `gold ≤ ${clock(job.medals.gold)}`];
    if (job.model) facts.push(`target: ${modelLabel(job.model)}`);
    facts.push(best ? `best ${clock(best.score)}${best.medal ? ' ' + MEDAL_TEXT[best.medal] : ''}` : 'no best yet');
    card.append(make('p', 'job-facts', facts.join(' · ')));
    const row = make('div', 'job-actions');
    row.append(h.button('Start job', 'choice', () => { if (start(job)) h.hide(); else h.rerender(); }, FIRST_JOB_KEY + index));
    card.append(row);
    return card;
  }
  let confirmButton = null;
  function boardSection(h) {
    const s = make('section', 'job-section');
    s.setAttribute('aria-label', 'Street jobs');
    s.append(make('h3', '', 'STREET JOBS'));
    const stats = store.stats;
    s.append(make('p', 'job-sub', `${economy.cleared ? 'Debt paid' : `Debt ${money(economy.debt)} of ${money(DEBT_GOAL)}`} · jobs done ${stats.completed} · earned ${money(stats.earned)} · a new batch after every job`));
    const why = canStart();
    if (runner.active) {
      const v = runner.view();
      const card = make('article', 'job-card');
      card.append(make('h4', '', `Active: ${v.title}`), make('p', '', `${v.objective} · ${clock(v.elapsed)} / ${clock(runner.job.limit)}`));
      const row = make('div', 'job-actions');
      row.append(h.button('Abandon job', 'choice danger', () => { abandon(); h.rerender(); }, FIRST_JOB_KEY));
      card.append(row); s.append(card);
    } else if (why) {
      s.append(make('p', '', why));
      if (hooks.contractActive?.()) { // a running contract locks street jobs: offer the way out
        const row = make('div', 'job-actions');
        // Two presses: a stray 6 or tap must not throw away a contract's progress.
        const button = h.button(confirmAbandon ? 'Abandon? Progress is lost' : 'Abandon contract to take street jobs', 'choice danger', () => {
          if (confirmAbandon) { confirmAbandon = false; hooks.abandonContract?.(); h.rerender(); return; }
          confirmAbandon = true;
          h.rerender();
          confirmButton?.focus?.({ preventScroll: true });
        }, FIRST_JOB_KEY);
        confirmButton = button;
        row.append(button);
        s.append(row);
      }
    } else {
      refreshBoard().forEach((job, i) => s.append(jobCard(h, job, i)));
    }
    return s;
  }
  const panel = {
    top(dialog, h) {
      shownResults = shownCongrats = false;
      if (economy.congratsPending) dialog.append(congratsSection(h));
      if (pending) dialog.append(resultsSection(h));
    },
    // While results or the debt ending show, their buttons own keys 6-7: the board would repeat those digits.
    bottom(dialog, h) { if (!pending && !economy.congratsPending) dialog.append(boardSection(h)); },
    opened() { boardKey = ''; confirmAbandon = false; },
    closed() {
      confirmAbandon = false;
      if (shownResults) pending = null;
      if (shownCongrats) economy.takeCongrats();
      shownResults = shownCongrats = false;
      hooks.save?.();
    },
  };

  return {
    store, economy, runner, panel,
    get active() { return runner.active; },
    /** True while a finished job or the debt ending is waiting for its screen. */
    wantsPanel: () => Boolean(pending || economy.congratsPending),
    start, nextJob, retry, abandon, fail, addDamage, wantedChanged: c => runner.wantedChanged(c), tick, guide, markerTarget, syncVenue, updateHud,
    /** Stats the player's car should carry; game.js calls this on every vehicle entry. */
    applyUpgrades: vehicle => economy.applyTo(vehicle),
    /** Armor-adjusted damage points for a collision. */
    absorb: points => economy.absorb(points),
    payDebt, buyUpgrade,
    serialize: () => ({ economy: economy.serialize() }),
    restore(data) { economy.restore(data?.economy); updateHud(); },
  };
}
