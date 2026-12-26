// Where another player is right now. Messages come late and unevenly, so everybody is drawn a moment
// in the past, between two known positions; a gap is bridged for a quarter of a second. Pure.
export const BEHIND = 180, BRIDGE = 250; // ms
const JUMP = 25;                         // m between two messages: a door or a clinic, not a walk
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export function createTrack() {
  let list = [], offset = Infinity, last = null;
  return {
    get last() { return last; },
    /** `at` is the sender's clock. The quickest message so far tells how far the two clocks are apart. */
    push(s, now) {
      if (last && s.at < last.at - 5000) { list = []; offset = Infinity; } // the sender started again
      offset = Math.min(offset + 0.5, now - s.at);
      if (last && s.at <= last.at && list.length) return;
      if (last && Math.hypot(s.x - last.x, s.z - last.z) > JUMP) list = [];
      last = s; list.push(s);
      if (list.length > 30) list.shift();
    },
    at(now) {
      if (!list.length) return null;
      const t = now - offset - BEHIND;
      while (list.length > 2 && list[1].at <= t) list.shift();
      const [a, b] = list;
      if (!b || t <= a.at) return { ...a, h: a.car?.h };
      const k = Math.min((t - a.at) / (b.at - a.at), 1 + BRIDGE / (b.at - a.at));
      const mix = (p, q) => p + (q - p) * k;
      return { ...b, x: mix(a.x, b.x), y: Math.max(0, mix(a.y, b.y)), z: mix(a.z, b.z), yaw: turn(a.yaw, b.yaw, Math.min(1, k)),
        h: b.car ? turn(a.car?.h ?? b.car.h, b.car.h, k) : undefined };
    },
  };
}
