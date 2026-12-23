// Zoom, pan and picking on the city map. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMapView, pick, spread } from '../js/map-view.js';

const bounds = { x0: -112, x1: 112, z0: -112, z1: 112 };
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-6, `${message || ''} ${a} is not ${b}`);
const view = (w = 400, h = 600, live = bounds) => {
  const v = createMapView({ bounds: live });
  v.resize(w, h);
  v.fit();
  return v;
};

test('fit shows the whole city, and screen and world agree', () => {
  const v = view();
  near(v.scale, 400 / 224);
  assert.deepEqual(v.toScreen(0, 0), [200, 300]);
  const p = v.toWorld(...v.toScreen(37, -61));
  near(p.x, 37); near(p.z, -61);
  assert.equal(v.transform().scale, v.scale);
});

test('zooming keeps the spot under the finger', () => {
  const v = view();
  const held = v.toWorld(120, 200);
  v.zoomAt(2, 120, 200);
  near(v.scale, 800 / 224);
  near(v.toWorld(120, 200).x, held.x); near(v.toWorld(120, 200).z, held.z);
});

test('zoom stops at both ends and panning stops when the centre reaches the edge', () => {
  const v = view();
  v.zoomAt(100);
  assert.equal(v.scale, 6);
  v.zoomAt(1e-6);
  near(v.scale, 0.8, 'no smaller than the minimum');
  v.pan(1e6, -1e6);
  assert.deepEqual(v.toWorld(200, 300), { x: -112, z: 112 });
});

test('a canvas too small for the minimum still fits the city, and the city may grow', () => {
  const live = { ...bounds };
  const v = view(100, 100, live);
  near(v.scale, 100 / 224);
  Object.assign(live, { x0: -156, x1: 264, z0: -156, z1: 288 });
  v.fit();
  near(v.scale, 100 / 444);
});

test('the nearest place within reach is picked', () => {
  const places = [{ px: 10, py: 10, name: 'a' }, { px: 30, py: 10, name: 'b' }];
  assert.equal(pick(places, 24, 10).name, 'b');
  assert.equal(pick(places, 70, 10), null);
});

test('marks that would pile up move apart, the first one stays', () => {
  const [a, b, c] = spread([{ px: 0, py: 0, r: 8 }, { px: 3, py: 0, r: 8 }, { px: 0, py: 0, r: 8 }]);
  assert.deepEqual([a.px, a.py], [0, 0]);
  for (const [p, q] of [[a, b], [a, c], [b, c]]) assert.ok(Math.hypot(p.px - q.px, p.py - q.py) >= 15.9);
});
