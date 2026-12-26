// Feedback channels: a pure priority queue (objective > money > dialogue > news) with a minimum
// display time and dedupe, plus a thin DOM renderer. News never shares an element with the
// narrative toast: it has its own ticker queue, so a headline can never hide an objective.
//
// Queue rules (all times in ms, passed in explicitly so the logic is deterministic):
//  - A toast stays on screen at least `minMs`; after that a queued toast of equal or higher
//    priority replaces it. A higher-priority push waits for the minimum, then preempts.
//  - Otherwise a toast stays for its `ttl` (per-kind default; dialogue grows with its length, so a
//    long briefing can be read) and the best queued one follows.
//  - Identical kind+text is dropped while on screen, queued, or shown within `dedupeMs`
//    (a repeat of the live toast just refreshes its time on screen).
//  - Queued toasts that wait longer than `maxWaitMs` are stale and dropped (`wait` in the options
//    sets another limit for one toast); the queue is capped.
//  - A toast may carry a `topic`; drop(topic) removes its toasts once what they say is no longer true.
export const PRIORITY = { objective: 4, money: 3, dialogue: 2, news: 1 };
export const TTL = { objective: 5200, money: 3600, dialogue: 4500, news: 7000 };
export const DEFAULTS = { minMs: 1400, dedupeMs: 5000, maxWaitMs: 7000, maxQueue: 6 };
export const MAX_DIALOGUE_TTL = 12000;
// Only dialogue stretches: a long objective would outlast maxWaitMs and starve the queue behind it.
export const ttlFor = (kind, text) => (kind === 'dialogue' ? Math.min(MAX_DIALOGUE_TTL, Math.max(TTL.dialogue, 1500 + text.length * 55)) : TTL[kind]);

export function createToastQueue(options = {}) {
  const cfg = { ...DEFAULTS, ...options };
  let seq = 0;
  let current = null;          // { id, kind, text, topic, priority, shownAt, until }
  let queue = [];              // { id, kind, text, priority, queuedAt, ttl }
  const recent = new Map();    // "kind|text" -> { at: last shown/queued time, topic }

  const keyOf = (kind, text) => kind + '|' + text;
  const better = (a, b) => a.priority - b.priority || b.id - a.id;   // higher priority, then older, wins
  function bestQueued() { return queue.reduce((best, t) => (!best || better(t, best) > 0 ? t : best), null); }

  function show(item, now) {
    queue = queue.filter(t => t !== item);
    current = { id: item.id, kind: item.kind, text: item.text, topic: item.topic, priority: item.priority, shownAt: now, until: now + item.ttl };
    recent.set(keyOf(item.kind, item.text), { at: now, topic: item.topic });
    return true;
  }

  function prune(now) {
    queue = queue.filter(t => now - t.queuedAt <= t.wait);
    for (const [key, seen] of recent) if (now - seen.at > cfg.dedupeMs) recent.delete(key);
  }

  // Advance the queue. Returns true when what is on screen changed.
  function tick(now) {
    prune(now);
    let changed = false;
    if (current && now >= current.until) { current = null; changed = true; }
    const next = bestQueued();
    if (!next) return changed;
    if (!current) return show(next, now) || true;
    // After the minimum display time an equal-or-better toast takes over.
    if (now - current.shownAt >= cfg.minMs && next.priority >= current.priority) return show(next, now);
    return changed;
  }

  function push(kind, text, now, opts = {}) {
    if (!(kind in PRIORITY) || typeof text !== 'string' || !text.trim()) return false;
    text = text.trim();
    const key = keyOf(kind, text);
    if (current && current.kind === kind && current.text === text) {
      current.until = Math.max(current.until, now + (opts.ttl || ttlFor(kind, text)));
      return false;
    }
    if (queue.some(t => t.kind === kind && t.text === text)) return false;
    const seen = recent.get(key)?.at;
    if (seen !== undefined && now - seen < cfg.dedupeMs) return false;
    queue.push({ id: ++seq, kind, text, topic: opts.topic, priority: PRIORITY[kind], queuedAt: now, ttl: opts.ttl || ttlFor(kind, text), wait: opts.wait || cfg.maxWaitMs });
    if (queue.length > cfg.maxQueue) {
      const worst = queue.reduce((w, t) => (better(t, w) < 0 ? t : w));
      queue = queue.filter(t => t !== worst);
    }
    tick(now);
    return true;
  }

  // Also forgets them, so the same words may be said again when they are true again.
  function drop(topic) {
    if (current?.topic === topic) current = null;
    queue = queue.filter(t => t.topic !== topic);
    for (const [key, seen] of recent) if (seen.topic === topic) recent.delete(key);
  }

  return {
    push, tick, drop,
    clear() { current = null; queue = []; recent.clear(); },
    get current() { return current; },
    get pending() { return queue.map(t => ({ kind: t.kind, text: t.text })); },
  };
}

// DOM renderer. `narrative` shows objective/money/dialogue toasts (the existing #narrative
// element, so the voice layer that observes it keeps working); `ticker` shows news.
// One light timer drives both queues, independent of the game loop.
export function createToasts({ narrative, ticker, now = () => performance.now(), options } = {}) {
  const main = createToastQueue(options);
  const wire = createToastQueue({ ...options, minMs: 2500, maxQueue: 3 });
  let timer = 0;
  function paint(el, current, lastRef) {
    if (!el) return;
    if (!current) { if (!el.hidden) el.hidden = true; lastRef.id = 0; return; }
    if (lastRef.id !== current.id) {
      lastRef.id = current.id;
      el.textContent = current.text;
      el.dataset.kind = current.kind;
    }
    if (el.hidden) el.hidden = false;
  }
  const mainRef = { id: 0 }, wireRef = { id: 0 };
  function render() { paint(narrative, main.current, mainRef); paint(ticker, wire.current, wireRef); }
  function step() { main.tick(now()); wire.tick(now()); render(); }
  function ensureTimer() { if (!timer && typeof setInterval === 'function') timer = setInterval(step, 120); }
  return {
    push(kind, text, opts) {
      ensureTimer();
      const queue = kind === 'news' ? wire : main;
      const accepted = queue.push(kind, text, now(), opts);
      render();
      return accepted;
    },
    step,
    drop(topic) { main.drop(topic); render(); },
    clear() { main.clear(); wire.clear(); render(); },
    main, wire,
    dispose() { if (timer) clearInterval(timer); timer = 0; },
  };
}
