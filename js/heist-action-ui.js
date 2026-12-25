// The card a contract action is played on, and the Heights clock. It only reads the action
// (js/heist-actions.js) and hands the player's input to the contract system: the rules decide.
// The card shows only while the contract system is ticking, so pause, the phone and every
// panel put it away by themselves.
import { isEasy, inFrame, isSharp, watched, sweepAt, sweepOf, tuneOf, signal, tuned, goodInput, CLOCK } from './heist-actions.js';

const LEFT = new Set(['ArrowLeft', 'KeyA']), RIGHT = new Set(['ArrowRight', 'KeyD']);
const USE = new Set(['KeyE', 'Space', 'Enter', 'NumpadEnter', 'KeyR']);
const INPUTS = { pad: 'pad', touch: 'touch', keys: 'keys' };

// One line that says what to do, in the words of the input in hand.
export const HOW = {
  photo: {
    touch: 'Drag the list into the brackets. Tap Shutter when it reads sharp.',
    keys: 'Move the list into the brackets with ← → or the mouse. E takes the photo when sharp.',
    pad: 'Move the list into the brackets with the D-pad or right stick. A takes it when sharp.',
  },
  gap: {
    touch: 'Wait for the camera to look away, then tap Go.',
    keys: 'Wait for the camera to look away, then press E or click.',
    pad: 'Wait for the camera to look away, then press A.',
  },
  lock: {
    touch: 'Drag the dial until the lock lines up, then hold it there.',
    keys: 'Turn the dial with ← → or the mouse until the lock lines up, then hold it there.',
    pad: 'Turn the dial with the D-pad or right stick until the lock lines up, then hold it there.',
  },
  tune: {
    touch: 'Drag the dial until the static clears, then hold it there.',
    keys: 'Turn the dial with ← → or the mouse until it clears, then hold it there.',
    pad: 'Turn the dial with the D-pad or right stick until it clears, then hold it there.',
  },
  pick: {
    touch: 'Tap the box whose number matches the manifest.',
    keys: 'Press 1, 2 or 3 for the box that matches the manifest.',
    pad: 'D-pad picks the box that matches the manifest. A opens it.',
  },
};
const BUTTON = { photo: 'Shutter', gap: 'Go', pick: 'Open' };
const KEYNAME = { touch: '', keys: 'E', pad: 'A' };

/** The line under the picture. Words and marks, so colour is never the only sign. */
export function statusOf(a) {
  if (a.type === 'photo') {
    const page = `Page ${a.shots + 1} of ${a.total}`;
    if (a.lock > 0) return a.shots ? 'Got it. Now the next page.' : 'Blurry. Let it focus first.';
    if (!inFrame(a)) return `${page} · Out of frame`;
    return isSharp(a) ? `${page} · ✓ Sharp. Take it.` : `${page} · Focusing…`;
  }
  if (a.type === 'gap') {
    const pass = a.passes > 1 ? `Camera ${a.pass + 1} of ${a.passes} · ` : '';
    if (a.work !== null) return pass + 'Working… stay put';
    if (a.lock > 0) return a.pass ? '✓ Done. One more.' : 'Spotted. Wait for the gap.';
    if (watched(a)) return pass + '✕ On you. Wait.';
    return pass + (goodInput(a).press ? '✓ Clear. Go now.' : '✕ Coming back. Wait.');
  }
  if (a.type === 'tune') {
    if (tuned(a)) return a.case ? '✓ Lined up. Hold it.' : '✓ Clear. Hold it.'; // the bar shows how far
    if (a.hold > 0) return 'It drifted. Follow it.';
    if (a.case) return signal(a) > .45 ? 'It clicks. Close.' : 'Nothing yet. Keep turning.';
    return signal(a) > .45 ? 'Voices. Close.' : 'Static. Keep turning.';
  }
  if (a.opening !== null) return '✓ That is the one. Cutting the seal…';
  if (a.lock > 0) return '✕ Wrong box. The yard heard that.';
  return isEasy(a) ? 'The matching box is marked.' : 'Check every digit.';
}

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

