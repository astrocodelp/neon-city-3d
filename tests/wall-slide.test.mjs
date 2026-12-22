import test from 'node:test';
import assert from 'node:assert/strict';
import { wallSlide } from '../js/wall-slide.js';
import { blockedPose, collisionPenalty, createVehicleSystem } from '../js/vehicle-system.js';

const walls = [{ x: 0, z: 0, hx: 2000, hz: 2 }]; // its near face is at z = 2

// Drive into the wall at `degrees` from 20 m/s, the way updateVehicle does.
function hit(degrees, { speed = 20, seconds = 3 } = {}) {
  const hits = [];
  const system = createVehicleSystem({ onCollision: info => hits.push(info) });
  const v = { x: 0, z: 12, heading: Math.PI / 2 + degrees * Math.PI / 180, speed, playerOwned: true };
  system.enter(v, v);
  const free = (x, z, heading) => !blockedPose({ x, z, heading }, walls, [], []);
  let slowest = speed;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const heading = v.heading, was = collisionPenalty(v, walls, [], []);
    const move = system.step({ forward: true, steer: 0 }, 1 / 60);
    v.x += move.dx; v.z += move.dz;
    if (blockedPose(v, walls, [], []) && collisionPenalty(v, walls, [], []) >= was - 1e-6) {
      v.x -= move.dx; v.z -= move.dz; v.heading = heading;
      const slide = wallSlide(v, move, free);
      if (slide) { v.x += slide.dx; v.z += slide.dz; system.scrape(slide, 1 / 60, free); } else system.collision(Math.abs(v.speed));
    }
    if (hits.length || v.z < 6) slowest = Math.min(slowest, v.speed);
  }
  return { v, hits, slowest };
}

test('a shallow hit slides: at 20 degrees the car keeps well over half its speed and lines up', () => {
  for (const degrees of [10, 20, 45]) {
    const { v, slowest, hits } = hit(degrees);
    assert.ok(slowest > 10, `${degrees}: ${slowest}`);
    assert.ok(Math.abs(v.heading - Math.PI / 2) < 0.05, `${degrees}: heading`);
    assert.ok(hits.length <= 2 && hits.every(h => h.type === 'vehicle-scrape'));
  }
});

test('a light brush makes no noise', () => {
  assert.equal(hit(5).hits.length, 0);
  assert.ok(hit(13).hits.every(h => h.impact < 6), 'under about 14 degrees at full speed is no ticket');
});

test('a steep hit is still a crash', () => {
  const { slowest, hits } = hit(75);
  assert.ok(slowest < 0);
  assert.equal(hits[0].type, 'vehicle-collision');
});

test('the slide heading points the nose the right way when reversing', () => {
  const slide = wallSlide({ x: 0, z: 0, heading: 0, speed: -8 }, { dx: -1, dz: -0.3 }, (x, z) => z === 0);
  assert.ok(Math.abs(slide.heading - Math.PI / 2) < 1e-9);
  assert.equal(wallSlide({ x: 0, z: 0, heading: 0, speed: 8 }, { dx: 1, dz: 0.3 }, () => false), null);
});
