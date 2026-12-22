// Glue between the pure wanted/police rules and the running game. game.js owns the world (camera,
// vehicle, respawn); this module owns the per-frame chase step so game.js only needs one call.
// Events emitted (via `events`): police:warn { officerId }, police:call { x, z }, police:pit { slow, damage }, police:busted.
// Everything that moves or arrests stays inside police.update, which tests may replace.
import { createIncident } from './police-incident.js';
import { CALL_FAR } from './police-rules.js';
import { setGait } from './street-life.js';

export function createWantedGame({ wanted, police, events, story, state, sfx = {}, clamp, onBusted,
  incident = createIncident(), words = keyboard => keyboard, ui = null }) {
  const eyes = new Map(), observers = [];
  let look = null, facing = null, crowd = 0, crowdWait = 0;

  const say = (text, kind = 'objective') => story.showNarrative(text, kind);

  // The officer who has noticed stops and turns to face the player until it is over.
  function release() {
    if (!facing) return;
    facing.duty = false;
    // A struck officer keeps the intent react() gave him and fights back.
    if (!facing.provoked) { facing.intent = 'return'; facing.remaining = 0; }
    facing = null;
  }
  function face(patrols, player, dt) {
    const view = incident.officerId === null ? null : patrols.find(v => v.id === incident.officerId);
    if (facing && (facing !== view || view.provoked || view.incapacitated)) release();
    if (!view || view.provoked || view.incapacitated || view.ticketing || !view.holder) return;
    facing = view; view.duty = true; view.intent = 'duty';
    const p = view.holder.position;
    view.holder.rotation.y = view.yaw = Math.atan2(player.x - p.x, player.z - p.z);
    setGait(view, 0, false, dt);
  }

  function apply(event) {
    if (event.type === 'warn') {
      events.emit('police:warn', { officerId: event.officerId });
      say('Officer: “Put it away.” ' + words('Press Q to holster.', 'Tap Holster.', 'Press Y to holster.'));
    } else if (event.type === 'comply') say('Officer: “Good. Keep it that way.”');
    else if (event.type === 'star') { wanted.addHeat(event.heat, 'warned'); say('Officer: “You were warned.”'); }
    else if (event.type === 'crime') wanted.addCrime(event.crime, { scale: event.scale });
    else if (event.type === 'heat') wanted.addHeat(event.heat, 'gunfire');
    else if (event.type === 'call') {
      wanted.addHeat(event.heat, 'call');
      look = { x: event.x, z: event.z };
      events.emit('police:call', { x: event.x, z: event.z });
      say(wanted.stars ? 'The call got through. The police know about it now.' : 'A patrol car is coming to look.');
    }
  }

  function draw(player) {
    if (!ui) return;
    const call = incident.call;
    ui.update({
      stars: wanted.stars, phase: incident.phase, notice: incident.notice, patience: incident.patience,
      calling: call ? call.progress : null,
      far: !!call && Math.hypot(player.x - call.x, player.z - call.z) > CALL_FAR,
    });
  }

  events.on?.('wanted:change', c => {
    if (c?.state === 'search' && c.prevState === 'pursuit') say('They lost you. Stay out of sight.');
  });
  // An arrest or a clinic wipes the whole run-in, and buys a moment without suspicion.
  for (const name of ['police:detained', 'police:flatlined']) events.on?.(name, () => { incident.excuse(10); release(); look = null; draw({ x: 0, z: 0 }); });

  return {
    /** A crime with its witness report -> 'seen' | 'reported' | 'none'. The stars may come later. */
    crime(details) {
      const { outcome, now } = incident.crime(details);
      if (now) wanted.addCrime(details.type, { scale: now.scale });
      return outcome;
    },
    shot: () => incident.shot(),
    get calling() { return incident.calling; },
    hush: () => incident.hush(),
    /** Behind a door: a call that was running still ends. Nobody can see in. */
    indoor(dt, player) {
      release();
      for (const event of incident.update(dt, { stars: wanted.stars, player })) apply(event);
      draw(player);
    },
    // env: { player:{x,z}, driving: vehicle|null, speed (m/s, on foot), inView(x,z), armed,
    //        patrols, civilians (pedestrian views), night 0..1, strict }
    update(dt, { player, driving, speed = 0, inView = () => false, obstacles = [], losBlocked = null,
      night = 0, armed = false, patrols = [], civilians = [], strict = false }) {
      const at = { x: player.x, z: player.z, speed: driving ? driving.speed : speed, driving: !!driving, health: state.health };
      if ((crowdWait -= dt) <= 0) {
        crowdWait = 0.5; crowd = 0;
        for (const v of civilians) {
          const p = v.holder?.position;
          if (p && !v.police && !v.incapacitated && Math.hypot(p.x - at.x, p.z - at.z) < 8) crowd++;
        }
      }
      observers.length = 0;
      for (const v of patrols) {
        const p = v.holder?.position;
        if (!p || v.incapacitated || Math.hypot(p.x - at.x, p.z - at.z) >= 50) continue;
        let o = eyes.get(v.id);
        if (!o) eyes.set(v.id, o = { id: v.id, wide: false });
        o.x = p.x; o.z = p.z; o.yaw = v.holder.rotation.y; observers.push(o);
      }
      for (const event of incident.update(dt, { stars: wanted.stars, player: at, armed, patrols: observers, vis: id => police.vis?.(id) || 0 })) apply(event);
      face(patrols, at, dt);
      const r = police.update(dt, {
        stars: wanted.stars, visible: inView, player: at, obstacles, losBlocked,
        night, crowd, armed: armed || incident.alert, patrols: observers, look, strict,
      });
      if (look?.done) look = null;
      wanted.update(dt, { seenByPolice: r.seen });
      for (const hit of r.pit) {
        if (driving) driving.speed *= hit.slow;
        // A PIT can hurt but never kills on its own: low HP is how the player gets detained instead.
        state.health = clamp(state.health - hit.damage, Math.min(5, state.health), 100);
        story.showNarrative('Police PIT maneuver · −' + hit.damage + ' HP');
        try { sfx.hurt?.(); } catch (e) { /* sound is optional */ }
        events.emit('police:pit', { slow: hit.slow, damage: hit.damage });
      }
      draw(at);
      if (r.busted) { events.emit('police:busted', { stars: wanted.stars }); onBusted(); }
      return r;
    },
  };
}
