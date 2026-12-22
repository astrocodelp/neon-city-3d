// Arrests are announced, take a moment and can be walked away from (js/police-system.js, wanted-game.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPolice } from '../js/police-system.js';
import { createWantedGame } from '../js/wanted-game.js';
import { createWanted } from '../js/wanted-system.js';
import { createGameEvents } from '../js/game-events.js';
import { noticeFor } from '../js/police-ui.js';
import { ARREST_SECONDS, SCENE_SECONDS, STAR_GRACE } from '../js/police-rules.js';

const still = (x = 28, z = 0, extra = {}) => ({ x, z, speed: 0, driving: true, health: 100, ...extra });
const run = (police, seconds, ctx) => { let r; for (let t = 0; t < seconds; t += 0.05) r = police.update(0.05, ctx); return r; };

test('a cruiser that parked short of the player sends its crew over the last metres', () => {
  const police = createPolice({ random: () => 0.5 });
  const car = police.add(28, 8);
  let busted = false;
  for (let t = 0; t < 8 && !busted; t += 0.05) {
    Object.assign(car, { x: 28, z: 8, speed: 0, heading: Math.PI }); // as close as the road lets it get
    busted = police.update(0.05, { stars: 2, player: still() }).busted;
  }
  assert.equal(busted, true);
});

test('a parked cruiser that rolls closer does not start the arrest again', () => {
  const police = createPolice({ random: () => 0.5 });
  const car = police.add(28, 8);
  let last = 0;
  for (let t = 0; t < 6; t += 0.05) {
    Object.assign(car, { x: 28, z: 8, speed: t > 5 ? 2 : 0, heading: Math.PI });
    const { arrest } = police.update(0.05, { stars: 2, player: still(), bustTime: ARREST_SECONDS });
    assert.ok(arrest >= last, `the count fell from ${last} to ${arrest} at ${t.toFixed(2)} s`);
    last = arrest;
  }
  assert.ok(last > 0.5);
});

test('while held nothing counts, and the arrest time is what the caller asks for', () => {
  const police = createPolice({ random: () => 0.5 });
  police.add(28, 5);
  assert.equal(run(police, 5, { stars: 2, player: still(), hold: true }).busted, false);
  const half = run(police, 1.75, { stars: 2, player: still(), bustTime: ARREST_SECONDS });
  assert.ok(!half.busted && half.arrest > 0.4 && half.arrest < 0.6, `arrest ${half.arrest}`);
});

function game({ police, patrols = [], armed = false } = {}) {
  const events = createGameEvents(), said = [], seen = [];
  const wanted = createWanted({ onChange: c => events.emit('wanted:change', c) });
  let busted = 0;
  const wg = createWantedGame({
    wanted, police, events, story: { showNarrative: text => said.push(text) }, state: { health: 100 },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)), onBusted: () => { busted++; wanted.reset('detained'); },
    ui: { update: s => seen.push(noticeFor(s)) },
  });
  const tick = (seconds, extra = {}) => {
    for (let t = 0; t < seconds; t += 0.05) {
      wg.update(0.05, { player: { x: 28, z: 0 }, driving: null, speed: 0, armed, patrols, ...extra });
    }
  };
  return { wg, wanted, tick, said, seen, get busted() { return busted; } };
}
const fakePolice = (extra = {}) => ({ update: () => ({ seen: true, busted: false, pit: [] }), vis: () => 1, lastKnown: null, ...extra });
const officer = { id: 'cop', police: true, holder: { position: { x: 28, z: 6 }, rotation: { y: 0 } } };

test('an officer on foot detains a player who stands still unarmed, with a countdown first', () => {
  const g = game({ police: fakePolice(), patrols: [officer] });
  g.wanted.set(45);
  g.tick(STAR_GRACE - 0.2);
  assert.equal(g.busted, 0, 'time to read the alarm');
  assert.equal(g.wg.yields, true, 'and no stun pulse meanwhile');
  g.tick(1.5);
  assert.equal(g.seen.at(-1).kind, 'arrest');
  assert.equal(g.busted, 0);
  g.tick(ARREST_SECONDS);
  assert.equal(g.busted, 1);
});

test('an officer also detains somebody who sits in a stopped car, not one who drives or reverses', () => {
  for (const [speed, busted] of [[0, 1], [6, 0], [-3, 0]]) {
    const g = game({ police: fakePolice(), patrols: [officer] });
    g.wanted.set(12);
    g.tick(STAR_GRACE + ARREST_SECONDS + 0.5, { driving: { speed } });
    assert.equal(g.busted, busted, `at ${speed} m/s`);
  }
});

test('walking away or keeping the gun out stops the officer arrest', () => {
  for (const extra of [{ speed: 3 }, { armed: true }]) {
    const g = game({ police: fakePolice(), patrols: [officer] });
    g.wanted.set(45);
    g.tick(20, extra);
    assert.equal(g.busted, 0);
    assert.equal(g.wg.yields, false);
  }
});

test('standing at the scene unseen does not shake the police at once, and losing them is said', () => {
  const police = fakePolice({ update: () => ({ seen: false, busted: false, pit: [] }), lastKnown: { x: 28, z: 0 } });
  const g = game({ police });
  g.wanted.addHeat(45, 'heist-alarm');
  g.tick(SCENE_SECONDS);
  assert.equal(g.wanted.stars, 2);
  g.tick(16);
  assert.equal(g.wanted.stars, 0);
  assert.ok(g.said.includes('You lost them. The police have given up.'));
});
