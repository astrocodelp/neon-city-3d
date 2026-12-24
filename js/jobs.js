// Repeatable street jobs ("one more run"). Pure logic, no three.js, node-tested.
//
//   generateJob(seed, { origin })  seed -> job: the same seed and origin always give the same job.
//   createJobRunner({ getStars })  start / update / complete / fail state machine for one job.
//   createJobStore(storage)        best scores per template, run counters and the seed counter.
//
// Every target is drawn from points the rest of the game already validates: sidewalk loops
// (ped-paths.js, kept off the colliders by tests/colliders.test.mjs), door approach points
// (interiors.js), contract stage points (heists.js), the streets (city-layout.js)
// and the parked-car spawns (car-spawns.js). No coordinate is ever drawn at random.
//
// Score (lower is better) = time + 0.5 * damage - 4 * stars evaded, in seconds. A job's medal
// thresholds are its par time times a per-template factor. A finished job pays
// base * district danger * medal tier; failing pays nothing.
import { rng } from './traffic-sim.js';
import { edgeMidpoints, edgePenalty } from './city-layout.js';
import { PED_LOOPS } from './ped-paths.js';
import { OUTER_PED_LOOPS } from './ped-paths-outer.js';
import { HEISTS } from './heists.js';
import { doors } from './interiors.js';
import { CAR_SPAWNS, carModel } from './car-spawns.js';
import { MODELS, nounOf } from './vehicle-classes.js';
import { nearestDistrict } from './districts.js';
import { JOB_TEXT } from './jobs-content.js';
import { shortText } from './gemini.js';
import { isWantedReset } from './wanted-system.js';

export const TEMPLATES = ['courier', 'steal', 'hold', 'getaway', 'tail'];
export const MEDALS = ['gold', 'silver', 'bronze'];
export const DAMAGE_PENALTY = 0.5;   // seconds of score per point of vehicle damage
export const EVADE_BONUS = 4;        // seconds of score per wanted star shaken off
export { isWantedReset };

// Per template: gold / silver / bronze as multiples of the par time, the fixed pay and the car/foot pace.
export const TEMPLATE_RULES = {
  courier: { gold: 1.25, silver: 1.7, bronze: 2.3, base: 180, perPar: 3, radius: 4.5 },
  steal: { gold: 1.3, silver: 1.8, bronze: 2.5, base: 320, perPar: 4, radius: 6 },
  hold: { gold: 1.2, silver: 1.6, bronze: 2.2, base: 260, perPar: 5, radius: 5 },
  getaway: { gold: 1.2, silver: 1.7, bronze: 2.4, base: 300, perPar: 5, radius: 7 },
  tail: { gold: 1.3, silver: 1.8, bronze: 2.5, base: 280, perPar: 5, radius: 5 },
};
export const TIER_MULTIPLIER = { none: 0.5, bronze: 1, silver: 1.5, gold: 2.25 };
const FOOT_SPEED = 7.5, CAR_SPEED = 14;     // metres per second a decent run averages
/** What people call the model: two sedans are both "sedan", so either will do for a job. */
export const modelLabel = model => (Object.hasOwn(MODELS, model) ? nounOf({ model }) : model);

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const round10 = n => Math.max(10, Math.round(n / 10) * 10);
const pick = (rand, list) => list[Math.floor(rand() * list.length) % list.length];

