import test from 'node:test';
import assert from 'node:assert/strict';
import { simulationPaused, venueOpen, FREE_VENUES } from '../js/world-gates.js';
import { calmNpcs, moveActor } from '../js/street-life.js';
import { createCombatSystem } from '../js/combat-system.js';
import { createWanted, isWantedReset } from '../js/wanted-system.js';
import { doors } from '../js/interiors.js';

test('the simulation holds still while paused, in a panel or in a conversation', () => {
  assert.equal(simulationPaused(), false);
  assert.equal(simulationPaused({ blocked: true }), true);
  assert.equal(simulationPaused({ panel: 'heists' }), true);
  assert.equal(simulationPaused({ panel: 'help' }), true);
  assert.equal(simulationPaused({ dialogueOpen: true }), true);
  assert.equal(simulationPaused({ blocked: false, panel: null, dialogueOpen: false }), false);
  assert.equal(simulationPaused({ startVisible: true }), true, 'the start screen alone is enough');
});

test('economy and service venues stay open during a contract; other story venues stay locked', () => {
  // The second market, the second bank, the gym and The Pit are open too: no contract works in their rooms.
  assert.deepEqual([...FREE_VENUES].sort(), ['Daybreak_Market', 'Garden_Flat', 'Ionworks_Armory', 'Ironcomb_Barber', 'Meridian_Bank', 'Meridian_Motors', 'Neon_Bank', 'Neon_Casino', 'Neon_Gym', 'Neon_Motors_Garage', 'Nexus_Cafe', 'Player_Apartment', 'Prism_Strand_Salon', 'Skyline_Loft', 'Sunburst_Market', 'Switchback_Suite', 'Underground_Fight_Club']);
  const files = new Set(doors.map(d => d.file));
  for (const f of FREE_VENUES) assert.ok(files.has(f), `${f} is a real venue`);
  for (const door of doors) {
    assert.equal(venueOpen(door.file, {}), true, 'no contract: everything opens');
    const during = venueOpen(door.file, { contractActive: true, stageRoom: null });
    assert.equal(during, FREE_VENUES.includes(door.file), `${door.file} during a contract`);
    assert.equal(venueOpen(door.file, { contractActive: true, stageRoom: door.file }), true, 'the stage room is open');
  }
  assert.equal(venueOpen('BEK_Studios', { contractActive: true, stageRoom: 'Astrocode_HQ' }), false);
});

test('calmNpcs clears hostile and intent on every npc', () => {
  const list = [{ hostile: 170, intent: 'fight', remaining: 2 }, { hostile: 0, intent: 'run', remaining: 5 }, { hostile: 0, intent: null }];
  calmNpcs(list);
  for (const n of list) { assert.equal(n.hostile, 0); assert.equal(n.intent, null); }
  assert.doesNotThrow(() => calmNpcs(undefined));
  // a hostile fixer next to the player turns to fight; after calmNpcs it does not
  const actor = hostile => { const holder = { position: { x: 0, z: 0 }, rotation: { y: 0 } }; return { hostile, intent: null, remaining: 0, holder, def: {} }; };
  const hunter = actor(170), calmed = actor(170);
  moveActor(hunter, { x: 0, z: 0 }, { x: 3, z: 0 }, 0, 0.1, (x, z) => [x, z], []);
  assert.equal(hunter.intent, 'fight');
  calmNpcs([calmed]);
  moveActor(calmed, { x: 0, z: 0 }, { x: 3, z: 0 }, 0, 0.1, (x, z) => [x, z], []);
  assert.notEqual(calmed.intent, 'fight');
});

test('repeated hits on a wounded non-lethal fixer add one assault, not one per hit', () => {
  const crimes = [];
  const combat = createCombatSystem({ onCrime: c => crimes.push(c.type) });
  const mara = { id: 'mara', x: 0, z: -5, health: 100, nonLethal: true };
  combat.register(mara.id, mara);
  for (let i = 0; i < 3; i++) combat.damage(mara.id, 34); // 100 -> 66 -> 32 -> 1
  assert.equal(mara.health, 1);
  const before = crimes.length;
  for (let i = 0; i < 20; i++) combat.damage(mara.id, 34);
  assert.equal(crimes.length, before, 'a whole magazine into a fleeing fixer adds no more heat');
  assert.equal(mara.hostile > 0, true, 'still hostile');
  combat.tick(200); // hostile window over: a new attack on it is a crime again
  combat.damage(mara.id, 34);
  assert.equal(crimes.length, before + 1);
  const afterWindow = crimes.length;
  // ordinary pedestrians still count every hit
  const ped = { id: 'ped', x: 0, z: 5, health: 100 };
  combat.register(ped.id, ped);
  combat.damage(ped.id, 10); combat.damage(ped.id, 10);
  assert.equal(crimes.length, afterWindow + 2);
});

test('wanted resets carry a reason the runner and the radio can recognise', () => {
  const seen = [];
  const w = createWanted({ onChange: c => seen.push(c) });
  w.addCrime('vehicle-theft'); w.reset('detained');
  assert.equal(seen.at(-1).reason, 'detained'); assert.ok(isWantedReset(seen.at(-1).reason));
  w.addCrime('vehicle-theft'); w.update(20, { seenByPolice: false });
  assert.ok(!isWantedReset(seen.at(-1).reason), 'decay is a real evasion');
});

test('no news reason talks about the player', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../js/game.js', import.meta.url), 'utf8');
  const reasons = [...source.matchAll(/pushNews\(\s*(['`])(.*?)\1/g)].map(m => m[2]);
  assert.ok(reasons.length >= 3);
  for (const reason of reasons) assert.doesNotMatch(reason, /\bplayer\b/i);
  // The completed-contract headline is written by the game, no longer asked for with a reason.
  const { NEWS, NEWS_PROTECTED } = await import('../js/story-content.js');
  assert.equal(Object.keys(NEWS).length, 5);
  for (const text of [...Object.values(NEWS).flat(), NEWS_PROTECTED]) assert.doesNotMatch(text, /\bplayer\b/i);
});
