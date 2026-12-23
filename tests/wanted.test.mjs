import test from 'node:test';
import assert from 'node:assert/strict';
import { createWanted, detainedFine, starsForHeat, STAR_THRESHOLDS, CRIMES, SEARCH_AFTER, CLEAR_AFTER } from '../js/wanted-system.js';

const run = (w, seconds, ctx, step = 0.1) => { for (let t = 0; t < seconds - 1e-9; t += step) w.update(step, ctx); };

test('star thresholds map heat to 0-5 stars at the documented boundaries', () => {
  assert.deepEqual(STAR_THRESHOLDS, [10, 40, 60, 80, 95]);
  const at = h => starsForHeat(h);
  assert.deepEqual([0, 9.9, 10, 39.9, 40, 59.9, 60, 79.9, 80, 94.9, 95, 100].map(at), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
});

test('detained fine grows with the stars and is never more than half of the cash', () => {
  // Changed on purpose: it was 10% or $50 at every level, and could take all of $30.
  assert.equal(detainedFine(1000), 100);
  assert.equal(detainedFine(500), 50);
  assert.equal(detainedFine(120), 50);
  assert.equal(detainedFine(30), 15);
  assert.equal(detainedFine(0), 0);
  assert.equal(detainedFine(123456), 12346);
  assert.deepEqual([2, 3, 4, 5].map(stars => detainedFine(1000, stars)), [100, 150, 200, 250]);
  assert.deepEqual([2, 3, 4, 5].map(stars => detainedFine(400, stars)), [50, 100, 150, 200], 'the minimum, up to half');
  assert.equal(detainedFine(1000, 1), 100, 'a one star arrest at an alarm counts as two');
});


test('crimes add heat; unwitnessed crimes add half; unknown crimes are ignored', () => {
  const w = createWanted();
  w.addCrime('vehicle-theft');
  assert.equal(w.heat, CRIMES['vehicle-theft']);
  assert.equal(w.stars, 2, 'a witnessed car theft is already 2 stars');
  w.reset();
  w.addCrime('vehicle-theft', { seen: false });
  assert.equal(w.heat, CRIMES['vehicle-theft'] / 2);
  assert.equal(w.stars, 1);
  w.addCrime('not-a-crime');
  assert.equal(w.heat, CRIMES['vehicle-theft'] / 2);
  for (const type of ['vehicle-theft', 'assault', 'assault-officer', 'death', 'ped-hit', 'heist-stage']) assert.ok(CRIMES[type] > 0, type);
});

test('heat is capped at 100 / 5 stars', () => {
  const w = createWanted();
  for (let i = 0; i < 10; i++) w.addCrime('death');
  assert.equal(w.heat, 100);
  assert.equal(w.stars, 5);
  w.addHeat(50);
  assert.equal(w.heat, 100);
});

test('heat decays only while unseen by police', () => {
  const w = createWanted();
  w.addCrime('death'); w.addCrime('assault'); // 60 heat, 3 stars
  const before = w.heat;
  run(w, 5, { seenByPolice: true });
  assert.equal(w.heat, before, 'no decay while seen');
  assert.equal(w.state, 'pursuit');
  run(w, 2, { seenByPolice: false });
  assert.equal(w.heat, before, 'unseen but still inside the 6 s pursuit grace: stars hold');
  run(w, 6, { seenByPolice: false });
  assert.ok(w.heat < before - 2, 'decays once unseen and searching');
  // a sighting restarts the unseen clock and stops the decay again
  const mid = w.heat;
  run(w, 1, { seenByPolice: true });
  assert.equal(w.heat, mid);
  assert.equal(w.unseenFor, 0);
});

test('pursuit becomes search after 6 s unseen and stars clear after 15 s unseen', () => {
  const changes = [];
  const w = createWanted({ onChange: c => changes.push(c) });
  w.addCrime('death'); w.addCrime('assault'); w.addCrime('assault'); // 75 heat... plus an officer below
  w.addCrime('ped-hit'); // 87 heat
  assert.equal(w.stars, 4);
  run(w, SEARCH_AFTER - 0.5, { seenByPolice: false });
  assert.equal(w.state, 'pursuit');
  run(w, 1, { seenByPolice: false });
  assert.equal(w.state, 'search');
  assert.ok(w.stars > 0);
  run(w, CLEAR_AFTER - SEARCH_AFTER - 1, { seenByPolice: false });
  assert.ok(w.stars > 0 && w.state === 'search', 'still searching just before 15 s');
  run(w, 1, { seenByPolice: false });
  assert.equal(w.stars, 0);
  assert.equal(w.heat, 0);
  assert.equal(w.state, 'clear');
  assert.equal(changes.at(-1).stars, 0);
  assert.equal(changes.at(-1).state, 'clear');
});

test('15 s unseen clears even five stars; being seen at 14 s prevents it', () => {
  const w = createWanted();
  w.addHeat(100);
  run(w, 14, { seenByPolice: false });
  assert.ok(w.stars > 0, 'still wanted at 14 s');
  w.update(0.1, { seenByPolice: true });
  run(w, 14, { seenByPolice: false });
  assert.ok(w.stars > 0, 'being seen restarted the 15 s clock');
  run(w, 2, { seenByPolice: false });
  assert.equal(w.stars, 0);
});

test('onChange reports stars and prev only when the star count or state moves', () => {
  const changes = [];
  const w = createWanted({ onChange: c => changes.push(c) });
  w.addCrime('assault');                // 15 -> 1 star
  w.addCrime('ped-hit');                // 27 -> still 1 star, no event
  assert.deepEqual(changes.map(c => [c.prev, c.stars]), [[0, 1]]);
  w.addCrime('vehicle-theft');          // 67 -> 3 stars
  assert.deepEqual(changes.map(c => [c.prev, c.stars]), [[0, 1], [1, 3]]);
  assert.equal(changes.at(-1).reason, 'vehicle-theft');
});

test('a new crime restarts the unseen clock', () => {
  const w = createWanted();
  w.addCrime('death');
  run(w, 7, { seenByPolice: false });
  assert.equal(w.state, 'search');
  w.addCrime('assault');
  assert.equal(w.state, 'pursuit');
});

test('serialize and restore round-trip; bad data is rejected or clamped', () => {
  const w = createWanted();
  w.addCrime('death'); w.addCrime('assault-officer');
  run(w, 3, { seenByPolice: false });
  const saved = JSON.parse(JSON.stringify(w.serialize()));
  const r = createWanted();
  assert.equal(r.restore(saved), true);
  assert.equal(r.stars, w.stars);
  assert.ok(Math.abs(r.heat - w.heat) < 0.1);
  assert.equal(r.restore(null), false);
  assert.equal(r.restore({ heat: 9999, unseen: -4 }), true);
  assert.equal(r.heat, 100);
  assert.equal(r.unseenFor, 0);
  r.restore({ heat: 'junk' });
  assert.equal(r.heat, 0);
});

test('restore is silent and reset clears everything', () => {
  const changes = [];
  const w = createWanted({ onChange: c => changes.push(c) });
  w.restore({ heat: 80 });
  assert.equal(changes.length, 0);
  assert.equal(w.stars, 4);
  w.reset();
  assert.equal(w.stars, 0);
  assert.equal(changes.at(-1).stars, 0);
});
