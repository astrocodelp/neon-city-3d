// Matchmaking. Pure, like room.js: connections are opaque and time comes in.
//
// Quick match: a public room with a free seat first, else three who wait together, else two of them
// after a short while (the third seat stays open for the next one). A private room is only made here;
// it is never listed, so the code is the one way in.
import { MAX_PLAYERS, VERSION, makeCode } from '../js/net/protocol.js';

export const PAIR_AFTER = 8_000;     // ms two players wait for a third
export const SEAT_FOR = 90_000;      // ms a seat is kept while the game loads
export const ROOM_SILENT = 60_000;   // ms without a word from a room: it is gone
export const MAX_WAITING = 2000;

/** open(code, isPublic) -> promise: makes the room ready before anybody is sent there. */
export function createQueue({ send, open, close = () => {}, random = Math.random }) {
  const waiting = new Map();         // conn -> since
  const rooms = new Map();           // code -> { seats, held: [until], at }
  let now = 0, told = -1;

  const say = (conn, m) => send(conn, JSON.stringify(m));
  const free = r => MAX_PLAYERS - r.seats - r.held.length;

  async function place(conns, code, isPublic) {
    for (const conn of conns) waiting.delete(conn);
    try {
      if (isPublic !== null) await open(code, isPublic);
      for (const conn of conns) say(conn, { t: 'match', code, public: isPublic !== false });
    } catch {
      rooms.delete(code);
      for (const conn of conns) { say(conn, { t: 'refused', reason: 'server' }); close(conn, 'server'); }
    }
  }

  function message(conn, m, at) {
    now = at;
    if (m?.t === 'cancel') return waiting.delete(conn);
    if (m?.t !== 'quick' && m?.t !== 'private') return;
    if (m.v !== VERSION) { say(conn, { t: 'refused', reason: 'version' }); return close(conn, 'version'); }
    if (m.t === 'private') return place([conn], makeCode(random), false);
    if (waiting.size >= MAX_WAITING) { say(conn, { t: 'refused', reason: 'busy' }); return close(conn, 'busy'); }
    if (!waiting.has(conn)) waiting.set(conn, now);
    return match();
  }

  function match() {
    const done = [];
    // The fullest room first, so crews are complete before new ones start.
    for (const conn of [...waiting.keys()]) {
      const best = [...rooms].filter(([, r]) => r.seats > 0 && free(r) > 0).sort((a, b) => free(a[1]) - free(b[1]) || a[1].since - b[1].since)[0];
      if (!best) break;
      best[1].held.push(now + SEAT_FOR);
      done.push(place([conn], best[0], null));
    }
    while (waiting.size >= MAX_PLAYERS || (waiting.size >= 2 && now - [...waiting.values()][0] >= PAIR_AFTER)) {
      const conns = [...waiting.keys()].slice(0, MAX_PLAYERS), code = makeCode(random);
      rooms.set(code, { seats: 0, held: conns.map(() => now + SEAT_FOR), at: now, since: now });
      done.push(place(conns, code, true));
    }
    count();
    return Promise.all(done);
  }
  function count() {
    if (waiting.size === told) return;
    told = waiting.size;
    for (const conn of waiting.keys()) say(conn, { t: 'waiting', n: told });
  }

  /** A public room says how many seats are taken: on every change and now and then. */
  function report(code, seats, at) {
    now = at;
    const r = rooms.get(code) ?? { seats: 0, held: [], at: now, since: now };
    if (seats > r.seats) r.held.splice(0, seats - r.seats); // they have arrived
    r.seats = seats; r.at = now;
    if (!seats && !r.held.length) rooms.delete(code); else rooms.set(code, r);
    return match();
  }

  function tick(at) {
    now = at;
    for (const [code, r] of rooms) {
      r.held = r.held.filter(until => until > now);
      if (now - r.at > ROOM_SILENT && !r.held.length) rooms.delete(code);
    }
    return match();
  }
  return { message, report, tick, leave(conn) { waiting.delete(conn); count(); }, get waiting() { return waiting.size; }, get rooms() { return rooms.size; } };
}
