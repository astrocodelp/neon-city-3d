import { brief as message, nextLead, film } from './case-file.js';
import { HEISTS } from './heists.js';
import { CASE } from './story-content.js';
import { formatTime, ratingLabel } from './heist-prompts.js';
import { cycleFocus, focusFirst } from './input.js';
import { createActionPanel } from './heist-action-ui.js';

// Contract journal. Pointer-lock and gameplay focus are owned by game-session.js.
// jobs-economy: `extra` ({ top, bottom, opened, closed }) adds the street-jobs sections to the panel.
export function createHeistUI({ root, system, onAccept, onOpen, onClose, extra, getTouch = () => false, onAbandon }) {
  let open = false;
  // The card for a task's own action lives with the contracts (the tests' fake page has no window).
  if (typeof window !== 'undefined') createActionPanel({ system, getTouch });
  let pending = null, shown = false; // the finished contract waiting for its results screen
  let confirming = null;             // contract id whose Abandon button was pressed once
  function button(label, className, handler, index) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    if (index !== undefined) {
      const key = document.createElement('kbd');
      key.textContent = String(index + 1);
      key.setAttribute('aria-hidden', 'true');
      key.className = 'keyboard-only';
      b.appendChild(key);
      b.dataset.choiceIndex = index;
      b.setAttribute('aria-keyshortcuts', String(index + 1));
    }
    b.appendChild(document.createTextNode(label));
    b.addEventListener('click', handler);
    return b;
  }
  function header() {
    const head = document.createElement('header');
    head.className = 'heist-head';
    const title = document.createElement('h2');
    title.id = 'heist-title';
    title.textContent = 'HEISTS';
    head.appendChild(title);
    const close = button('Close', 'heist-close', () => hide());
    const key = document.createElement('kbd'); key.className = 'keyboard-only'; key.textContent = 'Esc'; close.appendChild(key);
    close.setAttribute('aria-label', 'Close heists (Escape)');
    head.appendChild(close);
    root.appendChild(head);
    const guide = document.createElement('p');
    guide.id = 'heist-keyboard-help';
    guide.className = 'panel-guide keyboard-only';
    const busy = Boolean(system.active());
    const accept = busy ? '' : extra ? '1–5 accept contract · ' : '1–5 accept · ';
    guide.textContent = '↑ ↓ navigate · ' + accept + (extra ? '6–8 street jobs · ' : '') + 'Enter select · Esc close';
    root.appendChild(guide);
    const touch = document.createElement('p');
    touch.id = 'heist-touch-help';
    touch.className = 'panel-guide touch-only';
    touch.textContent = busy ? 'Your contract is marked below. Close returns to the city.' : 'Tap Accept contract to start. Close returns to the city.';
    root.appendChild(touch);
    const pad = document.createElement('p');
    pad.id = 'heist-pad-help';
    pad.className = 'panel-guide pad-only';
    pad.textContent = 'D-pad moves · A selects · B closes';
    root.appendChild(pad);
    const role = document.createElement('div');
    role.setAttribute('role', 'dialog');
    role.setAttribute('aria-modal', 'true');
    role.setAttribute('aria-labelledby', 'heist-title');
    const mode = getTouch();
    role.setAttribute('aria-describedby', mode === 'pad' ? pad.id : mode ? touch.id : guide.id);
    role.tabIndex = -1;
    // Move semantic dialog markup around the existing content without changing its style.
    root.appendChild(role);
    role.appendChild(head); role.appendChild(guide); role.appendChild(touch); role.appendChild(pad);
    return role;
  }
  function element(tag, className, text) {
    const e = document.createElement(tag);
    e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function accept(h) {
    if (system.accept(h.id)) { onAccept(h); hide(); }
  }
  function resultsSection() {
    const { result, rep, moneyTotal, finale, found, weapon } = pending, h = result.heist;
    const s = element('section', 'job-section heist-results');
    s.setAttribute('aria-label', 'Contract results');
    s.appendChild(element('p', 'heist-kicker', finale ? 'ALL FIVE CONTRACTS COMPLETE' : 'CONTRACT COMPLETE'));
    s.appendChild(element('h3', '', h.title));
    s.appendChild(element('div', 'job-medal heist-rating ' + result.rating, ratingLabel(result.rating)));
    const dl = document.createElement('dl');
    const row = (k, v) => { dl.appendChild(element('dt', '', k)); dl.appendChild(element('dd', '', v)); };
    const money = n => '$' + Math.round(n).toLocaleString('en-US');
    row('Payout', money(result.reward) + (result.bonus ? ' + ' + money(result.bonus) + ' bonus' : ''));
    row('Time', formatTime(result.elapsed) + ' · par ' + formatTime(h.par));
    if (found?.cash) row('Story bonus', money(found.cash));
    if (weapon) row('Weapon', weapon);
    const gained = Object.entries(rep || h.rep || {}).map(([k, v]) => `+${v} ${k}`).join(', ');
    if (gained) row('Reputation', gained);
    if (Number.isFinite(moneyTotal)) row('Cash', money(moneyTotal));
    s.appendChild(dl);
    if (found) {
      // What the job proved about your debt, then what your answer to the fixer was worth.
      const told = element('div', 'heist-found');
      told.appendChild(element('h4', '', 'What you found'));
      if (found.question) told.appendChild(element('p', 'heist-meta', found.question));
      told.appendChild(element('p', '', found.answer));
      if (found.line) told.appendChild(element('p', 'heist-found-choice', found.line));
      s.appendChild(told);
    }
    s.appendChild(element('p', 'job-sub', `${h.fixer}: “${h.closing}”`));
    const next = !finale && !system.active() && HEISTS.find(x => system.get(x.id).status !== 'complete');
    const actions = element('div', 'job-actions');
    const go = next ? button('Next: ' + next.title, 'choice', () => accept(next)) : button('Back to the city', 'choice', () => hide());
    go.dataset.autofocus = '';
    actions.appendChild(go);
    s.appendChild(actions);
    shown = true;
    return s;
  }
  let dialog;
  function render() {
    if (!open) return;
    const focused = document.activeElement?.dataset?.choiceIndex;
    const scroll = dialog?.scrollTop || 0;
    root.replaceChildren();
    dialog = header();
    const hooks = { button, hide: () => hide(), rerender: () => render() };
    if (pending) dialog.appendChild(resultsSection());
    extra?.top?.(dialog, hooks); // jobs-economy: results screen and debt ending come first
    const active = system.active();
    const lead = nextLead(system);
    const intro = document.createElement('section');
    intro.className = 'case-file';
    const note = document.createElement('p');
    note.textContent = message(system);
    intro.appendChild(note);
    const play = button('Watch street footage · 8s','choice',()=>{
      const clip = intro.querySelector('video') || film(intro,2,'Silent street view followed by an aerial of the city.');
      clip.play().catch(()=>{});
      clip.scrollIntoView({block:'nearest'});
    });
    intro.appendChild(play);
    dialog.appendChild(intro);
    // The board is at the foot of a long list.
    if (extra && !pending) dialog.appendChild(button('Street jobs', 'choice', () =>
      root.querySelector('[aria-label="Street jobs"]')?.scrollIntoView({ block: 'center' })));
    for (const [index, h] of HEISTS.entries()) {
      const p = system.get(h.id);
      const card = document.createElement('article');
      card.className = 'heist-card' + (active?.id === h.id ? ' active' : '');
      const top = document.createElement('div'); top.className = 'heist-card-top';
      const title = document.createElement('h3'); title.textContent = (lead === h ? (active ? 'Tracking · ' : 'Start here · ') : '') + h.title; top.appendChild(title);
      const reward = document.createElement('strong'); reward.className = 'heist-reward'; reward.textContent = '$' + h.reward.toLocaleString('en-US'); top.appendChild(reward);
      card.appendChild(top);
      const meta = document.createElement('p'); meta.className = 'heist-meta';
      meta.textContent = `${h.fixer} · ${h.district} · ${p.status === 'complete' ? 'Completed' : p.status === 'active' ? 'In progress' : 'Available'}`;
      card.appendChild(meta);
      const brief = document.createElement('p'); brief.className = 'heist-brief'; brief.textContent = h.brief; card.appendChild(brief);
      if (p.status !== 'complete') card.appendChild(element('p', 'heist-stake', 'Why it matters: ' + CASE[h.id].stake));
      const steps = document.createElement('ol'); steps.className = 'heist-steps';
      h.stages.forEach((s, i) => {
        const li = document.createElement('li'); li.textContent = s.title;
        if (p.status === 'complete' || i < p.stage || i < p.checkpoint) li.className = 'done';
        if (p.status === 'active' && i === p.stage) li.className = 'current';
        steps.appendChild(li);
      });
      card.appendChild(steps);
      if (p.status === 'active') {
        const now = h.stages[p.stage], after = h.stages[p.stage + 1];
        if (now) card.appendChild(element('p', 'heist-meta heist-now', `Now: ${now.title}` + (after ? ` · Next: ${after.title}` : '')));
      }
      const row = document.createElement('div'); row.className = 'heist-actions';
      if (p.status === 'available') {
        const label = p.checkpoint ? 'Resume at the getaway' : 'Accept contract';
        row.appendChild(button(active ? 'Finish the active contract first' : label, 'choice', () => accept(h), index));
        if (active) row.lastChild.disabled = true;
      } else if (p.status === 'active') {
        // No digit and two presses: a number key or a stray tap must not drop the contract.
        const warning = () => `Abandon? You lose ${system.get(h.id).stage} of ${h.stages.length} steps`;
        const drop = button(confirming === h.id ? warning() : 'Abandon contract', 'choice danger', () => {
          if (confirming !== h.id) {
            confirming = h.id;
            drop.textContent = warning();
            drop.focus({ preventScroll: true });
            return;
          }
          confirming = null;
          if (onAbandon) onAbandon(h); else system.abandon(h.id);
          render();
          focusFirst(dialog);
        });
        row.appendChild(drop);
      } else {
        const done = document.createElement('span'); done.className = 'heist-done'; done.textContent = 'Contract complete'; row.appendChild(done);
      }
      card.appendChild(row);
      if (lead === h) intro.after(card); else dialog.appendChild(card);
    }
    extra?.bottom?.(dialog, hooks); // jobs-economy: street job board
    dialog.scrollTop = scroll;
    if (focused !== undefined) dialog.querySelector(`[data-choice-index="${focused}"]:not([disabled])`)?.focus({ preventScroll: true });
  }
  root.addEventListener('keydown', event => {
    if (!open || event.ctrlKey || event.metaKey || event.altKey) return;
    const directions = { ArrowUp: 'previous', ArrowLeft: 'previous', ArrowDown: 'next', ArrowRight: 'next' };
    if (directions[event.key]) { event.preventDefault(); cycleFocus(dialog, directions[event.key]); }
    else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const buttons = [...dialog.querySelectorAll('button:not([disabled])')];
      buttons[event.key === 'Home' ? 0 : buttons.length - 1]?.focus({ preventScroll: true });
    }
  });
  function show() {
    open = true;
    confirming = null;
    root.hidden = false;
    extra?.opened?.();
    render();
    root.scrollTop = 0; // results are at the top: do not reopen where the list was left
    focusFirst(dialog);
    dialog.querySelector('[data-autofocus]')?.focus({ preventScroll: true }); // jobs-economy: Next job takes Enter
    onOpen?.();
  }
  function hide(notify = true) {
    if (!open) return;
    open = false;
    confirming = null;
    if (shown) { pending = null; shown = false; }
    root.querySelector('video')?.pause();
    root.hidden = true;
    extra?.closed?.();
    if (notify) onClose();
  }
  function choose(index) {
    const target = dialog?.querySelector(`[data-choice-index="${index}"]:not([disabled])`);
    if (!target) return false;
    target.click();
    return true;
  }
  // The game calls this on payout, then opens the panel while wantsPanel() is true.
  function showResult(result, { rep, moneyTotal, found, weapon, finale = HEISTS.every(h => system.get(h.id).status === 'complete') } = {}) {
    pending = { result, rep, moneyTotal, finale, found, weapon };
    shown = false;
    render();
  }
  return { root, show, hide, render, choose, showResult, wantsPanel: () => Boolean(pending && !shown), isOpen: () => open };
}
