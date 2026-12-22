import test from 'node:test';
import assert from 'node:assert/strict';
import { createIncident } from '../js/police-incident.js';
import { createSenses } from '../js/police-senses.js';
import { rulesFor, crimeScale } from '../js/police-rules.js';
import { createWanted } from '../js/wanted-system.js';
import { rng } from '../js/traffic-sim.js';

const DT = 0.05;
const officer = (d = 12) => ({ id: 'cop', x: 0, z: 0, yaw: 0, wide: false, d });

// The incident with real eyes and a real wanted level, one officer `d` metres in front of the player.
function scene({ random = () => 0.5, d = 12, patrols } = {}) {
  const incident = createIncident({ random }), senses = createSenses(), wanted = createWanted();
  const cops = patrols || [officer(d)];
  const player = { x: 0, z: d, driving: false };
  const log = [];
  let time = 0;
  function run(seconds, { armed = true, shoot = 0 } = {}) {
    let due = 0;
    for (let t = 0; t < seconds - 1e-9; t += DT) {
      time += DT;
      if (shoot && (due -= DT) <= 0) { incident.shot(); due = shoot; }
      for (const e of incident.update(DT, { stars: wanted.stars, player, armed, patrols: cops, vis: id => senses.vis(id) })) {
        log.push({ ...e, at: time });
        if (e.type === 'star') wanted.addHeat(e.heat, 'warned');
        if (e.type === 'heat') wanted.addHeat(e.heat, 'gunfire');
        if (e.type === 'crime') wanted.addCrime(e.crime, { scale: e.scale });
        if (e.type === 'call') wanted.addHeat(e.heat, 'call');
      }
      if (armed || incident.alert) senses.update(DT, cops, player, { rangeOf: () => rulesFor(wanted.stars).sight, lock: 0.9 });
      else senses.clear();
    }
  }
  const act = (type, report, extra = {}) => {
    const r = incident.crime({ type, report, x: 0, z: d, targetId: 'victim', ...extra });
    if (r.now) wanted.addCrime(type, { scale: r.now.scale });
    return r.outcome;
  };
  const first = type => log.find(e => e.type === type);
  return { incident, wanted, player, log, run, act, first };
}
const SEEN = { seen: true, reported: true }, PHONED = { seen: false, reported: true };

test('a drawn weapon in front of an officer gets a look, then a warning, and no star', () => {
  for (const roll of [0, 0.5, 0.999]) {
    const s = scene({ random: () => roll });
    s.run(6);
    assert.ok(s.first('curious').at < s.first('warn').at);
    assert.ok(s.first('warn').at >= 2.5 && s.first('warn').at <= 4.5, 'warned after ' + s.first('warn').at);
    s.run(2, { armed: false });
    assert.ok(s.first('comply'));
    assert.equal(s.wanted.stars, 0);
  }
});

test('one shot with nobody near is nothing', () => {
  const s = scene({ d: 80 });
  s.run(5, { shoot: 10 });
  assert.deepEqual(s.log, []);
  assert.equal(s.wanted.stars, 0);
});

test('100 seeds: never a star before a warning, and shooting on after it gives one star', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const random = rng(seed);
    const s = scene({ random, d: 6 + random() * 24 });
    s.run(20, { shoot: 0.32 });
    const warn = s.first('warn'), star = s.first('star');
    assert.ok(warn && star, 'seed ' + seed);
    assert.ok(star.at - warn.at > 1.2, 'seed ' + seed + ' time to read the warning');
    assert.ok(!s.log.some(e => e.type === 'heat' && e.at < star.at));
  }
  const s = scene();
  s.run(20, { shoot: 0.32 });
  s.wanted.reset();
  const burst = scene();
  burst.run(1, { shoot: 0.32 });
  burst.run(3.5, { shoot: 0.32 });
  assert.equal(burst.wanted.stars, 1, 'one star, not four');
});

