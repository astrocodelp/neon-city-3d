// The officers on foot (js/police-officers.js): out of the car, over to the player, the bar, and back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createArrest, createOfficers } from '../js/police-officers.js';
import { createPolice } from '../js/police-system.js';
import { POLICE, rulesFor } from '../js/police-rules.js';

const DT = 0.05;
const car = (extra = {}) => ({ id: 1, x: 0, z: 8, heading: Math.PI, speed: 0, mode: 'chase', ...extra });
function scene({ cruisers = [car()], walls = [], stars = 2, player = {}, ...rest } = {}) {
  const inWall = (x, z) => walls.some(w => Math.abs(x - w.x) < w.hx + 0.35 && Math.abs(z - w.z) < w.hz + 0.35);
  const blocked = (a, b) => { for (let i = 1; i < 40; i++) if (inWall(a.x + (b.x - a.x) * i / 40, a.z + (b.z - a.z) * i / 40)) return true; return false; };
  const officers = createOfficers({ random: () => 0.5, collide: (x, z) => {
    for (const w of walls) {
      const hx = w.hx + 0.35, hz = w.hz + 0.35, dx = x - w.x, dz = z - w.z;
      if (Math.abs(dx) >= hx || Math.abs(dz) >= hz) continue;
      if (hx - Math.abs(dx) < hz - Math.abs(dz)) x = w.x + Math.sign(dx || 1) * hx; else z = w.z + Math.sign(dz || 1) * hz;
    }
    return [x, z];
  } });
  const s = { officers, cruisers, player: { x: 0, z: 0, speed: 0, driving: false, health: 100, ...player }, said: [], stuns: [], t: 0, stars, seen: true, inWall, last: null };
  s.tick = (seconds, change = {}, each = () => {}) => {
    for (let t = 0; t < seconds; t += DT) {
      Object.assign(s, change); s.t += DT;
      s.last = officers.update(DT, { stars: s.stars, rules: rulesFor(s.stars), player: s.player, seen: s.seen, lastKnown: { x: 0, z: 0 }, cruisers, losBlocked: blocked, vis: () => (s.seen ? 1 : 0), ...rest });
      s.said.push(...s.last.say.map(l => l.type)); s.stuns.push(...s.last.stun);
      each(s);
      if (s.last.outcome) return s.last.outcome;
    }
    return null;
  };
  return s;
}

test('the numbers per star: a walk never escapes, a sprint always does', () => {
  for (const r of POLICE.slice(1)) assert.ok(r.run > 4.2 && r.run < 8.5 && r.arrest > 2 && r.foot >= 1);
});

test('the bar takes its time, faster with cover, slower for somebody who moves', () => {
  const time = extra => { const a = createArrest(); let t = 0; while (!a.update(DT, { contact: true, need: 3, stars: 2, ...extra }).outcome) t += DT; return t; };
  assert.ok(Math.abs(time({}) - 3) < 0.1);
  assert.ok(time({ covers: 2 }) < 2.1);
  assert.ok(time({ moving: true }) > 5.8);
  assert.ok(time({ armed: true }) > 5.8);
  assert.ok(time({ driving: true }) > 3.8);
  const a = createArrest();
  assert.equal(a.update(5, { contact: true, need: 3, stars: 1 }).outcome, 'fined');
  assert.equal(a.update(5, { contact: true, need: 3, stars: 1, strict: true }).outcome, 'detained');
});

test('a broken hold drains within a second and says so once', () => {
  const a = createArrest(); a.update(1, { contact: true, need: 3, stars: 2 });
  let broke = 0;
  for (let t = 0; t < 1; t += DT) broke += a.update(DT, { contact: false, lost: true, need: 3, stars: 2 }).broke;
  assert.equal(a.value, 0); assert.equal(broke, 1);
});

test('two stars, standing still: both get out, walk over, order a stop, then arrest', () => {
  const s = scene();
  s.tick(0.3); assert.equal(s.officers.list.length, 2);
  const outcome = s.tick(30);
  assert.equal(outcome, 'detained');
  assert.equal(s.said.filter(t => t === 'order').length, 1);
  assert.ok(s.t > 6, `took ${s.t.toFixed(1)} s`);
});

