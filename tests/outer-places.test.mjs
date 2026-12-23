import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlaces, HEAL, placeNear, PLACES, standOf, TIP } from '../js/outer-places.js';
import { AREAS } from '../js/city-layout.js';
import { onRoad, router } from '../js/heist-route.js';
import { propSolid } from '../js/job-props-plan.js';
import { createWanted } from '../js/wanted-system.js';
import { gameColliders } from './lib/footprints.mjs';
import { pace, wear, wearNote } from '../js/car-wear.js';

const player = (money = 500, health = 50) => ({ money, health });

test('each outer district has one place you can walk to and stand at', () => {
  const walls = gameColliders(), walk = router(walls);
  assert.deepEqual(PLACES.map(p => p.area).sort(), ['Eastgate', 'Foundry Row', 'Skyline Row', 'Westgate']);
  for (const p of PLACES) {
    const s = standOf(p), solid = propSolid(p);
    assert.ok(AREAS.some(a => a.name === p.area), p.area);
    assert.equal(placeNear(s.x, s.z)?.id, p.id);
    assert.equal(onRoad(s.x, s.z), false, p.id);
    for (const w of walls) assert.ok(Math.min(w.hx + solid.hx - Math.abs(w.x - p.x), w.hz + solid.hz - Math.abs(w.z - p.z)) < .05, p.id + ' is clear of walls');
    const path = walk({ x: 0, z: 26 }, s);
    assert.ok(path.length > 1 && !path.partial && Math.hypot(path.at(-1).x - s.x, path.at(-1).z - s.z) < 2, p.id + ' can be reached');
  }
});

test('noodles heal for money and the first visit tips once', () => {
  const places = createPlaces(), p = player();
  assert.equal(places.use('noodles', { player: p }).ok, true);
  assert.deepEqual(p, { money: 500 - 12 + TIP, health: 50 + HEAL });
  places.use('noodles', { player: p });
  assert.equal(p.money, 500 - 24 + TIP);
  assert.equal(places.use('noodles', { player: p }).ok, false, 'nothing to heal');
  assert.equal(places.use('noodles', { player: player(5) }).ok, false, 'too poor');
});

test('repairs fix the nearest car and only when it needs it', () => {
  const places = createPlaces(), p = player(), near = { x: 3, z: 0, health: 10 }, far = { x: 40, z: 0, health: 10 };
  assert.equal(places.use('repair', { player: p, cars: [far] }).ok, false);
  assert.equal(p.money, 500);
  assert.equal(places.use('repair', { player: p, cars: [far, near] }).ok, true);
  assert.deepEqual([near.health, far.health], [100, 10]);
  assert.equal(places.use('repair', { player: p, cars: [near] }).ok, false);
});

test('the scanner takes one star off, out of sight and up to three stars', () => {
  const places = createPlaces(), wanted = createWanted(), p = player(1000);
  assert.equal(places.use('scanner', { player: p, wanted }).ok, false, 'no stars');
  wanted.addHeat(45, 'test');
  assert.equal(places.use('scanner', { player: p, wanted }).ok, false, 'seen by the police');
  for (let i = 0; i < 200 && wanted.state === 'pursuit'; i++) wanted.update(.1, { seenByPolice: false });
  const before = wanted.stars;
  assert.ok(before > 0);
  assert.equal(places.use('scanner', { player: p, wanted }).ok, true);
  assert.equal(wanted.stars, before - 1);
  wanted.addHeat(90, 'test');
  assert.equal(places.use('scanner', { player: p, wanted }).ok, false, 'too hot');
});

test('visits are saved, and a broken save is read as nothing', () => {
  const a = createPlaces(), b = createPlaces();
  a.use('lookout', { player: player() });
  b.restore(JSON.parse(JSON.stringify(a.serialize())));
  const p = player();
  b.use('lookout', { player: p });
  assert.equal(p.money, 500, 'no second tip');
  for (const bad of [null, undefined, 7, { seen: 'x' }, { seen: ['bank', null], looks: -3 }]) { b.restore(bad); assert.deepEqual(b.seen, []); }
});

test('a battered car smokes, then limps', () => {
  assert.equal(wear(undefined), 0);
  assert.equal(wear(100), 0);
  assert.equal(wear(0), 1);
  assert.equal(pace(1), 1);
  assert.ok(pace(0) < 1 && pace(0) > .4);
  assert.match(wearNote(60, 30), /smoking/);
  assert.match(wearNote(10, 0), /Westgate Repairs/);
  assert.equal(wearNote(0, 0), null);
  assert.equal(wearNote(30, 20), null);
});

test('once a day each place has something extra, and a reload does not bring it back', () => {
  const places = createPlaces(), calm = { stars: 0, heat: 0 }, player = { money: 500, health: 40, day: 3 }, cars = [{ x: 0, z: 0, health: 50 }];
  const use = (p, id) => p.use(id, { player, wanted: calm, cars });
  use(places, 'noodles');
  assert.deepEqual([player.money, player.health], [600, 65]);            // only the tip for the first visit
  cars[0].health = 50; use(places, 'repair');
  assert.equal(player.money, 670);
  use(places, 'scanner');
  assert.equal(player.money, 810);
  use(places, 'lookout');
  assert.deepEqual([player.money, player.health], [910, 80]);
  const again = createPlaces();
  again.restore(JSON.parse(JSON.stringify(places.serialize())));
  use(again, 'noodles');
  assert.equal(player.money, 898);
  assert.equal(use(again, 'scanner').ok, false);
  use(again, 'lookout');
  assert.equal(player.health, 100);                                       // the bowl, not the view
  player.day = 4; player.health = 50; use(again, 'noodles');
  assert.equal(player.money, 898);
  again.restore({ seen: ['noodles'], daily: { noodles: 'x', nobody: 4, repair: -1 } });
  assert.deepEqual(again.serialize().daily, {});
});

test('the prompt names the price and the deal of the day', () => {
  const places = createPlaces(), calm = { stars: 0, heat: 0 }, player = { money: 500, health: 40, day: 3 };
  const offer = (id, stars = 0) => { const { action, price } = places.offer(id, 3, { stars }); return [action, price]; };
  const plain = id => PLACES.find(p => p.id === id);
  assert.deepEqual(offer('noodles'), [plain('noodles').action, 0]);
  places.use('noodles', { player, wanted: calm });
  assert.deepEqual(offer('noodles'), [plain('noodles').action, plain('noodles').price]);
  assert.deepEqual(offer('repair'), [plain('repair').action, plain('repair').price / 2]);
  assert.deepEqual(offer('scanner'), ['sell street news', 0]);
  places.use('scanner', { player, wanted: calm });
  assert.deepEqual(offer('scanner'), ['ask about the police', 0]);
  assert.deepEqual(offer('scanner', 2), ['lose a star', 150]);
});
