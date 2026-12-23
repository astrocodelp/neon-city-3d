// The witness on the phone made visible: who it is, and how the call can be stopped on the spot.
// Pure: views are the crowd's own objects, walls and streets are asked of the caller.
export const CALLER = { radius: 24, reach: 3.5, gap: 40, bribe: 40 };
const spot = view => (view.holder ?? view.obj)?.position;

/** The nearest person who saw it and is free to hold a phone, or null. */
export function pickCaller(peds, at, { lineOfSight = () => true, onStreet = () => false } = {}) {
  let best = null, least = CALLER.radius;
  for (const view of peds) {
    const p = spot(view);
    if (!p || view.intent || view.police || view.duty || view.incapacitated || view.provoked || view.ticketing
      || view.hostile > 0 || (view.health ?? 100) < 100 || onStreet(p)) continue;
    const d = Math.hypot(p.x - at.x, p.z - at.z);
    if (d < least && lineOfSight(at, p)) { best = view; least = d; }
  }
  return best;
}

export function createCaller() {
  let view = null, type = null, fatal = false, wait = 0;
  // Somebody who was hit or scared off meanwhile keeps what they are doing now.
  const release = () => {
    if (view?.intent === 'film') view.intent = 'return';
    view = null;
  };
  return {
    get view() { return view; },
    /** Still standing there with the phone up: the only time they can be stopped. */
    get active() { return view?.intent === 'film'; },
    get type() { return type; },
    /** A death during the call: nobody takes money for that. */
    get fatal() { return fatal; },

    /** A crime that a witness is calling in. */
    offer(crime, peds, at, ctx) {
      if (view) { fatal ||= crime === 'death'; return null; }
      if (wait > 0) return null;
      view = pickCaller(peds, at, ctx);
      if (!view) return null;
      Object.assign(view, { intent: 'film', remaining: 12 });
      wait = CALLER.gap;
      type = crime;
      fatal = crime === 'death';
      return view;
    },

    /** calling: the police still wait for this call. */
    tick(dt, { calling }) {
      wait = Math.max(0, wait - dt);
      if (view && (!calling || view.incapacitated)) release();
    },

    /** The call got through. -> the crime to post a clip of, or null. */
    landed() {
      const clip = view?.intent === 'film' ? type : null;
      release();
      return clip;
    },

    /** armed | money in your pocket -> what stopping costs, or why it cannot be done. */
    offerFor({ armed, money }) {
      if (armed) return { how: 'scare' };
      if (fatal) return { how: 'no', why: 'They will not take money for this.' };
      return money < CALLER.bribe ? { how: 'no', why: `They want $${CALLER.bribe}.` } : { how: 'pay', cost: CALLER.bribe };
    },

    /** You stopped it: paid, they walk back; scared, they drop the phone and run. */
    stop({ scared = false } = {}) {
      if (view && scared) Object.assign(view, { intent: 'run', remaining: 6 });
      release();
    },

    reset() { release(); wait = 0; },
  };
}
