import test from 'node:test';
import assert from 'node:assert/strict';
import { DISTRICTS, OUTER_DISTRICTS, districtAt, nearestDistrict } from '../js/districts.js';
import { createProgression } from '../js/progression.js';
import { PLACES } from '../js/outer-places.js';

test('the story districts keep their ground and the ring has names of its own', () => {
  for (const d of DISTRICTS) assert.ok(districtAt(d.x, d.z));
  assert.equal(districtAt(66, -72).name, 'The Harbor');
  assert.deepEqual(OUTER_DISTRICTS.map(d => d.name), ['Skyline Row', 'Foundry Row', 'Westgate', 'Eastgate']);
  for (const [x, z, name] of [[0, -140, 'Skyline Row'], [0, 140, 'Foundry Row'], [-140, 0, 'Westgate'], [140, 0, 'Eastgate'], [158, -84, 'The Harbor']]) assert.equal(districtAt(x, z)?.name, name);
  for (const p of PLACES) assert.equal(districtAt(p.x, p.z).name, p.area, p.name);
  for (const d of OUTER_DISTRICTS) assert.ok(d.line.length > 10 && d.color > 0);
});
test('every point belongs to some district', () => {
  for (let x = -156; x <= 156; x += 12) for (let z = -156; z <= 156; z += 12) assert.ok(nearestDistrict(x, z).name);
  assert.equal(nearestDistrict(155, 0).name, 'Eastgate');
});
test('a first visit to an outer district counts once and does not finish City Explorer', () => {
  const p = createProgression();
  for (const d of OUTER_DISTRICTS) { assert.equal(p.award('district', d.name, 2), true); assert.equal(p.award('district', d.name, 2), false); }
  DISTRICTS.slice(0, 6).forEach(d => p.award('district', d.name, 2));
  assert.equal(p.data.districts.length, 10);
  assert.equal(p.data.earned.explorer, undefined);
  const again = createProgression(p.data);
  assert.equal(again.data.districts.length, 10);
  again.award('district', DISTRICTS[6].name, 3);
  assert.equal(again.data.earned.explorer, 3);
});
