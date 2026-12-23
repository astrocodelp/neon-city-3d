// The shared map drawing, on a canvas that only records. Run: node --test tests/
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { drawStreets, drawAreas, drawDistricts, drawLandmarks, drawNames, drawSea } from '../js/city-map.js';
import { setPhase, PHASE, streets } from '../js/city-layout.js';

afterEach(() => setPhase(PHASE));

function canvas(width, height) {
  const calls = [];
  const ctx = { canvas: { width, height }, calls, measureText: t => ({ width: t.length * 6 }) };
  for (const name of ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fill', 'arc', 'fillRect', 'fillText']) ctx[name] = (...a) => calls.push([name, ...a]);
  return ctx;
}
const view = (ctx, x, z, scale) => Object.assign((a, b) => [ctx.canvas.width / 2 + (a - x) * scale, ctx.canvas.height / 2 + (b - z) * scale], { scale });
const named = (ctx, name) => ctx.calls.filter(c => c[0] === name).map(c => c.slice(1));

test('the core map draws the eight lines the minimap draws today', () => {
  setPhase(0);
  const ctx = canvas(240, 240);
  assert.equal(drawStreets(ctx, view(ctx, 0, 0, 1), { color: '#fff', width: 3 }), 8);
  const lines = named(ctx, 'moveTo').map((a, k) => [...a, ...named(ctx, 'lineTo')[k]].map(v => v - 120).join()).sort();
  const old = [-84, -28, 28, 84].flatMap(L => [[L, -112, L, 112], [-112, L, 112, L]]).map(l => l.join()).sort();
  assert.deepEqual(lines, old);
  assert.equal(ctx.strokeStyle, '#fff');
});

test('streets outside the view are skipped', () => {
  setPhase(2);
  const ctx = canvas(120, 120);
  const drawn = drawStreets(ctx, view(ctx, 0, 0, 1));
  assert.equal(drawn, 4, 'only x and z = -28 and 28 are within 60 m');
  const all = canvas(600, 600);
  assert.equal(drawStreets(all, view(all, 50, 60, 1)), streets().length);
});

test('district names wait until they fit, landmarks and sea belong to phase 2', () => {
  setPhase(0);
  const ctx = canvas(600, 600), T = view(ctx, 50, 60, 1);
  assert.deepEqual([drawAreas(ctx, T), drawLandmarks(ctx, T), drawSea(ctx, T)], [0, 0, 0]);
  assert.equal(named(ctx, 'fillText').length + named(ctx, 'fillRect').length, 0);
  setPhase(1);
  assert.equal(drawAreas(ctx, T), 4);
  assert.equal(drawAreas(ctx, view(ctx, 50, 60, 0.5)), 2, 'the narrow districts lose their names first');
  setPhase(2);
  assert.equal(drawAreas(ctx, T), 7);
  assert.equal(drawLandmarks(ctx, T), 2);
  assert.equal(drawSea(ctx, T), 3, 'the beach, the quay and the harbour east of the port');
  assert.equal(drawSea(ctx, view(ctx, 0, -100, 2)), 0, 'no sea in view up north');
});

test('the sea reaches the canvas edges and never covers the land', () => {
  setPhase(2);
  const ctx = canvas(400, 400), T = view(ctx, 78, 240, 2);
  drawSea(ctx, T);
  const [west, east] = named(ctx, 'fillRect');
  assert.deepEqual([west[0], west[1] + west[3]], [0, 400]);
  assert.deepEqual([east[0] + east[2], east[1] + east[3]], [400, 400]);
  assert.equal(west[1], T(0, 220.5)[1]);
  assert.equal(east[1], T(0, 258.5)[1]);
  assert.equal(west[0] + west[2], east[0]);
});

test('the harbour east of the port is water from where the port ends', () => {
  setPhase(2);
  const ctx = canvas(400, 400), T = view(ctx, 258, 190, 2);
  drawSea(ctx, T);
  const [east, strip] = named(ctx, 'fillRect');
  assert.deepEqual([strip[0], strip[1]], T(258.5, 134));
  assert.equal(strip[0] + strip[2], 400, 'out to the canvas edge');
  assert.equal(strip[1] + strip[3], east[1], 'down to the sea south of the quay');
});

test('a district name makes room for a place that is named already', () => {
  setPhase(1);
  const ctx = canvas(400, 400), T = view(ctx, 0, 0, 2), at = [], district = { name: 'Old Town', x: 0, z: 0, r: 50, color: 0x4a4a6a }, plates = [];
  Object.assign(ctx, { measureText: t => ({ width: t.length * 7 }), fillText: (text, x, y) => at.push([text, x, y]), strokeText() {}, fillRect() {} });
  assert.equal(drawDistricts(ctx, T, [district]), 1);
  const [, x, y] = at.pop();
  assert.equal(drawNames(ctx, [{ px: x, py: y - 15, r: 6, name: 'Glassline Loft' }], plates), 1);
  assert.equal(plates.length, 1);
  drawDistricts(ctx, T, [district], [], plates);
  const [text, nx, ny] = at.pop(), half = text.length * 7 / 2, [a, b, c, d] = plates[0];
  assert.ok(nx + half <= a || nx - half >= c || ny + 8 <= b || ny - 8 >= d, 'the names do not touch');
});
