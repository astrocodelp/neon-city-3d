// The city secrets: which five a run holds, when each fires, how its clue arrives and what is
// saved. No DOM and no three.js, so every rule runs in a test. Money and toasts belong to the game.
import { rng } from './traffic-sim.js';
import { PLACES, TEMPLATES, KIND_CAR, PHRASES, WINDOWS, ACT, CHALK } from './secrets-pool.js';
import { checksFor } from './ai/secret-writer.js';

export const REWARD = 150;        // one secret: below the cheapest contract, so hunting is a side dish
export const SET_BONUS = 500;     // all five
export const COUNT = 5;
export const CLUE_AT = [45, 180, 300, 420, 540]; // play seconds: when clue n comes by text if nothing gave it sooner
export const FRESH_AFTER = 30 * 60 * 1000;       // ms away before a saved set is replaced
export const SEEN_KEY = 'neon-city-secrets-seen-v1';
const CLUE_GAP = 20, RADIO_FIRST = 25, RADIO_NEXT = 120;

export const cityCode = seed => (seed >>> 0).toString(36).toUpperCase().padStart(5, '0').slice(-5);
export const parseCity = text => (/^[0-9a-z]{1,5}$/i.test(text || '') ? parseInt(text, 36) : null);

// The frequency, number or password of a secret. Never shown to the model, so it cannot leak one.
function codeFor(t, rand) {
  if (t.kind === 'tune') { const n = Math.floor(rand() * 98); return (88.1 + (n >= 3 ? n + 1 : n) * 0.2).toFixed(1); } // 88.7 is the car radio
  if (t.kind === 'dial') return '555-01' + String(Math.floor(rand() * 100)).padStart(2, '0');
  if (t.kind === 'say') return PHRASES[Math.floor(rand() * PHRASES.length)];
  return '';
}
const CODE_OK = { tune: /^\d{2,3}\.[13579]$/, dial: /^555-01\d\d$/, say: /^[a-z]+(?: [a-z]+)+$/ };

const outer = t => !!(t.at && PLACES[t.at].outer);
function fits(t, out) {
  return !out.some(p => p.id === t.id || p.fx === t.fx || p.kind === t.kind || (t.at && (p.at === t.at || p.to === t.at || p.at === t.to)))
    && !(t.when !== 'any' && out.some(p => p.when !== 'any'))
    && !(KIND_CAR.has(t.kind) && out.filter(p => KIND_CAR.has(p.kind)).length >= 2);
}
/** Five secrets for a seed: one starter near the spawn, one by phone, one by car, one out in the ring. */
export function pickSecrets(seed, templates = TEMPLATES) {
  const rand = rng((Math.imul(seed >>> 0, 0x9E3779B1) + 13) >>> 0);
  const out = [];
  const take = test => { const c = templates.filter(t => test(t) && fits(t, out)); if (c.length) out.push(c[Math.floor(rand() * c.length)]); return c.length > 0; };
  take(t => t.starter);
  take(t => t.kind === 'tune' || t.kind === 'dial');
  take(t => KIND_CAR.has(t.kind));
  take(t => outer(t) && !KIND_CAR.has(t.kind));
  while (out.length < COUNT) if (!take(t => !t.starter) && !take(() => true)) break;
  return out.map(t => ({ id: t.id, code: codeFor(t, rand), v: rand() < 0.5 ? 0 : 1 }));
}

const byId = new Map(TEMPLATES.map(t => [t.id, t]));
const inWindow = (when, minutes) => {
  const w = WINDOWS[when];
  if (!w) return true;
  return w.from < w.to ? minutes >= w.from && minutes < w.to : minutes >= w.from || minutes < w.to;
};
const near = (at, x, z, more = 0) => !!at && Math.hypot(PLACES[at].x - x, PLACES[at].z - z) <= PLACES[at].r + more;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const count = (v, max) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
export const spoken = value => String(value).toLowerCase().replace(/[^a-z]+/g, ' ').trim();

// A live pick is its template with what this run decided about it.
function livePick({ id, code, v }) {
  const t = byId.get(id);
  return { ...t, code, v: v ? 1 : 0, clue: t.clues[v ? 1 : 0], by: 'scripted', label: '', shown: false, via: '', hint: 0, found: false, foundAt: '' };
}
const scripted = p => ({ name: byId.get(p.id).name, clue: byId.get(p.id).clues[p.v], line: byId.get(p.id).line });