// ---- target pools --------------------------------------------------------------------------
let pools = null;
/** Every point a job may use, by kind. Built once. */
export function targetPools() {
  if (pools) return pools;
  const sidewalk = [];
  for (const loop of [...PED_LOOPS, ...OUTER_PED_LOOPS]) {
    for (let i = 0; i + 1 < loop.pts.length; i += 6) {
      const x = loop.pts[i], z = loop.pts[i + 1];
      if (edgePenalty(x, z) === 0) sidewalk.push({ x, z, place: 'a quiet corner', kind: 'sidewalk' });
    }
  }
  const door = doors.map(d => {
    const p = d.approach || d;
    return { x: p.x, z: p.z, place: d.name, kind: 'door' };
  });
  const stage = [];
  for (const h of HEISTS) for (const s of h.stages) {
    if (s.room) continue;
    const p = s.approach || s;
    stage.push({ x: p.x, z: p.z, place: `the ${h.title} site`, kind: 'stage' });
  }
  // Road points: the middle of every road segment between junctions, on the centre line.
  const road = edgeMidpoints().map(({ x, z }) => ({ x, z, place: 'a roadside pull-off', kind: 'road' }));
  const cars = CAR_SPAWNS.flatMap((s, index) => {
    if (s.job === false) return [];
    const near = doors.map(d => ({ d, g: dist(d, s) })).sort((a, b) => a.g - b.g)[0];
    return { x: s.x, z: s.z, index, model: carModel(index), occupied: s.occupied, place: near.g < 40 ? near.d.name : 'an empty kerb', kind: 'car' };
  });
  pools = { sidewalk, door, stage, road, cars, walkable: [...sidewalk, ...door, ...stage] };
  return pools;
}

function chooseFar(rand, list, from, min, max, avoid) {
  const ok = (lo, hi) => list.filter(p => { const d = dist(p, from); return d >= lo && d <= hi && !(avoid && dist(p, avoid) < 20); });
  let c = ok(min, max);
  if (!c.length) c = ok(min * 0.5, max * 1.6);
  if (!c.length) c = list.filter(p => !(avoid && dist(p, avoid) < 20)).sort((a, b) => dist(b, from) - dist(a, from)).slice(0, 5);
  return pick(rand, c);
}

// ---- generation ----------------------------------------------------------------------------
function fill(text, v) { return text.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)); }

/**
 * Build the job for `seed`. `origin` ({x, z}, default the street south of the centre) shapes the
 * distances; `template` forces a template; `estimate(a, b)` may return a better route length in
 * metres than the straight-line guess (the game passes the GPS router).
 */
