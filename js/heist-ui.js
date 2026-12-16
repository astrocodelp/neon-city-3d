import { brief as message, nextLead, film } from './case-file.js';
import { HEISTS } from './heists.js';
import { cycleFocus, focusFirst } from './input.js';

// Contract journal. Pointer-lock and gameplay focus are owned by game-session.js.
// jobs-economy: `extra` ({ top, bottom, opened, closed }) adds the street-jobs sections to the panel.
export function createHeistUI({ root, system, onAccept, onOpen, onClose, extra }) {
  let open = false;
  function button(label, className, handler, index) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    if (index !== undefined) {
      const key = document.createElement('kbd');
      key.textContent = String(index + 1);
      key.setAttribute('aria-hidden', 'true');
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
    const key = document.createElement('kbd'); key.textContent = 'Esc'; close.appendChild(key);
    close.setAttribute('aria-label', 'Close heists (Escape)');
    head.appendChild(close);
    root.appendChild(head);
    const guide = document.createElement('p');
    guide.id = 'heist-keyboard-help';
    guide.className = 'panel-guide';
    guide.textContent = extra ? '↑ ↓ navigate · 1–5 accept contract · 6–8 street jobs · Enter select · Esc close' : '↑ ↓ navigate · 1–5 accept · Enter select · Esc close';
    root.appendChild(guide);
    const role = document.createElement('div');
    role.setAttribute('role', 'dialog');
    role.setAttribute('aria-modal', 'true');
    role.setAttribute('aria-labelledby', 'heist-title');
    role.setAttribute('aria-describedby', 'heist-keyboard-help');
    role.tabIndex = -1;
    // Move semantic dialog markup around the existing content without changing its style.
    root.appendChild(role);
    role.appendChild(head); role.appendChild(guide);
    return role;
  }
  let dialog;
  function render() {
    if (!open) return;
    const focused = document.activeElement?.dataset?.choiceIndex;
    const scroll = dialog?.scrollTop || 0;
    root.replaceChildren();
    dialog = header();
    const hooks = { button, hide: () => hide(), rerender: () => render() };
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
      const steps = document.createElement('ol'); steps.className = 'heist-steps';
      h.stages.forEach((s, i) => {
        const li = document.createElement('li'); li.textContent = s.title;
        if (p.status === 'complete' || i < p.stage) li.className = 'done';
        if (p.status === 'active' && i === p.stage) li.className = 'current';
        steps.appendChild(li);
      });
      card.appendChild(steps);
      const row = document.createElement('div'); row.className = 'heist-actions';
      if (p.status === 'available') {
        row.appendChild(button(active ? 'Finish the active contract first' : 'Accept contract', 'choice', () => {
          if (system.accept(h.id)) { onAccept(h); hide(); }
        }, index));
        if (active) row.lastChild.disabled = true;
      } else if (p.status === 'active') {
        row.appendChild(button('Abandon contract', 'choice danger', () => {
          system.abandon(h.id);
          render();
          focusFirst(dialog);
        }, index));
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
    root.hidden = false;
    extra?.opened?.();
    render();
    focusFirst(dialog);
    dialog.querySelector('[data-autofocus]')?.focus({ preventScroll: true }); // jobs-economy: Next job takes Enter
    onOpen?.();
  }
  function hide(notify = true) {
    if (!open) return;
    open = false;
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
  return { root, show, hide, render, choose, isOpen: () => open };
}
