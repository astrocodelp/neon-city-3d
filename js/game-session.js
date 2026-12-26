import { cycleFocus, focusFirst, isTypingTarget, trapTab } from './input.js';

// Single owner for gameplay keyboard input, modal focus and pointer-lock recovery.
export function createGameSession({ controls, canvas, story, heists, start, help, casino, shop, phone, photo, onPhoto = () => {}, onPhotoClose = () => {}, photoKey = () => {}, onPhone = () => {}, onPhoneClose = () => {}, onPhoneBack = () => false, onMap = () => {}, saves = null, savesBack = () => false, interact, talk = () => {}, indoor = () => false, service = () => {}, tvRemote = () => {}, notice = () => {}, arcadeKey = () => {}, jump, save, reload = () => {}, toggleWeapon = () => {}, fireWeapon = () => {}, stats = () => {}, street = () => {}, inject = () => {}, onKey = () => {}, onHardEscape = () => {}, usingPad = () => false, now = () => performance.now() }) {
  const held = new Set();
  // Analogue sticks (-1..1 after the dead zone). Cleared wherever the held keys are.
  const axes = { move: { x: 0, y: 0 }, look: { x: 0, y: 0 } };
  held.clear = () => {
    Set.prototype.clear.call(held);
    axes.move.x = axes.move.y = axes.look.x = axes.look.y = 0;
  };
  let started = false;
  let blocked = false;
  let hardBlocked = false;
  let opener = null;
  let helpFromPause = false;
  const movement = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight']);
  const look = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
  const visible = element => element && !element.hidden;
  const panel = () => visible(saves) ? saves : visible(help) ? help : story.active() ? story.root : heists.isOpen() ? heists.root : visible(casino) ? casino : visible(shop) ? shop : visible(phone) ? phone : visible(photo) ? photo : null;
  // Chrome refuses a new pointer lock for about a second after the user leaves one with Esc.
  // A refusal in that window is not a denial: stay in the game and try once more.
  const COOLDOWN_MS = 1500;
  let unlockedAt = -Infinity;   // last unlock that we did not ask for
  let relock = 0;
  let quietLock = false;        // this attempt may fail without falling back to keyboard only
  // Esc is the browser's own key for letting go of the mouse. A capture asked for while it is still
  // down can be refused or undone by the same press, which looked like a wish to pause. So a panel
  // closed with Esc gives the mouse back when the key comes up, and a refusal then is no denial.
  let escDown = false, lockAfterEsc = false;
  const cancelRelock = () => {
    if (relock) clearTimeout(relock);
    relock = 0;
    lockAfterEsc = false;
  };
  const clear = () => { cancelRelock(); held.clear(); blocked = true; fireGuard = true; };
  const startButton = () => start.querySelector('#startBtn');
  const hint = start.querySelector('#start-hint');
  const defaultHint = hint?.textContent;
  const restoreHint = () => { if (hint) hint.textContent = defaultHint; };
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

  function resume(capture = true, quiet = false) {
    cancelUnlockPrompt();
    cancelRelock();
    hardBlocked = false;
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
      // A pad press is not a gesture the browser accepts for mouse capture.
      if (capture && !keyboardOnly && !usingPad() && !globalThis.matchMedia?.('(pointer: coarse)').matches) {
        if (escDown) lockAfterEsc = true;
        else { quietLock = quiet; controls.lock(); }
      }
    }
    sync();
  }

  // The one way into the pause screen for a key or button; the simulation stays blocked until resume().
  function pause() {
    if (!started || hardBlocked || panel()) return false;
    cancelUnlockPrompt();
    clear();
    start.hidden = false;
    restoreHint();
    if (controls.isLocked) unlockForPanel();
    sync();
    startButton().focus({ preventScroll: true });
    return true;
  }

  // The save panel opens over the start or pause screen, which stays under it.
  let savesOpener = null;
  function openSaves() {
    if (!saves || hardBlocked || panel()) return false;
    savesOpener = document.activeElement;
    saves.hidden = false;
    sync();
    focusFirst(saves);
    return true;
  }
  // Never resumes: the player came from a menu and goes back to it.
  function closeSaves() {
    if (!visible(saves)) return;
    saves.hidden = true;
    sync();
    savesOpener?.focus?.({ preventScroll: true });
  }

  function close() {
    if (visible(saves)) {
      if (!savesBack()) closeSaves();
    } else if (visible(help)) {
      help.hidden = true;
      const next = panel();
      if (next) { focusFirst(next); sync(); }
      else if (helpFromPause) {
        // Back to the pause screen; an Esc press must not ask for mouse capture.
        helpFromPause = false;
        start.hidden = false;
        sync();
        startButton().focus({ preventScroll: true });
      } else if (started) resume();
      else { sync(); opener?.focus?.({ preventScroll: true }); }
    } else if (story.active()) story.closeDialogue();
    else if (heists.isOpen()) heists.hide();
    else if (visible(photo)) {
      photo.hidden = true;
      onPhotoClose();
      resume();
    } else if (visible(casino) || visible(phone) || visible(shop)) {
      const closing = visible(casino) ? casino : visible(shop) ? shop : phone;
      if (closing === phone) hidePhone();
      else closing.hidden = true;
      resume();
    }
    else if (started) {
      // Esc is not a user gesture for pointer lock, so a refused capture here must not stick.
      if (visible(start)) resume(true, true);
      else pause();
    }
  }

  function hidePhone() {
    phone.hidden = true;
    onPhoneClose();
  }

  // Back (Esc, B): the phone may step back inside itself before it closes.
  function back() {
    if (phone && panel() === phone && onPhoneBack()) return;
    close();
  }

  // From the phone straight to another screen. close() would ask for the mouse, and the late
  // lock would then trap it under the new panel.
  function swap(next) {
    if (!phone || panel() !== phone) return;
    hidePhone();
    resume(false);
    next();
  }

  function openPanel(element) {
    if (!element || !started || blocked || panel()) return false;
    clear();
    element.hidden = false;
    unlockForPanel();
    sync();
    focusFirst(element);
    return true;
  }

  const openCasino = () => openPanel(casino);
  const openShop = () => openPanel(shop);
  function openPhoto() {
    if (visible(photo)) close();
    else if (openPanel(photo)) onPhoto();
  }

  function openPhone() {
    if (visible(phone)) close();
    else if (openPanel(phone)) onPhone();
  }

  function openHeists() {
    if (indoor() && started && !blocked) notice('Step outside to open Heists.');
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
    helpFromPause = started && visible(start);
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

  controls.addEventListener('lock', () => {
    panelUnlockPending = false; keyboardOnly = false; quietLock = false;
    cancelRelock();
    restoreHint();
    sync();
  });
  controls.addEventListener('unlock', () => {
    held.clear();
    fireGuard = false;
    if (hardBlocked) {
      blocked = true;
      start.hidden = true;
      sync();
      return;
    }
    if (panelUnlockPending) {
      // This unlock was requested to open a panel; the pause decision belongs
      // to the panel that is open now, not to this late event.
      panelUnlockPending = false;
      sync();
      return;
    }
    unlockedAt = now();
    cancelRelock();
    cancelUnlockPrompt();
    unlockPrompt = setTimeout(() => {
      unlockPrompt = 0;
      if (started && !panel()) {
        blocked = true;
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
    if (hardBlocked) return;
    const wait = unlockedAt + COOLDOWN_MS - now();
    if (quietLock || wait > 0) {
      quietLock = false;
      // Once only; if it fails too, the next click on the city captures the mouse.
      if (wait > 0 && !relock && started && !blocked && !panel()) {
        relock = setTimeout(() => {
          relock = 0;
          if (!started || blocked || hardBlocked || panel() || visible(start) || controls.isLocked) return;
          quietLock = true;
          controls.lock();
        }, wait);
      }
      sync();
      return;
    }
    if (started && !panel()) {
      blocked = true;
      start.hidden = false;
      keyboardOnly = true;
      const note = start.querySelector('#start-hint');
      if (note) note.textContent = 'Mouse capture was declined. Press Enter to continue with keyboard only: WASD to move, arrow keys to look, H for jobs, F1 for help.';
      startButton().focus({ preventScroll: true });
    }
    sync();
  });

  // In the capture phase: the Say box of a conversation keeps its keys to itself.
  document.addEventListener('keydown', event => { if (event.key === 'Escape') escDown = true; }, true);
  document.addEventListener('keyup', event => {
    if (event.key !== 'Escape') return;
    escDown = false;
    if (!lockAfterEsc) return;
    lockAfterEsc = false;
    if (!started || blocked || hardBlocked || panel() || visible(start) || controls.isLocked) return;
    quietLock = true;
    controls.lock();
  }, true);
  globalThis.addEventListener?.('blur', () => { escDown = false; });

  document.addEventListener('keydown', event => {
    // An input method uses Enter and Esc to finish a word; they are not for the game.
    if (event.isComposing && (event.key === 'Enter' || event.key === 'Escape')) return;
    if (hardBlocked) {
      // An ending screen owns input: Esc leaves it, Tab and Enter keep their native behaviour.
      if (event.key === 'Escape') { event.preventDefault(); if (!event.repeat) onHardEscape(); }
      return;
    }
    const active = panel();
    const activity = active && (active === casino || active === shop || active === phone || active === photo || active === saves);
    if (activity && event.code === 'F1') { event.preventDefault(); return; }
    if (active && event.key === 'Tab') { trapTab(event, active); return; }
    if (isTypingTarget(event.target) && !((activity || visible(start)) && event.key === 'Escape')) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    onKey(event);
    if (event.code === 'F1' || (event.key === '?' && !active)) {
      event.preventDefault();
      if (!event.repeat) openHelp();
      return;
    }
    if (event.code === 'F2' && (!active || active === photo)) {
      event.preventDefault();
      if (!event.repeat) openPhoto();
      return;
    }
    if (active && active === photo && photoKey(event.code, true)) {
      event.preventDefault();
      return;
    }
    if (event.code === 'F3') {           // performance HUD (js/perf-hud.js)
      event.preventDefault();
      if (!event.repeat) stats();
      return;
    }
    if (!active && started && !blocked && arcadeKey(event.code, true, event.repeat)) {
      event.preventDefault();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!event.repeat) back();
      return;
    }
    if (event.code === 'KeyP' && (!active || active === phone)) {
      if (!event.repeat) { event.preventDefault(); openPhone(); }
      return;
    }
    if (event.code === 'KeyL' && (!active || active === phone)) {
      if (!event.repeat) { event.preventDefault(); onMap(); }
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
      if (!event.repeat && event.code === 'KeyT') talk();
      if (!event.repeat && event.code === 'KeyR') service();
      if (!event.repeat && event.code === 'KeyE') interact();
      if (!event.repeat && event.code === 'KeyG') street(); // a hold-up
      const remoteAction = {
        BracketLeft: 'previous', BracketRight: 'next', KeyV: 'face', KeyM: 'mute',
        Minus: 'quieter', Equal: 'louder', NumpadSubtract: 'quieter', NumpadAdd: 'louder',
      }[event.code];
      if (!event.repeat && remoteAction && tvRemote(remoteAction)) event.preventDefault();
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
    else if (event.code === 'KeyG') { event.preventDefault(); street(); }
    else if (event.code === 'KeyJ') { event.preventDefault(); inject(); }
    else if (event.code === 'KeyM') { event.preventDefault(); save(); }
    // core-feel: digits only choose options inside open panels (handled above); the 1-4 money/heal actions are gone.
  }, true);
  document.addEventListener('keyup', event => {
    held.delete(event.code);
    arcadeKey(event.code, false);
    photoKey(event.code, false);
    if (!visible(start) && look.has(event.code)) event.preventDefault();
  }, true);
  window.addEventListener('blur', () => {
    held.clear();
    // Pointer-lock release may blur the window while a modal is opening.
    // Modal panels, not this transient event, own focus and movement.
    if (started && !hardBlocked && !panel()) { blocked = true; start.hidden = false; sync(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    held.clear();
    if (started && !hardBlocked && !panel()) {
      // Leaving the tab can strand a browser lock without a useful unlock event. Clear our
      // state too so returning does not leave a free cursor over a "playing" game.
      if (controls.isLocked) controls.unlock();
      blocked = true; start.hidden = false; sync();
    }
  });
  canvas.addEventListener('mousedown', event => {
    if (event.button !== 0 || !controls.isLocked || blocked || panel() || visible(start)) return;
    if (fireGuard) { fireGuard = false; return; }
    fireWeapon();
  });
  canvas.addEventListener('click', () => {
    // A click that re-captures the mouse is not a shot. fireGuard is set by resume(), so
    // checking it first used to swallow exactly the click that should call lock(): the
    // player saw a free cursor and the first click appeared to do nothing.
    if (started && !blocked && !panel() && !visible(start) && !controls.isLocked && !globalThis.matchMedia?.('(pointer: coarse)').matches) {
      fireGuard = false;
      canvas.focus({ preventScroll: true });
      // A direct canvas click is the explicit opt back into mouse capture.
      keyboardOnly = false;
      quietLock = false;
      controls.lock();
      return;
    }
    fireGuard = false;
  });
  help.querySelector('#help-close').addEventListener('click', close);

  function block() {
    cancelUnlockPrompt();
    cancelRelock();
    hardBlocked = true;
    held.clear();
    blocked = true;
    fireGuard = true;
    start.hidden = true;
    sync();
  }

  return {
    held, axes, clear, close, back, swap, block, pause, openSaves, closeSaves,
    get fireGuard() { return fireGuard; }, openHeists, openHelp, openCasino, openShop, openPhone, openPhoto, beforeDialogue, resume, sync,
    get blocked() { return blocked; },
    get panelElement() { return panel(); },
    get panel() { const value = panel(); return value && value === saves ? 'saves' : value === help ? 'help' : value === story.root ? 'dialogue' : value === heists.root ? 'heists' : value && value === casino ? 'casino' : value && value === shop ? 'shop' : value && value === phone ? 'phone' : value && value === photo ? 'photo' : null; },
    begin() { started = true; held.clear(); blocked = false; sync(); },
  };
}
