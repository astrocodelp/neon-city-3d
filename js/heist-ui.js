// Accessible heist journal. All text is inserted with textContent.
import { HEISTS } from './heists.js';

export function createHeistUI({ root, system, onAccept, onClose }) {
  let open = false;

  function button(text, className, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }

  function render() {
    if (!open) return;
    const active = system.active();
    root.replaceChildren();
    const head = document.createElement('div');
    head.className = 'heist-head';
    const title = document.createElement('h2');
    title.id = 'heist-title';
    title.textContent = 'Heist contracts';
    head.appendChild(title);
    head.appendChild(button('Close (H)', 'choice heist-close', () => hide(true)));
    root.appendChild(head);

    const intro = document.createElement('p');
    intro.className = 'heist-intro';
    intro.textContent = active
      ? `Active: ${active.title}. Reach the gold marker and press E to work the objective.`
      : 'Five fixers. One active contract at a time. Accept a job, follow the gold marker, and press E at each objective.';
    root.appendChild(intro);

    for (const h of HEISTS) {
      const p = system.get(h.id);
      const card = document.createElement('article');
      card.className = 'heist-card' + (active && active.id === h.id ? ' active' : '');
      const top = document.createElement('div');
      top.className = 'heist-card-top';
      const name = document.createElement('h3');
      name.textContent = h.title;
      top.appendChild(name);
      const reward = document.createElement('strong');
      reward.className = 'heist-reward';
      reward.textContent = '$' + h.reward.toLocaleString('en-US');
      top.appendChild(reward);
      card.appendChild(top);

      const meta = document.createElement('p');
      meta.className = 'heist-meta';
      meta.textContent = `${h.fixer} · ${h.district} · ${p.status === 'complete' ? 'Completed' : p.status === 'active' ? 'In progress' : 'Available'}`;
      card.appendChild(meta);
      const brief = document.createElement('p');
      brief.className = 'heist-brief';
      brief.textContent = h.brief;
      card.appendChild(brief);

      const steps = document.createElement('ol');
      steps.className = 'heist-steps';
      h.stages.forEach((s, i) => {
        const li = document.createElement('li');
        li.textContent = s.title;
        if (p.status === 'complete' || i < p.stage) li.className = 'done';
        if (p.status === 'active' && i === p.stage) li.className = 'current';
        steps.appendChild(li);
      });
      card.appendChild(steps);

      const row = document.createElement('div');
      row.className = 'heist-actions';
      if (p.status === 'available') {
        row.appendChild(button(active ? 'Finish the active contract first' : 'Accept contract', 'choice', () => {
          if (system.accept(h.id)) {
            onAccept(h);
            hide(false);
          }
        }));
        if (active) row.lastChild.disabled = true;
      } else if (p.status === 'active') {
        row.appendChild(button('Abandon contract', 'choice danger', () => {
          system.abandon(h.id);
          render();
        }));
      } else {
        const done = document.createElement('span');
        done.className = 'heist-done';
        done.textContent = 'Contract complete';
        row.appendChild(done);
      }
      card.appendChild(row);
      root.appendChild(card);
    }
  }

  function show() {
    open = true;
    root.hidden = false;
    render();
    const close = root.querySelector('.heist-close');
    if (close) close.focus();
  }

  function hide(notify = true) {
    open = false;
    root.hidden = true;
    if (notify) onClose();
  }

  return { show, hide, render, isOpen: () => open };
}