test('a sprint breaks the hold; the crew goes back to the car once the player is gone', () => {
  const s = scene();
  s.tick(20, {}, q => { if (q.last.arrest > 0.3) q.player.speed = 8.5; if (q.player.speed) q.player.z -= 8.5 * DT; });
  assert.ok(s.said.includes('free'));
  assert.equal(s.last.arrest, 0);
  s.tick(40, { seen: false });
  assert.equal(s.officers.list.length, 0, 'everybody is back in');
});

test('somebody who walks off is followed and still arrested, only slower', () => {
  const s = scene();
  const outcome = s.tick(30, {}, q => { if (q.last.arrest > 0 || q.player.speed) { q.player.speed = 2.6; q.player.z -= 2.6 * DT; } });
  assert.equal(outcome, 'detained');
});

test('a stopped car: they come to the window; driving off sends them back to theirs', () => {
  const s = scene({ player: { driving: true, heading: 0 } });
  s.tick(20, {}, q => { if (q.last.arrest > 0.4) q.player.speed = 12; if (q.player.speed) q.player.z -= 12 * DT; });
  assert.ok(s.said.includes('order') && s.said.includes('free'));
  assert.equal(s.officers.list.length, 0);
});

test('they walk round a cruiser and round the player\'s car, never through', () => {
  const block = { id: 9, x: 0, z: 4, heading: Math.PI / 2, speed: 0 };
  const s = scene({ cars: [block] });
  const outcome = s.tick(30, {}, q => {
    for (const o of q.officers.list) if (o.state !== 'exit' && o.state !== 'board') assert.ok(!(Math.abs(o.x - block.x) < 2.4 && Math.abs(o.z - block.z) < 1.1), `inside the car at ${o.x.toFixed(1)}, ${o.z.toFixed(1)}`);
  });
  assert.equal(outcome, 'detained');
});

test('wedged between two cruisers he squeezes out; a car that turns never throws anybody', () => {
  const s = scene({ stars: 3, player: { driving: true, x: 87.8, z: -78.6, heading: 2.22 },
    cruisers: [car({ x: 84, z: -75.8, heading: 2.2 }), car({ id: 2, x: 84.5, z: -79.3, heading: 1.34 })] });
  const at = new Map();
  const outcome = s.tick(30, {}, q => {
    q.cruisers[1].heading += 0.02;
    for (const o of q.officers.list) { const p = at.get(o); if (p) assert.ok(Math.hypot(o.x - p.x, o.z - p.z) < 0.55, o.state); at.set(o, { x: o.x, z: o.z }); }
  });
  assert.equal(outcome, 'detained');
});

test('a door against a wall stays shut: he gets out on the other side', () => {
  const s = scene({ walls: [{ x: -3, z: 8, hx: 1.5, hz: 6 }, { x: 3, z: 8, hx: 0.01, hz: 0.01 }], cruisers: [car({ heading: Math.PI })] });
  s.tick(1.5, {}, q => { for (const o of q.officers.list) assert.ok(o.x > -1.2, `${o.x}`); });
  assert.equal(s.officers.list.length, 2);
});

test('a wall in between is walked round along the path, and nobody ends up inside it', () => {
  const s = scene({ walls: [{ x: 0, z: 4, hx: 3, hz: 0.5 }], cruisers: [car({ z: 9 })] });
  s.officers.setNav((from, to) => [from, { x: 4.5, z: 6 }, { x: 4.5, z: 2 }, to]);
  const outcome = s.tick(30, {}, q => { for (const o of q.officers.list) assert.ok(!q.inWall(o.x, o.z) || Math.abs(o.z - 4) >= 0.84); });
  assert.equal(outcome, 'detained');
});

test('stun pulses: charged in sight, on foot only, and never for somebody who gives up', () => {
  const s = scene({ stars: 4, player: { speed: 3 }, hold: false });
  s.tick(6, {}, q => { q.player.speed = 8; });
  assert.ok(s.said.includes('charge') && s.stuns.length >= 1);
  assert.ok(s.stuns.every(p => p.floor >= 5));
  for (const player of [{ yields: true }, { driving: true, heading: 0 }]) { const q = scene({ stars: 4, player }); q.tick(5); assert.equal(q.stuns.length, 0); }
  const low = scene({ stars: 2, player: { speed: 3 } }); low.tick(6); assert.equal(low.stuns.length, 0);
});

