// The signature action of a contract task: small rules, no DOM and no three.js.
// An action is plain data; stepAction(a, dt, input) moves it on and says 'miss', 'done' or nothing.
// input: x (-1..1, a key or button held), dx (a drag, in the units of the value moved), press
// (true for the one button, or the number of the choice). goodInput(a) is what a good player does.
import { rng } from './traffic-sim.js';

export const EASY_AFTER = 2;       // misses
// Which action each step plays, by stage index. Steps left out stay timed: hold your ground.
export const ACTIONS = {
  'after-hours-ledger': { 1: { type: 'photo' }, 2: { type: 'gap', passes: 2 } },
  'harbor-ghost': { 2: { type: 'pick' } },
  'dead-drop-frequency': { 1: { type: 'tune' } },
  // The finale: two that came before, a little faster, once each. `lock`: the dial is on a case, not a radio.
  'eastside-dawn': { 2: { type: 'tune', fast: true, lock: true }, 3: { type: 'gap', passes: 2, fast: true } },
};
export const actionFor = (id, stage) => ACTIONS[id]?.[stage] ?? null;
/** Heat a miss costs; a blurred photo and a lost signal cost only the seconds. */
export const MISS_HEAT = { photo: 0, gap: 5, tune: 0, pick: 8 };

// The Heights: cutting the grid starts this clock for the archive. Longer after two late runs.
export const CLOCK = { id: 'heights-ransom', stage: 3, seconds: 22, easy: 34 };

