// One police force for the whole crew, run by the host's game: it hunts whoever it is closest to and
// sends everybody the same cars, officers and helicopters. Other games only draw them (police-mirror.js).
import { shootersOf } from '../police-combat.js';
import { STAR_GRACE } from '../police-rules.js';
import { specOf } from '../vehicle-classes.js';

const EXCUSED = 20;      // s after an arrest or the clinic in which nobody hunts that player
const CHOOSE = 2, STAY = 12; // s between looks for a closer one, and how much closer (m) they must be
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * players: [{ id, x, z, yaw, v, hp, gun, car: { model, h } | null, ride, in, down }]
 * hit(id, damage, { kind, from, slow }), bust(id, fined), tell(id, text)
 */
export function createCrewPolice({ wanted, police, combat, air, hit, bust, tell }) {
  let target = 0, choose = 0, grace = 0, stars = 0, arrest = 0, blamed = 0;
  const excused = new Map();

  function pick(players) {
    const free = players.filter(p => !p.down && !p.in && !p.ride && !excused.has(p.id));
    const units = [...police.cruisers, ...police.officers.list.filter(o => o.state !== 'down')];
    const gap = p => (units.length ? Math.min(...units.map(u => far(u, p))) : p.id === blamed ? 0 : 50);
    const now = free.find(p => p.id === target);
    if (now && choose > 0) return now;
    choose = CHOOSE;
    const best = free.sort((a, b) => gap(a) - gap(b))[0];
    if (now && gap(best) > gap(now) - STAY) return now;
    target = best?.id ?? 0;
    return best ?? null;
  }
  function speak(p, line) {
    if (line.type === 'order') tell(p.id, p.car ? 'Officer: “Step out of the car.”' : 'Officer: “Stop. Hands where I can see them.”');
    else if (line.type === 'free') tell(p.id, 'You broke free.');
    else if (line.type === 'block') tell(p.id, 'Police car across your lane. Steer round it.');
  }

  function update(dt, players, { obstacles = [], losBlocked, night = 0, patrols = [] }) {
    choose -= dt; grace = Math.max(0, grace - dt);
    for (const [id, left] of excused) if (left > dt) excused.set(id, left - dt); else excused.delete(id);
    if (wanted.stars > stars) grace = STAR_GRACE;
    stars = wanted.stars; arrest = 0;
    const p = pick(players);
    if (!p) { // everybody is indoors, down or in custody: nobody to see
      if (police.count || police.officers.list.length) police.clear();
      air.clear(); combat.reset();
      wanted.update(dt, { seenByPolice: false });
      return;
    }
    const spec = p.car ? specOf(p.car) : null, armed = !!p.gun && !p.car;
    const at = { x: p.x, z: p.z, y: 0, speed: p.v, driving: !!p.car, health: p.hp, heading: p.car?.h, model: p.car?.model, top: spec?.top ?? 0,
      armed, yields: stars > 0 && !armed && Math.abs(p.v) < 0.5 };
    // Cars arrive where none of the crew is looking.
    const visible = (x, z) => players.some(q => { const d = far(q, { x, z }); return d < 90 && ((x - q.x) * Math.sin(q.yaw) + (z - q.z) * Math.cos(q.yaw)) / (d || 1) > 0.4; });
    const sky = air.update(dt, { stars, player: at, losBlocked, radio: !!police.seen });
    if (sky.lost) tell(p.id, 'The helicopter lost you. Get away from the light and stay out of sight.');
    const r = police.update(dt, { stars, player: at, visible, losBlocked, obstacles, night, armed, patrols, hold: grace > 0 });
    wanted.update(dt, { seenByPolice: r.seen || sky.seen });
    arrest = r.arrest || 0;
    for (const line of r.say || []) speak(p, line);
    for (const shot of sky.shots) hit(p.id, shot.hit ? shot.damage : 0, { kind: 'shot', from: shot.from });
    for (const s of r.stun || []) hit(p.id, Math.max(0, Math.min(s.hp, p.hp - s.floor)), { kind: 'stun', from: { x: p.x, y: 1, z: p.z } });
    for (const s of r.pit) hit(p.id, Math.min(s.damage, Math.max(0, p.hp - 5)), { kind: 'pit', from: { x: s.cruiser.x, y: 1, z: s.cruiser.z }, slow: s.slow });
    if (stars >= 2 && !at.yields) {
      const fire = combat.update(dt, { stars, officers: shootersOf(police.officers.list), player: at, losBlocked });
      for (const shot of fire.shots) hit(p.id, shot.hit ? shot.damage : 0, { kind: 'shot', from: { x: shot.from.x, y: 1.35, z: shot.from.z } });
    } else combat.reset();
    if (r.outcome) {
      if (r.outcome === 'fined') wanted.reset('reset');
      bust(p.id, r.outcome === 'fined');
      excuse(p.id);
    }
  }
  /** Out of the chase for a while; the rest of the crew is still in it. */
  function excuse(id) { excused.set(id, EXCUSED); if (target === id) { target = 0; choose = 0; } arrest = 0; }
  const n = v => Math.round(v * 100) / 100;
  return {
    update, excuse,
    blame(id) { blamed = id; },
    clear() { police.clear(); air.clear(); combat.reset(); target = arrest = 0; excused.clear(); },
    get target() { return target; }, get arrest() { return arrest; },
    /** What the others need to see the same thing. */
    message: () => ({ t: 'pol', heat: n(wanted.heat), unseen: n(wanted.unseenFor), target, arrest: n(arrest),
      cars: police.cruisers.map(c => ['c' + c.id, n(c.x), n(c.z), n(c.heading)]),
      cops: police.officers.list.map(o => [String(o.id), n(o.x), n(o.z), n(o.yaw), n(o.pace || 0), o.state === 'down' ? 1 : 0]),
      helis: air.helicopters.map(h => ['h' + h.id, n(h.x), n(h.y), n(h.z), n(h.heading)]) }),
    /** A crewmate hit an officer: their game counted the crime, here he takes the damage. */
    wound(id, damage) {
      const o = police.officers.list.find(q => String(q.id) === id), v = o?.view;
      if (!v || v.incapacitated) return;
      v.health = Math.max(0, (v.health ?? 100) - damage); v.flinch = 0.28; v.provoked = true;
      if (!v.health) { v.dead = v.incapacitated = true; }
    },
  };
}
