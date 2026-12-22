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
      const button = t.target.closest?.('button');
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

export function dragLook(euler, dx, dy) {
  euler.y -= dx * DRAG;
  euler.x = Math.min(PITCH, Math.max(-PITCH, euler.x - dy * DRAG));
}

// A finger on the right half of the view turns the camera. allowed() is asked on every move.
export function attachDragLook(canvas, camera, allowed, width = () => innerWidth) {
  let finger = null, x = 0, y = 0;
  canvas.addEventListener('pointerdown', e => {
    if (finger !== null || e.pointerType !== 'touch' || e.clientX <= width() / 2 || !allowed()) return;
    finger = e.pointerId; x = e.clientX; y = e.clientY;
    canvas.setPointerCapture?.(finger);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== finger || !allowed()) return;
    dragLook(camera.rotation, e.clientX - x, e.clientY - y);
    x = e.clientX; y = e.clientY;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, e => { if (e.pointerId === finger) finger = null; });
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