export function generateJob(seed, { origin = { x: 0, z: 26 }, template, estimate = (a, b) => dist(a, b) * 1.3 } = {}) {
  seed = Number(seed) >>> 0;
  const rand = rng((Math.imul(seed, 0x9E3779B1) + 97) >>> 0);
  rand(); rand(); rand();               // consecutive seeds start well apart
  const kind = TEMPLATES.includes(template) ? template : pick(rand, TEMPLATES);
  const rules = TEMPLATE_RULES[kind], P = targetPools();
  const stages = [];
  let par, anchor, place, extra = {}, startHeat = 0, model = null;
  const route = (a, b) => Math.max(dist(a, b), Number(estimate(a, b)) || 0);
  if (kind === 'courier') {
    const drop = chooseFar(rand, P.walkable, origin, 70, 230);
    stages.push({ kind: 'reach', x: drop.x, z: drop.z, radius: rules.radius, label: 'Deliver the package' });
    par = 4 + route(origin, drop) / FOOT_SPEED;
    anchor = drop; place = drop.place;
  } else if (kind === 'steal') {
    const car = chooseFar(rand, P.cars, origin, 20, 220);
    const drop = chooseFar(rand, P.road, car, 80, 230, car);
    model = car.model;
    stages.push({ kind: 'steal', x: car.x, z: car.z, radius: 6, model, label: `Take the ${modelLabel(model)}` });
    stages.push({ kind: 'reach', x: drop.x, z: drop.z, radius: rules.radius, needVehicle: true, needModel: model, label: `Deliver the ${modelLabel(model)}` });
    par = 6 + route(origin, car) / FOOT_SPEED + route(car, drop) / CAR_SPEED;
    anchor = car; place = car.place; extra = { model, carIndex: car.index };
  } else if (kind === 'hold') {
    const ring = chooseFar(rand, P.walkable, origin, 40, 200);
    const seconds = 20 + Math.floor(rand() * 4) * 5;
    stages.push({ kind: 'hold', x: ring.x, z: ring.z, radius: 5, seconds, label: 'Hold the ring' });
    par = 3 + route(origin, ring) / FOOT_SPEED + seconds;
    anchor = ring; place = ring.place; extra = { seconds };
  } else if (kind === 'getaway') {
    const drop = chooseFar(rand, P.road, origin, 90, 240);
    startHeat = 60;
    stages.push({ kind: 'reach', x: drop.x, z: drop.z, radius: rules.radius, needVehicle: true, needCalm: true, label: 'Reach the safehouse with the heat off' });
    // wanted-system.js: stars hold for 6 s unseen, then clear after 15 s unseen in total; par = drive + ~20 s
    par = 6 + route(origin, drop) / CAR_SPEED + 20;
    anchor = drop; place = drop.place;
  } else {
    const seconds = 25 + Math.floor(rand() * 4) * 5, radius = 30;
    const start = pick(rand, P.road);
    stages.push({ kind: 'tail', seconds, radius, loseRadius: 90, label: 'Stay on the marked car' });
    par = 12 + seconds;
    anchor = start; place = 'a roadside pull-off'; extra = { seconds, radius, near: { x: start.x, z: start.z } };
  }
  const district = nearestDistrict(anchor.x, anchor.z);
  par = Math.round(par);
  const medals = { gold: Math.round(par * rules.gold), silver: Math.round(par * rules.silver), bronze: Math.round(par * rules.bronze) };
  const limit = Math.round(medals.bronze * 1.35 + 15);
  const reward = Math.round((rules.base + par * rules.perPar) * (1 + 0.15 * (district.danger - 1)));
  const rewards = Object.fromEntries(Object.entries(TIER_MULTIPLIER).map(([tier, m]) => [tier, round10(reward * m)]));
  const text = JOB_TEXT[kind];
  const vars = { district: district.name, place, model: model ? modelLabel(model) : '', sec: extra.seconds ?? Math.round(par), radius: extra.radius ?? 0 };
  const job = {
    v: 1, id: `job-${seed}-${kind}`, seed, template: kind, label: text.label,
    title: pick(rand, text.titles), pitch: fill(pick(rand, text.pitches), vars),
    district: district.name, danger: district.danger, place,
    origin: { x: origin.x, z: origin.z }, stages, par, limit, medals, rewards, startHeat, ...extra,
  };
  return job;
}

/** Three jobs with different templates for the job board. `seed` is the first seed of the page. */
export function offerJobs(seed, options = {}, count = 3) {
  const rand = rng((Math.imul(seed, 0x85EBCA6B) + 11) >>> 0);
  rand(); rand();
  const order = [...TEMPLATES].sort(() => rand() - 0.5);
  if (options.allowTail === false) order.splice(order.indexOf('tail'), 1);
  return order.slice(0, count).map((template, i) => generateJob(seed * 10 + i, { ...options, template }));
}

/** Structural check of a job (used by the tests and before a saved or injected job is run). */
export function validateJob(job) {
  const problems = [];
  const bad = msg => problems.push(msg);
  if (!job || typeof job !== 'object') return ['not an object'];
  if (!TEMPLATES.includes(job.template)) bad('unknown template');
  if (!job.title || !job.pitch || /\{\w+\}/.test(job.pitch)) bad('missing or unfilled text');
  if (!Array.isArray(job.stages) || !job.stages.length) bad('no stages');
  for (const s of job.stages || []) {
    if (s.kind === 'tail') { if (!(s.seconds > 0 && s.radius > 0)) bad('bad tail stage'); continue; }
    if (!Number.isFinite(s.x) || !Number.isFinite(s.z) || edgePenalty(s.x, s.z) > 0) bad('stage off the map');
    if (!(s.radius > 0)) bad('stage without radius');
    if (s.kind === 'hold' && !(s.seconds > 0)) bad('hold without seconds');
    if (s.kind === 'steal' && !s.model) bad('steal without model');
  }
  const { gold, silver, bronze } = job.medals || {};
  if (!(gold > 0 && gold < silver && silver < bronze && bronze < job.limit)) bad('medal thresholds not ordered');
  const r = job.rewards || {};
  if (!(r.none > 0 && r.none < r.bronze && r.bronze < r.silver && r.silver < r.gold)) bad('reward tiers not ordered');
  if (!(job.par > 0)) bad('no par time');
  return problems;
}

