import test from 'node:test';
import assert from 'node:assert/strict';
import { assessCrime, WITNESS_RULES } from '../js/witness-system.js';

const at = (x, z) => ({ x, z });
const roll = (...values) => { let i = 0; return () => values[Math.min(i++, values.length - 1)]; };

test('a crime with nobody nearby is not reported', () => {
  const result = assessCrime({ type: 'vehicle-theft', x: 0, z: 0, police: [], civilians: [], random: () => 0 });
  assert.deepEqual(result, { seen: false, reported: false, source: 'none', witnesses: 0 });
});

test('an officer who notices gives full-heat police sight', () => {
  const result = assessCrime({
    type: 'vehicle-theft', x: 0, z: 0, police: [at(5, 0)], random: () => 0.1,
  });
  assert.equal(result.seen, true);
  assert.equal(result.reported, true);
  assert.equal(result.source, 'police');
});

test('walls and distance stop an official witness; a civilian can still call it in', () => {
  const blocked = assessCrime({
    type: 'assault', x: 0, z: 0, police: [at(5, 0)], civilians: [at(8, 0)],
    lineOfSight: a => a.x >= 6,
    random: () => 0,
  });
  assert.equal(blocked.seen, false, 'wall blocks the officer');
  assert.equal(blocked.reported, true, 'the civilian on the near side reports');
  assert.equal(blocked.source, 'civilian');
});

test('the same crime can be seen, reported anonymously, or missed entirely', () => {
  const base = { type: 'vehicle-theft', x: 0, z: 0, police: [at(10, 0)], civilians: [at(10, 0)] };
  assert.equal(assessCrime({ ...base, random: () => 0.01 }).seen, true);
  const civilian = assessCrime({ ...base, random: roll(0.99, 0.01) });
  assert.deepEqual([civilian.seen, civilian.reported, civilian.source], [false, true, 'civilian']);
  const missed = assessCrime({ ...base, random: () => 0.99 });
  assert.deepEqual([missed.seen, missed.reported, missed.source], [false, false, 'none']);
});

test('gunfire is easier to notice than theft, but is not an automatic wanted level', () => {
  assert.ok(WITNESS_RULES.assault.policeNotice > WITNESS_RULES['vehicle-theft'].policeNotice);
  const base = { type: 'assault', x: 0, z: 0, police: [at(10, 0)], civilians: [] };
  assert.equal(assessCrime({ ...base, random: () => 0.5 }).seen, true);
  assert.equal(assessCrime({ ...base, random: () => 0.99 }).reported, false);
});

test('assaulting an officer is always an official sighting', () => {
  const result = assessCrime({ type: 'assault-officer', x: 0, z: 0, random: () => 0.99 });
  assert.deepEqual(result, { seen: true, reported: true, source: 'officer', witnesses: 1 });
});

test('witness positions may be plain points or objects with a position', () => {
  const result = assessCrime({
    type: 'vehicle-theft', x: 0, z: 0,
    police: [{ position: { x: 4, z: 0 } }], random: () => 0,
  });
  assert.equal(result.seen, true);
});

test('a crowd is one capped roll, so a busy corner never makes a call certain', () => {
  const crowd = Array.from({ length: 30 }, (_, i) => at(i % 5, i % 3));
  const base = { type: 'assault', x: 0, z: 0, civilians: crowd };
  assert.equal(assessCrime({ ...base, random: () => 0.81 }).reported, false);
  assert.equal(assessCrime({ ...base, random: () => 0.79 }).reported, true);
});
