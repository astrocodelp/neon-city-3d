// Minimal synchronous event bus. game.js emits gameplay moments; optional systems
// (audio, radio, cinematics) subscribe without game.js knowing about them.
// A listener that throws is isolated so presentation can never break gameplay.
//
// Events emitted by game.js:
//   game:start                      the player entered the city (first gesture already happened)
//   heist:accept        heist       a contract was accepted (journal or dialogue)
//   heist:<type>        result      heists.js result: stage-complete | heist-complete | failed | interrupted
//   heist:abandon     { heist }     the player dropped the active contract (journal or job board)
//   crime               { type, witnessed, reported }  vehicle-theft | assault | assault-officer | death | ped-hit
//   weapon:fire         result      combat.fire() result ({ ok, hit, incapacitated })
//   weapon:swing        result      the same for a bat, a pipe or brass knuckles, plus weight. Not a shot: nobody hears it
//   weapon:reload
//   weapon:empty        the trigger on an empty gun
//   shot:heard          { gun, where }  somebody else fired; where: heard() in js/gunshot.js
//   vehicle:collision   { type, impact, zone, vehicle, car? }   impact speed in m/s; zone front, rear, left or right; car is the other one, if any
//   vehicle:person      { impact, x, z }    the player's car ran into somebody, who will get up again (js/pedestrian-impact.js)
//   wanted:change      { stars, prev, state, prevState, heat, reason }  stars or pursuit/search/clear state moved
//   police:warn        { officerId }      an officer told the player to put the weapon away
//   police:call        { x, z }           a witness got through to the police about a crime there
//   police:pit         { slow, damage }   a cruiser PIT contact hurt the player's car
//   police:busted      { stars }          arrest rule met (then police:detained)
//   police:detained    { fine }           DETAINED: fined, released at the South Precinct
//   police:flatlined   (none)             FLATLINED: player HP hit 0, woke in the clinic
//   run:new            { slot }           a game without progress began
//   job:start           job         a street job began (js/jobs-ui.js)
//   job:end             result      a street job finished, failed or was abandoned
//   vehicle:enter       { vehicle, stolen }  the player is now in the driver seat
//   vehicle:exit        { vehicle }          the player is on foot again (also after an arrest)
//   story:choice        { heist, memory }  an answer to a fixer that the contract will remember
//   holdup:start        { file }            holdup:alarm        { file }
//   holdup:end          { file, shop, amount, clean }
//   call:stopped        {}                  clip:posted         { type }
// A hold-up emits holdup:* and never `crime`: every crime plays a dispatch line.
//
// Reserved: nothing emits these yet. Use these names and details; do not add others.
//   police:order        { inCar }           police:fined        { amount }
//   story:prologue      { reason }
//   story:call          { id }              story:ending        { id }
//   secret:found        { id, n, total }
//   loot:stash          {}                  loot:sold           { amount, to }
//   flow:near           { police, gap, x, z }   flow:slide      { seconds }
//   flow:bank           { pay, steps }      flow:lost           (none)
//   phone:message       { from }            phone:post          { id }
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