// ---- scoring -------------------------------------------------------------------------------
/** Score of a finished run in seconds (lower is better). */
export function scoreRun({ time, damage = 0, evaded = 0 }) {
  return Math.max(1, Math.round((time + DAMAGE_PENALTY * damage - EVADE_BONUS * evaded) * 10) / 10);
}
/** 'gold' | 'silver' | 'bronze' | null for a score on this job. */
export function medalFor(job, score) {
  for (const m of MEDALS) if (score <= job.medals[m]) return m;
  return null;
}
export const rewardFor = (job, medal) => job.rewards[medal || 'none'];

// ---- text refinement (Gemini Nano, optional) ----------------------------------------------
/**
 * Ask on-device Gemini Nano for a fresh title and pitch. Only `title` and `pitch` are read from the
 * answer, each length-checked; anything else (no model, bad JSON, empty text) keeps the pool text.
 */
export async function refineJobText(job, nano) {
  const fallback = { title: job.title, pitch: job.pitch, source: 'pool' };
  try {
    if (!nano?.status?.().ready || typeof nano.generateJSON !== 'function') return fallback;
    const prompt = `Write a title (max 32 characters) and a one or two sentence pitch (max 200 characters) for a street job in a neon noir city. ` +
      `Kind: ${job.label}. District: ${job.district}. Keep it grounded, no violence, no real names. Reply with JSON: {"title":"...","pitch":"..."}. Original pitch: ${job.pitch}`;
    const out = await nano.generateJSON(prompt, { title: job.title, pitch: job.pitch });
    if (out?.source !== 'nano') return fallback;
    const title = shortText(out.title, 32, ''), pitch = shortText(out.pitch, 220, '');
    if (title.length < 3 || pitch.length < 20) return fallback;
    return { title, pitch, source: 'nano' };
  } catch { return fallback; }
}

// ---- retry ---------------------------------------------------------------------------------
export const RETRY_RANGE = 15;   // m from where the job was taken
/** True when "Retry" may replay the same job: a tail has no fixed target, otherwise be near its start. */
export const canReplay = (job, at) => job.template === 'tail' || dist(at, job.origin) <= RETRY_RANGE;
/** The job "Retry" starts: far from its start, a fresh one of the same kind with real distances from here. */
export function retryJob(job, at, seed, { estimate } = {}) {
  if (canReplay(job, at)) return job;
  return generateJob(seed, { origin: { x: at.x, z: at.z }, template: job.template, estimate });
}

// ---- runtime state machine -----------------------------------------------------------------
/**
 * One job at a time. update(dt, ctx) with ctx = { x, z, inVehicle, vehicleModel, health,
 * incapacitated, heat, tailDistance } returns null or an event:
 *   { type: 'stage', index, stage } | { type: 'complete', result } | { type: 'fail', reason, result }.
 * `getStars` is the wanted-star count (injected; the wanted system provides it at merge time).
 */
