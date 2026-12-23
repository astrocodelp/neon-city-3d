// The DOM half of the map in the phone: the small picture on the Map page, and the full-screen view
// that the same page becomes (class map-full on #phone, so Esc, B and Back already know it).
// game.js says what to draw and what a picked spot means.
import { pick } from './map-view.js';

const TAP_PX = 8, TAP_MS = 300, PAN_PX = 40, ZOOM = 1.4;

export function createMapScreen({ root, view, draw, onPick, status, hasTarget, here, legend, close, changed = () => {},
  wide = () => innerWidth >= 700 }) {
  const $ = id => root.querySelector('#' + id);
  const canvas = $('phone-map'), key = $('map-legend'), rows = $('map-legend-rows');
  let full = false, fromPlay = false, places = [], legendText = '', frame = 0, opened = false;
  const fingers = new Map();
  let press = null;

  function render() {
    // The text is written on a hidden canvas too: tests and screen readers read it.
    $('phone-directions').textContent = status(full);
    $('phone-clear').hidden = !hasTarget();
    changed();
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const sharp = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(width * sharp), h = Math.round(height * sharp);
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    const ctx = canvas.getContext('2d');
    ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
    view.resize(width, height);
    if (!full) view.fit(); // the small map always shows the whole city
    places = draw(ctx, view.transform(), { w: width, h: height, full });
    if (full) paintLegend();
  }
  // At most one redraw a frame, however fast the fingers move.
  const later = () => { frame ||= requestAnimationFrame(() => { frame = 0; render(); }); };

  function paintLegend() {
    const list = legend();
    const text = list.map(row => row.label + row.color).join();
    if (text === legendText) return;
    legendText = text;
    rows.replaceChildren(...list.map(({ label, color }) => {
      const item = root.ownerDocument.createElement('li'), dot = root.ownerDocument.createElement('i');
      dot.style.background = color;
      item.append(dot, label);
      return item;
    }));
  }

  function setFull(on, { play = false } = {}) {
    if (on === full) return;
    full = on;
    fromPlay = on && play;
    root.classList.toggle('map-full', on);
    fingers.clear();
    press = null;
    if (on) {
      canvas.tabIndex = 0;
      if (!opened) { opened = true; key.open = wide(); }
      view.resize(canvas.clientWidth, canvas.clientHeight);
      view.fit();
      render();
      canvas.focus({ preventScroll: true });
    } else {
      canvas.removeAttribute('tabindex');
      render();
    }
  }

  /** Back one step. False when the phone should close too, as the map was opened from play. */
  function leave() {
    const stay = !fromPlay;
    setFull(false);
    if (stay) $('phone-map-full').focus({ preventScroll: true });
    return stay;
  }

  function choose(px = canvas.clientWidth / 2, py = canvas.clientHeight / 2) {
    onPick(pick(places, px, py) ?? view.toWorld(px, py));
    render();
  }
  const zoom = (factor, px, py) => { view.zoomAt(factor, px, py); later(); };
  const move = (dx, dy) => { view.pan(dx, dy); later(); };
  function centreOnYou() {
    const { x, z } = here();
    view.zoomAt(Math.max(1, 2.5 / view.scale));
    view.centre(x, z);
    later();
  }

  const at = event => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const pair = () => {
    const [a, b] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  canvas.addEventListener('pointerdown', event => {
    if (!full || (event.pointerType === 'mouse' && event.button !== 0)) return;
    canvas.setPointerCapture?.(event.pointerId);
    const p = at(event);
    fingers.set(event.pointerId, p);
    press = fingers.size === 1 ? { ...p, time: event.timeStamp, mouse: event.pointerType === 'mouse' } : null;
  });
  canvas.addEventListener('pointermove', event => {
    const old = fingers.get(event.pointerId);
    if (!old) return;
    const p = at(event);
    if (fingers.size === 1) {
      fingers.set(event.pointerId, p);
      if (press && Math.hypot(p.x - press.x, p.y - press.y) < TAP_PX) return;
      press = null;
      move(p.x - old.x, p.y - old.y);
    } else if (fingers.size === 2) {
      const before = pair();
      fingers.set(event.pointerId, p);
      const now = pair();
      view.pan(now.x - before.x, now.y - before.y);
      zoom(before.gap > 0 && now.gap > 0 ? now.gap / before.gap : 1, now.x, now.y);
    } else fingers.set(event.pointerId, p); // a third finger: no jump when it lifts
  });
  const lift = event => {
    if (!fingers.delete(event.pointerId)) return;
    const tap = press;
    press = null;
    if (tap && event.type === 'pointerup' && (tap.mouse || event.timeStamp - tap.time <= TAP_MS)) choose(tap.x, tap.y);
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', event => {
    if (!full) return;
    event.preventDefault();
    const p = at(event);
    zoom(Math.exp(-Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY), 120) / 400), p.x, p.y);
  }, { passive: false });
  // A click or tap on the small map opens the big one. A swipe to scroll sends no click.
  canvas.addEventListener('click', () => { if (!full) setFull(true); });

  root.addEventListener('keydown', event => {
    if (!full || event.ctrlKey || event.metaKey || event.altKey) return;
    const arrows = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (arrows) move(arrows[0] * PAN_PX, arrows[1] * PAN_PX);
    else if (event.key === '+' || event.key === '=') zoom(ZOOM);
    else if (event.key === '-') zoom(1 / ZOOM);
    // The Enter that pressed "Full map" repeats while it is held: one press, one pick.
    else if (event.key === 'Enter' && event.target === canvas) { if (!event.repeat) choose(); }
    else return;
    event.preventDefault();
  });

  // Clear hides itself, and the phone then focuses Go, which the full view does not show.
  $('phone-clear').addEventListener('click', () => { if (full) canvas.focus({ preventScroll: true }); });
  $('phone-map-full').onclick = () => setFull(true);
  $('map-in').onclick = () => zoom(ZOOM);
  $('map-out').onclick = () => zoom(1 / ZOOM);
  $('map-you').onclick = centreOnYou;
  $('map-close').onclick = () => { if (!leave()) close(); };
  // The phone can close or change app under us (P, a banner): the full view goes with it.
  new root.ownerDocument.defaultView.MutationObserver(() => {
    if (full && (root.hidden || root.dataset.page !== 'gps')) setFull(false);
  }).observe(root, { attributes: true, attributeFilter: ['hidden', 'data-page'] });
  // Turning the phone over or resizing the window.
  new root.ownerDocument.defaultView.ResizeObserver(() => { if (!root.hidden) later(); }).observe(canvas);

  return {
    full: setFull, leave, render, choose, move, zoom, centreOnYou,
    get isFull() { return full; },
    get places() { return places; },
    get view() { return view; },
  };
}
