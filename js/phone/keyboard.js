// The touch keyboard over a phone field: everything but the page steps aside (phone.css) and the
// field rides above the keys. `after` runs whenever the room changes.
export function followKeyboard(screen, field, after = () => {}) {
  const win = screen.ownerDocument.defaultView, view = win.visualViewport;
  let on = false;
  function measure() {
    const room = view ? Math.max(0, win.innerHeight - view.height - view.offsetTop) : 0;
    screen.style.setProperty('--kb', room + 'px');
    after();
  }
  // Two fields may share a screen, so each remembers its own state.
  function typing(next) {
    if (on === next) return;
    on = next;
    for (const type of ['resize', 'scroll']) view?.[on ? 'addEventListener' : 'removeEventListener'](type, measure);
    if (on) {
      screen.dataset.typing = '';
      measure();
      if (!view) field.scrollIntoView({ block: 'nearest' });
    } else {
      delete screen.dataset.typing;
      screen.style.removeProperty('--kb');
    }
  }
  field.addEventListener('focus', () => typing(true));
  field.addEventListener('blur', () => typing(false));
  return { off: () => typing(false) };
}
