// The rules of one crew room. No sockets, no timers and no platform code: whoever runs it (the local
// Node server or a Cloudflare Durable Object) passes messages in, calls tick() and sends what comes out.
//
// The server owns seats, the host, the shared contract, who is down and the payout. Each player's
// game owns that player's movement and health. The host's game runs the police for everybody.
import { HEISTS, heistById } from '../js/heists.js';
import { WEAPONS } from '../js/arcade-weapons.js';
import { MAX_PLAYERS, SIGNALS, VERSION, readName, readNumber, readPolice, readSeat, readState, readWord } from '../js/net/protocol.js';

export const SEAT_HELD = 60_000;    // ms a dropped player's seat waits
export const DOWN_FOR = 20_000;     // ms until a downed player wakes at the clinic
export const REVIVE_FOR = 3_000;    // ms a friend has to stay close
export const REVIVE_REACH = 3;      // m
export const GATHER_FOR = 30_000;   // ms the first one at a crew ring waits for the rest
export const SILENT = 90_000;      // ms without a word: the connection is dead
export const AWAY_AFTER = 10_000;   // ms without a position: nobody waits for them
const GETAWAY = 4, HANDOVER = 5, SLACK = 4;
// In these two the first task gives what the second one needs: a code, and a clock.
const IN_ORDER = ['harbor-ghost', 'heights-ransom'];
const HEAT_CLEAR = 10;              // below one star
const RATE = { per: 1000, max: 90 };

export const potOf = (heist, players) => Math.round(heist.reward * (1 + 0.5 * (Math.max(1, players) - 1)));

