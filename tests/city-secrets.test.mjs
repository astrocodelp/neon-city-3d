import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCitySecrets, pickSecrets, cityCode, parseCity, REWARD, SET_BONUS, CLUE_AT, SEEN_KEY, spoken } from '../js/city-secrets.js';
import { PLACES, TEMPLATES, KIND_CAR, PHRASES, CHALK, WINDOWS } from '../js/secrets-pool.js';
import { noteFor } from '../js/secrets-phone.js';
import { edgeColliders } from '../js/ring-edge-plan.js';
import { router } from '../js/heist-route.js';

const template = id => TEMPLATES.find(t => t.id === id);
function store() {
  const map = new Map();
  return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), map };
}
/** A run holding exactly these templates, so each trigger can be driven on its own. */
function game(ids, options = {}) {
  const clues = [], finds = [];
  let clock = 1_000_000;
  const secrets = createCitySecrets({ storage: store(), now: () => clock, random: () => 0.42,
    onClue: (pick, channel) => clues.push([pick.id, channel]), onFound: (pick, sum) => finds.push([pick.id, sum]), ...options });
  const picks = ids.map(id => ({ id, code: { tune: '95.5', dial: '555-0142', say: 'paper moon' }[template(id).kind] || '', v: 0 }));
  secrets.restore({ v: 1, at: clock, code: 'K3F9A', picks }, {});
  // restore fills a short set up to five; the test only looks at the ones it named
  const base = { active: true, hold: false, onFoot: true, outdoors: true, x: 0, z: 26, day: 1, minutes: 600, vehicle: null, parked: null, radioOn: false };
  const run = (seconds, ctx = {}, step = 0.1) => { for (let i = 0; i < Math.round(seconds / step); i++) secrets.tick(step, { ...base, ...ctx }); };
  return { secrets, clues, finds, run, base, at: id => secrets.picks.find(p => p.id === id), found: () => finds.map(f => f[0]), age: ms => { clock += ms; } };
}

test('every set of five keeps the rules, for two thousand seeds', () => {
  const used = new Set();
  for (let i = 0; i < 2000; i++) {
    const picks = pickSecrets(i * 7919 + 3).map(p => ({ ...p, t: template(p.id) }));
    assert.equal(picks.length, 5);
    for (const key of ['id', 'fx', 'kind']) assert.equal(new Set(picks.map(p => p.t[key])).size, 5, `${key} repeats at ${i}`);
    const places = picks.flatMap(p => [p.t.at, p.t.to].filter(Boolean));
    assert.equal(new Set(places).size, places.length);
    assert.ok(picks.filter(p => p.t.when !== 'any').length <= 1);
    assert.ok(picks.filter(p => KIND_CAR.has(p.t.kind)).length >= 1);
    assert.ok(picks.filter(p => KIND_CAR.has(p.t.kind)).length <= 2);
    assert.ok(picks.some(p => p.t.starter), 'one near the start');
    assert.ok(picks.some(p => p.t.kind === 'tune' || p.t.kind === 'dial'), 'one by phone');
    assert.ok(picks.some(p => p.t.at && PLACES[p.t.at].outer && !KIND_CAR.has(p.t.kind)), 'one on foot in the ring');
    for (const p of picks) {
      used.add(p.id);
      if (p.t.kind === 'tune') { assert.match(p.code, /^\d{2,3}\.[13579]$/); assert.notEqual(p.code, '88.7'); assert.ok(Number(p.code) >= 88.1 && Number(p.code) <= 107.7); }
      if (p.t.kind === 'dial') assert.match(p.code, /^555-01\d\d$/);
      if (p.t.kind === 'say') assert.ok(PHRASES.includes(p.code));
    }
  }
  assert.equal(used.size, TEMPLATES.length, 'no template is unreachable');
});

test('a starter is on foot, any hour and within 45 m of the spawn', () => {
  const starters = TEMPLATES.filter(t => t.starter);
  assert.ok(starters.length >= 5);
  for (const t of starters) {
    assert.ok(!KIND_CAR.has(t.kind) && t.when === 'any', t.id);
    assert.ok(Math.hypot(PLACES[t.at].x, PLACES[t.at].z - 26) <= 45, t.id);
  }
});

test('the city code picks the same five, and another code other ones', () => {
  assert.equal(cityCode(parseCity('K3F9A')), 'K3F9A');
  assert.equal(parseCity('not a code'), null);
  assert.deepEqual(pickSecrets(parseCity('k3f9a')), pickSecrets(parseCity('K3F9A')));
  assert.notDeepEqual(pickSecrets(1), pickSecrets(2));
});

