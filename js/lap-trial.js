// Ring Run: one lap of the ring road against the clock. Pure rules, the pictures are in js/ring-run.js.
// Either way round. Only the best time is saved: the medal follows from it, and money is paid only
// for a better medal than before, so loading an old game or driving the lap again earns nothing twice.
export const RING_GATES = [[140, 0], [140, 140], [0, 140], [-140, 140], [-140, 0], [-140, -140], [0, -140], [140, -140]].map(([x, z]) => ({ x, z }));
export const MEDALS = [['gold', 62, 300], ['silver', 75, 200], ['bronze', 95, 100]].map(([id, seconds, pay]) => ({ id, seconds, pay }));
const PATIENCE = 60;                                      // seconds without a gate before the lap is dropped
const LONGEST = 3600, SHORTEST = 20;                      // anything else in a save is not a lap time

export const medalFor = seconds => (seconds === null ? null : MEDALS.find(m => seconds <= m.seconds) ?? null);
export const lapTime = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const payFor = seconds => medalFor(seconds)?.pay ?? 0;

export function createLapTrial({ gates = RING_GATES, radius = 9 } = {}) {
  const count = gates.length;
  let best = null, running = false, time = 0, quiet = 0, passed = 0, way = 0, last = 0, armed = false;
  const gateAt = (x, z) => gates.findIndex(g => Math.hypot(g.x - x, g.z - z) <= radius);
  const wrap = i => (i % count + count) % count;
  const stop = event => { running = false; return event; };
  return {
    get running() { return running; },
    get time() { return time; },
    get passed() { return passed; },
    get best() { return best; },
    /** The gates to drive to now: the first one alone, then both neighbours until the way round is known. */
    get next() { return !running ? [gates[0]] : way ? [gates[wrap(last + way)]] : [gates[1], gates[count - 1]]; },
    serialize: () => (best === null ? {} : { ring: best }),
    restore(saved) {
      const ring = saved?.ring;
      best = Number.isFinite(ring) && ring >= SHORTEST && ring <= LONGEST ? ring : null;
      running = armed = false;
    },
    cancel() { running = armed = false; },
    /** One step. Returns null or { type: 'start' | 'gate' | 'finish' | 'cancel', ... }. */
    tick(dt, { x, z, driving, stars = 0 }) {
      const at = gateAt(x, z);
      if (!running) {
        // The gate counts when you drive in, not when you get into a car standing in it.
        if (at !== 0) armed = Boolean(driving);
        else if (armed && driving && !stars) {
          running = true; armed = false; time = quiet = passed = way = last = 0;
          return { type: 'start' };
        }
        return null;
      }
      time += dt; quiet += dt;
      if (!driving) return stop({ type: 'cancel', reason: 'You left the car.' });
      if (stars) return stop({ type: 'cancel', reason: 'Police are after you.' });
      if (quiet > PATIENCE) return stop({ type: 'cancel', reason: 'You missed a gate.' });
      if (at < 0 || at === last) return null;
      if (!way && (at === 1 || at === count - 1)) way = at === 1 ? 1 : -1;
      if (at !== wrap(last + way)) return stop({ type: 'cancel', reason: 'You missed a gate.' });
      last = at; quiet = 0; passed++;
      if (passed < count) return { type: 'gate', gate: passed, of: count, seconds: time };
      const before = payFor(best), record = best === null || time < best, seconds = Math.round(time * 100) / 100;
      if (record) best = seconds;
      return stop({ type: 'finish', seconds, record, medal: medalFor(seconds)?.id ?? null, pay: Math.max(0, payFor(best) - before) });
    },
  };
}

/** What the player reads for an event. */
export function lapText(event) {
  if (event.type === 'start') return 'Ring Run started. Follow the gold gates, either way round.';
  if (event.type === 'gate') return `Gate ${event.gate} of ${event.of} · ${lapTime(event.seconds)}`;
  if (event.type === 'cancel') return 'Lap cancelled. ' + event.reason;
  const medal = event.medal ? event.medal[0].toUpperCase() + event.medal.slice(1) + '.' : `Bronze is ${lapTime(MEDALS.at(-1).seconds)}.`;
  return [`Lap ${lapTime(event.seconds)}.`, medal, event.pay ? `$${event.pay}.` : event.record ? 'Your best time.' : ''].filter(Boolean).join(' ');
}