export function seedOf(...parts) {
  let h = 2166136261;
  for (const c of parts.join(':')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** The number on the manifest: the same for one attempt, so the earlier step can name it. */
export function manifestCode(seed) {
  const r = rng(seed);
  let digits = '';
  while (digits.length < 4) { const d = String(1 + Math.floor(r() * 9)); if (!digits.includes(d)) digits += d; }
  return 'HG-' + digits;
}
// Look-alikes: two digits swapped, or one changed.
function lookAlikes(code, r) {
  const d = code.slice(3).split(''), i = Math.floor(r() * 3);
  const swapped = [...d]; [swapped[i], swapped[i + 1]] = [swapped[i + 1], swapped[i]];
  const changed = [...d], at = (i + 2) % 4;
  let n = 1;
  while (d.includes(String(n))) n++;
  changed[at] = String(n);
  return ['HG-' + swapped.join(''), 'HG-' + changed.join('')];
}

const TUNE = { slow: { amp: .07, w: 1.1, tol: .08, need: 3.5 }, fast: { amp: .08, w: 1.45, tol: .08, need: 3 }, easy: { amp: .045, w: .8, tol: .13, need: 3 } };
// The camera looks at you while its sweep (a sine) is above `from`.
const SWEEP = { slow: { period: 5, from: .2, work: 1.4 }, fast: { period: 4.2, from: .2, work: 1.2 }, easy: { period: 6, from: .45, work: 1.2 } };
const SHOTS = 2, SHARP = .8;

export function createAction({ type, passes = 1, fast = false, lock = false }, { seed = 1, misses = 0 } = {}) {
  const r = rng(seed);
  const a = { type, fast, seed, misses, t: 0, lock: 0, progress: 0, done: false };
  const side = () => (r() < .5 ? -1 : 1);
  if (type === 'photo') Object.assign(a, { at: side() * (.65 + r() * .2), phase: r() * 6, sharp: 0, shots: 0, total: SHOTS });
  else if (type === 'gap') Object.assign(a, { phase: .25 + r() * .1, pass: 0, passes, work: null });
  else if (type === 'tune') {
    const value = .5 + side() * (.3 + r() * .1);
    Object.assign(a, { case: lock, value, centre: value > .5 ? .22 + r() * .2 : .58 + r() * .2, phase: r() * 6, hold: 0, peak: 0 });
  } else if (type === 'pick') {
    const code = manifestCode(seed), boxes = [code, ...lookAlikes(code, r)];
    for (let i = boxes.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [boxes[i], boxes[j]] = [boxes[j], boxes[i]]; }
    Object.assign(a, { code, boxes, ruled: boxes.map(() => false), selected: 0, opening: null });
  } else throw new Error('Unknown action ' + type);
  return a;
}

export const isEasy = a => a.misses >= EASY_AFTER;
export const photoTolerance = a => (isEasy(a) ? .3 : .19);
export const inFrame = a => Math.abs(a.at) <= photoTolerance(a);
export const isSharp = a => a.sharp >= SHARP;
export const sweepOf = a => SWEEP[isEasy(a) ? 'easy' : a.fast ? 'fast' : 'slow'];
export const tuneOf = a => TUNE[isEasy(a) ? 'easy' : a.fast ? 'fast' : 'slow'];
export const sweepAt = (a, ahead = 0) => Math.sin((a.phase + (a.t + ahead) / sweepOf(a).period) * Math.PI * 2);
export const watched = (a, ahead = 0) => sweepAt(a, ahead) > sweepOf(a).from;
export const tuneTarget = (a, ahead = 0) => a.centre + tuneOf(a).amp * Math.sin((a.t + ahead) * tuneOf(a).w + a.phase);
/** 0 is all static, 1 is on the station. */
export const signal = a => clamp(1 - (Math.abs(a.value - tuneTarget(a)) - tuneOf(a).tol * .5) / .35, 0, 1);
export const tuned = a => Math.abs(a.value - tuneTarget(a)) <= tuneOf(a).tol;

const miss = (a, lock) => { a.misses++; a.lock = lock; return 'miss'; };
const finish = a => { a.done = true; a.progress = 1; return 'done'; };

const STEP = {
  photo(a, dt, { x, dx, press }) {
    // Hands are never quite still.
    a.at = clamp(a.at + x * .9 * dt + dx + Math.sin(a.t * 1.7 + a.phase) * (isEasy(a) ? .04 : .09) * dt, -1, 1);
    if (a.lock > 0) return null;
    a.sharp = clamp(a.sharp + (inFrame(a) ? dt / (isEasy(a) ? 1.2 : 1.8) : -dt * 1.4), 0, 1);
    a.progress = (a.shots + a.sharp * .8) / a.total;
    if (!press) return null;
    if (!isSharp(a) || !inFrame(a)) { a.sharp = 0; return miss(a, .9); }
    if (++a.shots >= a.total) return finish(a);
    // The second page sits somewhere else in the view.
    a.sharp = 0; a.lock = .7; a.at = a.at > 0 ? -.7 : .7; a.progress = a.shots / a.total;
    return null;
  },
  gap(a, dt, { press }) {
    if (a.lock > 0) return null;
    if (a.work === null) {
      if (!press) return null;
      if (watched(a)) return miss(a, .8);
      a.work = 0;
      return null;
    }
    if (watched(a)) { a.work = null; a.progress = a.pass / a.passes; return miss(a, .8); }
    a.work += dt / sweepOf(a).work;
    a.progress = (a.pass + Math.min(1, a.work)) / a.passes;
    if (a.work < 1) return null;
    a.work = null; a.lock = .4;
    return ++a.pass >= a.passes ? finish(a) : null;
  },
  tune(a, dt, { x, dx }) {
    a.value = clamp(a.value + x * .42 * dt + dx, 0, 1);
    const need = tuneOf(a).need;
    a.hold = clamp(a.hold + (tuned(a) ? dt : -dt * .7), 0, need);
    a.progress = a.hold / need;
    a.peak = Math.max(a.peak, a.hold);
    if (a.hold >= need) return finish(a);
    // Losing a signal you had is the miss; hunting for it is not.
    if (a.hold === 0 && a.peak >= 1) { a.peak = 0; return miss(a, 0); }
    return null;
  },
  pick(a, dt, { dx, press }) {
    if (a.opening !== null) {
      a.opening += dt / 4;
      a.progress = Math.min(1, .25 + a.opening * .75);
      return a.opening >= 1 ? finish(a) : null;
    }
    if (dx) a.selected = (a.selected + Math.sign(dx) + a.boxes.length) % a.boxes.length;
    const i = press === true ? a.selected : press;
    if (a.lock > 0 || !Number.isInteger(i) || !a.boxes[i] || a.ruled[i]) return null;
    a.selected = i;
    if (a.boxes[i] === a.code) { a.opening = 0; a.progress = .25; return null; }
    a.ruled[i] = true;
    return miss(a, 2);
  },
};

export function stepAction(a, dt, input = {}) {
  if (a.done) return 'done';
  a.t += dt;
  a.lock = Math.max(0, a.lock - dt);
  return STEP[a.type](a, dt, { x: clamp(Number(input.x) || 0, -1, 1), dx: Number(input.dx) || 0, press: input.press ?? null });
}

export function goodInput(a) {
  if (a.type === 'photo') return { x: clamp(-a.at * 8, -1, 1), press: a.lock <= 0 && isSharp(a) && inFrame(a) };
  if (a.type === 'tune') return { x: clamp((tuneTarget(a, .1) - a.value) * 14, -1, 1) };
  if (a.type === 'pick') return { press: a.opening === null && a.lock <= 0 ? a.boxes.indexOf(a.code) : null };
  if (a.work !== null || a.lock > 0) return {};
  // Press only when the gap that is left is longer than the job.
  const work = sweepOf(a).work + .15;
  let clear = true;
  for (let ahead = 0; clear && ahead <= work; ahead += .05) clear = !watched(a, ahead);
  return { press: clear };
}