export function createActionPanel({ system, getTouch = () => false }) {
  if (!document.querySelector('link[href="heist.css"]')) document.head.append(el('link', { rel: 'stylesheet', href: 'heist.css' }));
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const card = el('section', { id: 'task', 'aria-labelledby': 'task-title' });
  const head = el('header'), title = el('h2', { id: 'task-title' });
  const stop = el('button', { type: 'button', id: 'task-stop' }, 'Stop');
  const how = el('p', { id: 'task-how' });
  const view = el('canvas', { id: 'task-view', 'aria-hidden': 'true' });
  const boxes = el('div', { id: 'task-boxes' });
  const status = el('p', { id: 'task-status', 'aria-live': 'polite' });
  const row = el('div', { id: 'task-controls' });
  const less = el('button', { type: 'button', id: 'task-left', 'aria-label': 'Move left' }, '◀');
  const act = el('button', { type: 'button', id: 'task-act' });
  const more = el('button', { type: 'button', id: 'task-right', 'aria-label': 'Move right' }, '▶');
  head.append(title, stop);
  row.append(less, act, more);
  card.append(head, how, view, boxes, status, row);
  card.hidden = true;
  const clock = el('p', { id: 'task-clock', role: 'timer' });
  clock.hidden = true;
  document.body.append(card, clock);

  const keys = new Set();          // direction keys held
  let touch = 0;                   // direction button held: -1, 0 or 1
  let shown = null;                // the action on the card
  let nudge = 0;                   // locked-mouse travel towards the next box
  let padHeld = null;              // buttons down last frame; null: not read yet
  let padX = 0, sentX = 0;
  const action = () => (card.hidden ? null : system.busy?.action ?? null);
  const press = value => system.input({ press: value });
  const slide = dx => { if (dx) system.input({ dx }); };

  stop.addEventListener('click', () => system.cancel());
  // Acts on the way down: a shutter that waits for the finger to lift is always late.
  act.addEventListener('pointerdown', e => { e.preventDefault(); press(true); });
  act.addEventListener('click', e => { if (!e.detail) press(true); });
  for (const [button, side] of [[less, -1], [more, 1]]) {
    button.addEventListener('pointerdown', e => { e.preventDefault(); button.setPointerCapture?.(e.pointerId); touch = side; });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, () => { touch = 0; });
  }
  // The card closes under the finger when the task is done, and the browser then gives the click to what
  // was behind it (Photo, a shop button). A press that began on the card is only ever for the card, and so
  // is one that comes down where the card was a moment ago: the finger was already on its way. Not on the
  // Use buttons: they start the next step, and a quick player is right to press them.
  let began = false, place = null, closedAt = -Infinity;
  const late = e => !!place && performance.now() - closedAt < 450
    && e.clientX >= place.left && e.clientX <= place.right && e.clientY >= place.top && e.clientY <= place.bottom
    && !e.target.closest?.('#interact, #service, #door');
  addEventListener('pointerdown', e => { began = card.contains(e.target) || late(e); }, true);
  // js/touch.js presses buttons itself, from the touch events: it must not hear of a late finger.
  addEventListener('touchstart', e => { if ([...e.changedTouches].some(late)) e.stopPropagation(); }, { capture: true, passive: true });
  addEventListener('click', e => {
    if (!began || !e.detail || card.contains(e.target)) return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  let drag = null;
  view.addEventListener('pointerdown', e => { drag = { id: e.pointerId, x: e.clientX }; view.setPointerCapture?.(e.pointerId); });
  view.addEventListener('pointermove', e => {
    const a = action();
    if (!a || drag?.id !== e.pointerId) return;
    // The photo follows the finger one for one; the dial has its whole range under it.
    slide((e.clientX - drag.x) / view.clientWidth * (a.type === 'photo' ? 2.2 : 1));
    drag.x = e.clientX;
  });
  for (const type of ['pointerup', 'pointercancel']) view.addEventListener(type, () => { drag = null; });

  // Capture on the window: these keys must not also walk, jump or interact in the city.
  const eat = e => { e.preventDefault(); e.stopPropagation(); };
  addEventListener('keydown', e => {
    const a = action();
    if (!a || e.ctrlKey || e.metaKey || e.altKey) return;
    // A captured mouse cannot reach the Stop button.
    if (e.code === 'KeyQ') { eat(e); system.cancel(); return; }
    const side = LEFT.has(e.code) ? -1 : RIGHT.has(e.code) ? 1 : 0;
    if (side && a.type !== 'gap') {
      eat(e);
      if (a.type !== 'pick') keys.add(e.code);
      else if (!e.repeat) system.input({ dx: side });
    } else if (USE.has(e.code)) {
      // Enter or Space on a focused button is that button's own press.
      if (card.contains(e.target) && (e.code === 'Enter' || e.code === 'Space')) { e.stopPropagation(); return; }
      eat(e);
      if (!e.repeat) press(true);
    } else if (a.type === 'pick') {
      const digit = /^(?:Digit|Numpad)([1-3])$/.exec(e.code);
      if (digit) { eat(e); press(Number(digit[1]) - 1); }
    }
  }, true);
  addEventListener('keyup', e => keys.delete(e.code), true);
  addEventListener('blur', () => { keys.clear(); touch = 0; });
  // A captured mouse cannot reach the card, so moving it slides and clicking it presses.
  const locked = () => document.pointerLockElement && action();
  addEventListener('mousemove', e => {
    const a = locked();
    if (!a) return;
    e.stopPropagation();
    if (a.type !== 'pick') { slide(e.movementX * (a.type === 'photo' ? .004 : .0022)); return; }
    nudge += e.movementX;
    if (Math.abs(nudge) > 80) { system.input({ dx: Math.sign(nudge) }); nudge = 0; }
  }, true);
  addEventListener('mousedown', e => {
    if (!locked() || e.button !== 0) return;
    eat(e);
    press(true);
  }, true);

  // The D-pad and the right stick. The left stick still walks: walking away puts the task down.
  function pad(a) {
    const gamepad = [...(navigator.getGamepads?.() || [])].find(p => p && p.mapping === 'standard');
    if (!gamepad || !a) { padHeld = null; padX = 0; return; }
    const down = new Set([0, 1, 14, 15].filter(i => gamepad.buttons[i]?.pressed));
    const fresh = i => down.has(i) && padHeld && !padHeld.has(i); // the A that began the task does not count
    const stick = Math.abs(gamepad.axes[2] || 0) > .3 ? gamepad.axes[2] : 0;
    if (a.type === 'pick') {
      padX = 0;
      if (fresh(14)) system.input({ dx: -1 });
      if (fresh(15)) system.input({ dx: 1 });
    } else padX = (down.has(15) ? 1 : 0) - (down.has(14) ? 1 : 0) || stick;
    if (fresh(1)) system.cancel();
    else if (fresh(0)) press(true);
    padHeld = down;
    // A highlighted room button would take the same A press.
    if (document.activeElement?.closest?.('#venue')) document.activeElement.blur();
  }

  function open(a) {
    shown = a;
    keys.clear(); touch = 0; nudge = 0; padHeld = null;
    // Put away with a direction held: the rules must not go on turning when it comes back.
    sentX = 0; system.input({ x: 0 });
    card.dataset.type = a.type;
    title.textContent = system.stage()?.title ?? '';
    view.hidden = false;
    boxes.hidden = a.type !== 'pick';
    less.hidden = more.hidden = a.type === 'gap' || a.type === 'pick';
    act.hidden = a.type === 'tune' || a.type === 'pick';
    boxes.replaceChildren(...(a.boxes || []).map((code, i) => {
      const b = el('button', { type: 'button', 'data-box': i });
      b.append(el('kbd', {}, String(i + 1)), el('strong', {}, code), el('span'));
      b.addEventListener('click', () => press(i));
      return b;
    }));
  }

  function draw(a, mode) {
    setText(how, HOW[a.case ? 'lock' : a.type][mode]);
    setText(stop, 'Stop' + ({ keys: ' [Q]', pad: ' [B]' }[mode] || ''));
    setText(status, statusOf(a));
    if (!act.hidden) {
      setText(act, BUTTON[a.type] + (KEYNAME[mode] ? ` [${KEYNAME[mode]}]` : ''));
      act.classList.toggle('ready', a.type === 'photo' ? isSharp(a) && inFrame(a) : a.work === null && !!goodInput(a).press);
    }
    for (const [i, b] of [...boxes.children].entries()) {
      b.disabled = a.ruled[i] || a.opening !== null;
      b.classList.toggle('selected', i === a.selected && mode !== 'touch');
      const right = a.boxes[i] === a.code;
      setText(b.lastChild, a.ruled[i] ? '✕ wrong' : right && (a.opening !== null || isEasy(a)) ? '✓ match' : '');
    }
    const ratio = Math.min(2, devicePixelRatio || 1), w = view.clientWidth, h = view.clientHeight;
    if (view.width !== Math.round(w * ratio) || view.height !== Math.round(h * ratio)) { view.width = Math.round(w * ratio); view.height = Math.round(h * ratio); }
    const g = view.getContext('2d');
    if (!g || !w) return;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    PICTURE[a.type](g, w, h, a, still.matches);
  }

  let beat = -1, beatAt = 0, idle = 9;
  let clockWas = 0, lateUntil = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (system.beats !== beat) { beat = system.beats; beatAt = now; idle = 0; } else idle++;
    // A slow frame is not a pause: hidden only after several frames and a moment without a tick.
    const live = (idle < 4 || now - beatAt < 300) && document.getElementById('start')?.hidden !== false;
    const a = live ? system.busy?.action ?? null : null;
    if (card.hidden === !!a) {
      if (!a) { place = card.getBoundingClientRect(); closedAt = performance.now(); }
      card.hidden = !a; document.body.classList.toggle('tasking', !!a);
    }
    if (!a) { shown = null; keys.clear(); touch = 0; padHeld = null; }
    else {
      if (shown !== a) open(a);
      const t = getTouch(), mode = t === 'pad' ? INPUTS.pad : t ? INPUTS.touch : INPUTS.keys;
      pad(a);
      const x = (([...keys].some(k => RIGHT.has(k)) ? 1 : 0) - ([...keys].some(k => LEFT.has(k)) ? 1 : 0)) || touch || padX;
      if (x !== sentX) { system.input({ x }); sentX = x; }
      draw(a, mode);
    }
    const id = system.activeId, p = id === CLOCK.id ? system.get(id) : null;
    const left = p?.clock ?? 0;
    if (clockWas > 0 && !left && p?.stage === CLOCK.stage - 1) lateUntil = now + 6000;
    clockWas = left;
    const late = p && now < lateUntil && !left && p.stage === CLOCK.stage - 1;
    const text = left > 0 ? `⏱ Copy the archive · power back in ${Math.ceil(left)} s` : late ? 'Power is back. Cut the grid again.' : '';
    if (clock.hidden === !!(text && live)) clock.hidden = !(text && live);
    if (text) setText(clock, text);
    clock.classList.toggle('short', left > 0 && left < 8);
  }
  requestAnimationFrame(frame);
  return { card, clock };
}

