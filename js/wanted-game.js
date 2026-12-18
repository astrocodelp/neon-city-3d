// Glue between the pure wanted/police rules and the running game. game.js owns the world (camera,
// vehicle, respawn); this module owns the per-frame chase step so game.js only needs one call.
// Events emitted (via `events`): police:pit { slow, damage }, police:busted.
export function createWantedGame({ wanted, police, events, story, state, sfx = {}, clamp, onBusted }) {
  return {
    // env: { player:{x,z}, driving: vehicle|null, speed (m/s, on foot), inView(x,z) }
    update(dt, { player, driving, speed = 0, inView = () => false, obstacles = [], losBlocked = null }) {
      const r = police.update(dt, {
        stars: wanted.stars, visible: inView,
        player: { x: player.x, z: player.z, speed: driving ? driving.speed : speed, driving: !!driving, health: state.health },
        obstacles, losBlocked,
      });
      wanted.update(dt, { seenByPolice: r.seen });
      for (const hit of r.pit) {
        if (driving) driving.speed *= hit.slow;
        // A PIT can hurt but never kills on its own: low HP is how the player gets detained instead.
        state.health = clamp(state.health - hit.damage, Math.min(5, state.health), 100);
        story.showNarrative('Police PIT maneuver · −' + hit.damage + ' HP');
        try { sfx.hurt?.(); } catch (e) { /* sound is optional */ }
        events.emit('police:pit', { slow: hit.slow, damage: hit.damage });
      }
      if (r.busted) { events.emit('police:busted', { stars: wanted.stars }); onBusted(); }
      return r;
    },
  };
}
