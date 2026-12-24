// The shop hold-up: who can be robbed, when, and how the clerk takes it. Pure: chance and time are
// passed in. Money and the police are the caller's business (street-game.js).
import { CALLER } from './caller.js';

export const TARGETS = {
  Daybreak_Market: { name: 'Rin', till: [180, 260], seconds: 14, clerk: { x: 2.5, z: -3.25 } },
  Meridian_Motors: { name: 'Celia', till: [280, 380], seconds: 16, clerk: null }, // stays where she stands
  Ionworks_Armory: { name: 'Quinn', till: [340, 460], seconds: 18, clerk: { x: 0.1, z: -4.0 } },
  Sunburst_Market: { name: 'Omar', till: [180, 260], seconds: 14, clerk: { x: 2.5, z: -3.25 } },
  Prism_Strand_Salon: { name: 'Yara', till: [100, 160], seconds: 10, clerk: null },
  Ironcomb_Barber: { name: 'Vik', till: [80, 140], seconds: 10, clerk: null },
  Neon_Bank: { name: 'Jo', till: [400, 520], seconds: 22, gap: 2400, clerk: null },
  // Four places instead of one till: the first two open the way (hold: seconds), the other two hold the money (share).
  Meridian_Bank: { name: 'Petra', till: [620, 820], seconds: 30, gap: 2400, head: 20, clerk: null, spots: {
    terminal: { x: -2.62, z: 0.33, hold: 4 }, vault: { x: 0, z: 0.12, hold: 6 },
    cash: { x: -0.81, z: -2.79, share: 0.6 }, gold: { x: 0.81, z: -2.79, share: 0.4 },
  } },
};
// fall and press in nerve points; jolt: a jump up or down every few seconds.
export const CLERKS = {
  calm: { fall: 9, press: 12, alarm: 1.0, jolt: 8, open: '{name} keeps a level voice. Steady hands.' },
  jumpy: { fall: 7, press: 16, alarm: 0.9, jolt: 14, open: '{name}’s hands are shaking. Go easy.' },
  stubborn: { fall: 13, press: 12, alarm: 1.05, jolt: 8, open: '{name} stares right back. This will take work.' },
};
export const NERVE = { start: 50, low: 30, high: 70, snap: 92, gap: 0.18 };
export const ALARM = { base: 2, bag: 6, stall: 12, panic: 16, closed: 3, tell: 60, trip: [88, 112], again: 8, most: 24 };
export const ARRIVE = 20, STORM = 10;    // s from the alarm to cornered, and from cornered to the arrest
export const HOT = 30, CORNERED = 45;    // heat: one star that outlasts the arrival, then two
export const LEAVE_AT = 2.4;             // m from the counter that closes the bag
export const SPOT_REACH = 1.1;           // m from one of the four places in the bank
export const ROOM_AT = 5;                // m from the middle of the bank: beyond it the job is over
export const PLAY_GAP = 720;             // s of real play before the same shop again, however often you sleep
export const CITY_GAP = 300;             // s of real play between any two: keeps the best farm under $100 a minute
const RECENT_DAYS = 3;

/** Which street action fits this moment -> { id, label: [keys, touch, pad] } | null. */
export function pickAction({ hidden = false, indoor = false, counter = null, caller = null, vault = false } = {}) {
  if (hidden) return null;
  if (indoor) {
    if (counter === 'offer' && vault) return { id: 'holdup', label: ['G · Rob the bank', 'Rob the bank', 'Y · Rob the bank'] };
    if (counter === 'offer') return { id: 'holdup', label: ['G · Hold up the till', 'Hold up the till', 'Y · Hold up the till'] };
    if (counter === 'running') return { id: 'push', label: ['G · Keep them moving', 'Keep them moving', 'Y · Keep them moving'] };
    return null;
  }
  if (!caller || caller.distance > CALLER.reach) return null;
  const text = caller.how === 'scare' ? 'Scare them off' : `Pay $${CALLER.bribe} to drop the call`;
  return { id: 'call', label: [`G · ${text}`, text, `D-pad right · ${text}`] };
}

const hash = text => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  // one more scramble: neighbouring days must not give neighbouring tills
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
};
const whole = (value, max) => (Number.isInteger(value) && value > 0 ? Math.min(value, max) : 0);

