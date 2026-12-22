// Keyboard policy and camera look. Gameplay owns focus and pointer-lock transitions.
export const LOOK_SPEED = 1.8;
export const MIN_PITCH = -1.45;
export const MAX_PITCH = 1.45;

export function isTypingTarget(target) {
  return Boolean(target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
}

export function shortcut(event, { started = false, panel = null } = {}) {
  if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return null;
  const code = event.code || (event.key?.length === 1 ? `Key${event.key.toUpperCase()}` : event.key);
  if (code === 'Escape' || event.key === 'Escape') return 'escape';
  if (!started) return null;
  if (code === 'F1' || (event.key === '?' && !panel) || (code === 'Slash' && event.shiftKey && !panel)) {
    return panel === 'help' ? 'escape' : panel ? null : 'help';
  }
  if (code === 'KeyH' && (!panel || panel === 'heists')) return 'heists';
  if (code === 'Escape') return 'escape';
  if (panel) {
    const match = /^(?:Digit|Numpad)([1-9])$/.exec(code) || (/^[1-9]$/.test(event.key) ? [null, event.key] : null);
    return match ? `choice:${Number(match[1]) - 1}` : null;
  }
  if (code === 'KeyE') return 'interact';
  if (code === 'Space') return 'jump';
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(code)) return 'look';
  return null;
}

export function focusable(panel) {
  if (!panel) return [];
  return [...panel.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], summary, [tabindex]:not([tabindex="-1"])')]
    .filter(element => !element.hidden && !element.closest('[hidden]') && (!element.getClientRects || element.getClientRects().length));
}

export function focusFirst(panel) {
  const target = focusable(panel)[0] || panel;
  target?.focus?.({ preventScroll: true });
  return target;
}

export function cycleFocus(panel, direction) {
  const items = focusable(panel);
  if (!items.length) return focusFirst(panel);
  const current = items.indexOf(document.activeElement);
  const step = direction === 'previous' ? -1 : 1;
  const index = current < 0 ? (step > 0 ? 0 : items.length - 1) : (current + step + items.length) % items.length;
  items[index].focus({ preventScroll: true });
  return items[index];
}

export function trapTab(event, panel) {
  if (event.key !== 'Tab') return false;
  const items = focusable(panel);
  if (!items.length) { event.preventDefault(); panel?.focus?.(); return true; }
  const first = items[0];
  const last = items[items.length - 1];
  if (!panel.contains(document.activeElement)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus({ preventScroll: true });
  } else if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus({ preventScroll: true });
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus({ preventScroll: true });
  }
  return true;
}

// Analogue look from a stick: squared response, so a nudge aims finely and a full push turns fast.
export function applyAxisLook(euler, axis, delta) {
  if (!euler || !axis || (!axis.x && !axis.y)) return false;
  euler.y -= LOOK_SPEED * axis.x * Math.abs(axis.x) * delta;
  euler.x = Math.max(MIN_PITCH, Math.min(MAX_PITCH, euler.x - LOOK_SPEED * axis.y * Math.abs(axis.y) * delta));
  return true;
}

export function applyKeyboardLook(euler, held, delta) {
  if (!euler || !held) return false;
  const yaw = Number(held.has('ArrowLeft')) - Number(held.has('ArrowRight'));
  const pitch = Number(held.has('ArrowUp')) - Number(held.has('ArrowDown'));
  if (!yaw && !pitch) return false;
  euler.y += yaw * LOOK_SPEED * delta;
  euler.x = Math.max(MIN_PITCH, Math.min(MAX_PITCH, euler.x + pitch * LOOK_SPEED * delta));
  return true;
}
