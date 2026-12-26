// What the game and the room server say to each other. Pure: both sides import it, so a message is
// checked by the same code that wrote it. Everything that arrives is treated as untrusted.
export const VERSION = 1;
export const MAX_PLAYERS = 3;
export const SEND_EVERY = 1 / 12;      // s between two position messages
export const MAX_MESSAGE = 6000;       // characters; the host's police message is the longest
export const COLORS = ['#5cc8ff', '#ff5fa2', '#8dff9e'];
export const SIGNALS = ['Go!', 'Wait', 'Help!', 'Police!'];

// No 0/O, 1/I/L: codes are read out loud.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export function makeCode(random) {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += LETTERS[Math.floor(random() * LETTERS.length)];
  return code;
}
export function readCode(value) {
  const code = String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === CODE_LENGTH && [...code].every(c => LETTERS.includes(c)) ? code : null;
}

export const readName = value => String(value ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';
const num = (v, limit) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-limit, Math.min(limit, v)) : null);
const word = (v, max = 48) => (typeof v === 'string' && v && v.length <= max && /^[\w:.-]+$/.test(v) ? v : null);
const seat = v => (Number.isInteger(v) && v >= 1 && v <= MAX_PLAYERS ? v : 0);
const MAP = 600; // m; a generous edge, the game's own walls are the real one

/** A player's own state: where they are, what they drive or ride, and how they are. Null when unusable. */
export function readState(m) {
  const x = num(m?.x, MAP), z = num(m?.z, MAP), y = num(m?.y, 60), yaw = num(m?.yaw, 1e4);
  if (x === null || z === null || y === null || yaw === null) return null;
  const out = { at: num(m.at, 1e12) ?? 0, x, y, z, yaw, v: num(m.v, 90) ?? 0, hp: Math.max(0, num(m.hp, 100) ?? 100), gun: word(m.gun, 16), in: word(m.in, 64), car: null, ride: seat(m.ride) };
  if (m.car && typeof m.car === 'object') {
    const h = num(m.car.h, 1e4), id = word(m.car.id), model = word(m.car.model, 32);
    if (h !== null && id && model) out.car = { id, model, h, hp: Math.max(0, num(m.car.hp, 100) ?? 100) };
  }
  return out;
}

/** The host's police: cars, officers on foot and helicopters, as short rows. */
export function readPolice(m) {
  const rows = (list, max, width) => (Array.isArray(list) ? list : []).slice(0, max)
    .filter(r => Array.isArray(r) && r.length === width && word(String(r[0]), 24) && r.slice(1, width).every(v => typeof v === 'number' && Number.isFinite(v)))
    .map(r => [String(r[0]), ...r.slice(1)]);
  return {
    heat: Math.max(0, num(m?.heat, 100) ?? 0), unseen: Math.max(0, num(m?.unseen, 100) ?? 0), target: seat(m?.target),
    arrest: Math.max(0, Math.min(1, num(m?.arrest, 1) ?? 0)),
    cars: rows(m?.cars, 8, 4),          // id, x, z, heading
    cops: rows(m?.cops, 12, 6),         // id, x, z, yaw, speed, down
    helis: rows(m?.helis, 3, 5),        // id, x, y, z, yaw
  };
}

export function parse(text) {
  if (typeof text !== 'string' || text.length > MAX_MESSAGE) return null;
  try { const m = JSON.parse(text); return m && typeof m === 'object' && typeof m.t === 'string' ? m : null; } catch { return null; }
}
export const readSeat = seat;
export const readWord = word;
export const readNumber = num;
