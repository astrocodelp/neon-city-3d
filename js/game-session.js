import { cycleFocus, focusFirst, isTypingTarget, trapTab } from './input.js';

// Single owner for gameplay keyboard input, modal focus and pointer-lock recovery.
export function createGameSession({ controls, canvas, story, heists, start, help, interact, talk = () => {}, indoor = () => false, service = () => {}, jump, save, reload = () => {}, toggleWeapon = () => {}, fireWeapon = () => {}, stats = () => {} }) {
  const held = new Set();
  let started = false;
  let blocked = false;
  let opener = null;
  const movement = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight']);
  const look = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
  const visible = element => element && !element.hidden;
  const panel = () => visible(help) ? help : story.active() ? story.root : heists.isOpen() ? heists.root : null;
  const clear = () => { held.clear(); blocked = true; fireGuard = true; };
  const startButton = () => start.querySelector('#startBtn');
  // Keyboard-only is a session choice, not just the most recent pointer-lock
  // error. Closing a panel calls resume(); retrying a known-denied lock would
  // reopen the pause screen behind the player's next movement key.
  let keyboardOnly = false;
  let fireGuard = false;
  // Unlocks we request while opening a panel must not raise the pause overlay if
  // the browser delivers their pointerlockchange after the panel has closed again.
  let panelUnlockPending = false;
  const unlockForPanel = () => { panelUnlockPending = true; controls.unlock(); };
  // Chromium can dispatch pointerlockchange after unlock() returns. Defer the
  // resume prompt so a panel opened in the meantime retains input ownership.
  let unlockPrompt = 0;
  const cancelUnlockPrompt = () => {
    if (unlockPrompt) clearTimeout(unlockPrompt);
    unlockPrompt = 0;
  };

  function sync() {
    const active = panel();
    for (const id of ['hud', 'reputation', 'story-panel', 'actions', 'heist-hud', 'venue', 'walking', 'minimap', 'interact-prompt']) {
      const element = document.getElementById(id);
      if (element) element.inert = Boolean(active || visible(start));
    }
    canvas.inert = Boolean(active || visible(start));
    canvas.setAttribute('aria-hidden', String(Boolean(active || visible(start))));
    for (const element of [story.root, heists.root]) element.inert = Boolean(active && element !== active);
    start.inert = Boolean(active);
    if (visible(start) && started) startButton().textContent = keyboardOnly ? 'Continue without mouse' : 'Resume game';
  }

  function resume(capture = true) {
    cancelUnlockPrompt();
    held.clear();
    fireGuard = true;
    blocked = false;
    if (started) {
      start.hidden = true;
      // sync() first: it clears the canvas's inert state, and focusing an
      // inert element is silently ignored (keyboard focus would stay on body).
      sync();
      canvas.focus({ preventScroll: true });
      // Keep the explicit keyboard-only choice for the whole play session.
      // The player can still opt into mouse capture by clicking the canvas.
      if (capture && !keyboardOnly && !globalThis.matchMedia?.('(pointer: coarse)').matches) controls.lock();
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
    if (indoor() || !started || story.active() || visible(help)) return false;
    if (heists.isOpen()) { heists.hide(); return true; }
    if (blocked || visible(start)) return false;
    clear();
    start.hidden = true;
    heists.show();
    unlockForPanel();
    sync();
    return true;
  }

  function openHelp() {
    if (visible(help)) { close(); return true; }
    opener = document.activeElement;
    clear();
    if (started) start.hidden = true;
    help.hidden = false;
    unlockForPanel();
    focusFirst(help);
    sync();
    return true;
  }

  function beforeDialogue() {
    clear();
    unlockForPanel();
    sync();
  }

  controls.addEventListener('lock', () => { panelUnlockPending = false; keyboardOnly = false; sync(); });
  controls.addEventListener('unlock', () => {
    held.clear();
    if (panelUnlockPending) {
      // This unlock was requested to open a panel; the pause decision belongs
      // to the panel that is open now, not to this late event.
      panelUnlockPending = false;
      sync();
      return;
    }
    cancelUnlockPrompt();
    unlockPrompt = setTimeout(() => {
      unlockPrompt = 0;
      if (started && !panel()) {
        blocked = false;
        start.hidden = false;
        keyboardOnly = false;
        startButton().textContent = 'Resume game';
        startButton().focus({ preventScroll: true });
      }
      sync();
    }, 0);
  });
  controls.addEventListener('error', () => {
    held.clear();
    blocked = false;
    if (started && !panel()) {
      start.hidden = false;
      keyboardOnly = true;
      const note = start.querySelector('#start-hint');
      if (note) note.textContent = 'Mouse capture was declined. Press Enter to continue with keyboard only: WASD to move, arrow keys to look, H for jobs, F1 for help.';
      startButton().focus({ preventScroll: true });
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
    if (event.code === 'F3') {           // performance HUD (js/perf-hud.js)
      event.preventDefault();
      if (!event.repeat) stats();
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
    if (event.code === 'Space' && event.target.closest?.('button')) return;
    if (indoor() && !movement.has(event.code) && !look.has(event.code)) {
      if (!event.repeat && event.code === 'KeyR') service();
      if (!event.repeat && event.code === 'KeyE') interact();
      return;
    }
    if (movement.has(event.code) || look.has(event.code)) {
      held.add(event.code);
      event.preventDefault();
      return;
    }
    if (event.code === 'Space') { event.preventDefault(); held.add('Space'); if (!event.repeat) jump(); return; }
    if (event.code === 'KeyF') { event.preventDefault(); if (!event.repeat) fireWeapon(); return; }
    if (event.repeat) return;
    if (event.code === 'KeyR') { event.preventDefault(); reload(); }
    else if (event.code === 'KeyQ') { event.preventDefault(); toggleWeapon(); }
    else if (event.code === 'KeyH') { event.preventDefault(); openHeists(); }
    else if (event.code === 'KeyE') { event.preventDefault(); interact(); }
    else if (event.code === 'KeyT') { event.preventDefault(); talk(); }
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
  canvas.addEventListener('mousedown', event => {
    if (event.button !== 0 || !controls.isLocked || blocked || panel() || visible(start)) return;
    if (fireGuard) { fireGuard = false; return; }
    fireWeapon();
  });
  canvas.addEventListener('click', () => {
    if (fireGuard) { fireGuard = false; return; }
    if (started && !blocked && !panel() && !visible(start) && !controls.isLocked && !globalThis.matchMedia?.('(pointer: coarse)').matches) {
      canvas.focus({ preventScroll: true });
      // A direct canvas click is the explicit opt back into mouse capture.
      keyboardOnly = false;
      controls.lock();
    }
  });
  help.querySelector('#help-close').addEventListener('click', close);

  return {
    held, clear, close,
    get fireGuard() { return fireGuard; }, openHeists, openHelp, beforeDialogue, resume, sync,
    get blocked() { return blocked; },
    get panel() { const value = panel(); return value === help ? 'help' : value === story.root ? 'dialogue' : value === heists.root ? 'heists' : null; },
    begin() { started = true; held.clear(); blocked = false; sync(); },
  };
}
