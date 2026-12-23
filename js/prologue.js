// The half minute before a new game: who you are, what you owe and where to go, in the city
// itself. Every voice in it is recorded already; the captions are those lines.
import { INTRO, RADIO } from './ai-content.js';
import { LEADS } from './case-file.js';

const lineOf = (list, id) => list.find(l => l.id === id).text;
export const CALL_LINE = 'Mara: “I am outside the club. Come and talk.”';

// cam: [from, to] positions; look: what they point at, or 'mara' for the turn at the spawn.
export const BEATS = [
  { id: 'radio', clip: 'radio.dj-10', caption: lineOf(RADIO, 'dj-10'), min: 8.6, max: 11, cam: [[0, 26, 58], [0, 14, 42]], look: [0, 8, 0] },
  { id: 'city', clip: 'intro.1', caption: lineOf(INTRO, 'intro-1'), min: 4.7, max: 7, cam: [[26, 20, 30], [10, 9, 28]], look: [-10, 6, 10] },
  { id: 'debt', clip: 'intro.2', caption: lineOf(INTRO, 'intro-2'), card: 'Debt: $25,000 · Owner: unknown · Signed: you',
    min: 6.2, max: 8.5, cam: [[0, 14, 42], [0, 2.1, 26]], look: [-10, 1.6, 35] },
  { id: 'call', clip: 'lead.0', caption: LEADS[0], then: CALL_LINE, art: 'assets/ai/art/card-after-hours-ledger.webp',
    ring: true, min: 9.5, max: 20, cam: null, look: 'mara' },
];

// Who sees it: a new game, once. Test and bench pages never, unless ?prologue=1 asks for it.
export function wantsPrologue({ fresh, seen, force, debug, nogl, bench, skip }) {
  if (force) return fresh;
  return !!fresh && !seen && !debug && !nogl && !bench && !skip;
}

export function createTimeline(beats) {
  let index = 0, t = 0, done = false;
  const next = () => {
    if (done) return;
    if (index === beats.length - 1) done = true;
    else { index++; t = 0; }
  };
  return {
    get index() { return index; }, get beat() { return beats[index]; }, get t() { return t; }, get done() { return done; },
    next,
    end() { done = true; },
    // A beat lasts as long as its voice, between min and max. The last one waits for Start.
    tick(dt, { speaking = false } = {}) {
      if (done) return;
      t += dt;
      const { min, max } = beats[index], last = index === beats.length - 1;
      if (t >= max || (!last && !speaking && t >= min)) next();
    },
  };
}

export function shotAt(cam, k, out) {
  const e = Math.min(1, Math.max(0, k)), s = e * e * (3 - 2 * e);
  const [a, b] = cam;
  return out.set(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s);
}
// Camera yaw (order YXZ) that looks from one point to another.
export const yawTo = (from, to) => Math.atan2(from.x - to.x, from.z - to.z);

// `spawn` is where the player will stand (x, y, z), `mara` where she waits.
export function playPrologue({ doc, win, audio, camera, spawn, mara, reducedMotion = false, onEnd }) {
  const make = (tag, className, text) => {
    const el = doc.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  };
  const root = make('div', 'ai-cine-full prologue-play');
  root.id = 'prologue-play';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Prologue');
  const art = make('img', 'prologue-art'), card = make('p', 'prologue-card'), caption = make('p', 'prologue-caption');
  art.alt = '';
  caption.setAttribute('aria-live', 'polite');
  const next = make('button', 'prologue-next', 'Next'), skip = make('button', 'ai-skip', 'Skip');
  next.type = skip.type = 'button';
  const bar = make('div', 'prologue-bar');
  bar.append(skip, next);
  const box = make('div', 'prologue-text');
  box.append(art, card, caption, bar);
  root.append(box);
  doc.body.append(root);

  const line = createTimeline(BEATS);
  let shown = -1, speaking = false, turn = 0, over = false, spoke = false;

  function show() {
    const beat = line.beat, at = shown = line.index;
    art.hidden = !beat.art;
    if (beat.art) art.src = beat.art;
    card.hidden = !beat.card;
    card.textContent = beat.card || '';
    caption.textContent = beat.caption;
    next.textContent = at === BEATS.length - 1 ? 'Start' : 'Next';
    audio?.stopVoice('brief');
    speaking = false; spoke = false; turn = 0;
    if (beat.ring) audio?.play('sfx.phone', { gain: 0.6 });
  }
  // The voice starts a moment in, and after the ring where the phone rings.
  function speak(beat) {
    spoke = true;
    if (!audio?.unlocked) return;
    speaking = true;
    const at = shown;
    audio.say([beat.clip], { priority: 'brief', onEnd: () => { if (at === shown) speaking = false; } });
  }
  function frame(beat, t) {
    const still = reducedMotion;
    if (beat.look === 'mara') {
      camera.position.set(spawn.x, spawn.y, spawn.z);
      turn = still ? 1 : Math.min(1, t / 1.6);
      const to = yawTo(spawn, mara), from = to - 0.8;
      camera.rotation.set(0, from + (to - from) * turn * turn * (3 - 2 * turn), 0, 'YXZ');
      return;
    }
    shotAt(beat.cam, still ? 0.6 : t / beat.max, camera.position);
    camera.lookAt(...beat.look);
  }
  function tick(dt) {
    if (over || doc.hidden) return;
    if (line.index !== shown) show();
    const beat = line.beat;
    if (!spoke && line.t >= (beat.ring ? 1.4 : 0.25)) speak(beat);
    line.tick(dt, { speaking: speaking || !spoke });
    if (line.done) return end('done', true);
    if (line.index !== shown) return;
    if (beat.then && line.t > 7.2) caption.textContent = beat.then;
    frame(beat, line.t);
  }
  function end(reason, alone = false) {
    if (over) return;
    over = true;
    audio?.stopVoice('brief');
    win.removeEventListener('keydown', onKey, true);
    root.remove();
    onEnd(reason, { alone });
  }
  function press() {
    line.next();
    if (line.done) end('done');
    else show();
  }
  // Nothing behind the film hears the keyboard. Tab moves between its two buttons.
  function onKey(e) {
    e.stopImmediatePropagation();
    if (e.key === 'Escape' || e.code === 'KeyX') { e.preventDefault(); end('skipped'); }
    else if (e.key === 'Tab') { e.preventDefault(); (doc.activeElement === next ? skip : next).focus(); }
    else if (e.key !== 'Enter' && e.key !== ' ') e.preventDefault();
  }
  win.addEventListener('keydown', onKey, true);
  next.onclick = press;
  skip.onclick = () => end('skipped');
  root.addEventListener('click', e => { if (!e.target.closest('button')) press(); });
  show();
  frame(line.beat, 0);
  next.focus({ preventScroll: true });
  return { tick, end, get active() { return !over; }, get beat() { return line.beat.id; } };
}
