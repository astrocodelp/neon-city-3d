// The save slots: the live autosave, three slots the player writes and a ring of two older
// autosaves. Pure rules, no DOM, no three.js and no storage (that is js/save-store.js).
// A record is a plain save payload, so there is no index that could get out of step.
import { HEISTS, heistById } from './heists.js';
import { districtAt } from './districts.js';
import { starsForHeat } from './wanted-system.js';
import { DEBT_GOAL } from './garage.js';

export const SLOT_IDS = ['slot1', 'slot2', 'slot3'];
export const AUTO_IDS = ['auto1', 'auto2'];
export const MAX_SAVE = 1024 * 1024; // chars; platform.js and the desktop file have the same limit
export const MAX_EXT = 32 * 1024;    // chars per registered system
export const RING_GAP = 300;         // s of play between older autosaves
export const RING_MIN = 60;          // s; a finished contract cannot rotate more often than this
export const KEEP_SLACK = 60;        // s of play that count as "already kept in a slot"

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v, min, max, fallback) => (Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback);
const str = (v, max = 80) => (typeof v === 'string' && v ? v.slice(0, max) : null);

export function parseSave(text) {
  if (typeof text !== 'string' || !text) return { state: 'empty', data: null };
  if (text.length > MAX_SAVE) return { state: 'broken', data: null };
  let data;
  try { data = JSON.parse(text); } catch { return { state: 'broken', data: null }; }
  // Newer first: a later version may have dropped everything we know.
  if (isObject(data) && Number.isFinite(data.version) && data.version > 1) return { state: 'newer', data };
  if (isObject(data) && data.version === 1) return { state: 'ok', data };
  return { state: 'broken', data: null };
}

export function metaOf(data) {
  const d = isObject(data) ? data : {};
  const s = isObject(d.state) ? d.state : {};
  const activeId = d.heists?.activeId;
  const heist = typeof activeId === 'string' ? heistById(activeId) : null;
  const x = d.world?.x, z = d.world?.z;
  return {
    savedAt: Date.parse(d.savedAt) || 0,
    playtime: num(d.playtime, 0, 1e9, 0),
    day: num(s.day, 1, 9999, 1),
    minutes: num(s.minutes, 0, 24 * 60 - 1, 8 * 60),
    money: num(s.money, 0, 999999, 500),
    debt: num(d.jobs?.economy?.debt, 0, DEBT_GOAL, DEBT_GOAL),
    contract: heist ? {
      title: heist.title, steps: heist.stages.length,
      step: num(d.heists.progress?.[heist.id]?.stage, 0, heist.stages.length - 1, 0) + 1,
    } : null,
    done: HEISTS.filter(h => {
      const p = d.heists?.progress?.[h.id];
      return p?.status === 'complete' || p?.rewarded > 0;
    }).length,
    total: HEISTS.length,
    // An older save has no position, so it names no district.
    district: Number.isFinite(x) && Number.isFinite(z) ? districtAt(x, z)?.name ?? 'Neon City' : null,
    place: str(d.world?.place, 60),
    stars: starsForHeat(num(d.wanted?.heat, 0, 100, 0)),
    runId: str(d.run?.id, 64),
  };
}

// False for a game that was only just started: nothing in it is worth keeping.
export function hasProgress(data) {
  if (!isObject(data)) return false;
  if (data.playtime >= 30) return true;
  if (HEISTS.some(h => {
    const p = data.heists?.progress?.[h.id];
    return p?.attempt > 0 || p?.rewarded > 0 || p?.failures > 0;
  })) return true;
  if (data.state?.day > 1) return true;
  if (Number.isFinite(data.state?.money) && data.state.money !== 500) return true;
  return !!(data.homes?.loft || data.homes?.garden || data.homes?.switchback || data.commerce?.garage?.length);
}

export function summary(meta) {
  return [`Day ${meta.day}`, '$' + meta.money.toLocaleString('en-US'), meta.district, `${meta.done} of ${meta.total} contracts`]
    .filter(Boolean).join(' · ');
}