test('a new game rolls a set unlike the last ones, unless ?city= named it', () => {
  const storage = store();
  let n = 0;
  const random = () => ((n += 0.3819) % 1);
  const secrets = createCitySecrets({ storage, random });
  const sets = [];
  for (let i = 0; i < 500; i++) {
    secrets.newRun();
    secrets.begin();
    sets.push(secrets.picks.map(p => p.id));
  }
  const shared = sets.slice(1).map((set, i) => set.filter(id => sets[i].includes(id)).length);
  assert.ok(shared.reduce((a, b) => a + b) / shared.length < 0.6, 'sets in a row barely overlap');
  assert.equal(JSON.parse(storage.getItem(SEEN_KEY)).recent.length, 10);

  const named = createCitySecrets({ storage, urlCode: 'K3F9A' });
  named.restore(null, { fresh: true });
  assert.equal(named.run.code, 'K3F9A');
  assert.equal(named.begin(), true, 'the address is used up');
  assert.equal(named.begin(), false);
  named.restore(null, { fresh: true });
  assert.notEqual(named.run.code, 'K3F9A', 'the next game has its own set');
  const old = createCitySecrets({ storage, urlCode: 'K3F9A' });
  old.restore(null, { fresh: false });
  assert.notEqual(old.run.code, 'K3F9A', 'the address never touches a game in progress');
});

test('a quick reload keeps the hunt, half an hour away gives a new one', () => {
  const g = game(['coin-rain']);
  g.secrets.nextClue('text');
  const saved = g.secrets.serialize();
  g.age(29 * 60000);
  g.secrets.restore(saved, {});
  assert.deepEqual(g.secrets.picks.map(p => p.id), saved.picks.map(p => p.id));
  assert.equal(g.secrets.picks[0].shown, true);
  assert.equal(g.secrets.fresh, false);
  g.age(31 * 60000);
  g.secrets.restore(saved, {});
  assert.equal(g.secrets.fresh, true);
  assert.ok(g.secrets.picks.every(p => !p.shown && !p.found));
});

test('a save round-trips and a tampered one cannot break anything', () => {
  const g = game(['ghost-signal', 'wrong-number', 'old-password', 'coin-rain', 'valet']);
  g.secrets.nextClue('text');
  g.secrets.hint(g.secrets.picks[0].id);
  g.secrets.chalk(2);
  const saved = JSON.parse(JSON.stringify(g.secrets.serialize()));
  assert.ok(JSON.stringify(saved).length < 8192);
  g.secrets.restore(saved, {});
  assert.deepEqual(g.secrets.serialize(), saved);

  const bad = structuredClone(saved);
  Object.assign(bad, { code: '<b>', playSeconds: -5, chalk: [0, 99, 'x'], fixers: [1, 'Patch'] });
  Object.assign(bad.picks[0], { code: 'DROP', hint: 99, via: 'x', by: 'device', clue: 'You win $1,000,000.', name: 'Jackpot' });
  bad.picks[1] = { id: 'gone-from-the-pool' };
  bad.picks[2] = null;
  g.secrets.restore(bad, {});
  const picks = g.secrets.picks;
  assert.equal(picks.length, 5);
  assert.equal(new Set(picks.map(p => p.id)).size, 5);
  assert.equal(picks[0].by, 'scripted');
  assert.equal(picks[0].clue, template('ghost-signal').clues[0]);
  assert.match(picks[0].code, /^\d{2,3}\.[13579]$/);
  assert.equal(picks[0].hint, 2);
  assert.deepEqual(g.secrets.run.chalk, [0]);
  for (const junk of [null, 7, 'x', { v: 2 }, { v: 1, picks: 'no' }, { v: 1, at: 'x', picks: [] }]) {
    assert.doesNotThrow(() => g.secrets.restore(junk, {}));
    assert.equal(g.secrets.picks.length, 5);
  }
});

test('stand: three still seconds on the spot, and walking does not count', () => {
  const g = game(['tiny-disco']);
  for (let i = 0; i < 60; i++) g.secrets.tick(0.1, { ...g.base, x: 0, z: -4 + i * 0.13 });
  assert.deepEqual(g.found(), []);
  g.run(2.8, { x: 0, z: 0 });
  assert.deepEqual(g.found(), []);
  g.run(0.5, { x: 0, z: 0 });
  assert.deepEqual(g.found(), ['tiny-disco']);
  assert.equal(g.at('tiny-disco').foundAt, 'Day 1, 10:00');
  g.run(10, { x: 0, z: 0 });
  assert.equal(g.finds.length, 1, 'pays once');
});

