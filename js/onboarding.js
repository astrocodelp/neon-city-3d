// First 90 seconds (P1-6): PLAY auto-accepts the first contract, and one contextual hint line
// replaces the long key list. Pure functions; game.js only supplies the numbers.
import { HEISTS } from './heists.js';

// The contract PLAY accepts for a brand-new player: Mara's (the first in js/heists.js).
// Nothing is accepted for a returning player: a heist is already active, any contract has
// progress or has been paid, or the save shows earlier attempts.
export function autoAcceptTarget({ heists = HEISTS, get, activeId = null } = {}) {
  if (activeId || !heists.length || typeof get !== 'function') return null;
  for (const h of heists) {
    const p = get(h.id);
    if (!p || p.status !== 'available' || p.attempt > 0 || p.rewarded > 0 || p.failures > 0) return null;
  }
  return heists[0];
}

export const HINT_WINDOW_S = 200;   // hints stop after this many seconds of play
const FAST = 8;                      // m/s

// One short line for the player's current situation, or null. Text uses [X] for a key cap.
// ctx: { started, panelOpen, indoor, driving, speed, moved, looked, hasContract, nearObjective,
//        elapsed (seconds since PLAY), weapon, touch, pad, walked (has gone a fair way, or driven),
//        busy, stageKind, atDoor, barred (police refuse the door), block (heists.block), wantedState, firstContract }
export function hintFor(ctx = {}) {
  const { started, panelOpen, indoor, driving, speed = 0, moved, hasContract, nearObjective, elapsed = 0, touch = false } = ctx;
  const { busy, stageKind, atDoor, barred, block, wantedState, firstContract } = ctx;
  // Until the first contract is done, its own steps keep their hints past the window.
  const late = elapsed > HINT_WINDOW_S;
  if (!started || panelOpen || indoor || (late && !(firstContract && hasContract))) return null;
  if (atDoor && barred && !busy) return 'Lose the police before going inside';
  if (ctx.pad) return padHint(ctx, late);
  if (busy) return 'Stay in the ring until the bar fills';
  if (atDoor) {
    if (driving) return touch ? 'Park, tap Use / Car to get out, then tap Enter' : 'Park, press [E] to get out, then go inside';
    return touch ? 'Tap Enter, then tap Task' : 'Press [E] to go inside, then [R] at the task';
  }
  if (block === 'need-car') return 'The getaway needs a car · follow the gold route to one';
  if (block === 'on-foot') return 'Park and get out to do this step';
  if (block === 'wanted') return wantedState === 'search' ? 'Stay hidden until the stars clear' : 'Break line of sight to lose the police';
  if (block === 'moving') return touch ? 'Tap Jump / Brake to stop in the gold ring' : '[Space] brake to a stop in the gold ring';
  if (hasContract && nearObjective) return touch ? 'Tap Use / Car at the marker' : 'Press [E] at the marker';
  if (stageKind === 'getaway') {
    if (!driving) return 'Get a car for the getaway · follow the gold route';
    if (wantedState && wantedState !== 'clear') return 'Lose every star before you stop in the gold ring';
  }
  if (driving) {
    if (Math.abs(speed) > FAST) return hasContract ? (touch ? 'Follow the gold chevrons · tap Jump / Brake' : 'Follow the gold chevrons · [Space] brake') : null;
    if (late) return null;
    return touch
      ? 'Left stick drives · right stick steers · Jump / Brake stops · Use / Car exits'
      : '[W] accelerate · [S] reverse · [A][D] steer · [Space] brake · [E] exit';
  }
  if (!moved) return touch
    ? 'Left stick moves, push fully to run · right stick looks · follow the gold route'
    : '[W][A][S][D] walk · mouse or arrow keys look · follow the gold route';
  // Whoever has walked a while or driven knows how: the long walking line has had its say.
  if (ctx.walked && hasContract && !nearObjective) return null;
  if (hasContract && !nearObjective) return elapsed < 60
    ? (touch
      ? 'Follow the gold route to the marker · a parked car is faster: walk up and tap Use / Car'
      : 'Follow the gold route to the marker · a parked car is faster: walk up and press [E]')
    : (touch
      ? 'Follow the gold route · open Heists for contracts · open Pause for controls'
      : 'Follow the gold route · [H] Heists · [F1] all controls');
  return touch ? 'Open Heists for contracts · open Pause for controls' : '[H] Heists · [F1] all controls';
}

// The same situations for a controller (js/gamepad.js).
function padHint({ driving, speed = 0, moved, walked, hasContract, nearObjective, elapsed = 0, busy, stageKind, atDoor, block, wantedState }, late) {
  if (busy) return 'Stay in the ring until the bar fills';
  if (atDoor) return driving ? 'Park, press [A] to get out, then go inside' : 'Press [A] to go inside, then [A] at the task';
  if (block === 'need-car') return 'The getaway needs a car · follow the gold route to one';
  if (block === 'on-foot') return 'Park and get out to do this step';
  if (block === 'wanted') return wantedState === 'search' ? 'Stay hidden until the stars clear' : 'Break line of sight to lose the police';
  if (block === 'moving') return '[LB] brake to a stop in the gold ring';
  if (hasContract && nearObjective) return 'Press [A] at the marker';
  if (stageKind === 'getaway') {
    if (!driving) return 'Get a car for the getaway · follow the gold route';
    if (wantedState && wantedState !== 'clear') return 'Lose every star before you stop in the gold ring';
  }
  if (driving) {
    if (Math.abs(speed) > FAST) return hasContract ? 'Follow the gold chevrons · [LB] brake' : null;
    return late ? null : '[RT] accelerate · [LT] reverse · left stick steers · [LB] brake · [A] exit';
  }
  if (!moved) return 'Left stick walks · right stick looks · follow the gold route';
  if (walked && hasContract && !nearObjective) return null;
  if (hasContract && !nearObjective) return elapsed < 60
    ? 'Follow the gold route to the marker · a parked car is faster: walk up and press [A]'
    : 'Follow the gold route · [D-pad up] Heists · [Start] pause';
  return '[D-pad up] Heists · [Start] pause';
}

// Split a hint into text and key-cap parts so it can be rendered without innerHTML.
export function hintParts(text) {
  if (!text) return [];
  return text.split(/(\[[^\]]+\])/).filter(Boolean).map(s => (/^\[[^\]]+\]$/.test(s) ? { key: s.slice(1, -1) } : { text: s }));
}

// Render a hint into its element with DOM nodes (never innerHTML); only touches the DOM on change.
export function renderHint(el, text) {
  if (!el) return;
  const value = text || '';
  if (el.dataset.hint === value) return;
  el.dataset.hint = value;
  el.hidden = !value;
  el.replaceChildren(...hintParts(value).map(part => {
    if (part.text !== undefined) return el.ownerDocument.createTextNode(part.text);
    const k = el.ownerDocument.createElement('kbd'); k.textContent = part.key; return k;
  }));
}
