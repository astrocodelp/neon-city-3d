// A crew room as the game plays it: the link, the other players, the shared contract and police.
// js/game.js hands in what it owns through `game`; solo play never gets here.
import { HEISTS, heistById } from '../heists.js';
import { manifestCode, seedOf } from '../heist-actions.js';
import { WEAPONS } from '../arcade-weapons.js';
import { createLink } from './link.js';
import { createTrack } from './smooth.js';
import { SEND_EVERY, SIGNALS } from './protocol.js';

const POLICE_EVERY = 1 / 8, IDLE_EVERY = 2;
const LOST_DOWN = 25;     // s: without a word from the server a downed player still wakes
const RETRY_TASK = 3;     // s until a task the server did not take opens again
const TOKEN = 'neon-city-crew-seat-';
const GATHER = ['getaway', 'handover'];

export function createCrew({ server, code, name, session, bank, views, hunt, mirror, wanted, heists, game, onChange = () => {} }) {
  const peers = new Map();     // seat -> { id, name, on, down, track }
  let me = 0, host = 0, roster = [], job = null, state = 'joining', refused = '';
  let down = 0, ride = 0, sendIn = 0, policeIn = 0, syncIn = 0, sent = null, signals = [], played = false;
  const patrols = new Map();
  const isHost = () => me > 0 && me === host && state === 'on';
  const nameOf = id => (id === me ? 'You' : peers.get(id)?.name ?? 'Player');
  const store = { get: () => { try { return session.getItem(TOKEN + code); } catch { return null; } }, set: v => { try { session.setItem(TOKEN + code, v); } catch { /* optional */ } } };

  // ---- heat: every crime counts for the crew, and the host keeps the count ----
  const own = { addHeat: wanted.addHeat, addCrime: wanted.addCrime };
  const shared = fn => (...args) => {
    const before = wanted.heat, out = fn(...args), more = wanted.heat - before;
    if (more > 0) { if (isHost()) hunt.blame(me); else link.send({ t: 'heat', a: more }); }
    return out;
  };
  wanted.addHeat = shared(own.addHeat);
  wanted.addCrime = shared(own.addCrime);

  const link = createLink({
    url: `${server}/room/${code}`, hello: () => ({ name, token: store.get() ?? undefined }),
    onState(next, reason) {
      if (next === 'refused') { state = 'refused'; refused = reason; game.refused(reason); }
      else { if (next === 'lost' && state === 'on') game.say('Connection lost. Trying again…'); state = next; }
      onChange();
    },
    onMessage: m => ON[m.t]?.(m),
  });

  function peer(id) {
    let p = peers.get(id);
    if (!p) peers.set(id, p = { id, name: 'Player', on: true, down: false, track: createTrack() });
    return p;
  }
  function role(next) {
    const was = isHost();
    host = next;
    if (was === isHost()) return;
    hunt.clear(); mirror.clear();
    game.setPolice(isHost());
  }

  const ON = {
    welcome(m) {
      me = m.you; store.set(m.token); state = 'on';
      wanted.mirror(m.police); mirror.read(m.police, null);
      game.seated(me);
      onChange();
    },
    room(m) {
      const known = roster.length > 0;
      for (const r of m.players) {
        if (r.id === me) { if (down && !r.down && down < Infinity) wake(true); continue; }
        const p = peer(r.id), fresh = !roster.some(q => q.id === r.id && q.on);
        if (known && r.on && fresh) game.say(r.name + ' joined.');
        if (known && !r.on && !fresh) game.say(r.name + ' lost the connection.');
        Object.assign(p, { name: r.name, on: r.on, down: r.down });
        if (!r.on) p.track = createTrack();
      }
      for (const id of [...peers.keys()]) if (!m.players.some(r => r.id === id)) { if (known) game.say(nameOf(id) + ' left.'); peers.delete(id); }
      roster = m.players;
      const before = host;
      role(m.host);
      if (known && host !== before && isHost()) game.say('You are the host now.');
      const old = job;
      job = m.job;
      if (job && job.run !== old?.run) { sent = null; game.say('Contract: ' + heistById(job.id).title + '. ' + (roster.length > 1 ? 'Everybody has a task.' : '')); }
      if (job?.stage === 5 && old?.stage === 4) game.say('Clear. Bring it to ' + heistById(job.id).fixer + '.');
      sync(true);
      onChange();
    },
    s(m) { peer(m.id).track.push(m, performance.now()); },
    pol(m) { if (isHost()) return; wanted.mirror(m); mirror.read(m, m.target === me ? game.where() : seen(m.target)); mirror.arrest = m.target === me ? m.arrest : 0; },
    pshot(m) { policeHit(m.to, m.d, { kind: m.kind, slow: m.slow, from: m }); },
    psay(m) { game.say(m.text); },
    bust(m) { game.bust(!!m.fine); ride = 0; },
    heat(m) { if (isHost()) { hunt.blame(m.id); own.addHeat(m.a, 'crew'); } },
    cop(m) { if (isHost()) hunt.wound(m.id, m.d); },
    alarm(m) { own.addHeat(Math.max(0, m.heat - wanted.heat), 'heist-alarm'); hunt.blame(me); },
    fire(m) {
      const s = seen(m.id);
      if (!s || s.in) return;
      const to = m.hit === me ? game.where() : m.hit ? seen(m.hit) : { x: s.x + Math.sin(m.yaw) * 25, z: s.z + Math.cos(m.yaw) * 25 };
      if (to && !WEAPONS[m.gun]?.melee) game.tracer({ x: s.x, y: 1.35, z: s.z }, { x: to.x, y: 1.25, z: to.z }, !!m.hit, WEAPONS[m.gun]?.color, m.gun);
    },
    hurt(m) { if (!down) game.damage(m.d, nameOf(m.by) + ' shot you'); },
    up(m) {
      if (m.id === me) wake(!m.by, m.by);
      else { peer(m.id).down = false; if (m.by === me) game.say('You got ' + nameOf(m.id) + ' back up.'); }
      if (isHost() && !m.by) hunt.excuse(m.id);
    },
    done(m) {
      if (!job) return;
      const heist = heistById(job.id), s = heist.stages[m.stage];
      // The manifest names the box: whoever opens it has to know.
      const box = job.id === 'harbor-ghost' && m.stage === 1 ? ` The ghost box is ${manifestCode(seedOf(job.id, job.run))}.` : '';
      game.say(nameOf(m.by) + ': ' + s.done + box);
    },
    over(m) {
      const heist = heistById(m.id), share = m.shares?.[me] || 0;
      job = null; sent = null;
      sync(true);
      if (m.result === 'paid') {
        if (share) { bank.add(share, heist.rep); game.pay(share, heist.rep); }
        game.say(share ? `CREW HEIST COMPLETE: ${heist.title} +$${share.toLocaleString('en-US')}` : `${heist.title} is paid out. You were not at the fixer, so you got nothing.`, 'money');
      } else game.say(m.result === 'wiped' ? 'The whole crew is down. The contract is lost.' : 'The host stopped the contract.');
      onChange();
    },
    signal(m) {
      signals = [...signals.filter(s => s.id !== m.id), { id: m.id, text: SIGNALS[m.n], left: 4 }];
      game.say(nameOf(m.id) + ': ' + SIGNALS[m.n], 'dialogue');
      onChange();
    },
  };

  const seen = id => peers.get(id)?.track.at(performance.now()) ?? null;

  // ---- the shared contract on top of the game's own contract system ----
  const wantStage = () => (job ? job.assign[me] ?? job.stage : 0);
  function sync(now = false) {
    if (!now && syncIn > 0) return;
    syncIn = 0.5;
    if (!job) { if (heists.activeId) reset(); return; }
    const stage = wantStage();
    if (heists.activeId === job.id && heists.get(job.id).stage === stage && heists.get(job.id).attempt === job.run) return;
    if (sent && sent.run === job.run && !job.done.includes(sent.stage) && sent.left > 0) return; // on its way
    heists.restore({ activeId: job.id, progress: { [job.id]: { status: 'active', stage, attempt: job.run } } });
    game.jobChanged();
  }
  function reset() {
    heists.restore({ progress: Object.fromEntries(HEISTS.map(h => [h.id, { status: 'available', stage: 0 }])) });
    game.jobChanged();
  }

  // ---- down, up and riding along ----
  function goDown() {
    if (down) return;
    down = LOST_DOWN; ride = 0;
    link.send({ t: 'down' });
    if (isHost()) hunt.excuse(me);
    heists.cancel();
    game.fell(roster.filter(r => r.on).length > 1);
    onChange();
  }
  function wake(clinic, by = 0) {
    if (!down) return;
    down = 0;
    game.woke(clinic);
    if (!clinic) game.say(nameOf(by) + ' got you back up.');
    onChange();
  }
  const lift = () => (ride ? views.people.get(ride)?.car ?? null : null);

  function policeHit(to, damage, { kind, from, slow = 1 }) {
    const at = to === me ? game.where() : seen(to);
    if (at && kind !== 'pit') game.tracer(from, { x: at.x, y: 1.25, z: at.z }, damage > 0, kind === 'stun' ? 0x7fd4ff : 0xffa347, kind === 'stun' ? 'pulse' : from.y > 8 ? 'helicopter' : 'officer');
    if (to !== me || down) return;
    if (kind === 'pit') game.slow(slow);
    if (damage) game.damage(damage, { stun: 'Stun pulse', pit: 'Police car' }[kind] ?? 'Officer pulse fire');
  }
  const police = {
    hit(id, damage, info) {
      policeHit(id, damage, info);
      const f = info.from;
      link.send({ t: 'phit', to: id, d: damage, kind: info.kind, slow: info.slow ?? 1, x: f.x, y: f.y ?? 1.3, z: f.z });
    },
    bust(id, fined) { if (id === me) { game.bust(fined); ride = 0; } else link.send({ t: 'bust', to: id, fine: fined ? 1 : 0 }); },
    tell(id, text) { if (id === me) game.say(text); else link.send({ t: 'psay', to: id, text }); },
  };

  function watch(list) {
    const out = [];
    for (const v of list) {
      const p = v.holder?.position;
      if (!p || v.incapacitated) continue;
      let o = patrols.get(v.id);
      if (!o) patrols.set(v.id, o = { id: v.id, wide: false, view: v });
      o.x = p.x; o.z = p.z; o.yaw = v.holder.rotation.y; out.push(o);
    }
    return out;
  }

  /** Once a frame, whatever screen is open. env: js/game.js crewTick(). */
  function tick(dt, env) {
    if (state === 'refused' || !me) return;
    sendIn -= dt; policeIn -= dt; syncIn -= dt;
    if (sent) sent.left -= dt;
    if (signals.length) { for (const s of signals) s.left -= dt; const n = signals.length; signals = signals.filter(s => s.left > 0); if (n !== signals.length) onChange(); }
    if (down && (down -= dt) <= 0) { down = 1; wake(true); }
    const now = performance.now(), list = [...peers.values()].filter(p => p.on).map(p => ({ id: p.id, name: p.name, down: p.down, s: p.track.at(now) }));
    views.update(dt, list, { inside: env.inside });
    for (const v of views.people.values()) game.target(v);
    if (ride && !lift()) stepOut(); // the driver is gone
    if (!env.playing) return;
    played = true;
    const self = game.self();
    if (sendIn <= 0) {
      sendIn = SEND_EVERY;
      link.send({ t: 's', at: Math.round(now), ...self, ride });
    }
    if (isHost()) {
      const players = [{ id: me, ...self, h: self.car?.h, ride, down: !!down }, ...list.filter(p => p.s).map(p => ({ ...p.s, id: p.id, down: p.down, car: p.s.car && { ...p.s.car, h: p.s.h } }))];
      hunt.update(dt, players, { ...env, patrols: watch(env.patrols) });
      if (policeIn <= 0) {
        const m = hunt.message(), idle = !m.heat && !m.cars.length && !m.cops.length && !m.helis.length;
        policeIn = idle ? IDLE_EVERY : POLICE_EVERY;
        link.send(m);
      }
    } else { mirror.update(dt); mirror.unseenFor = wanted.unseenFor; }
    sync();
  }

  function stepOut() { const car = lift(); ride = 0; game.leftLift(car); }

  return {
    code, police, tick,
    get me() { return me; }, get host() { return host; }, get isHost() { return isHost(); }, get state() { return state; }, get refused() { return refused; },
    get roster() { return roster.map(r => ({ ...r, me: r.id === me, host: r.id === host, s: r.id === me ? null : peers.get(r.id)?.track.last ?? null, signal: signals.find(s => s.id === r.id)?.text ?? '' })); },
    get job() { return job; }, get down() { return down > 0; }, get riding() { return ride > 0; }, get lift() { return lift(); }, get played() { return played; },
    get arrest() { return isHost() ? (hunt.target === me ? hunt.arrest : 0) : mirror.arrest || 0; },
    get gathering() { return !!job && GATHER.includes(heistById(job.id).stages[job.stage].kind); },
    get peers() { return [...peers.values()].filter(p => p.on); },
    where: seen, nameOf, goDown,
    start(id) { return isHost() && link.send({ t: 'start', id }); },
    stopJob() { return isHost() && link.send({ t: 'stop' }); },
    kick(id) { return isHost() && link.send({ t: 'kick', id }); },
    signal(n) { if (SIGNALS[n] && link.send({ t: 'signal', n })) game.say('You: ' + SIGNALS[n], 'dialogue'); },
    fired(gun, yaw, hit) { link.send({ t: 'fire', gun, yaw, hit: hit || 0 }); },
    hitOfficer(viewId, damage) { if (isHost()) return; const id = mirror.hostId(viewId); if (id) link.send({ t: 'cop', id, d: damage }); },
    /** The game's own contract system finished a task: the server has the last word. */
    finished() {
      if (!job) return;
      const stage = heists.get(job.id).stage - 1;
      sent = { stage, run: job.run, left: RETRY_TASK };
      link.send({ t: 'task', stage, run: job.run });
    },
    offer: at => (ride || down ? null : views.liftAt(at)),
    getIn(v) { ride = v.peer; onChange(); }, stepOut,
    leave() { link.leave(); },
    link,
  };
}