export function createRoom({ code, send, close = () => {}, token = () => crypto.randomUUID() }) {
  const seats = new Map();            // seat number -> player
  let host = 0, job = null, police = readPolice({}), now = 0, ticked = 0, jobs = 0;

  const online = () => [...seats.values()].filter(p => p.conn);
  const say = (p, m) => { if (p?.conn) send(p.conn, JSON.stringify(m)); };
  const all = (m, but = null) => { const text = JSON.stringify(m); for (const p of online()) if (p !== but) send(p.conn, text); };
  const present = p => p.conn && p.state && !p.down && now - p.seenAt < AWAY_AFTER;
  const by = conn => [...seats.values()].find(p => p.conn === conn) ?? null;
  const stageOf = n => heistById(job.id).stages[n];

  const roster = () => [...seats.values()].map(p => ({ id: p.id, name: p.name, on: !!p.conn, down: !!p.down }));
  const open = () => {
    if (!job || job.stage > 3) return [];
    const left = [1, 2, 3].filter(n => !job.done.includes(n));
    return IN_ORDER.includes(job.id) || left[0] === 3 ? left.slice(0, 1) : left.filter(n => n < 3);
  };
  /** Everybody gets a task of their own while there is more than one open. */
  function assign() {
    if (!job) return;
    const tasks = open();
    job.assign = {};
    online().forEach((p, i) => { job.assign[p.id] = tasks.length ? tasks[i % tasks.length] : job.stage; });
  }
  const jobView = () => job && { id: job.id, run: job.run, stage: job.stage, done: job.done, assign: job.assign, pot: job.pot,
    wait: job.gatherAt ? Math.max(0, Math.ceil((job.gatherAt + GATHER_FOR - now) / 1000)) : null };
  const update = () => all({ t: 'room', host, players: roster(), job: jobView() });

  function pickHost() {
    const p = seats.get(host), away = p?.conn && now - p.seenAt >= AWAY_AFTER;
    if (p?.conn && !(away && online().some(q => q !== p && q.state && now - q.seenAt < AWAY_AFTER))) return false;
    const before = host;
    host = online().filter(q => q !== p || !away).sort((a, b) => a.joined - b.joined)[0]?.id ?? 0;
    return host !== before;
  }

  function join(conn, m, at) {
    now = at;
    if (m?.v !== VERSION) return refuse(conn, 'version');
    let p = typeof m.token === 'string' ? [...seats.values()].find(q => q.token === m.token) : null;
    if (p?.conn) { const old = p.conn; p.conn = null; close(old, 'elsewhere'); }
    if (!p) {
      let id = 1;
      while (seats.has(id)) id++;
      if (id > MAX_PLAYERS) return refuse(conn, 'full');
      p = { id, token: token(), joined: now, state: null, down: null, shotAt: -Infinity };
      seats.set(id, p);
    }
    Object.assign(p, { conn, name: readName(m.name), leftAt: 0, seenAt: now, heardAt: now, window: now, count: 0 });
    pickHost(); assign();
    say(p, { t: 'welcome', code, you: p.id, token: p.token, police });
    for (const q of online()) if (q !== p && q.state) say(p, { t: 's', id: q.id, ...q.state });
    update();
    return p.id;
  }
  function refuse(conn, reason) { send(conn, JSON.stringify({ t: 'refused', reason })); close(conn, reason); return 0; }

  function drop(p, forever) {
    p.conn = null; p.leftAt = now; p.down = null;
    if (forever) seats.delete(p.id);
    if (!online().length) job = null;
    pickHost(); assign(); update();
  }

  function flood(p) {
    if (now - p.window >= RATE.per) { p.window = now; p.count = 0; }
    return ++p.count > RATE.max;
  }

  function message(conn, m, at) {
    now = at;
    const p = by(conn);
    if (!p || !m) return;
    p.heardAt = now;
    if (flood(p)) { if (p.count > RATE.max * 5) { close(conn, 'flood'); drop(p, false); } return; }
    ON[m.t]?.(p, m);
  }

  const ON = {
    ping(p) { say(p, { t: 'pong' }); },
    s(p, m) {
      const s = readState(m);
      if (!s) return;
      if (s.ride && (s.ride === p.id || !seats.get(s.ride)?.state?.car)) s.ride = 0;
      p.state = s; p.seenAt = now;
      all({ t: 's', id: p.id, ...s }, p);
    },
    start(p, m) {
      if (p.id !== host || job) return;
      const heist = HEISTS.find(h => h.id === m.id);
      if (!heist) return;
      job = { id: heist.id, run: ++jobs, stage: 1, done: [], assign: {}, crew: online().length, pot: potOf(heist, online().length), gatherAt: 0 };
      assign(); update();
    },
    stop(p) { if (p.id === host && job) finish('stopped'); },
    task(p, m) {
      if (!job || p.down || !open().includes(m.stage) || m.run !== job.run) return;
      const s = stageOf(m.stage), at = p.state;
      if (!at || !(s.room ? at.in === s.room : Math.hypot(at.x - s.x, at.z - s.z) <= s.radius + SLACK)) return;
      job.done.push(m.stage);
      all({ t: 'done', stage: m.stage, by: p.id });
      const next = open()[0];
      job.stage = next ?? GETAWAY;
      if (!next) say(seats.get(host), { t: 'alarm', heat: heistById(job.id).alarmHeat });
      if (!next) police.heat = Math.max(police.heat, heistById(job.id).alarmHeat);
      assign(); update();
    },
    // A shot: the shooter's game says whom it hit, walls included; reach and pace are checked here.
    fire(p, m) {
      const gun = Object.hasOwn(WEAPONS, m.gun) ? WEAPONS[m.gun] : null;
      if (!gun || p.down || !p.state || now - p.shotAt < gun.cooldown * 800) return;
      p.shotAt = now;
      const q = seats.get(readSeat(m.hit)), yaw = readNumber(m.yaw, 1e4) ?? 0;
      const near = q && q !== p && present(q) && q.state.in === p.state.in
        && Math.hypot(q.state.x - p.state.x, q.state.z - p.state.z) <= gun.range + 5;
      all({ t: 'fire', id: p.id, gun: m.gun, yaw, hit: near ? q.id : 0 }, p);
      if (near) say(q, { t: 'hurt', by: p.id, d: gun.damage });
    },
    down(p) {
      if (p.down || !p.state) return;
      p.down = { at: now, help: 0 };
      if (job && !online().some(present)) finish('wiped');
      update();
    },
    // Crimes and hits on officers reach the one police force through the host.
    heat(p, m) { const a = readNumber(m.a, 100); if (a > 0 && p.id !== host) say(seats.get(host), { t: 'heat', a, id: p.id }); },
    cop(p, m) { const id = readWord(m.id, 24), d = readNumber(m.d, 100); if (id && d > 0 && p.id !== host) say(seats.get(host), { t: 'cop', id, d, by: p.id }); },
    pol(p, m) {
      if (p.id !== host) return;
      police = readPolice(m);
      all({ t: 'pol', ...police }, p);
    },
    phit(p, m) {
      if (p.id !== host) return;
      const q = seats.get(readSeat(m.to)), d = readNumber(m.d, 60), from = [m.x, m.y, m.z].map(v => readNumber(v, 600));
      if (!q || from.includes(null) || d === null) return;
      all({ t: 'pshot', to: q.id, d: Math.max(0, d), x: from[0], y: from[1], z: from[2],
        kind: ['stun', 'pit'].includes(m.kind) ? m.kind : 'shot', slow: Math.max(0, Math.min(1, readNumber(m.slow, 1) ?? 1)) }, p);
    },
    bust(p, m) { if (p.id === host) say(seats.get(readSeat(m.to)), { t: 'bust', fine: m.fine === 1 ? 1 : 0 }); },
    // What an officer says to one player. Shown as plain text.
    psay(p, m) { if (p.id === host && typeof m.text === 'string') say(seats.get(readSeat(m.to)), { t: 'psay', text: m.text.slice(0, 160) }); },
    signal(p, m) { if (Number.isInteger(m.n) && SIGNALS[m.n]) all({ t: 'signal', id: p.id, n: m.n }, p); },
    kick(p, m) {
      const q = seats.get(readSeat(m.id));
      if (p.id !== host || !q || q === p) return;
      const conn = q.conn;
      if (conn) { send(conn, JSON.stringify({ t: 'refused', reason: 'kicked' })); close(conn, 'kicked'); }
      drop(q, true);
    },
    leave(p) { const conn = p.conn; drop(p, true); close(conn, 'left'); },
  };

  function finish(result, shares = {}) {
    all({ t: 'over', id: job.id, result, shares, pot: job.pot });
    job = null;
    if (result !== 'wiped') update();
  }

  /** The crew's rings: go on when everybody who can be there is, or when the wait is over. */
  function gather() {
    if (!job || job.stage < GETAWAY) return;
    const s = stageOf(job.stage), crew = online().filter(present);
    const here = crew.filter(p => !p.state.in && Math.hypot(p.state.x - s.x, p.state.z - s.z) <= s.radius + SLACK && Math.abs(p.state.v) < 2);
    const wheels = job.stage !== GETAWAY || here.some(p => p.state.car);
    if (!here.length || !wheels || police.heat >= HEAT_CLEAR) {
      if (job.gatherAt) { job.gatherAt = 0; update(); }
      return;
    }
    if (here.length < crew.length || online().some(p => p.down)) {
      if (!job.gatherAt) { job.gatherAt = now; update(); }
      if (now - job.gatherAt < GATHER_FOR) return;
    }
    job.gatherAt = 0;
    if (job.stage === GETAWAY) { job.stage = HANDOVER; assign(); update(); return; }
    const share = Math.floor(job.pot / here.length), shares = {};
    here.forEach((p, i) => { shares[p.id] = share + (i === 0 ? job.pot - share * here.length : 0); });
    finish('paid', shares);
  }

  function tick(at) {
    // Messages move `now` on as well, so the time since the last tick is counted apart.
    const step = Math.min(1000, Math.max(0, at - (ticked || at)));
    now = ticked = at;
    if (online().length && pickHost()) update();
    for (const p of [...seats.values()]) {
      if (!p.conn) { if (now - p.leftAt >= SEAT_HELD) { seats.delete(p.id); update(); } continue; }
      if (now - p.heardAt > SILENT) { const conn = p.conn; drop(p, false); close(conn, 'silent'); continue; }
      if (!p.down) continue;
      const friend = online().find(q => q !== p && present(q) && !q.state.car && !q.state.ride && q.state.in === p.state.in
        && Math.hypot(q.state.x - p.state.x, q.state.z - p.state.z) <= REVIVE_REACH);
      p.down.help = friend ? p.down.help + step : 0;
      if (p.down.help >= REVIVE_FOR) { p.down = null; all({ t: 'up', id: p.id, by: friend.id }); update(); }
      else if (now - p.down.at >= DOWN_FOR) { p.down = null; all({ t: 'up', id: p.id, by: 0 }); update(); }
    }
    gather();
  }

  function leave(conn, at) { now = at; const p = by(conn); if (p) drop(p, false); }
  return { join, message, tick, leave, get size() { return seats.size; },
    /** What matchmaking may know: a room whose players are all away counts as full, not as company. */
    get taken() { return seats.size && !online().length ? MAX_PLAYERS : seats.size; },
    get online() { return online().length; }, get host() { return host; }, get job() { return jobView(); } };
}