// ---- the pictures ----
const INK = '#eef6ff', CYAN = '#57e4ff', GOLD = '#ffe156', RED = '#ff6a7a', GREEN = '#4dff9a';
const label = (g, text, x, y, color = INK, size = 12, align = 'center') => {
  g.fillStyle = color; g.font = `700 ${size}px system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
  g.fillText(text, x, y);
};
const bar = (g, x, y, w, share, color) => {
  g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, y, w, 6);
  g.fillStyle = color; g.fillRect(x, y, w * Math.max(0, Math.min(1, share)), 6);
};

const PICTURE = {
  photo(g, w, h, a) {
    const sheet = Math.min(150, w * .46), tall = h - 30;
    const x = w / 2 + a.at * (w - sheet) * .55, blur = (1 - a.sharp) * 7;
    g.fillStyle = '#24131f'; g.fillRect(0, 0, w, h);
    // Out of focus is drawn as ghosts side by side: canvas blur is not everywhere.
    const copies = a.sharp >= .8 ? [0] : [-blur, 0, blur];
    for (const off of copies) {
      g.globalAlpha = copies.length > 1 ? .42 : 1;
      g.fillStyle = '#f6efdc'; g.fillRect(x - sheet / 2 + off, 8, sheet, tall);
      label(g, 'GUEST LIST', x + off, 20, '#3a2233', 12);
      for (let i = 0; i < 4; i++) {
        const y = 36 + i * (tall - 40) / 4;
        g.fillStyle = i === (a.shots ? 3 : 1) ? '#c2334a' : '#50485a';
        g.fillRect(x - sheet * .36 + off, y, sheet * (.5 + (i % 3) * .1), 5);
      }
    }
    g.globalAlpha = 1;
    const ok = inFrame(a), half = sheet / 2 + 9;
    g.strokeStyle = !ok ? GOLD : isSharp(a) ? GREEN : INK; g.lineWidth = isSharp(a) && ok ? 4 : 2;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const cx = w / 2 + sx * half, cy = sy < 0 ? 4 : h - 18;
      g.beginPath(); g.moveTo(cx - sx * 18, cy); g.lineTo(cx, cy); g.lineTo(cx, cy - sy * 18); g.stroke();
    }
    label(g, 'FOCUS', 8, h - 8, INK, 11, 'left');
    bar(g, 58, h - 11, w - 66, a.sharp, isSharp(a) ? GREEN : CYAN);
    if (a.lock > .45 && a.shots) { g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, 0, w, h); } // the flash
  },
  gap(g, w, h, a) {
    g.fillStyle = '#0d1a2b'; g.fillRect(0, 0, w, h);
    const cam = { x: w * .4, y: 16 }, you = { x: w * .72, y: h - 34 };
    const at = Math.atan2(you.x - cam.x, you.y - cam.y), half = .3;
    // The cone's edge reaches the figure exactly when the rules say the camera sees you.
    const mid = at - half + (sweepAt(a) - sweepOf(a).from) * .62;
    const on = watched(a), far = Math.hypot(w, h);
    g.beginPath(); g.moveTo(cam.x, cam.y);
    for (let i = 0; i <= 8; i++) { const r = mid - half + half * i / 4; g.lineTo(cam.x + Math.sin(r) * far, cam.y + Math.cos(r) * far); }
    g.closePath();
    g.fillStyle = on ? 'rgba(255,90,110,.34)' : 'rgba(87,228,255,.2)'; g.fill();
    g.strokeStyle = on ? RED : CYAN; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#b9c2c8'; g.fillRect(cam.x - 14, 6, 28, 16); g.fillStyle = on ? RED : GREEN; g.fillRect(cam.x - 3, 20, 6, 6);
    g.fillStyle = GOLD; g.beginPath(); g.arc(you.x, you.y - 9, 7, 0, 7); g.fill(); g.fillRect(you.x - 8, you.y, 16, 14);
    label(g, on ? '✕ SEEN' : 'YOU', you.x + 36, you.y, on ? RED : GOLD);
    bar(g, 8, h - 11, w - 16, a.progress, GREEN);
    if (a.passes > 1) { g.fillStyle = '#0d1a2b'; g.fillRect(w / 2 - 1, h - 11, 2, 6); }
  },
  tune(g, w, h, a, calm) {
    const s = signal(a), noise = 1 - s;
    g.fillStyle = '#06131c'; g.fillRect(0, 0, w, h);
    const wave = h * .3, t = calm ? 0 : a.t;
    // Static: speckle and a ragged line that settle into one clean wave.
    const jitter = i => Math.sin(i * 12.9898 + Math.floor(t * 14) * 78.233) * 43758.5453 % 1;
    g.fillStyle = 'rgba(238,246,255,.45)';
    for (let i = 0; i < 220 * noise; i++) g.fillRect(Math.abs(jitter(i)) * w, Math.abs(jitter(i + 500)) * h * .62, 2, 2);
    g.strokeStyle = tuned(a) ? GREEN : CYAN; g.lineWidth = 2; g.beginPath();
    for (let x = 0; x <= w; x += 4) g.lineTo(x, wave + Math.sin(x * .07 + t * 4) * h * .18 * (.25 + .75 * s) + jitter(x) * h * .22 * noise);
    g.stroke();
    label(g, a.case ? `LOCK ${String(Math.round(a.value * 99)).padStart(2, '0')}` : `${(88 + a.value * 20).toFixed(1)} MHz`, 8, 12, INK, 12, 'left');
    label(g, `${a.case ? 'CLOSE' : 'SIGNAL'} ${'▮'.repeat(Math.round(s * 5)).padEnd(5, '▯')}`, w - 8, 12, INK, 12, 'right');
    // The dial.
    const left = 18, span = w - 36, y = h * .72, knob = left + span * a.value;
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2;
    for (let i = 0; i <= 20; i++) { g.beginPath(); g.moveTo(left + span * i / 20, y - (i % 5 ? 5 : 9)); g.lineTo(left + span * i / 20, y + (i % 5 ? 5 : 9)); g.stroke(); }
    g.fillStyle = GOLD; g.beginPath(); g.arc(knob, y, 14, 0, 7); g.fill();
    g.fillStyle = '#06131c'; g.fillRect(knob - 1.5, y - 14, 3, 14);
    bar(g, 8, h - 11, w - 16, a.hold / tuneOf(a).need, GREEN);
  },
  pick(g, w, h, a) {
    g.fillStyle = '#f1ead6'; g.fillRect(0, 0, w, h);
    label(g, 'HARBOR MANIFEST · GHOST BOX', w / 2, h * .2, '#46525c', 11);
    label(g, a.code.split('').join(' '), w / 2, h * .57, '#0b1a24', Math.min(30, w / 11));
    if (a.opening !== null) bar(g, 8, h - 11, w - 16, a.opening, '#1f6d74');
  },
};
