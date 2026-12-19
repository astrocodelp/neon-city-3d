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
//        elapsed (seconds since PLAY), weapon, touch }
export function hintFor(ctx = {}) {
  const { started, panelOpen, indoor, driving, speed = 0, moved, hasContract, nearObjective, elapsed = 0, touch = false } = ctx;
  if (!started || panelOpen || indoor || elapsed > HINT_WINDOW_S) return null;
  if (driving) {
    if (Math.abs(speed) > FAST) return hasContract ? (touch ? 'Follow the gold chevrons · tap Brake' : 'Follow the gold chevrons · [Space] brake') : null;
    return touch
      ? 'Accelerate / reverse buttons drive · right pad steers · Brake stops · Use exits'
      : '[W] accelerate · [S] reverse · [A][D] steer · [Space] brake · [E] exit';
  }
  if (!moved) return touch
    ? 'Use the left pad to walk · right pad to look · follow the gold route'
    : '[W][A][S][D] walk · mouse or arrow keys look · follow the gold route';
  if (hasContract && !nearObjective) return elapsed < 60
    ? (touch
      ? 'Follow the gold route to the marker · a parked car is faster: walk up and tap Use'
      : 'Follow the gold route to the marker · a parked car is faster: walk up and press [E]')
    : (touch
      ? 'Follow the gold route · open Heists for contracts · open Help for controls'
      : 'Follow the gold route · [H] contracts · [F1] all controls');
  if (hasContract && nearObjective) return touch ? 'Tap Use at the marker' : 'Press [E] at the marker';
  return touch ? 'Open Heists for contracts · open Help for controls' : '[H] contracts · [F1] all controls';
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