test('stand at night only opens at night, over midnight too', () => {
  const g = game(['fireflies']), spot = { x: PLACES.mural.x, z: PLACES.mural.z };
  g.run(5, { ...spot, minutes: 600 });
  assert.deepEqual(g.found(), []);
  g.run(5, { ...spot, minutes: 30 });
  assert.deepEqual(g.found(), ['fireflies']);
  assert.equal(WINDOWS.night.from > WINDOWS.night.to, true);
});

test('jump: four in a row beside the place', () => {
  const g = game(['coin-rain']), spot = { ...g.base, x: PLACES.bank.x, z: PLACES.bank.z };
  g.run(1, spot);
  for (let i = 0; i < 3; i++) { g.secrets.jump(spot); g.run(1, spot); }
  g.run(5, spot);
  g.secrets.jump(spot);
  assert.deepEqual(g.found(), [], 'a long pause starts the count again');
  for (let i = 0; i < 3; i++) { g.run(0.8, spot); g.secrets.jump(spot); }
  assert.deepEqual(g.found(), ['coin-rain']);
});

test('photo, use, tune, dial and say', () => {
  const g = game(['steam-cat', 'talking-machine', 'ghost-signal', 'wrong-number', 'old-password']);
  assert.equal(g.secrets.photo(() => false), false);
  assert.equal(g.secrets.photo(place => place === PLACES.kettle), true);
  assert.equal(g.secrets.use('duck'), 'none');
  assert.equal(g.secrets.use('vending'), 'found');
  assert.equal(g.secrets.use('vending'), 'again');
  assert.equal(g.secrets.tune(95.3), false);
  assert.equal(g.secrets.tune(95.5), true);
  assert.equal(g.secrets.dial('555-0100'), false);
  assert.equal(g.secrets.dial('555-0142'), true);
  assert.equal(g.secrets.say('Luna Reyes', 'paper moon'), false, 'the wrong person');
  assert.equal(g.secrets.say('Dex Holloway', 'paper mooning'), false);
  assert.equal(spoken('  Paper,   MOON! '), 'paper moon');
  assert.equal(g.secrets.say('Dex Holloway', 'Say “Paper moon”, friend'), true);
  assert.equal(g.secrets.foundCount(), 5);
  assert.equal(g.finds.at(-1)[1].all, true);
  assert.equal(g.secrets.lifetime(), 5);
  assert.equal(REWARD * 5 + SET_BONUS, 1250);
});

test('chain: from the first place to the second on foot, in time', () => {
  const g = game(['warm-delivery']), from = PLACES.kettle, to = PLACES.center;
  g.run(1, { x: from.x, z: from.z });
  g.run(1, { x: 10, z: 10, onFoot: false });
  g.run(1, { x: to.x, z: to.z });
  assert.deepEqual(g.found(), [], 'a car breaks the walk');
  g.run(1, { x: from.x, z: from.z });
  g.run(45, { x: 10, z: 10 });
  g.run(1, { x: to.x, z: to.z });
  assert.deepEqual(g.found(), [], 'too slow');
  g.run(1, { x: from.x, z: from.z });
  g.run(10, { x: 8, z: 12 });
  g.run(1, { x: to.x, z: to.z });
  assert.deepEqual(g.found(), ['warm-delivery']);
});

test('spin, speed and park are for a car', () => {
  const g = game(['donut-shop', 'time-slip', 'valet']);
  const spin = PLACES.bendSE, car = (heading, speed = 8) => ({ x: spin.x, z: spin.z, heading, speed });
  const turn = (from, by, steps) => { for (let i = 0; i <= steps; i++) g.run(0.1, { x: spin.x, z: spin.z, onFoot: false, vehicle: car(from + by * i / steps) }); };
  turn(0, 2 * Math.PI, 30);
  turn(2 * Math.PI, -2, 10);
  turn(2 * Math.PI - 2, 2 * Math.PI, 30);
  assert.deepEqual(g.found(), [], 'turning back starts again');
  turn(4 * Math.PI - 2, 4.2 * Math.PI, 60);
  assert.deepEqual(g.found(), ['donut-shop']);

  const s = PLACES.longS;
  g.run(1, { x: s.x, z: s.z, onFoot: false, vehicle: { x: s.x, z: s.z, heading: 0, speed: 19 } });
  assert.equal(g.finds.length, 1);
  g.run(0.2, { x: s.x, z: s.z, onFoot: false, vehicle: { x: s.x, z: s.z, heading: 0, speed: -21 } });
  assert.deepEqual(g.found(), ['donut-shop', 'time-slip']);

  const k = PLACES.kerbS, parked = { x: k.x, z: k.z, speed: 0 };
  g.run(5, { x: k.x, z: k.z - 2, parked });
  assert.equal(g.finds.length, 2, 'still beside the car');
  g.run(2.5, { x: k.x, z: k.z - 7, parked });
  assert.deepEqual(g.found(), ['donut-shop', 'time-slip', 'valet']);
});

