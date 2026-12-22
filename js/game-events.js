// Minimal synchronous event bus. game.js emits gameplay moments; optional systems
// (audio, radio, cinematics) subscribe without game.js knowing about them.
// A listener that throws is isolated so presentation can never break gameplay.
//
// Events emitted by game.js:
//   game:start                      the player entered the city (first gesture already happened)
//   heist:accept        heist       a contract was accepted (journal or dialogue)
//   heist:<type>        result      heists.js result: stage-complete | heist-complete | failed | interrupted
//   heist:abandon     { heist }     the player dropped the active contract (journal or job board)
//   crime               { type }    vehicle-theft | assault | assault-officer | death
//   weapon:fire         result      combat.fire() result ({ ok, hit, incapacitated })
//   weapon:reload
//   vehicle:collision   { type, impact }   impact speed in m/s
//   wanted:change      { stars, prev, state, prevState, heat, reason }  stars or pursuit/search/clear state moved
//   police:pit         { slow, damage }   a cruiser PIT contact hurt the player's car
//   police:busted      { stars }          arrest rule met (then police:detained)
//   police:detained    { fine }           DETAINED: fined, released at the South Precinct
//   police:flatlined   (none)             FLATLINED: player HP hit 0, woke in the clinic
//   job:start           job         a street job began (js/jobs-ui.js)
//   job:end             result      a street job finished, failed or was abandoned
//
// core-feel (js/fx/juice.js) subscribes to weapon:fire and vehicle:collision for camera shake and the
// hitmarker, and polls state for damage, money and driving speed, so it needs no extra events.
export function createGameEvents() {
  const listeners = new Map();
  return {
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
      return () => listeners.get(name)?.delete(fn);
    },
    emit(name, payload) {
      for (const key of [name, '*']) {
        for (const fn of listeners.get(key) || []) {
          try { fn(payload, name); } catch (e) { console.warn('event listener failed', name, e); }
        }
      }
    },
  };
}
