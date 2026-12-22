// One run-in with the police, before and around the stars: an officer notices a drawn weapon and
// warns first, hits on one person count less each time, and a witness needs time on the phone.
// Pure: what an officer sees comes in as vis(id). wanted-system.js still owns the heat.
import {
  CALL, CALL_FAR, INCIDENT_SECONDS, PATIENCE, REACTION, TEMPER, WARNING_HEAT, between, callHeat, crimeScale,
} from './police-rules.js';

const CURIOUS = 25, WARN = 60, CAP = 90;
const HEARD = 45;          // m a shot carries, through walls too
const GRACE = 1.2;         // s after a warning in which shots do not count: time to read it
const HOLSTER = 1;         // s holstered that satisfies the officer
const LOST = 4;            // s out of his sight that makes him give up

export function createIncident({ random = Math.random } = {}) {
  const temper = new Map(), hits = new Map(), queue = [];
  let notice = 0, phase = 'calm', officerId = null, call = null;
  let shots = 0, shotAge = 99, quiet = 0, excused = 0, stars = 0, heatWait = 0;
  let patience = 0, patienceOf = 1, sinceWarn = 0, holstered = 0, unseen = 0, watch = 0, heardFor = 0;

  const calm = () => { phase = 'calm'; officerId = null; notice = 0; };
  function temperOf(id) {
    if (!temper.has(id)) temper.set(id, between(random, ...TEMPER));
    return temper.get(id);
  }
  function warn(id, seconds, events) {
    phase = 'warned'; officerId = id; notice = WARN;
    patience = patienceOf = seconds; sinceWarn = holstered = unseen = 0;
    events.push({ type: 'warn', officerId: id });
  }

  /** Every shot that leaves the gun, hit or miss. */
  function shot() { shots++; shotAge = 0; }

  /**
   * A crime with its witness report. `now` is set when it counts on this same frame; a seen crime
   * against a person waits for the officer to react, and a civilian has to make a call.
   */
  function crime({ type, report, x = 0, z = 0, targetId = null, officer = type === 'assault-officer' }) {
    quiet = 0;
    const before = hits.get(targetId) || 0;
    const scale = crimeScale({ type, officer, hits: before });
    if (targetId !== null && (type === 'assault' || type === 'assault-officer')) hits.set(targetId, before + 1);
    if (report.seen) {
      if (type === 'vehicle-theft' || officer) return { outcome: 'seen', now: { scale } };
      queue.push({ type, scale, left: between(random, ...REACTION) });
      return { outcome: 'seen', now: null };
    }
    if (!report.reported) {
      if (type === 'death' && targetId !== null && call?.victim === targetId) call = null; // the only caller was the person who died
      return { outcome: 'none', now: null };
    }
    // Only one witness to a wound: that is the wounded person.
    const victim = report.witnesses === 1 ? targetId : null;
    if (!call) { const total = between(random, ...CALL); call = { heat: 0, left: total, total, x, z, victim }; }
    else if (call.victim !== victim) call.victim = null;
    call.heat += callHeat(type, scale);
    return { outcome: 'reported', now: null };
  }

  /** patrols: officers on foot nearby [{ id, x, z }]; vis(id) 0..1 is what each of them sees. */
  function update(dt, { stars: level = 0, player, armed = false, patrols = [], vis = () => 0 }) {
    const events = [];
    if (stars > 0 && level === 0) hits.clear();
    stars = level;
    quiet += dt; shotAge += dt; heatWait -= dt;
    excused = Math.max(0, excused - dt);
    if (quiet > INCIDENT_SECONDS) hits.clear();
    const fired = shots; shots = 0;
    heardFor = Math.max(0, heardFor - dt);

    for (let i = 0; i < queue.length; i++) {
      const q = queue[i];
      if ((q.left -= dt) > 0) continue;
      queue.splice(i--, 1);
      events.push({ type: 'crime', crime: q.type, scale: q.scale });
    }
    if (call && (call.left -= dt) <= 0) {
      const far = Math.hypot(player.x - call.x, player.z - call.z) > CALL_FAR;
      events.push({ type: 'call', heat: call.heat * (far ? 0.5 : 1), x: call.x, z: call.z });
      call = null;
    }

    // Hunted already: no more warnings, and more gunfire in front of them only adds to it.
    if (level > 0) {
      calm();
      if (fired && heatWait <= 0 && patrols.some(p => vis(p.id) > 0)) { heatWait = 2; events.push({ type: 'heat', heat: 4 }); }
      return events;
    }
    if (excused > 0) { calm(); return events; }

    let best = 0, second = 0, bestId = null, heardId = null, near = HEARD;
    for (const p of patrols) {
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      if (d < near) { near = d; heardId = p.id; }
      const v = vis(p.id);
      if (v <= 0) continue;
      const score = v * temperOf(p.id);
      if (score > best) { second = best; best = score; bestId = p.id; } else second = Math.max(second, score);
    }
    const total = best + 0.25 * second, seen = bestId !== null;

    if (phase === 'warned') {
      const officer = patrols.find(p => p.id === officerId);
      if (!officer) { calm(); return events; }
      sinceWarn += dt;
      const watched = vis(officerId) > 0;
      let out = fired && sinceWarn > GRACE && (watched || Math.hypot(officer.x - player.x, officer.z - player.z) < HEARD);
      if (!out && !armed) {
        holstered = fired ? 0 : holstered + dt;
        if (holstered >= HOLSTER) { phase = 'watching'; watch = 6; events.push({ type: 'comply' }); }
      } else if (!out) {
        holstered = 0;
        if (watched) { unseen = 0; out = (patience -= dt) <= 0; }
        else if ((unseen += dt) >= LOST) { calm(); events.push({ type: 'lost' }); }
      }
      if (out) { calm(); events.push({ type: 'star', heat: WARNING_HEAT }); }
      return events;
    }
    if (phase === 'watching') {
      watch -= dt; notice = Math.max(0, notice - 20 * dt);
      if (armed && seen) warn(bestId, 2.5, events);
      else if (watch <= 0) calm();
      return events;
    }

    if (armed && seen) notice += 22 * dt * total;
    if (fired && seen) notice += 30 * total * fired;
    else if (fired && heardId !== null) { notice += 14 * fired; heardFor = 2; }
    if (!(armed && seen) && !fired) notice -= 12 * dt;
    notice = Math.max(0, Math.min(CAP, notice));

    if (notice >= WARN && seen) warn(bestId, between(random, ...PATIENCE), events);
    else if (notice >= CURIOUS) {
      const id = bestId ?? heardId ?? officerId;
      if (phase !== 'curious' || officerId !== id) events.push({ type: 'curious', officerId: id });
      phase = 'curious'; officerId = id;
    } else { phase = 'calm'; officerId = null; }
    return events;
  }

  function clear() { queue.length = 0; hits.clear(); call = null; heardFor = 0; shots = 0; shotAge = 99; excused = 0; stars = 0; calm(); }
  /** After a fine or a release: nothing pending, and no suspicion for a while. */
  function excuse(seconds) { clear(); excused = seconds; }
  /** Stops a running phone call. False when nobody is calling. */
  function hush() { if (!call) return false; call = null; return true; }

  return {
    shot, crime, update, clear, excuse, hush,
    get notice() { return notice; },
    /** A shot somebody heard but did not see, for two seconds. */
    get heard() { return heardFor > 0; },
    get phase() { return phase; },
    get officerId() { return officerId; },
    get patience() { return phase === 'warned' ? Math.max(0, patience / patienceOf) : 0; },
    get calling() { return !!call; },
    get call() { return call ? { x: call.x, z: call.z, progress: 1 - Math.max(0, call.left) / call.total } : null; },
    /** Worth looking at: a recent shot or somebody watching. Keeps the sight tests running. */
    get alert() { return shotAge < 3 || phase !== 'calm'; },
  };
}