export function createCitySecrets({ storage = null, random = Math.random, now = Date.now, urlCode = null,
  onClue = () => {}, onFound = () => {} } = {}) {
  let run = null, usedUrl = false, begun = false, fresh = false, address = urlCode;
  // What the watchers of each kind remember between ticks. Not saved: a reload starts them again.
  let memory = new Map(), moved = null, clock = 0, lastClue = -Infinity, radioTime = 0, radioCalled = false;

  function seen() {
    try {
      const v = JSON.parse(storage?.getItem(SEEN_KEY) || '{}');
      return { recent: Array.isArray(v.recent) ? v.recent : [], found: Array.isArray(v.found) ? v.found.filter(id => byId.has(id)) : [] };
    } catch { return { recent: [], found: [] }; }
  }
  function remember(change) {
    try { const v = seen(); change(v); storage?.setItem(SEEN_KEY, JSON.stringify({ v: 1, ...v })); } catch { /* storage is optional */ }
  }

  function start(next) {
    run = next;
    begun = false;
    memory = new Map(); moved = null; clock = 0; lastClue = -Infinity; radioTime = 0; radioCalled = false;
    return run;
  }
  function newRun({ code } = {}) {
    let seed = parseCity(code);
    usedUrl = seed !== null;
    if (seed === null) {
      const recent = new Set(seen().recent);
      let best = Infinity;
      // The set least like the last ones played.
      for (let i = 0; i < 12 && best > 0; i++) {
        const roll = Math.floor(random() * 36 ** 5);
        const shared = pickSecrets(roll).filter(p => recent.has(p.id)).length;
        if (shared < best) { best = shared; seed = roll; }
      }
    }
    return start({ code: cityCode(seed), playSeconds: 0, chalk: [], fixers: [], picks: pickSecrets(seed).map(livePick) });
  }

  // A saved pick. The file is the player's to edit, so every field is checked again.
  function readPick(saved) {
    const t = byId.get(saved.id);
    const rand = rng(count(saved.v, 1) + 1);
    const code = CODE_OK[t.kind] ? (CODE_OK[t.kind].test(saved.code) ? saved.code : codeFor(t, rand)) : '';
    const p = livePick({ id: t.id, code, v: saved.v === 1 });
    if (saved.by === 'device') {
      const fields = { name: text(saved.name, 60), clue: text(saved.clue, 200), line: t.npc ? t.line : text(saved.line, 160) };
      if (checksFor(t, fields).every(([, ok]) => ok)) Object.assign(p, fields, { by: 'device', label: text(saved.label, 40) });
    }
    p.shown = saved.shown === true;
    p.via = ['text', 'chalk', 'radio', 'fixer'].includes(saved.via) ? saved.via : '';
    p.hint = count(saved.hint, 2);
    p.found = saved.found === true;
    p.foundAt = p.found ? text(saved.foundAt, 20) : '';
    return p;
  }
  function load(data) {
    const picks = [];
    for (const saved of data.picks.slice(0, COUNT)) {
      if (saved && byId.has(saved.id) && !picks.some(p => p.id === saved.id)) picks.push(readPick(saved));
    }
    const code = parseCity(data.code) === null ? cityCode(0) : String(data.code).toUpperCase();
    // Templates that left the pool are replaced, so a run always holds five.
    for (const spare of [...pickSecrets(parseCity(code)), ...TEMPLATES.map(t => ({ id: t.id, code: codeFor(t, rng(7)), v: 0 }))]) {
      if (picks.length >= COUNT) break;
      if (fits(byId.get(spare.id), picks)) picks.push(livePick(spare));
    }
    return start({ code, playSeconds: count(data.playSeconds, 1e7), picks,
      chalk: (Array.isArray(data.chalk) ? data.chalk : []).filter(i => Number.isInteger(i) && i >= 0 && i < CHALK.length),
      fixers: (Array.isArray(data.fixers) ? data.fixers : []).filter(n => typeof n === 'string').slice(0, 8) });
  }
  /** For the save registry. Never throws. A set older than half an hour is replaced by a new one. */
  function restore(data, { fresh: newGame = false } = {}) {
    fresh = false; usedUrl = false;
    const good = data && typeof data === 'object' && data.v === 1 && Array.isArray(data.picks);
    if (good && Number.isFinite(data.at) && now() - data.at <= FRESH_AFTER) return load(data);
    if (good) { fresh = true; return newRun(); }
    return newRun({ code: newGame ? address : null });
  }
  function serialize() {
    return { v: 1, at: now(), code: run.code, playSeconds: Math.floor(run.playSeconds), chalk: run.chalk, fixers: run.fixers,
      picks: run.picks.map(({ id, code, v, name, clue, line, by, label, shown, via, hint, found, foundAt }) =>
        ({ id, code, v, name, clue, line, by, label, shown, via, hint, found, foundAt })) };
  }
  /** First moment of play: these five count as used. True when ?city= chose them, which is then forgotten. */
  function begin() {
    if (begun || !run) return false;
    begun = true;
    remember(v => { v.recent = [...v.recent.filter(id => !run.picks.some(p => p.id === id)), ...run.picks.map(p => p.id)].slice(-10); });
    if (!usedUrl) return false;
    usedUrl = false; address = null;
    return true;
  }

  // ---- clues ----
  const hidden = () => run.picks.find(p => !p.shown);
  const shownCount = () => run.picks.filter(p => p.shown).length;
  function nextClue(channel) {
    const pick = hidden();
    if (!pick) return null;
    pick.shown = true;
    pick.via = channel;
    lastClue = clock;
    onClue(pick, channel, { first: shownCount() === 1 });
    return pick;
  }
  const spaced = () => clock - lastClue >= CLUE_GAP;
  /** A chalk mark on the ground: each gives one clue, once per run. */
  function chalk(index) {
    if (run.chalk.includes(index) || !CHALK[index] || !hidden()) return null;
    run.chalk.push(index);
    return nextClue('chalk');
  }
  const chalkOpen = index => !run.chalk.includes(index) && !!hidden();
  /** After a talk with a fixer: once per fixer per run. */
  function fixer(name) {
    if (!name || run.fixers.includes(name) || !spaced() || !hidden()) return null;
    run.fixers.push(name);
    return nextClue('fixer');
  }
  function radio(dt) {
    radioTime += dt;
    if (radioTime < (radioCalled ? RADIO_NEXT : RADIO_FIRST) || !spaced() || !hidden()) return;
    radioTime = 0; radioCalled = true;
    nextClue('radio');
  }

  // ---- finds ----
  // The clock of the last tick dates the finds that come from a button or the phone.
  let at = { day: 1, minutes: 480 };
  function fire(pick) {
    if (pick.found) return false;
    pick.found = pick.shown = true;
    pick.foundAt = `Day ${at.day}, ${String(Math.floor(at.minutes / 60) % 24).padStart(2, '0')}:${String(Math.floor(at.minutes % 60)).padStart(2, '0')}`;
    remember(v => { if (!v.found.includes(pick.id)) v.found.push(pick.id); });
    const n = run.picks.filter(p => p.found).length;
    onFound(pick, { count: n, total: run.picks.length, all: n === run.picks.length });
    return true;
  }
  const open = (kind, test = () => true) => run.picks.find(p => p.kind === kind && !p.found && inWindow(p.when, at.minutes) && test(p));
  const held = id => memory.get(id) ?? memory.set(id, {}).get(id);

  const WATCH = {
    stand(p, dt, c) {
      const m = held(p.id);
      m.t = c.onFoot && c.outdoors && !c.moving && near(p.at, c.x, c.z) ? (m.t || 0) + dt : 0;
      return m.t >= 3;
    },
    chain(p, dt, c) {
      const m = held(p.id);
      if (!c.onFoot || !c.outdoors) return (m.t = null, false);
      if (near(p.at, c.x, c.z)) return (m.t = 0, false);
      if (m.t == null) return false;
      m.t += dt;
      if (m.t > p.within) m.t = null;
      return m.t != null && near(p.to, c.x, c.z);
    },
    spin(p, dt, c) {
      const m = held(p.id), car = c.vehicle;
      if (!car || !near(p.at, c.x, c.z)) { memory.delete(p.id); return false; }
      const turn = m.heading === undefined ? 0 : wrap(car.heading - m.heading);
      m.heading = car.heading;
      m.sum ??= 0;
      if (turn * m.sum >= 0) { m.sum += turn; m.back = 0; }
      else if ((m.back = (m.back || 0) + Math.abs(turn)) > 0.5) { m.sum = turn; m.back = 0; }
      return Math.abs(m.sum) >= 4 * Math.PI;
    },
    speed: (p, dt, c) => !!c.vehicle && Math.abs(c.vehicle.speed) >= 20 && near(p.at, c.x, c.z),
    park(p, dt, c) {
      const m = held(p.id), car = c.parked;
      const good = c.onFoot && c.outdoors && car && Math.abs(car.speed) < 0.1 && near(p.at, car.x, car.z) && Math.hypot(c.x - car.x, c.z - car.z) >= 6;
      m.t = good ? (m.t || 0) + dt : 0;
      return m.t >= 2;
    },
  };

  /** ctx: { active, hold, onFoot, outdoors, x, z, day, minutes, vehicle, parked, radioOn }. */
  function tick(dt, c) {
    if (!run || !c.active) return;
    clock += dt;
    run.playSeconds += dt;
    at = { day: c.day, minutes: c.minutes };
    // Measured from the position: a controller stick sets no movement keys.
    const moving = !moved || Math.hypot(c.x - moved.x, c.z - moved.z) > 0.3 * dt;
    moved ??= { x: c.x, z: c.z };
    moved.x = c.x; moved.z = c.z;
    for (const p of run.picks) {
      if (p.found || !WATCH[p.kind] || !inWindow(p.when, c.minutes)) continue;
      c.moving = moving;
      if (WATCH[p.kind](p, dt, c)) fire(p);
    }
    if (c.hold) return;
    if (c.vehicle && c.radioOn) radio(dt);
    const n = shownCount();
    if (n < run.picks.length && run.playSeconds >= CLUE_AT[n] && spaced()) nextClue('text');
  }
  function jump(c) {
    at = { day: c.day, minutes: c.minutes };
    const p = c.outdoors && open('jump', p => near(p.at, c.x, c.z));
    if (!p) return;
    const m = held(p.id);
    m.n = clock - (m.last ?? -Infinity) <= 4 ? m.n + 1 : 1;
    m.last = clock;
    if (m.n >= 4) fire(p);
  }
  /** framed(place) says whether the place is in the picture. True on a find. */
  function photo(framed) {
    const p = open('photo', p => framed(PLACES[p.at]));
    return !!p && fire(p);
  }
  /** 'found', 'again' for a secret already paid, or 'none'. */
  function use(prop) {
    const p = run.picks.find(p => p.prop === prop);
    if (!p) return 'none';
    if (p.found) return 'again';
    fire(p);
    return 'found';
  }
  function tune(freq) {
    const p = open('tune', p => Math.abs(Number(p.code) - freq) < 0.05);
    return !!p && fire(p);
  }
  function dial(number) {
    const p = open('dial', p => p.code === number);
    return !!p && fire(p);
  }
  function say(npc, words) {
    const heard = ` ${spoken(words)} `;
    const p = open('say', p => p.npc === npc && heard.includes(` ${p.code} `));
    return !!p && fire(p);
  }

  /** First call: the action and the place in plain words. Second: a mark on the map. */
  function hint(id) {
    const p = run.picks.find(p => p.id === id);
    if (!p || p.found || !p.shown) return null;
    const second = p.kind === 'tune' || !!p.at;
    p.hint = Math.min(second ? 2 : 1, p.hint + 1);
    return hintOf(p);
  }
  function hintOf(p) {
    if (!p.hint) return null;
    const second = p.kind === 'tune' || !!p.at;
    let words = 'Hint: ' + ACT[p.kind].does
      + (p.at ? '. Place: ' + PLACES[p.at].plain : '')
      + (p.to ? '. Then: ' + PLACES[p.to].plain : '')
      + (p.npc ? '. Who: ' + p.npc : '')
      + (p.when === 'any' ? '' : '. Time: ' + WINDOWS[p.when].plain + '. Sleeping at home passes the time')
      + '.';
    if (p.hint === 2) words += p.kind === 'tune' ? ` The frequency is ${p.code}.` : ' Marked on your map.';
    return { level: p.hint, text: words, more: p.hint < (second ? 2 : 1), mark: p.hint === 2 && p.at ? { x: PLACES[p.at].x, z: PLACES[p.at].z } : null };
  }
  const marks = () => run.picks.filter(p => !p.found && p.hint === 2 && p.at).map(p => ({ x: PLACES[p.at].x, z: PLACES[p.at].z, name: p.name }));

  // ---- words from the model ----
  function write(p, fields) {
    Object.assign(p, { name: fields.name, clue: fields.clue, line: fields.line, by: 'device', label: text(fields.label, 40) });
    return true;
  }
  /** False once the clue has been read: words never change under the player. */
  const setText = (id, fields) => { const p = run.picks.find(p => p.id === id); return !!p && !p.shown && !p.found && write(p, fields); };
  /** The Rewrite button: the player asks, so a clue on show may change. */
  const rewrite = (id, fields) => { const p = run.picks.find(p => p.id === id); return !!p && !p.found && write(p, fields); };

  function shareText(origin) {
    const found = run.picks.filter(p => p.found).length;
    const words = `I found ${found} of ${run.picks.length} secrets in Neon City. City code ${run.code}.`;
    return origin ? `${words} Try the same five: ${origin}/?city=${run.code}` : words;
  }

  return {
    newRun, restore, begin, serialize, tick, jump, photo, use, say, dial, tune, fixer, chalk, chalkOpen, nextClue,
    hint, hintOf, marks, setText, rewrite, scripted, shareText,
    get run() { return run; },
    get picks() { return run?.picks ?? []; },
    get fresh() { return fresh; },
    foundCount: () => run.picks.filter(p => p.found).length,
    lifetime: () => seen().found.length,
  };
}
