import { cycleFocus, focusFirst, isTypingTarget, trapTab } from './input.js';

// Single owner for gameplay keyboard input, modal focus and pointer-lock recovery.
export function createGameSession({ controls, canvas, story, heists, start, help, interact, jump, save }) {
  const held = new Set();
  let started = false;
  let blocked = false;
  let opener = null;
  const movement = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight']);
  const look = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
  const visible = element => element && !element.hidden;
  const panel = () => visible(help) ? help : story.active() ? story.root : heists.isOpen() ? heists.root : null;
  const clear = () => { held.clear(); blocked = true; };
  const startButton = () => start.querySelector('#startBtn');
  // Chromium can dispatch pointerlockchange after unlock() returns. Defer the
  // resume prompt so a panel opened in the meantime retains input ownership.
  let unlockPrompt = 0;
  const cancelUnlockPrompt = () => {
    if (unlockPrompt) clearTimeout(unlockPrompt);
    unlockPrompt = 0;
  };

  function sync() {
    const active = panel();
    for (const id of ['hud', 'reputation', 'story-panel', 'actions', 'heist-hud', 'minimap', 'interact-prompt']) {
      const element = document.getElementById(id);
      if (element) element.inert = Boolean(active || visible(start));
    }
    canvas.inert = Boolean(active || visible(start));
    canvas.setAttribute('aria-hidden', String(Boolean(active || visible(start))));
    for (const element of [story.root, heists.root]) element.inert = Boolean(active && element !== active);
    start.inert = Boolean(active);
    if (visible(start) && started) start.querySelector('#startBtn').textContent = 'Resume game';
  }

  function resume() {
    held.clear();
    blocked = false;
    if (started) {
      start.hidden = true;
      canvas.focus({ preventScroll: true });
      controls.lock();
    }
    sync();
  }

  function close() {
    if (visible(help)) {
      help.hidden = true;
      const next = panel();
      if (next) { focusFirst(next); sync(); }
      else if (started) resume();
      else { sync(); opener?.focus?.({ preventScroll: true }); }
    } else if (story.active()) story.closeDialogue();
    else if (heists.isOpen()) heists.hide();
    else if (started && controls.isLocked) { clear(); controls.unlock(); }
    else if (started) resume();
  }

  function openHeists() {
    if (!started || story.active() || visible(help)) return false;
    if (heists.isOpen()) { heists.hide(); return true; }
    if (blocked || visible(start)) return false;
    clear();
    start.hidden = true;
    heists.show();
    controls.unlock();
    sync();
    return true;
  }

  function openHelp() {
    if (visible(help)) { close(); return true; }
    opener = document.activeElement;
    clear();
    if (started) start.hidden = true;
    help.hidden = false;
    controls.unlock();
    focusFirst(help);
    sync();
    return true;
  }

  function beforeDialogue() {
    clear();
    controls.unlock();
    sync();
  }

  controls.addEventListener('lock', sync);
  controls.addEventListener('unlock', () => {
    held.clear();
    cancelUnlockPrompt();
    unlockPrompt = setTimeout(() => {
      unlockPrompt = 0;
      if (started && !panel()) {
        blocked = false;
        start.hidden = false;
        start.querySelector('#startBtn').textContent = 'Resume game';
        focusFirst(start);
      }
      sync();
    }, 0);
  });
  controls.addEventListener('error', () => {
    held.clear();
    blocked = false;
    if (started && !panel()) {
      start.hidden = false;
      start.querySelector('#startBtn').textContent = 'Continue without mouse';
      const note = start.querySelector('#start-hint');
      if (note) note.textContent = 'Mouse capture was declined. Choose Resume, or press Enter here. WASD and arrow-key camera still work after resuming.';
      focusFirst(start);
    }
    sync();
  });

  document.addEventListener('keydown', event => {
    if (isTypingTarget(event.target)) return;
    const active = panel();
    if (active && event.key === 'Tab') { trapTab(event, active); return; }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'F1' || (event.key === '?' && !active)) {
      event.preventDefault();
      if (!event.repeat) openHelp();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!event.repeat) close();
      return;
    }
    if (active) {
      if (active === heists.root && event.code === 'KeyH') { event.preventDefault(); if (!event.repeat) close(); return; }
      const number = /^(?:Digit|Numpad)([1-9])$/.exec(event.code) || (/^[1-9]$/.test(event.key) ? [null, event.key] : null);
      if (!event.repeat && number) {
        const chosen = active === story.root ? story.choose(Number(number[1]) - 1)
          : active === heists.root ? heists.choose(Number(number[1]) - 1) : false;
        if (chosen) event.preventDefault();
      }
      return;
    }
    if (event.key === 'Enter' && event.target === start.querySelector('#startBtn') && !start.querySelector('#startBtn').disabled) {
      // Native button activation follows. This listener exists only to prevent an arrow/gameplay side effect.
      return;
    }
    if (!started || blocked || visible(start)) return;
    if (movement.has(event.code) || look.has(event.code)) {
      held.add(event.code);
      event.preventDefault();
      return;
    }
    if (event.code === 'Space') { event.preventDefault(); if (!event.repeat) jump(); return; }
    if (event.repeat) return;
    if (event.code === 'KeyH') { event.preventDefault(); openHeists(); }
    else if (event.code === 'KeyE') { event.preventDefault(); interact(); }
    else if (event.code === 'KeyM') { event.preventDefault(); save(); }
    else {
      const number = /^(?:Digit|Numpad)([1-4])$/.exec(event.code);
      if (number) {
        event.preventDefault();
        document.querySelector(`[data-act="${['work', 'hustle', 'scavenge', 'rest'][Number(number[1]) - 1]}"]`)?.click();
      }
    }
  }, true);
  document.addEventListener('keyup', event => {
    held.delete(event.code);
    if (!visible(start) && look.has(event.code)) event.preventDefault();
  }, true);
  window.addEventListener('blur', () => {
    held.clear();
    // Pointer-lock release may blur the window while a modal is opening.
    // Modal panels, not this transient event, own focus and movement.
    if (started && !panel()) { blocked = true; start.hidden = false; sync(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    held.clear();
    if (started && !panel()) { blocked = true; start.hidden = false; sync(); }
  });
  canvas.addEventListener('click', () => {
    if (started && !blocked && !panel() && !visible(start) && !controls.isLocked) { canvas.focus({ preventScroll: true }); controls.lock(); }
  });
  help.querySelector('#help-close').addEventListener('click', close);

  return {
    held, clear, close, openHeists, openHelp, beforeDialogue, resume, sync,
    get blocked() { return blocked; },
    get panel() { const value = panel(); return value === help ? 'help' : value === story.root ? 'dialogue' : value === heists.root ? 'heists' : null; },
    begin() { started = true; held.clear(); blocked = false; sync(); },
  };
}
