import test from 'node:test';
import assert from 'node:assert/strict';
import { blackHoleLayout, createBlackHoleScene } from '../js/black-hole.js';

test('black hole layout fits landscape and portrait screens', () => {
  const landscape = blackHoleLayout(1280, 800);
  assert.equal(landscape.portrait, false);
  assert.equal(landscape.cx, 640);
  assert.ok(landscape.cy > 0 && landscape.cy < 800 * 0.45);
  assert.ok(landscape.radius > 100);
  assert.ok(landscape.diskRx * 1.05 <= 1280 * 0.5, 'accretion disk fits inside the viewport');
  assert.ok(landscape.diskRy > 0 && landscape.diskRy < landscape.diskRx);

  const portrait = blackHoleLayout(390, 844);
  assert.equal(portrait.portrait, true);
  assert.ok(portrait.radius > 40);
  assert.ok(portrait.diskRx * 1.05 <= 390 * 0.5, 'portrait disk fits inside the phone width');
  assert.ok(portrait.cy < 844 * 0.4);
});

test('black hole scene is inert without a 2D canvas context', () => {
  const scene = createBlackHoleScene(null);
  assert.equal(scene.running, false);
  assert.equal(scene.layout, null);
  scene.start();
  scene.stop();
  scene.draw();
});