export function createJobRunner({ getStars = () => 0 } = {}) {
  let job = null, status = 'idle', stage = 0, elapsed = 0, damage = 0, peak = 0, evaded = 0, prevStars = 0;
  let held = 0, lost = 0, result = null, stars = 0;
  let parked = false, riding = false; // conditions already met at the start do not count
  const reset = () => { stage = 0; elapsed = 0; damage = 0; peak = 0; evaded = 0; prevStars = 0; held = 0; lost = 0; result = null; stars = 0; parked = false; riding = false; };
  /** `from` is where the player is now ({x, z, inVehicle, vehicleModel}), so a restart at the drop pays nothing. */
  function start(next, from) {
    if (status === 'active') return false;
    const problems = validateJob(next);
    if (problems.length) return false;
    job = next; reset(); status = 'active';
    const first = job.stages[0];
    parked = first.kind === 'reach' && Number.isFinite(from?.x) && dist(from, first) <= first.radius;
    riding = first.kind === 'steal' && Boolean(from?.inVehicle) && from.vehicleModel === first.model;
    return true;
  }
  function finish(outcome, reason) {
    const time = Math.round(elapsed * 10) / 10;
    const done = outcome === 'complete';
    const score = scoreRun({ time, damage, evaded });
    const medal = done ? medalFor(job, score) : null;
    status = outcome;
    result = {
      jobId: job.id, seed: job.seed, template: job.template, title: job.title, district: job.district,
      status: outcome, reason: reason || '', time, damage: Math.round(damage), evaded, peakStars: peak,
      score: done ? score : null, medal, reward: done ? rewardFor(job, medal) : 0,
    };
    return result;
  }
  function advance() {
    held = 0; lost = 0; stage++;
    if (stage >= job.stages.length) return { type: 'complete', result: finish('complete') };
    return { type: 'stage', index: stage, stage: job.stages[stage] };
  }
  function update(dt, ctx = {}) {
    if (status !== 'active') return null;
    dt = Math.max(0, Math.min(dt, 0.1));
    elapsed += dt;
    stars = Math.max(0, Math.floor(Number(getStars()) || 0));
    peak = Math.max(peak, stars);
    if (prevStars > 0 && stars === 0) evaded += prevStars;
    prevStars = stars;
    if (ctx.incapacitated || ctx.health <= 0) return { type: 'fail', reason: 'You were incapacitated.', result: finish('failed', 'incapacitated') };
    if (elapsed > job.limit) return { type: 'fail', reason: 'Out of time.', result: finish('failed', 'time') };
    const s = job.stages[stage];
    const inside = Number.isFinite(ctx.x) && s.kind !== 'tail' && dist(ctx, s) <= s.radius;
    if (parked && Number.isFinite(ctx.x) && !inside) parked = false;
    if (riding && !ctx.inVehicle) riding = false;
    if (s.kind === 'reach') {
      const calm = stars === 0;
      if (!parked && inside && (!s.needVehicle || ctx.inVehicle) && (!s.needModel || modelLabel(ctx.vehicleModel) === modelLabel(s.needModel)) && (!s.needCalm || calm)) return advance();
    } else if (s.kind === 'steal') {
      if (!riding && ctx.inVehicle && modelLabel(ctx.vehicleModel) === modelLabel(s.model)) return advance();
    } else if (s.kind === 'hold') {
      held = inside ? held + dt : Math.max(0, held - dt * 0.5);
      if (held >= s.seconds) return advance();
    } else if (s.kind === 'tail') {
      const d = ctx.tailDistance;
      if (Number.isFinite(d) && d <= s.radius) held += dt;
      lost = !Number.isFinite(d) || d > s.loseRadius ? lost + dt : 0;
      if (held >= s.seconds) return advance();
      if (lost > 10) return { type: 'fail', reason: 'You lost the car.', result: finish('failed', 'lost target') };
    }
    return null;
  }
  return {
    start, update,
    /** Vehicle damage in points (collisions); each point costs DAMAGE_PENALTY seconds of score. */
    addDamage(points) { if (status === 'active' && points > 0) damage += points; },
    abandon() { if (status !== 'active') return null; return finish('failed', 'abandoned'); },
    /** End the run as a failure from outside (arrest, death): no reward, no evasion credit. Returns a 'fail' event. */
    fail(code, text) {
      if (status !== 'active') return null;
      return { type: 'fail', reason: text || code, result: finish('failed', code) };
    },
    /** Feed wanted:change. A reset (arrest, death, load) drops the stars without crediting an evasion. */
    wantedChanged(change) {
      if (status === 'active' && isWantedReset(change?.reason)) { prevStars = 0; stars = 0; }
    },
    /** Forget a finished run (after the results screen is dismissed). */
    clear() { if (status !== 'active') { status = 'idle'; job = null; result = null; } },
    get status() { return status; },
    get active() { return status === 'active'; },
    get job() { return job; },
    get result() { return result; },
    get stage() { return job && status === 'active' ? job.stages[stage] : null; },
    /** What the HUD shows. */
    view() {
      if (!job) return null;
      const s = job.stages[Math.min(stage, job.stages.length - 1)];
      const progress = s.kind === 'hold' || s.kind === 'tail' ? Math.min(1, held / s.seconds) : 0;
      return {
        title: job.title, label: job.label, status, stageIndex: stage, stageCount: job.stages.length,
        objective: s.label, kind: s.kind, target: s.kind === 'tail' ? null : { x: s.x, z: s.z, radius: s.radius },
        elapsed, remaining: Math.max(0, job.limit - elapsed), par: job.par, damage, stars, progress,
        holdSeconds: s.seconds || 0, lostFor: lost,
        medalNow: medalFor(job, scoreRun({ time: elapsed, damage, evaded })),
      };
    },
  };
}

