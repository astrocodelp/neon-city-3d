// How one radio station works; js/radio-dial.js holds the stations.
// createRadioSchedule() is pure (tested in node): it decides what plays next.
//   - music tracks alternate with breaks (DJ link, news, ad, traffic)
//   - segments tagged `after` (e.g. 'heist:harbor-ghost:complete', 'crime:vehicle-theft') stay
//     locked until the game notifies that tag, then jump the queue at the next break and play once
//   - 'heat' segments may repeat; nothing generic repeats within the last 8 picks
// createRadio() plays the schedule through audio.js on the radio bus. The station keeps time
// while you are out of the car: getting back in resumes the current track part-way through.
import { RADIO } from './ai-content.js';

const ROTATION = ['dj', 'news', 'ad', 'traffic', 'dj', 'ad'];
const REPEATABLE_TAGS = new Set(['heat']);

export function createRadioSchedule({ tracks = [], segments = RADIO.map(r => ({ ...r, id: 'radio.' + r.id })), rng = Math.random, memory = 8, rotation = ROTATION } = {}) {
  const unlocked = [];          // tags in the order they were notified
  const consumed = new Set();   // event segments that already aired
  const recent = [];            // last ids aired
  const queue = [];
  let lastTrack = null, breaks = 0, trackTurn = true;

  const remember = id => { recent.push(id); if (recent.length > memory) recent.shift(); };
  const pick = list => list[Math.floor(rng() * list.length) % list.length];

  function eventSegments() {
    const out = [];
    for (let i = unlocked.length - 1; i >= 0; i--) {
      for (const s of segments) {
        if (s.after !== unlocked[i] || consumed.has(s.id) || out.includes(s)) continue;
        if (REPEATABLE_TAGS.has(s.after) && recent.includes(s.id)) continue;
        out.push(s);
      }
    }
    // News first, then DJ reactions.
    return out.sort((a, b) => (a.kind === 'news' ? 0 : 1) - (b.kind === 'news' ? 0 : 1));
  }
  function generic(kind) {
    const pool = segments.filter(s => !s.after && s.kind === kind);
    const fresh = pool.filter(s => !recent.includes(s.id));
    return (fresh.length ? fresh : pool).length ? pick(fresh.length ? fresh : pool) : null;
  }
  function buildBreak() {
    const items = [];
    const urgent = eventSegments();
    if (urgent.length) {
      items.push(urgent[0]);
      if (urgent[1] && urgent[1].kind !== urgent[0].kind) items.push(urgent[1]);
    } else {
      // A station without a DJ falls back to whatever it does have.
      const s = generic(rotation[breaks % rotation.length]) || generic('dj') || generic(segments.find(x => !x.after)?.kind);
      if (s) items.push(s);
      if (breaks % 2 === 1) { const ad = generic('ad'); if (ad && !items.includes(ad)) items.push(ad); }
    }
    breaks++;
    return items;
  }
  function refill() {
    if (trackTurn && tracks.length) {
      const choices = tracks.length > 1 ? tracks.filter(t => t !== lastTrack) : tracks;
      lastTrack = pick(choices);
      queue.push({ type: 'track', id: lastTrack });
    } else {
      for (const s of buildBreak()) queue.push({ type: 'segment', id: s.id, segment: s });
    }
    trackTurn = !trackTurn;
  }
  return {
    notify(tag) {
      if (!tag) return false;
      const known = segments.some(s => s.after === tag);
      if (known && (REPEATABLE_TAGS.has(tag) || !unlocked.includes(tag))) unlocked.push(tag);
      return known;
    },
    next() {
      for (let guard = 0; !queue.length && guard < 4; guard++) refill();
      const item = queue.shift() || null;
      if (item) {
        remember(item.id);
        if (item.segment?.after && !REPEATABLE_TAGS.has(item.segment.after)) consumed.add(item.id);
      }
      return item;
    },
    get pending() { return queue.slice(); },
    get unlocked() { return unlocked.slice(); },
  };
}

// After this many items in a row fail to play (missing from the manifest, 404, decode error) the
// station switches itself off instead of spinning; the next start() tries again.
export const RADIO_MAX_FAILS = 6;
export const RADIO_RETRY_MS = 1500;

export function createRadio({ audio, schedule, onSubtitle = () => {}, onNowPlaying = () => {}, onFailure = () => {}, now = () => performance.now() / 1000,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id), maxFails = RADIO_MAX_FAILS, retryMs = RADIO_RETRY_MS }) {
  let on = false, handle = null, tuning = null, airing = null, token = 0, timer = null, fails = 0;
  const playable = id => (typeof audio.has === 'function' ? audio.has(id) : true);
  // Always go back to the event loop between items: a clip that fails inside already-resolved
  // promises must never let playNext() call itself in the same microtask burst.
  function queueNext(t, ms) {
    clearTimer(timer);
    timer = setTimer(() => { timer = null; if (on && t === token) playNext(); }, ms);
  }
  async function playNext(resume = null) {
    const t = ++token;
    const item = resume?.item || schedule.next();
    if (!item) { api.stop(); onFailure(); return; }
    let ok = false;
    if (playable(item.id)) {
      const entry = audio.entry(item.id);
      const offset = resume ? resume.offset : 0;
      airing = { item, startedAt: now() - offset, dur: entry?.dur || 0 };
      handle = audio.play(item.id, { bus: 'radio', offset, fadeIn: offset ? 0.4 : 0 });
      if (item.type === 'segment') onSubtitle(item.segment);
      else onNowPlaying(entry?.title || 'NEON 88.7');
      ok = (await handle.done) !== false;
      if (item.type === 'segment' && t === token) onSubtitle(null); // another station may be talking by now
    }
    if (!on || t !== token) return;
    fails = ok ? 0 : fails + 1;
    if (fails >= maxFails) { api.stop(); onFailure(); return; }
    // A missing id is skipped at once (next tick); a clip that failed to load waits before retrying.
    queueNext(t, ok || !playable(item.id) ? 0 : retryMs);
  }
  const api = {
    get on() { return on; },
    start() {
      if (on) return;
      on = true; fails = 0;
      if (playable('sfx.radio-tune')) tuning = audio.play('sfx.radio-tune', { bus: 'radio', gain: 0.35 });
      // Resume a track that would still be airing; segments restart cleanly at the next item.
      const elapsed = airing ? now() - airing.startedAt : Infinity;
      const resume = airing && airing.item.type === 'track' && elapsed < airing.dur - 2 ? { item: airing.item, offset: elapsed } : null;
      const t = token;
      clearTimer(timer);
      timer = setTimer(() => { timer = null; if (on && t === token) playNext(resume); }, 500);
    },
    stop() {
      if (!on) return;
      on = false; token++;
      clearTimer(timer); timer = null;
      handle?.stop(0.25); handle = null;
      tuning?.stop(0.05); tuning = null;
      onSubtitle(null);
    },
    toggle() { return on ? (api.stop(), false) : (api.start(), true); },
    notify: tag => schedule.notify(tag),
  };
  return api;
}