test('a patrol who has only half an eye on the player stays on it, he does not turn round and go home', () => {
  const patrol = { id: 'p', x: 0, z: 10, yaw: Math.PI, view: { holder: { position: { x: 0, y: 0, z: 10 }, rotation: { y: 0 } } } };
  const s = scene({ stars: 1, cruisers: [], patrols: [patrol], vis: () => 0.3 });
  s.seen = false; // the sighting has not counted yet
  s.tick(1.5, {}, q => assert.ok(['chase', 'order'].includes(q.officers.list[0]?.state), q.officers.list[0]?.state));
  s.seen = true;
  assert.equal(s.tick(20), 'fined');
});

test('a patrol is borrowed at a star and given back afterwards; a struck one is left alone', () => {
  const view = { intent: 'walk', holder: { position: { x: 5, z: 5 }, rotation: { y: 0 } } };
  const patrol = { id: 'p', x: 5, z: 5, yaw: 0, view };
  const s = scene({ stars: 1, cruisers: [], patrols: [patrol] });
  assert.equal(s.tick(25), 'fined');
  assert.equal(view.duty, true);
  s.tick(0.2, { stars: 0 });
  assert.deepEqual([view.duty, view.intent], [false, 'return']);
  s.tick(1, { stars: 1 });
  view.provoked = true; view.intent = 'fight';
  s.tick(0.1);
  assert.deepEqual([view.duty, view.intent], [false, 'fight']);
});

test('the officer who noticed a weapon turns, walks up to 8 m and stops', () => {
  const view = { holder: { position: { x: 0, z: 16 }, rotation: { y: 0 } } };
  const s = scene({ stars: 0, cruisers: [], patrols: [{ id: 'p', x: 0, z: 16, yaw: 0, view }], suspect: { id: 'p', approach: true } });
  s.tick(8);
  assert.equal(view.intent, 'duty');
  assert.ok(Math.abs(view.holder.position.z - 8) < 0.3, `${view.holder.position.z}`);
});

test('clear takes everybody off the street', () => {
  const s = scene(); s.tick(5); s.officers.clear();
  assert.equal(s.officers.list.length, 0); assert.equal(s.officers.arrest, 0);
});

test('a crew that was shot makes room: the next one arrives within a minute, and nobody is left waiting', () => {
  const views = { spawn: o => ({ id: o.id, holder: { position: { x: o.x, y: 0, z: o.z }, rotation: { y: 0 } } }), free() {} };
  const officers = createOfficers({ random: () => 0.5, max: 2, views });
  const police = createPolice({ random: () => 0.5, officers });
  police.add(28, 6);
  const ctx = { stars: 2, player: { x: 28, z: 0, speed: 0, driving: false, health: 100 }, visible: () => true };
  const until = (seconds, done) => { for (let t = 0; t < seconds; t += DT) { police.update(DT, ctx); if (done()) return t; } return null; };
  assert.notEqual(until(5, () => officers.list.length === 2), null);
  const first = [...officers.list];
  for (const o of first) o.view.incapacitated = true;
  assert.notEqual(until(60, () => officers.list.some(o => !first.includes(o) && o.state !== 'down')), null, 'nobody came');
});

test('one who got out to look round turns to a player who draws a weapon', () => {
  const look = { x: 0, z: 0, wait: 1 };
  const s = scene({ stars: 0, cruisers: [car({ look })], player: { x: 12, z: 8 } });
  s.tick(3);
  const [o] = s.officers.list;
  assert.equal(o.state, 'search');
  Object.assign(s, { suspect: { id: o.id, approach: false } });
  s.officers.update(DT, { stars: 0, rules: rulesFor(0), player: s.player, cruisers: s.cruisers, suspect: s.suspect });
  assert.equal(o.state, 'investigate');
  s.officers.update(DT, { stars: 0, rules: rulesFor(0), player: s.player, cruisers: s.cruisers });
  assert.equal(o.state, 'search', 'and goes on once it is over');
});