// ---- persistence ---------------------------------------------------------------------------
const STORE_KEY = 'neon-city-jobs-v1';
const MIN_TIME = 3; // s; no real run is shorter, so a faster stored best came from the old retry exploit
function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: k => { data.delete(k); } };
}
/**
 * Best score per template, counters and the seed counter, kept in `storage` (localStorage in the
 * game, a stub in tests). Corrupt or unavailable storage falls back to memory without throwing.
 */
export function createJobStore(storage, { key = STORE_KEY, random = Math.random } = {}) {
  let backing = storage || memoryStorage();
  const fresh = () => ({ v: 1, seed: 1 + Math.floor(random() * 9000), best: {}, completed: 0, failed: 0, earned: 0 });
  let data = fresh();
  try {
    const raw = JSON.parse(backing.getItem(key) || 'null');
    if (raw && raw.v === 1) {
      data.seed = Number.isInteger(raw.seed) && raw.seed > 0 ? raw.seed : data.seed;
      for (const t of TEMPLATES) {
        const b = raw.best?.[t];
        if (b && Number.isFinite(b.score) && b.score > 0 && b.time >= MIN_TIME) data.best[t] = { score: b.score, time: b.time, medal: MEDALS.includes(b.medal) ? b.medal : null, seed: b.seed | 0 };
      }
      for (const k of ['completed', 'failed', 'earned']) data[k] = Math.max(0, Number(raw[k]) || 0);
    }
  } catch { /* corrupt save: start clean */ }
  function save() {
    try { backing.setItem(key, JSON.stringify(data)); return true; }
    catch { backing = memoryStorage(); return false; }
  }
  return {
    best: template => (data.best[template] ? { ...data.best[template] } : null),
    get stats() { return { completed: data.completed, failed: data.failed, earned: data.earned, best: { ...data.best } }; },
    /** The seed the next generated job will use; each call hands out a new one. */
    nextSeed() { const s = data.seed++; save(); return s; },
    peekSeed: () => data.seed,
    /** Record a finished run. Returns { newBest, previous } (newBest only for completed runs). */
    record(result) {
      if (!result) return { newBest: false, previous: null };
      if (result.status !== 'complete') { data.failed++; save(); return { newBest: false, previous: null }; }
      data.completed++; data.earned += result.reward || 0;
      const previous = data.best[result.template] || null;
      const newBest = !previous || result.score < previous.score;
      if (newBest) data.best[result.template] = { score: result.score, time: result.time, medal: result.medal, seed: result.seed };
      save();
      return { newBest, previous: previous ? { ...previous } : null };
    },
    reset() { data = fresh(); save(); },
  };
}
