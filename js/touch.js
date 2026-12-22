// Touch-only input that sticks and keys do not cover: buttons that answer a second finger,
// drag to look, and keeping the screen awake.

// A browser only makes a click from a lone finger, so with a thumb on a stick every button is
// dead. Click them from the touch events. data-tap="down" (Fire) acts on contact.
const SKIP = '[data-walk],[data-pixel],[data-photo-move]';
const SLOP = 10; // px: a finger that travelled further was scrolling

export function attachTaps(roots) {
  const starts = new Map();
  const start = e => {
    for (const t of e.changedTouches) {
      const button = t.target.closest?.('button,[data-tap]');
      if (!button || button.matches(SKIP)) continue;
      starts.set(t.identifier, { button, x: t.clientX, y: t.clientY });
      if (button.dataset.tap === 'down') { if (e.cancelable) e.preventDefault(); if (!button.disabled) button.click(); }
    }
  };
  const end = e => {
    for (const t of e.changedTouches) {
      const s = starts.get(t.identifier);
      if (!s) continue;
      starts.delete(t.identifier);
      if (s.button.dataset.tap === 'down') { if (e.cancelable) e.preventDefault(); continue; }
      // Not cancelable means the browser already took the finger for a scroll.
      if (!e.cancelable) continue;
      const r = s.button.getBoundingClientRect();
      if (t.clientX < r.left || t.clientX > r.right || t.clientY < r.top || t.clientY > r.bottom) continue;
      if (Math.hypot(t.clientX - s.x, t.clientY - s.y) > SLOP) continue;
      e.preventDefault(); // stops the browser's own click, so a lone tap acts once
      if (!s.button.disabled) s.button.click();
    }
  };
  const cancel = e => { for (const t of e.changedTouches) starts.delete(t.identifier); };
  for (const root of roots) {
    if (!root) continue;
    root.addEventListener('touchstart', start, { passive: false });
    root.addEventListener('touchend', end, { passive: false });
    root.addEventListener('touchcancel', cancel);
  }
}

const DRAG = 0.25 * Math.PI / 180; // radians per pixel
const PITCH = Math.PI / 2 - 0.05;

export function dragLook(euler, dx, dy, gain = 1) {
  euler.y -= dx * DRAG * gain;
  euler.x = Math.min(PITCH, Math.max(-PITCH, euler.x - dy * DRAG * gain));
}

// A finger on the look half of the view turns the camera (the right half, unless mirrored for a
// left hand). allowed() is asked on every move.
export function attachDragLook(canvas, camera, allowed, width = () => innerWidth, { mirrored = () => false, gain = () => 1 } = {}) {
  let finger = null, x = 0, y = 0;
  canvas.addEventListener('pointerdown', e => {
    if (finger !== null || e.pointerType !== 'touch' || (e.clientX > width() / 2) === mirrored() || !allowed()) return;
    finger = e.pointerId; x = e.clientX; y = e.clientY;
    canvas.setPointerCapture?.(finger);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== finger || !allowed()) return;
    dragLook(camera.rotation, e.clientX - x, e.clientY - y, gain());
    x = e.clientX; y = e.clientY;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, e => { if (e.pointerId === finger) finger = null; });
  }
}

// A thumb that lands beside the move stick brings the stick to it: the move half, lower 60%.
// It waits for 6 px or 90 ms, so a tap on the street does not flash the pad.
const FLOAT_SLOP = 6, FLOAT_WAIT = 90;
export function attachFloatStick(canvas, stick, allowed, { width = () => innerWidth, height = () => innerHeight, mirrored = () => false, win = globalThis } = {}) {
  let down = null, at = null, timer = 0, live = null;
  const forget = () => { clearTimeout(timer); down = at = null; };
  const start = () => {
    const event = down, now = at;
    forget();
    if (!event || !allowed()) return;
    live = event.pointerId;
    stick.begin(event, now);
  };
  canvas.addEventListener('pointerdown', e => {
    if (down || e.pointerType !== 'touch' || (e.clientX > width() / 2) !== mirrored()) return;
    if (e.clientY < height() * 0.4 || !allowed()) return;
    // Events are reused by some browsers, so keep a copy.
    down = at = { pointerId: e.pointerId, pointerType: e.pointerType, button: 0, clientX: e.clientX, clientY: e.clientY, preventDefault() {} };
    timer = setTimeout(start, FLOAT_WAIT);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== down?.pointerId) return;
    at = { clientX: e.clientX, clientY: e.clientY };
    if (Math.hypot(at.clientX - down.clientX, at.clientY - down.clientY) > FLOAT_SLOP) start();
  });
  // Also on the window: if the pad could not capture the finger, it never hears the lift.
  for (const type of ['pointerup', 'pointercancel']) {
    win.addEventListener(type, e => {
      if (e.pointerId === down?.pointerId) forget();
      if (e.pointerId === live) { live = null; stick.release(e); }
    });
  }
}

// Screen wake lock while wanted() is true. Returns sync(), to call when the answer may have changed.
export function keepAwake(wanted, { nav = globalThis.navigator, doc = globalThis.document } = {}) {
  let lock = null, asking = false;
  async function sync() {
    const on = wanted() && !doc.hidden;
    if (on && !lock && !asking && nav?.wakeLock) {
      asking = true;
      try {
        lock = await nav.wakeLock.request('screen');
        lock.addEventListener?.('release', () => { lock = null; });
      } catch { /* refused (battery saver): the screen simply sleeps */ }
      asking = false;
    } else if (!on && lock) {
      const held = lock;
      lock = null;
      try { await held.release(); } catch { /* already released */ }
    }
  }
  doc.addEventListener('visibilitychange', sync);
  return sync;
}
