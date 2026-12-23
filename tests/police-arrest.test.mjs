// Arrests are announced, take a moment and can be walked away from (js/police-system.js, wanted-game.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPolice } from '../js/police-system.js';
import { createWantedGame } from '../js/wanted-game.js';
import { createWanted } from '../js/wanted-system.js';
import { createGameEvents } from '../js/game-events.js';
import { arrestFor } from '../js/police-ui.js';
import { SCENE_SECONDS, STAR_GRACE } from '../js/police-rules.js';

const still = (x = 28, z = 0, extra = {}) => ({ x, z, speed: 0, driving: true, health: 100, ...extra });

test('a cruiser that parked short of the player sends its crew over the last metres', () => {
  const police = createPolice({ random: () => 0.5 });
  const car = police.add(28, 8);
  let busted = false;
  for (let t = 0; t < 20 && !busted; t += 0.05) {
    Object.assign(car, { x: 28, z: 8, speed: 0, heading: Math.PI }); // as close as the road lets it get
    busted = police.update(0.05, { stars: 2, player: still() }).busted;
  }
  assert.equal(busted, true);
});

test('while held no arrest starts, but the crew already walks up', () => {
  const police = createPolice({ random: () => 0.5 });
  police.add(28, 6);
  for (let t = 0; t < 10; t += 0.05) assert.equal(police.update(0.05, { stars: 2, player: still(), hold: true }).arrest, 0);
  assert.equal(police.officers.list.length, 2);
});

function game({ police, patrols = [], armed = false } = {}) {
  const events = createGameEvents(), said = [], seen = [];
  const wanted = createWanted({ onChange: c => events.emit('wanted:change', c) });
  let busted = 0, fined = 0;
  const state = { health: 100, money: 500 };
  const wg = createWantedGame({
    wanted, police, events, story: { showNarrative: text => said.push(text) }, state,
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)), onBusted: () => { busted++; wanted.reset('detained'); },
    onFined: () => { fined++; wanted.reset('reset'); },
    ui: { update: s => seen.push(arrestFor(s)) },
  });
  const tick = (seconds, extra = {}) => {
    for (let t = 0; t < seconds; t += 0.05) {
      wg.update(0.05, { player: { x: 28, z: 0 }, driving: null, speed: 0, armed, patrols, ...extra });
    }
  };
  return { wg, wanted, tick, said, seen, state, get busted() { return busted; }, get fined() { return fined; } };
}
const fakePolice = (extra = {}) => ({ update: () => ({ seen: true, busted: false, pit: [] }), vis: () => 1, lastKnown: null, ...extra });
// A real officer, a real chase: only the walls are missing.
const officer = (z = 7) => ({ id: 'cop', police: true, holder: { position: { x: 28, z }, rotation: { y: Math.PI } } });
const withOfficer = (extra = {}) => game({ police: createPolice({ random: () => 0.5 }), patrols: [officer()], ...extra });

test('an officer on foot fines somebody who stands still at one star, with a bar first', () => {
  const g = withOfficer();
  g.wanted.set(12);
  g.tick(STAR_GRACE - 0.2);
  assert.equal(g.fined, 0, 'time to read the star');
  assert.ok(g.said.some(t => /Hands where I can see them/.test(t)), 'and told to stop');
  g.tick(2);
  assert.match(g.seen.at(-1).text, /\$40 fine/);
  g.tick(5);
  assert.equal(g.fined, 1);
  assert.equal(g.busted, 0);
});

test('at two stars the same ends in custody; an alarm makes one star count too', () => {
  for (const [heat, extra] of [[45, {}], [12, { strict: true }]]) {
    const g = withOfficer();
    g.wanted.set(heat);
    g.tick(16, extra);
    assert.deepEqual([g.busted, g.fined], [1, 0], `heat ${heat}`);
  }
});

test('running off, or driving off, is never an arrest', () => {
  for (const extra of [{ speed: 8.5 }, { driving: { speed: 9, heading: 0 } }]) {
    const g = withOfficer();
    g.wanted.set(12);
    let z = 0;
    for (let t = 0; t < 20; t += 0.05) { z -= (extra.speed || 9) * 0.05; g.tick(0.05, { ...extra, player: { x: 28, z } }); }
    assert.deepEqual([g.busted, g.fined], [0, 0]);
  }
});

test('stun pulses alone never take the last of the health', () => {
  const g = withOfficer();
  for (let i = 0; i < 40; i++) { g.wanted.set(200); g.tick(2, { speed: 1, armed: true }); if (g.busted) break; assert.ok(g.state.health >= 5, `health ${g.state.health}`); }
  const pulses = createWantedGame({ wanted: g.wanted, police: fakePolice({ update: () => ({ seen: true, pit: [], stun: [{ hp: 8, floor: 5 }] }) }), events: createGameEvents(),
    story: { showNarrative() {} }, state: g.state, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), onBusted() {} });
  for (let i = 0; i < 60; i++) pulses.update(0.05, { player: { x: 0, z: 0 }, driving: null });
  assert.equal(g.state.health, 5);
});

test('"They lost you" waits until it is true, and is said once', () => {
  let seen = true;
  const g = game({ police: fakePolice({ update: () => ({ seen, busted: false, pit: [] }) }) });
  g.wanted.set(45); g.tick(1);
  const said = () => g.said.filter(t => t.startsWith('They lost you')).length;
  seen = false; g.tick(6.5); seen = true; g.tick(0.5);
  assert.equal(said(), 0, 'a glimpse right after is no news');
  seen = false; g.tick(9);
  assert.equal(said(), 1);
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