/** 'day' | 'wait' | 'city' | null: why this place cannot be robbed now. last: when any place was, 0 for never. */
export function lockFor(record, { day, playtime, last = 0, gap = PLAY_GAP }) {
  if (record?.day >= day) return 'day';
  if (record && playtime - record.played < gap) return 'wait';
  return last && playtime - last < CITY_GAP ? 'city' : null;
}

/** What this run will be. The same shop on the same day is the same, so a reload changes nothing. */
export function planFor(file, record, { day, first = false }) {
  const [low, high] = TARGETS[file].till, seed = hash(file + ':' + day);
  const till = low + (seed >>> 2) % (high - low + 1);
  const recent = !!record && day - record.day <= RECENT_DAYS;
  return {
    temper: first ? 'calm' : Object.keys(CLERKS)[seed % 3],
    till: recent ? Math.floor(till / 2) : till, // the shop keeps less in the drawer for a while
    head: (TARGETS[file].head ?? 0) + (record ? Math.min(ALARM.most, record.times * ALARM.again) : 0),
  };
}

/** The part 'street' of the save: what was robbed and whether the hint was said. */
export function createStreetRecords() {
  let robbed = {}, hinted = false, last = 0;
  return {
    get: file => robbed[file] ?? null,
    get first() { return !Object.keys(robbed).length; },
    get hinted() { return hinted; },
    hint() { hinted = true; },
    /** Why this place is closed to you now, or null. */
    lock(file, { day, playtime }) {
      last = Math.min(last, Math.max(1, Math.round(playtime))); // from a save that has played longer: count from here
      return lockFor(robbed[file], { day, playtime, last, gap: TARGETS[file].gap });
    },
    mark(file, { day, playtime }) {
      last = Math.max(1, Math.round(playtime));
      robbed[file] = { day, times: Math.min(99, (robbed[file]?.times ?? 0) + 1), played: Math.round(playtime) };
    },
    serialize: () => ({ v: 1, robbed: structuredClone(robbed), hint: hinted, last }),
    restore(data) {
      robbed = {};
      for (const file of Object.keys(TARGETS)) {
        const r = data?.robbed?.[file], day = whole(r?.day, 1e6), times = whole(r?.times, 99);
        if (day && times) robbed[file] = { day, times, played: Number.isFinite(r.played) && r.played > 0 ? r.played : 0 };
      }
      hinted = data?.hint === true;
      last = Number.isFinite(data?.last) && data.last > 0 ? data.last : 0; // older saves have none
    },
  };
}

