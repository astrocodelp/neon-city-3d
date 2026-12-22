import test from 'node:test';
import assert from 'node:assert/strict';
import { createMapLayers } from '../js/map-layers.js';

const ctx = () => { const c = { depth: 0, save() { c.depth++; }, restore() { c.depth--; } }; return c; };
const T = Object.assign((x, z) => [x, z], { scale: 1 });

test('layers draw by order, only on the maps they ask for', () => {
  const maps = createMapLayers(), seen = [];
  const add = (id, order, where) => maps.add({ id, order, where, draw: () => { seen.push(id); return 1; } });
  add('player', 90); add('streets', 20); add('mine', 50, 'mini'); add('also', 50, 'mini'); add('big', 30, 'city');
  maps.draw(ctx(), T, { where: 'mini' });
  assert.deepEqual(seen, ['streets', 'mine', 'also', 'player']);
  seen.length = 0;
  maps.draw(ctx(), T, { where: 'city' });
  assert.deepEqual(seen, ['streets', 'big', 'player']);
});

test('adding an id again replaces the layer', () => {
  const maps = createMapLayers(), seen = [];
  maps.add({ id: 'police', order: 45, draw: () => { seen.push('old'); } });
  maps.add({ id: 'police', order: 80, draw: () => { seen.push('new'); } });
  maps.draw(ctx(), T, { where: 'mini' });
  assert.deepEqual(seen, ['new']);
});

test('a layer that throws is skipped, logged once and leaves the canvas as it was', t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const maps = createMapLayers(), canvas = ctx();
  let drawn = 0;
  maps.add({ id: 'bad', order: 1, draw: () => { throw new Error('boom'); } });
  maps.add({ id: 'good', order: 2, draw: () => { drawn++; } });
  maps.draw(canvas, T, { where: 'mini' });
  maps.draw(canvas, T, { where: 'mini' });
  assert.equal(drawn, 2);
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(canvas.depth, 0);
  maps.add({ id: 'bad', order: 1, draw: () => { throw new Error('new fault'); } });
  maps.draw(canvas, T, { where: 'mini' });
  assert.equal(warn.mock.callCount(), 2, 'a replacement reports its own fault');
});

test('the legend lists layers that drew marks in the last draw', () => {
  const maps = createMapLayers();
  let marks = 0;
  maps.add({ id: 'doors', order: 2, draw: () => 3, legend: { label: 'Doors', color: '#fff' } });
  maps.add({ id: 'route', order: 1, draw: () => marks, legend: { label: 'Route', color: '#000' } });
  maps.add({ id: 'silent', order: 3, draw: () => 1 });
  maps.draw(ctx(), T, { where: 'city' });
  assert.deepEqual(maps.legend().map(r => r.label), ['Doors']);
  marks = 1;
  maps.draw(ctx(), T, { where: 'city' });
  assert.deepEqual(maps.legend().map(r => r.label), ['Route', 'Doors']);
});