export function ago(savedAt, nowMs) {
  const min = Math.floor((nowMs - new Date(savedAt).getTime()) / 60000);
  if (!(min >= 1)) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h ago`;
  const days = Math.floor(min / (24 * 60));
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export function played(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  return `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min`;
}

/** Why "Save here" is off; null when it can be used. */
export function saveBlock({ locked, persistent, stars, progress }) {
  if (locked) return 'locked';
  if (!persistent) return 'storage';
  if (!progress) return 'empty';
  return stars > 0 ? 'stars' : null;
}

export function createSaveSlots({ store, now = Date.now, random = Math.random }) {
  const newId = () => now().toString(36) + '-' + (random() * 2 ** 32 >>> 0).toString(36);
  const systems = new Map(), warned = new Set();
  const held = new Set(); // systems that could not read their part: it is written back unchanged
  let run = { id: newId(), slot: null, claim: false };
  let playtime = 0, ext = {}, locked = false, started = false, fresh = false;
  let lastText = '', ringAt = 0, keptBroken = false;

  const read = id => {
    const text = store.get(id);
    return { id, text, ...parseSave(text) };
  };
  const ownedSlot = slot => (SLOT_IDS.includes(slot) ? slot : null);
  // Loading an earlier save starts another branch of the same run: more play time in a slot does
  // not mean that what was played since is in it. `from` is the play time where the branch began.
  const branchOf = (r = {}) => ({ ...(str(r?.branch, 64) && { branch: str(r.branch, 64), from: num(r.from, 0, 1e9, 0) }) });

  // A full store gives up the older autosaves, never a slot. When that does not help, the
  // failure had another reason (blocked storage, a locked file) and they go back.
  function withRoom(write) {
    if (write()) return true;
    const older = AUTO_IDS.map(id => [id, store.get(id)]).filter(([, text]) => text);
    if (!older.length) return write();
    for (const [id] of older) store.remove(id);
    if (write()) return true;
    for (const [id, text] of older) store.set(id, text);
    return false;
  }
  // Read back what was written; on a mismatch the old text goes back.
  function confirmed(id, text) {
    const old = store.get(id);
    if (store.set(id, text, { confirm: true }) && store.get(id) === text) return true;
    if (old) store.set(id, old, { confirm: true });
    else if (id !== 'live') store.remove(id);
    return false;
  }

  // ---- registry ----
  function restoreSystem(name, system) {
    const data = Object.hasOwn(ext, name) ? structuredClone(ext[name]) : null;
    // One system that cannot read its part must not stop the game loading.
    held.delete(name);
    try { system.restore(data, { fresh }); } catch (e) {
      console.warn(`save: ${name} was not restored`, e);
      if (data !== null) held.add(name);
    }
  }
  function register(name, system) {
    if (systems.has(name)) throw new Error(`save: "${name}" is already registered`);
    systems.set(name, system);
    if (started) restoreSystem(name, system);
  }
  function collect() {
    for (const [name, system] of systems) {
      if (held.has(name)) continue;
      try {
        const json = JSON.stringify(system.serialize());
        if (json === undefined || json.length > MAX_EXT) throw new Error('not JSON, or too large');
        ext[name] = JSON.parse(json);
      } catch (e) {
        if (!warned.has(name)) console.warn(`save: ${name} keeps its last good value`, e);
        warned.add(name);
      }
    }
    return ext;
  }
  function begin() {
    started = true;
    lastText = '';
    for (const [name, system] of systems) restoreSystem(name, system);
  }

  // ---- the run ----
  function boot() {
    const live = store.readLive();
    locked = !!live.newer;
    const state = parseSave(live.text).state;
    // A newer save is passed on unchanged; loadGame decides what it can use.
    if (locked || state === 'ok') return { text: live.text, newer: locked, damaged: false };
    const damaged = !!(live.broken || live.text);
    if (damaged && !keptBroken) {
      keptBroken = true;
      store.keepBroken(live.raw || live.text);
    }
    const best = [...AUTO_IDS, ...SLOT_IDS].map(read).filter(r => r.state === 'ok')
      .sort((a, b) => metaOf(b.data).savedAt - metaOf(a.data).savedAt)[0];
    return { text: best?.text ?? null, newer: false, damaged };
  }
  function adopt(text) {
    const { state, data } = parseSave(text);
    if (state !== 'ok') return false;
    run = { id: str(data.run?.id, 64) ?? newId(), slot: ownedSlot(data.run?.slot), claim: data.run?.claim === true, ...branchOf(data.run) };
    playtime = num(data.playtime, 0, 1e9, 0);
    ext = isObject(data.ext) ? structuredClone(data.ext) : {};
    fresh = !hasProgress(data);
    ringAt = Math.max(0, ...AUTO_IDS.map(read)
      .filter(r => r.state === 'ok' && r.data.run?.id === run.id)
      .map(r => Math.min(playtime, num(r.data.playtime, 0, 1e9, 0))));
    begin();
    return true;
  }
  function startRun() {
    run = { id: newId(), slot: null, claim: false };
    playtime = 0; ringAt = 0; ext = {}; fresh = true;
    begin();
  }
  const addPlaytime = dt => { if (dt > 0 && Number.isFinite(dt)) playtime += dt; };

  // ---- writing ----
  function stamp(payload) {
    return {
      ...payload,
      savedAt: new Date(now()).toISOString(),
      run: { id: run.id, slot: run.slot, ...(run.claim && { claim: true }), ...branchOf(run) },
      playtime: Math.floor(playtime),
      ext: { ...collect() },
    };
  }
  function writeLive(payload) {
    if (locked) return false;
    const text = JSON.stringify(payload);
    if (text.length > MAX_SAVE || !withRoom(() => store.set('live', text))) return false;
    lastText = text;
    return true;
  }
  // The record replaced is an empty one, else the oldest of this run, else the oldest. So the
  // game the player left by New game stays while the new one is played.
  function writeRing(text) {
    const runId = parseSave(text).data?.run?.id;
    const records = AUTO_IDS.map(read);
    if (records.some(r => r.text === text)) return true;
    const oldest = list => list.sort((a, b) => metaOf(a.data).savedAt - metaOf(b.data).savedAt)[0];
    const pick = records.find(r => r.state === 'empty' || r.state === 'broken')
      ?? oldest(records.filter(r => r.state === 'ok' && runId && r.data.run?.id === runId))
      ?? oldest(records.filter(r => r.state === 'ok'));
    return !!pick && confirmed(pick.id, text);
  }
  function rotate({ milestone = false } = {}) {
    const gap = playtime - ringAt;
    if (locked || !lastText || !(gap >= RING_GAP || (milestone && gap >= RING_MIN))) return false;
    if (!writeRing(lastText)) return false;
    ringAt = playtime;
    return true;
  }
  function shelve() {
    const live = read('live');
    return !locked && live.state === 'ok' && hasProgress(live.data) && writeRing(live.text);
  }

  // A newer record in a slot is never written over.
  function saveTo(id, payload) {
    if (locked || !SLOT_IDS.includes(id) || read(id).state === 'newer') return false;
    const live = payload ? null : read('live');
    let text = live?.state === 'ok' ? live.text : null;
    // The copy belongs to the slot it is in, so a game loaded from it is not kept over another one.
    const data = payload ? stamp(payload) : live.data?.run?.id && text && live.data;
    if (data) text = JSON.stringify({ ...data, run: { ...data.run, slot: id } });
    return !!text && text.length <= MAX_SAVE && withRoom(() => confirmed(id, text));
  }
  // New game takes the first empty slot, once: the claim is dropped whatever happens.
  function claim(payload) {
    if (locked) return null;
    run.claim = false;
    let id = SLOT_IDS.find(slot => read(slot).state === 'empty') ?? null;
    if (id) {
      run.slot = id;
      if (!saveTo(id, payload)) id = run.slot = null;
    }
    writeLive(stamp(payload)); // so a reload cannot take a second slot
    return id;
  }

  // ---- reading ----
  function list() {
    const record = (id, kind) => {
      const { state, data } = read(id);
      return { id, kind, state, meta: state === 'ok' ? metaOf(data) : null };
    };
    return [
      record('live', 'live'),
      ...SLOT_IDS.map(id => record(id, 'slot')),
      ...AUTO_IDS.map(id => record(id, 'auto')).sort((a, b) => (b.meta?.savedAt ?? -1) - (a.meta?.savedAt ?? -1)),
    ];
  }
  function readText(id) {
    const r = read(id);
    return r.state === 'ok' ? r.text : null;
  }
  // The text of a record that is about to be loaded.
  function fork(text) {
    const { data } = parseSave(text);
    if (!data?.run?.id) return text;
    return JSON.stringify({ ...data, run: { ...data.run, branch: newId(), from: num(data.playtime, 0, 1e9, 0) } });
  }
  function makeLive(text) {
    const { state, data } = parseSave(text);
    if (locked || state !== 'ok') return false;
    const next = JSON.stringify({ ...data, savedAt: new Date(now()).toISOString() });
    if (next.length > MAX_SAVE || !withRoom(() => confirmed('live', next))) return false;
    lastText = next;
    return true;
  }
  const remove = id => SLOT_IDS.includes(id) && read(id).state !== 'newer' && store.remove(id);

  // null when the current game is safe to leave; else the slot to offer for keeping it.
  function keepCheck() {
    const live = read('live');
    if (live.state !== 'ok' || !hasProgress(live.data)) return null;
    const runId = live.data.run?.id;
    const slots = SLOT_IDS.map(read);
    const sameRun = r => r.state === 'ok' && !!runId && r.data.run?.id === runId;
    const time = data => num(data.playtime, 0, 1e9, 0);
    const { branch, from = 0 } = branchOf(live.data.run);
    const sameBranch = r => branchOf(r.data.run).branch === branch;
    const justLoaded = !!branch && time(live.data) <= from + KEEP_SLACK;
    if (slots.some(r => r.text === live.text || (sameRun(r) && time(r.data) >= time(live.data) - KEEP_SLACK
      && (sameBranch(r) || justLoaded)))) return null;
    // Its own slot may be written over only while it holds an earlier point of this same game.
    const own = slots.find(r => r.id === live.data.run?.slot && sameRun(r) && (sameBranch(r) || time(r.data) <= from));
    return { suggest: (own ?? slots.find(r => r.state === 'empty'))?.id ?? null };
  }

  return {
    boot, adopt, startRun, register, addPlaytime, stamp, writeLive, rotate, shelve,
    saveTo, claim, list, read: readText, fork, makeLive, remove, keepCheck,
    get run() { return run; },
    get playtime() { return playtime; },
    get locked() { return locked; },
    get persistent() { return store.persistent; },
  };
}
