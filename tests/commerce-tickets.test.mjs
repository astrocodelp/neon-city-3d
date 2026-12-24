import test from 'node:test';
import assert from 'node:assert/strict';
import { readCommerce, transact, INVENTORY_SLOTS } from '../js/commerce.js';
import { createTickets, crossedRedSignal, readTickets, SPEED_LIMIT } from '../js/traffic-tickets.js';
import { signalLayout } from '../js/traffic-sim.js';
import { doors } from '../js/interiors.js';
import { replacedSign } from '../js/building-names.js';

test('shops charge once, validate bag and equipment, and roll back failed saves', () => {
  const commerce = readCommerce({order: ['nova', 'nova', 'bogus'], bag: {water: 2}});
  const player = {money: 500, health: 45};
  const run = (kind, id, save = () => true) => transact({kind,id,commerce,player,save});
  assert.equal(commerce.order.length, 13);
  assert.deepEqual(new Set(commerce.order), new Set(INVENTORY_SLOTS));
  assert.equal(commerce.order[0], 'nova');
  assert.equal(run('supply','meal').ok, true);
  assert.equal(run('consume','meal').ok, true);
  assert.equal(player.health, 67);
  assert.equal(run('equipment','nova',() => false).ok, undefined);
  assert.equal(player.money, 486);
  assert(!commerce.equipment.includes('nova'));
  assert.equal(run('equipment','nova').ok, true);
  assert.match(run('equipment','nova').message, /already/);
  assert.equal(player.money, 306);
  assert.match(run('vehicle','city').message, /need/);
  assert.equal(run('hair','braids').ok, true);
  assert.equal(readCommerce(commerce).hair, 'braids');
});

test('ticket requires a witness and an officer can give it after the driver stops', () => {
  const citations = createTickets();
  const officer = {holder: {position: {x: 4, z: 0}}};
  const frame = {speed: SPEED_LIMIT + 2, driving: true, heat: 0, player: {x: 0, z: 0}};
  assert.equal(citations.update(1.2, frame), null);
  assert.equal(citations.update(.1, {...frame, officer}).type, 'pull-over');
  assert.equal(officer.ticketing, true);
  assert.equal(citations.update(.1, {...frame, speed: .5}).type, 'ticket');
  assert.equal(officer.ticketing, false);
  assert.equal(citations.update(.1, {...frame, violation: 'collision', officer}), null);
  assert.deepEqual(readTickets([{rule:'signal',day:2,fine:900}]), [{rule:'signal',day:2,fine:65}]);
});

test('signal detection follows the correct approach and ignores green lights', () => {
  const signal = signalLayout().find(value => value.d === 0);
  const {x,z} = signal.line;
  const sim = {lights: {state: (node, d) => node.i === signal.i && node.j === signal.j && d === 0 ? 'R' : 'G'}, t: 0};
  assert.equal(crossedRedSignal({x:x-1,z}, {x:x+1,z}, sim), true);
  assert.equal(crossedRedSignal({x:x+1,z}, {x:x-1,z}, sim), false);
  assert.equal(crossedRedSignal({x:x-1,z:z+10}, {x:x+1,z:z+10}, sim), false);
  assert.equal(crossedRedSignal({x:x-1,z}, {x:x+1,z}, {lights:{state:()=> 'G'}}), false);
});

test('active building labels are unique and obsolete baked logos are filtered', () => {
  assert.equal(new Set(doors.map(door => door.name)).size, doors.length);
  assert.equal(replacedSign('AFTER_DARK016'), true);
  assert.equal(replacedSign('BEK STUDIOS.006_ExportMesh'), true);
  assert.equal(replacedSign('NC21_Astrocode_Entrance_Text'), true);
  for (const name of ['NEON BANK.001_ExportMesh', 'NEON_MARKET002_ExportMesh', 'NIGHT CLUB_ExportMesh', 'CITY_MOTORS003_ExportMesh', 'NEON GARAGE_ExportMesh']) assert.equal(replacedSign(name), true);
  for (const name of ['HOTEL_ExportMesh', 'ARCADE.001', 'CYBER CAFE', 'CYBER TECH', 'MIDNIGHT', 'DRINKS']) assert.equal(replacedSign(name), false);
  assert.equal(replacedSign('Window frame'), false);
});

test('a driver who stops as told gets the ticket, even when the officer cannot reach the car', () => {
  const citations = createTickets();
  const officer = {holder: {position: {x: 18, z: 0}}};
  const frame = {speed: SPEED_LIMIT + 2, driving: true, heat: 0, player: {x: 0, z: 0}};
  citations.update(1.2, frame);
  citations.update(.1, {...frame, officer});
  const stopped = {...frame, speed: 0, officer: undefined};
  let result = null, waited = 0;
  while (!result && waited < 30) { result = citations.update(.5, stopped); waited += .5; }
  assert.equal(result.type, 'ticket');
  assert.equal(waited, 6);
});

test('driving on from a pull-over is still evading', () => {
  const citations = createTickets();
  const officer = {holder: {position: {x: 18, z: 0}}};
  const frame = {speed: SPEED_LIMIT + 2, driving: true, heat: 0, player: {x: 0, z: 0}};
  citations.update(1.2, frame);
  citations.update(.1, {...frame, officer});
  let result = null;
  for (let i = 0; !result && i < 60; i++) result = citations.update(.5, frame);
  assert.equal(result.type, 'evaded');
});