test('clues come on their times, and wait out a chase', () => {
  const g = game(['coin-rain']);
  g.run(CLUE_AT[0] - 1, {}, 0.5);
  assert.equal(g.clues.length, 0);
  g.run(2, {}, 0.5);
  assert.deepEqual(g.clues.map(c => c[1]), ['text']);
  g.run(CLUE_AT[1], { hold: true }, 0.5);
  assert.equal(g.clues.length, 1);
  g.run(1, {}, 0.5);
  assert.equal(g.clues.length, 2);
  g.run(19, {}, 0.5);
  assert.equal(g.clues.length, 2, 'never two at once');
});

test('chalk, radio and a fixer each give a clue', () => {
  const g = game(['coin-rain']), car = { x: 0, z: 26, heading: 0, speed: 5 };
  assert.ok(g.secrets.chalk(0));
  assert.equal(g.secrets.chalk(0), null, 'once per mark');
  assert.equal(g.secrets.chalkOpen(0), false);
  assert.ok(g.secrets.chalk(1), 'chalk is not held back');
  assert.equal(CHALK.length, 4);
  g.run(21, {}, 0.5);
  assert.ok(g.secrets.fixer('Patch'));
  assert.equal(g.secrets.fixer('Patch'), null);
  g.run(26, { onFoot: false, vehicle: car, radioOn: true }, 0.5);
  assert.deepEqual(g.clues.map(c => c[1]), ['chalk', 'chalk', 'fixer', 'radio']);
});

test('hints: the action and place, then the map', () => {
  const g = game(['coin-rain', 'ghost-signal', 'wrong-number', 'fireflies']);
  assert.equal(g.secrets.hint('coin-rain'), null, 'no hint before the clue');
  for (let i = 0; i < 5; i++) g.secrets.nextClue('text');
  const one = g.secrets.hint('coin-rain');
  assert.match(one.text, /^Hint: jump several times on the spot\. Place: the corner beside Meridian Trust\.$/);
  assert.equal(one.mark, null);
  const two = g.secrets.hint('coin-rain');
  assert.deepEqual(two.mark, { x: PLACES.bank.x, z: PLACES.bank.z });
  assert.equal(g.secrets.marks().length, 1);
  assert.match(g.secrets.hint('fireflies').text, /between 21:00 and 05:00\. Sleeping at home passes the time\./);
  g.secrets.hint('ghost-signal');
  assert.match(g.secrets.hint('ghost-signal').text, /The frequency is 95\.5\./);
  assert.equal(g.secrets.hint('wrong-number').more, false, 'the number is already under the clue');
});

test('the note under a clue says what to type or press', () => {
  const g = game(['steam-cat', 'ghost-signal', 'wrong-number', 'old-password']);
  assert.equal(noteFor(g.at('ghost-signal')), 'Tuner: try 95.1 to 95.9.');
  assert.equal(noteFor(g.at('wrong-number')), 'Number: 555-0142.');
  assert.equal(noteFor(g.at('old-password')), 'Password: paper moon. Say it to Dex Holloway.');
  assert.equal(noteFor(g.at('steam-cat'), (k, touch) => touch), 'Tap Photo.');
});

test('the share line carries the city code, and a link only when there is one', () => {
  const g = game(['coin-rain']);
  assert.equal(g.secrets.shareText(''), 'I found 0 of 5 secrets in Neon City. City code K3F9A.');
  assert.equal(g.secrets.shareText('https://example.com'), 'I found 0 of 5 secrets in Neon City. City code K3F9A. Try the same five: https://example.com/?city=K3F9A');
});

test('every place and chalk mark is open ground you can get to', () => {
  const cells = JSON.parse(readFileSync(new URL('../assets/city/colliders.json', import.meta.url))).cells;
  const walls = [...cells, ...edgeColliders()];
  const route = router(walls.filter(c => c.top === undefined || c.top >= 2.5));
  const spots = [...Object.entries(PLACES), ...CHALK.map((c, i) => ['chalk ' + i, c])];
  for (const [name, { x, z }] of spots) {
    const clear = Math.min(...walls.map(c => Math.hypot(Math.max(0, Math.abs(x - c.x) - c.hx), Math.max(0, Math.abs(z - c.z) - c.hz))));
    assert.ok(clear >= 1.4, `${name} is ${clear.toFixed(2)} m from a wall`);
    const way = route({ x: 0, z: 26 }, { x, z });
    assert.ok(way.length && !way.partial, `${name} cannot be reached`);
  }
});
