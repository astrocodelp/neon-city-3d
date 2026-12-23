import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setPhase, onRoad, outsideCity } from '../js/city-layout.js';
import { edgeLamps, edgeLights, edgeTowers, place, SIDES } from '../js/ring-edge-plan.js';

const json = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));

test('the edge stands clear of the streets on all four sides', () => {
  setPhase(1);
  for (const { x, z } of edgeLamps()) assert.ok(!onRoad(x, z), `lamp on the road at ${x}, ${z}`);
  assert.deepEqual(new Set(edgeLamps().map(l => l.side.id)), new Set(['north', 'east', 'south', 'west']));
  assert.deepEqual(new Set(edgeTowers().map(t => t.side.id)), new Set(['east', 'south', 'west']), 'the north has its own skyline');
  for (const t of edgeTowers()) {
    const [x, z] = place(t.side, t.along, t.out - t.deep);
    assert.ok(outsideCity(x, z), `a tower where a player can stand: ${x}, ${z}`);
    assert.ok(t.out - t.deep > 155, 'behind the wall');
  }
});
test('the sea side has no towers in front of it', () => {
  setPhase(2);
  assert.ok(edgeTowers().every(t => t.side.id === 'west'));
  setPhase(1);
});
test('the four sides are the same shape turned', () => {
  for (const side of SIDES) assert.equal(Math.hypot(...place(side, 3, 4)), 5);
});
test('city-lights.json holds the lamps and the neon of the edge', () => {
  const have = new Set(json('assets/city/city-lights.json').lights.map(l => l.join()));
  for (const l of edgeLights()) assert.ok(have.has(l.join()), 'run node tools/gen_city_lights.mjs');
});
