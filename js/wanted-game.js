// Glue between the pure wanted/police rules and the running game. game.js owns the world (camera,
// vehicle, respawn); this module owns the per-frame chase step so game.js only needs one call.
// Events emitted (via `events`): police:warn { officerId }, police:order { inCar }, police:call { x, z }, police:pit { slow, damage }, police:busted.
// Everything that moves or arrests stays inside police.update, which tests may replace.
import { createIncident } from './police-incident.js';
import { CALL_FAR, ENTER_GRACE, INCIDENT_SECONDS, RESUME_CALM, SCENE_RADIUS, SCENE_SECONDS, STAR_GRACE, spotFine } from './police-rules.js';
import { nounOf, specOf } from './vehicle-classes.js';
import { detainedFine, isWantedReset } from './wanted-system.js';

export function createWantedGame({ wanted, police, events, story, state, sfx = {}, clamp, onBusted, onFined = onBusted, godMode = () => false,
  incident = createIncident(), words = keyboard => keyboard, ui = null }) {
  const eyes = new Map(), observers = [];
  let look = null, crowd = 0, crowdWait = 0, strictNow = false;
  let grace = 0, wasDriving = false, sceneWait = SCENE_SECONDS, yields = false;
  let hidden = 0, toldLost = false, pulseSaid = 0;
  let ride = null; // what the player drives
  // Who is stopped in a car hears "car", whatever make; a truck, a bus or a motorcycle is called what it is.
  const rideName = () => (specOf(ride).tight || ride?.model === 'Bike' ? nounOf(ride) : 'car');
  let hurt = false, hurtAge = 0, calm = 0, resumed = false;

  const say = (text, kind = 'objective') => story.showNarrative(text, kind);

  // The officer who has noticed a drawn weapon: police-officers.js turns him round and walks him up.
  const suspect = () => (incident.officerId === null ? null : { id: incident.officerId, approach: incident.phase === 'warned' });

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

  function speak(line) {
    if (line.type === 'order') {
      events.emit('police:order', { inCar: line.inCar });
      say(hurt ? (line.inCar ? `Officer: “${ride?.model === 'Bike' ? 'Off' : 'Out of'} the ${rideName()}. You hurt someone.”` : 'Officer: “Stop. You hurt someone. Do not run.”')
        : line.inCar ? `Officer: “${ride?.model === 'Bike' ? 'Get off' : 'Step out of'} the ${rideName()}.”` : 'Officer: “Stop. Hands where I can see them.”');
    } else if (line.type === 'free') say('You broke free.');
    else if (line.type === 'block') say('Police car across your lane. Steer round it.');
    // The sign over the officer shows every pulse; the words come once in a while.
    else if (line.type === 'charge' && pulseSaid <= 0) { pulseSaid = 12; say('Stun pulse charging. Get behind something.'); }
  }

  function draw(player, arrest = 0) {
    if (!ui) return;
    const call = incident.call;
    ui.update({
      stars: wanted.stars, phase: incident.phase, notice: incident.notice, patience: incident.patience,
      arrest, fine: wanted.stars === 1 && !strictNow ? spotFine(state.money ?? Infinity, hurt)
        : detainedFine(state.money ?? 0, wanted.stars), custody: wanted.stars > 1 || strictNow,
      driving: !!player.driving, heard: incident.heard,
      calling: call ? call.progress : null,
      far: !!call && Math.hypot(player.x - call.x, player.z - call.z) > CALL_FAR,
    });
  }

  events.on?.('wanted:change', c => {
    if (c?.prev > 0 && c.stars === 0 && !isWantedReset(c.reason)) say('You lost them. The police have given up.');
    if (c?.stars > c?.prev) grace = STAR_GRACE;
    if (c?.stars === 0 && c?.prev > 0) hurt = false; // the sheet is clean again
    if (c?.reason === 'resume') resumed = true; // Continue in the middle of a hunt
    // A silent alarm brings crews to the place, not to somebody they can see: they comb it first.
    if (c?.reason === 'heist-alarm') sceneWait = 0;
  });
  // A fine, an arrest or a clinic wipes the whole run-in, and buys a moment without suspicion.
  for (const name of ['police:fined', 'police:detained', 'police:flatlined']) events.on?.(name, () => { incident.excuse(10); look = null; grace = 0; sceneWait = SCENE_SECONDS; yields = false; hurt = false; calm = 0; draw({ x: 0, z: 0 }); });

  return {
    /** A crime with its witness report -> 'seen' | 'reported' | 'none'. The stars may come later. */
    crime(details) {
      const { outcome, now } = incident.crime(details);
      // Hurting somebody costs more, and the officers say so before they lay a hand on you.
      if (outcome !== 'none' && ['assault', 'assault-officer', 'death'].includes(details.type)) {
        hurtAge = 0;
        if (!hurt) { hurt = true; police.officers?.warn?.(); grace = Math.max(grace, STAR_GRACE); }
      }
      if (now) wanted.addCrime(details.type, { scale: now.scale });
      return outcome;
    },
    shot: () => incident.shot(),
    /** Somebody was hurt in this run-in: a fine on the spot is higher. */
    get hurt() { return hurt; },
    get calling() { return incident.calling; },
    /** Standing still, or stopped in a car, with nothing in hand: officers detain, they do not stun. */
    get yields() { return yields; },
    hush: () => incident.hush(),
    /** Behind a door: a call that was running still ends. Nobody can see in. */
    indoor(dt, player, arrest = 0) {
      for (const event of incident.update(dt, { stars: wanted.stars, player })) apply(event);
      draw(player, arrest);
    },
    // env: { player:{x,z}, driving: vehicle|null, speed (m/s, on foot), inView(x,z), armed,
    //        patrols, civilians (pedestrian views), night 0..1, strict }
    update(dt, { player, driving, speed = 0, inView = () => false, obstacles = [], losBlocked = null,
      night = 0, armed = false, patrols = [], civilians = [], strict = false, seenByAir = false }) {
      const at = { x: player.x, z: player.z, speed: driving ? driving.speed : speed, driving: !!driving, health: state.health, heading: driving?.heading, model: driving?.model, top: driving ? specOf(driving).top : 0, armed };
      strictNow = strict; ride = driving;
      if ((crowdWait -= dt) <= 0) {
        crowdWait = 0.5; crowd = 0;
        for (const v of civilians) {
          const p = v.holder?.position;
          if (p && !v.police && !v.incapacitated && Math.hypot(p.x - at.x, p.z - at.z) < 8) crowd++;
        }
      }
      if (at.driving && !wasDriving) grace = Math.max(grace, ENTER_GRACE);
      wasDriving = at.driving;
      grace = Math.max(0, grace - dt);
      if (hurt && !wanted.stars && !incident.calling && (hurtAge += dt) > INCIDENT_SECONDS) hurt = false;
      if (resumed) { resumed = false; calm = RESUME_CALM; grace = Math.max(grace, RESUME_CALM); police.regroup?.(at, wanted.stars, inView); }
      calm = Math.max(0, calm - dt);
      observers.length = 0;
      for (const v of patrols) {
        const p = v.holder?.position;
        if (!p || v.incapacitated || Math.hypot(p.x - at.x, p.z - at.z) >= 50) continue;
        if (calm > 0) continue; // the hunt has only just been taken up: the nearest one has not noticed yet
        let o = eyes.get(v.id);
        if (!o) eyes.set(v.id, o = { id: v.id, wide: false, view: v });
        o.x = p.x; o.z = p.z; o.yaw = v.holder.rotation.y; observers.push(o);
      }
      // An officer who got out to look round notices a weapon like any patrol does.
      const watching = [...observers, ...(police.officers?.list || []).filter(o => o.kind === 'crew' && o.state !== 'down')];
      for (const event of incident.update(dt, { stars: wanted.stars, player: at, armed, patrols: watching, vis: id => police.vis?.(id) || 0 })) apply(event);
      // Standing still, or stopped in a car, with nothing in hand.
      yields = wanted.stars > 0 && !armed && Math.abs(at.speed) < 0.5;
      at.yields = yields; pulseSaid -= dt;
      const r = police.update(dt, {
        stars: wanted.stars, visible: inView, player: at, obstacles, losBlocked,
        night, crowd, armed: armed || incident.alert, patrols: observers, look, strict,
        suspect: suspect(), hold: grace > 0,
      });
      if (seenByAir) r.seen = true;
      if (look?.done) look = null;
      // Standing at an alarm while they close in is not an escape: the unseen clock waits a while.
      const scene = police.lastKnown;
      if (!r.seen && wanted.stars >= 2 && scene && sceneWait < SCENE_SECONDS
        && Math.hypot(at.x - scene.x, at.z - scene.z) < SCENE_RADIUS) sceneWait += dt;
      else wanted.update(dt, { seenByPolice: r.seen });
      // Said once it holds: a glimpse a moment later would make it untrue at once.
      hidden = wanted.state === 'search' ? hidden + dt : 0;
      if (wanted.state !== 'search') toldLost = false;
      else if (hidden > 1.5 && !toldLost) { toldLost = true; say('They lost you. Stay out of sight.'); }
      for (const line of r.say || []) speak(line);
      for (const pulse of r.stun || []) {
        if (godMode()) continue;
        // A stun never puts the player down: low health only makes the arrest quicker.
        const left = Math.max(Math.min(pulse.floor, state.health), state.health - pulse.hp);
        if (left < state.health) story.showNarrative('Stun pulse · −' + Math.round(state.health - left) + ' HP');
        state.health = left;
        try { sfx.hurt?.(); } catch (e) { /* sound is optional */ }
      }
      for (const hit of r.pit) {
        if (driving) driving.speed *= hit.slow;
        // A PIT can hurt but never kills on its own: low HP is how the player gets detained instead.
        state.health = clamp(state.health - hit.damage, Math.min(5, state.health), 100);
        story.showNarrative((hit.block ? 'You clipped the police car' : 'Police PIT maneuver') + ' · −' + hit.damage + ' HP');
        try { sfx.hurt?.(); } catch (e) { /* sound is optional */ }
        events.emit('police:pit', { slow: hit.slow, damage: hit.damage });
      }
      const outcome = r.outcome || (r.busted ? 'detained' : null);
      draw(at, r.arrest || 0);
      if (outcome === 'detained') { events.emit('police:busted', { stars: wanted.stars }); onBusted(); }
      else if (outcome === 'fined') onFined();
      return r;
    },
  };
}
