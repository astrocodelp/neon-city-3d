import test from 'node:test';
import assert from 'node:assert/strict';
import { createPixelArena } from '../js/pixel-arena.js';

test('Pixel Arena steers and pulses, with separate scores for drones and cores', () => {
  const arena = createPixelArena(() => .1);
  const {run} = arena;
  arena.tick(.1, {left: true});
  assert.ok(run.ship.x < 256);
  run.drops = [
    {kind: 'drone', x: run.ship.x, y: 210, dx: 0},
    {kind: 'core', x: run.ship.x, y: 238, dx: 0},
  ];
  arena.tick(.06, {fire: true});
  assert.equal(run.score, 75);
  assert.equal(run.drops.length, 0);
  assert.equal(run.shields, 3);
});

test('drones remove a shield, briefly protect the player, and end the run at zero', () => {
  const arena = createPixelArena(() => 1);
  const {run} = arena;
  const hit = () => {
    run.drops.push({kind: 'drone', x: run.ship.x, y: run.ship.y, dx: 0});
    arena.tick(.02);
  };
  hit();
  assert.equal(run.shields, 2);
  hit();
  assert.equal(run.shields, 2);
  for (let i = 0; i < 10; i++) arena.tick(.1);
  hit();
  assert.equal(run.shields, 1);
  for (let i = 0; i < 10; i++) arena.tick(.1);
  hit();
  assert.equal(run.shields, 0);
  const elapsed = run.elapsed;
  arena.tick(.1, {right: true, fire: true});
  assert.equal(run.elapsed, elapsed);
  assert.equal(run.ship.x, 256);
});
