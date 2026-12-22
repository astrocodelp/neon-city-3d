// The DOM half of controller play (js/gamepad.js): which screen is in front, the focus the
// D-pad moves, and what A and B do on it.
import { focusable } from './input.js';
import { activate, adjustControl } from './gamepad.js';

const typing = element => element.tagName === 'TEXTAREA' || (element.tagName === 'INPUT' && /^(text|search|email|password)?$/.test(element.getAttribute('type') || ''));
// A control inside a closed <details> is listed but cannot take focus, which would stall the D-pad.
const rendered = element => (element.checkVisibility ? element.checkVisibility({ visibilityProperty: true }) : element.getClientRects().length > 0);
const controls = root => focusable(root).filter(element => !typing(element) && rendered(element));

export function createPadUI({ session, isStarted, doc = document, leave = () => location.replace(location.pathname) }) {
  const $ = selector => doc.querySelector(selector);
  const shown = selector => { const element = $(selector); return element && !element.hidden ? element : null; };

  // The front-most screen that takes the D-pad, or null while the city is in play.
  function scope() {
    for (const [id, selector] of [['cine', '.ai-cine-full'], ['loading', '#loading'], ['bench', '#bench-result'], ['galaxy', '#galaxy-ending']]) {
      const element = shown(selector);
      if (element) return { id, element };
    }
    const panel = session.panelElement;
    if (panel) return { id: session.panel, element: panel };
    const start = shown('#start');
    return start ? { id: 'start', element: start } : null;
  }

  const venue = () => shown('#venue');
  const focused = items => (items.includes(doc.activeElement) ? doc.activeElement : null);
  function focus(element) {
    element.focus({ preventScroll: true });
    element.scrollIntoView?.({ block: 'nearest' });
  }
  const preferred = where => where.element.querySelector('[data-autofocus]') || (where.id === 'start' ? $('#startBtn') : null);

  // Puts the ring somewhere sensible when the pad takes over a screen.
  function focusDefault() {
    const where = scope();
    if (!where) return;
    const items = controls(where.element);
    if (focused(items)) return;
    const target = preferred(where) || items[0];
    if (target && !target.disabled) focus(target);
  }

  // Up and down among the phone's icons go by rows, and off the edge row out of the icons.
  function row(items, current, direction) {
    const nav = current?.closest('.phone-apps');
    if (!nav || (direction !== 'up' && direction !== 'down')) return null;
    const sign = direction === 'up' ? -1 : 1, from = current.getBoundingClientRect();
    let best = null, least = Infinity;
    for (const item of items) {
      if (item === current || !nav.contains(item)) continue;
      const to = item.getBoundingClientRect(), down = sign * (to.top - from.top);
      const far = down * 10 + Math.abs(to.left - from.left);
      if (down > 4 && far < least) { best = item; least = far; }
    }
    if (best) return best;
    const inside = items.filter(item => nav.contains(item));
    const edge = items.indexOf(sign < 0 ? inside[0] : inside.at(-1));
    return items[(edge + sign + items.length) % items.length];
  }

  function navigate(direction) {
    const where = scope();
    const root = where ? where.element : venue();
    if (!root) return;
    const items = controls(root);
    if (!items.length) return;
    const current = focused(items);
    if (current && adjustControl(current, direction)) return;
    const icon = row(items, current, direction);
    if (icon) { focus(icon); return; }
    const step = direction === 'up' || direction === 'left' ? -1 : 1;
    const at = current ? items.indexOf(current) : (step > 0 ? -1 : 0);
    focus(items[(at + step + items.length) % items.length]);
  }

  function confirm() {
    const where = scope();
    if (!where) return;
    const items = controls(where.element);
    const current = focused(items);
    if (current) { activate(current); return; }
    // Nothing is highlighted: act only on an obvious default, never on whatever comes first.
    const target = preferred(where);
    if (target && !target.disabled) { focus(target); activate(target); }
    else if (items[0]) focus(items[0]);
  }

  function back() {
    const where = scope();
    if (where?.id === 'cine' || where?.id === 'loading') where.element.querySelector('.ai-skip')?.click();
    else if (where?.id === 'bench') leave();
    else if (where?.id === 'galaxy') $('#galaxy-return')?.click();
    else if (where?.id === 'phone' && session.back) session.back(); // one step, as in the phone
    else session.close(); // the same as Escape
  }

  function start() {
    const where = scope();
    if (where?.id !== 'start') { back(); return; }
    if (isStarted()) session.resume(false);
    else { const play = $('#startBtn'); if (!play.disabled) play.click(); }
  }

  return {
    scope, focusDefault, navigate, confirm, back, start,
    // A highlighted venue button takes A; walking away drops the highlight.
    venueChoice() {
      const root = venue();
      return root ? focused(controls(root)) : null;
    },
    dropVenueFocus() {
      const root = venue();
      if (root && root.contains(doc.activeElement)) doc.activeElement.blur();
    },
    scroll(amount) {
      const root = scope()?.element;
      if (!root) return;
      // A screen with a fixed frame marks the part that scrolls.
      const box = root.querySelector('[data-scroll]')
        || (root.scrollHeight > root.clientHeight ? root : root.querySelector('.help-panel, [role="dialog"]') || root);
      box.scrollTop += amount * 700;
    },
  };
}