test('five shots in the second after a warning do not count; a later one does', () => {
  const s = scene();
  while (!s.first('warn')) s.run(DT);
  s.run(1.15, { shoot: 0.23 });
  assert.equal(s.wanted.stars, 0);
  s.run(0.5, { shoot: 0.3 });
  assert.equal(s.wanted.stars, 1);
});

test('an officer who loses sight of you gives up without a star', () => {
  const s = scene();
  while (!s.first('warn')) s.run(DT);
  s.player.z = -12; // behind him
  s.run(6);
  assert.ok(s.first('lost'));
  assert.equal(s.wanted.stars, 0);
});

test('hits on one person count less each time', () => {
  assert.equal(crimeScale({ type: 'assault', hits: 0 }), 1);
  assert.equal(crimeScale({ type: 'assault', hits: 2 }), 0.4);
  assert.equal(crimeScale({ type: 'death', hits: 3 }), 0.5);
  assert.equal(crimeScale({ type: 'death', hits: 0 }), 1);
  assert.equal(crimeScale({ type: 'assault-officer', hits: 1 }), 0.25);
});

test('one killing: 2 stars when an officer sees it, 1 when it is only phoned in', () => {
  const kill = (s, report) => { for (let i = 0; i < 3; i++) s.act('assault', report); s.act('death', report); };
  const seen = scene({ d: 80 });
  kill(seen, SEEN);
  assert.equal(seen.wanted.stars, 0, 'the officer needs a moment to react');
  seen.run(1, { armed: false });
  assert.equal(seen.wanted.stars, 2);
  assert.ok(Math.abs(seen.wanted.heat - 49.5) < 1e-9);
  const phoned = scene({ d: 80 });
  kill(phoned, PHONED);
  assert.ok(phoned.incident.calling);
  phoned.run(3.9, { armed: false });
  assert.equal(phoned.wanted.stars, 0, 'the call is still running');
  phoned.run(6, { armed: false });
  assert.equal(phoned.wanted.stars, 1);
  assert.equal(phoned.incident.calling, false);
});

test('leaving before the call ends halves it; hush stops it', () => {
  const s = scene({ d: 80 });
  s.act('vehicle-theft', PHONED);
  s.player.z = 80 + 70;
  s.run(10, { armed: false });
  assert.equal(s.first('call').heat, 10);
  const quiet = scene({ d: 80 });
  assert.equal(quiet.incident.hush(), false);
  quiet.act('assault', PHONED);
  assert.equal(quiet.incident.hush(), true);
  quiet.run(10, { armed: false });
  assert.equal(quiet.first('call'), undefined);
});

test('a call by the wounded person alone ends with that person; a bystander still gets through', () => {
  const NOBODY = { seen: false, reported: false };
  const alone = scene({ d: 80 });
  alone.act('assault', { ...PHONED, witnesses: 1 });
  assert.equal(alone.incident.calling, true);
  alone.act('death', NOBODY);
  assert.equal(alone.incident.calling, false);
  const watched = scene({ d: 80 });
  watched.act('assault', { ...PHONED, witnesses: 1 });
  watched.act('assault', { ...PHONED, witnesses: 2 });
  watched.act('death', NOBODY);
  assert.equal(watched.incident.calling, true);
});

test('theft and anything against an officer count at once; a release buys quiet', () => {
  const s = scene();
  s.act('vehicle-theft', SEEN);
  assert.equal(s.wanted.stars, 2);
  const cop = scene();
  cop.act('assault-officer', SEEN, { officer: true, targetId: 'cop' });
  assert.equal(cop.wanted.stars, 2);
  const out = scene();
  out.incident.excuse(10);
  out.run(9);
  assert.deepEqual(out.log, []);
  out.run(6);
  assert.ok(out.first('warn'));
});

test('the same seed plays the same way and another one does not', () => {
  const play = seed => {
    const s = scene({ random: rng(seed) });
    s.run(20, { shoot: 0 });
    return JSON.stringify(s.log);
  };
  assert.equal(play(7), play(7));
  assert.notEqual(play(7), play(8));
});