export function createHoldup({ random = Math.random } = {}) {
  let run = null;
  const between = (lo, hi) => lo + random() * (hi - lo);
  const band = () => (run.nerve < NERVE.low ? 'low' : run.nerve > NERVE.high ? 'high' : 'good');

  function trip() {
    if (run.tripped) return;
    run.tripped = true;
    run.state = 'alarm';
    run.since = 0;
    run.events.push('alarm');
  }

  // ---- the bank: one place after the other, then cash or gold in any order ----
  const left = () => Object.keys(run.done).filter(id => run.done[id] < 1);
  /** The place you stand at, else the next one to walk to. */
  function aim(reach = () => false) {
    const open = left(), step = open.find(id => run.spots[id].hold);
    if (step) return step;
    return open.find(reach) ?? (open.includes(run.spot) ? run.spot : open[0] ?? null);
  }
  function work(dt, pace, reach) {
    run.spot = aim(reach);
    run.at = !!run.spot && !!reach?.(run.spot);
    if (!run.at) return;
    const { hold, share } = run.spots[run.spot], all = Object.values(run.spots);
    const packing = TARGETS[run.file].seconds - all.reduce((sum, s) => sum + (s.hold ?? 0), 0);
    run.done[run.spot] = Math.min(1, run.done[run.spot] + dt * pace / (hold ?? packing * share));
    if (run.done[run.spot] >= 1) run.events.push('done:' + run.spot);
    run.bag = left().length ? run.till * all.reduce((sum, s, i) => sum + (s.share ?? 0) * run.done[Object.keys(run.spots)[i]], 0) : run.till;
    run.spot = aim(reach);
  }

  return {
    /** In a bank with a vault: the place to be, whether you are there, and how far each one is. */
    get spot() { return run && !run.closed ? run.spot : null; },
    get atSpot() { return !!run?.at; },
    get done() { return run?.done ?? null; },
    /** idle | packing | leaving | alarm | cornered */
    get state() { return run?.state ?? 'idle'; },
    get file() { return run?.file ?? null; },
    get temper() { return run?.temper ?? null; },
    get nerve() { return run?.nerve ?? NERVE.start; },
    get band() { return run ? band() : 'good'; },
    get bag() { return run ? Math.floor(run.bag) : 0; },
    get share() { return run ? run.bag / run.till : 0; },
    get alarm() { return run?.alarm ?? 0; },
    get told() { return !!run?.told; },
    /** The clerk is still filling the bag: taps count. */
    get packing() { return !!run && !run.closed; },
    get full() { return !!run && run.bag >= run.till; },

    start(file, { temper = 'calm', till, head = 0 }) {
      if (run) return false;
      run = {
        file, temper, till, state: 'packing', nerve: NERVE.start, bag: 0, alarm: head, t: 0, since: 0, storm: 0,
        trip: between(...ALARM.trip), jolt: between(2.5, 4.5), pressed: -Infinity,
        spots: TARGETS[file].spots ?? null, done: null, spot: null, at: false,
        closed: false, tripped: false, told: false, stormed: false, paid: false, left: false, events: [],
      };
      if (run.spots) { run.done = Object.fromEntries(Object.keys(run.spots).map(id => [id, 0])); run.spot = aim(); }
      return true;
    },

    press(now = run?.t) {
      if (!run || run.closed || now - run.pressed < NERVE.gap) return false;
      run.pressed = now;
      run.nerve = Math.min(100, run.nerve + CLERKS[run.temper].press);
      if (run.nerve >= NERVE.snap) trip();
      return true;
    },

    /** -> the things that just happened: 'full' | 'tell' | 'alarm' | 'cornered' | 'storm', and
     *  'done:<place>' in the bank. reach(id): do you stand at that place? */
    tick(dt, { inside = false, distance = 0, reach } = {}) {
      if (!run) return [];
      const clerk = CLERKS[run.temper];
      run.t += dt;
      if (!run.closed && (!inside || distance > (run.spots ? ROOM_AT : LEAVE_AT))) {
        run.closed = true;
        if (run.state === 'packing') run.state = 'leaving';
      }
      let grow = ALARM.closed;
      if (!run.closed) {
        run.nerve -= clerk.fall * dt;
        if ((run.jolt -= dt) <= 0) {
          run.jolt = between(2.5, 4.5);
          run.nerve += random() < 0.5 ? -clerk.jolt : clerk.jolt;
        }
        run.nerve = Math.max(0, Math.min(100, run.nerve));
        const now = band();
        grow = clerk.alarm * (now === 'low' ? ALARM.stall : now === 'high' ? ALARM.panic : ALARM.base + ALARM.bag * run.bag / run.till);
        // A panicked clerk throws the notes in; a stalling one does nothing.
        const pace = now === 'low' ? 0 : now === 'high' ? 1.4 : 1;
        if (run.spots) work(dt, pace, reach);
        else run.bag = Math.min(run.till, run.bag + run.till / TARGETS[run.file].seconds * pace * dt);
        if (run.bag >= run.till) {
          run.closed = true;
          if (run.state === 'packing') run.state = 'leaving';
          run.events.push('full');
        }
      }
      if (!run.tripped) {
        run.alarm += grow * dt;
        if (!run.told && run.alarm >= ALARM.tell) { run.told = true; run.events.push('tell'); }
        if (run.alarm >= run.trip) trip();
      } else {
        run.since += dt;
        if (run.state === 'alarm' && inside && (run.left || run.since >= ARRIVE)) {
          run.state = 'cornered';
          run.storm = 0;
          run.events.push('cornered');
        } else if (run.state === 'cornered' && !inside) run.state = 'alarm';
        else if (run.state === 'cornered' && !run.stormed && (run.storm += dt) >= STORM) {
          run.stormed = true;
          run.events.push('storm');
        }
      }
      return run.events.splice(0);
    },

    /** Out of the door. -> what you walked out with, once: { file, amount, alarmed } | null. */
    exit() {
      if (!run) return null;
      const out = run.paid ? null : { file: run.file, amount: Math.floor(run.bag), alarmed: run.tripped };
      run.paid = run.closed = true;
      // With the alarm on the shop stays hot until the stars are gone: going back in is no hiding place.
      if (run.tripped) { run.state = 'alarm'; run.left = true; run.storm = 0; }
      else run = null;
      return out;
    },

    /** The stars are gone, or you were arrested: it is over. */
    clear() { run = null; },
  };
}
