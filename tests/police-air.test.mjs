import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/three.module.js';
import { createPoliceAir, createHelicopterViews, WORLD_LIMIT } from '../js/police-air.js';

const playerAt = (x = 0, z = 0, speed = 0) => ({ x, y: 0, z, speed });
const horizontalDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function advance(air, seconds, context, step = 0.05) {
  const shots = [];
  let result;
  for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += step) {
    const dt = Math.min(step, seconds - elapsed);
    result = air.update(dt, context);
    shots.push(...result.shots);
  }
  return { result, shots };
}

function putInRange(heli, x = 20, z = 0) {
  heli.x = x;
  heli.z = z;
  heli.y = 30;
}

test('below four stars stays clear and never spawns or shoots', () => {
  const air = createPoliceAir({ random: () => 0.5 });
  const { result, shots } = advance(air, 4, { stars: 3, player: playerAt() });
  assert.equal(air.count, 0);
  assert.deepEqual(air.helicopters, []);
  assert.equal(result.count, 0);
  assert.equal(result.state, 'clear');
  assert.equal(result.seen, false);
  assert.deepEqual(shots, []);
});

test('four stars spawns one helicopter about 70 m away with a player searchlight target', () => {
  const air = createPoliceAir({ random: () => 0.5 });
  const player = playerAt();
  const result = air.update(0, { stars: 4, player });
  assert.equal(result.count, 1);
  const [heli] = air.helicopters;
  assert.ok(heli.id);
  assert.ok(Math.abs(horizontalDistance(heli, player) - 70) < 1e-9);
  assert.equal(heli.y, 30);
  assert.equal(heli.mode, 'orbit');
  assert.equal(heli.cooldown, 0);
  assert.equal(heli.aim, 0);
  assert.ok(Number.isFinite(heli.heading));
  assert.equal(heli.rotor, 0);
  assert.deepEqual(heli.searchlight, { x: 0, y: 0, z: 0 });
});

test('five stars maintains two independently identified helicopters', () => {
  const air = createPoliceAir({ random: () => 0.25 });
  const player = playerAt();
  const result = air.update(0, { stars: 5, player });
  assert.equal(result.count, 2);
  assert.equal(air.helicopters.length, 2);
  assert.notEqual(air.helicopters[0].id, air.helicopters[1].id);
  for (const heli of air.helicopters) {
    assert.ok(Math.abs(horizontalDistance(heli, player) - 70) < 1e-9);
    assert.equal(heli.mode, 'orbit');
  }
});

test('orbits smoothly approach the four-star radius and hold safe altitude', () => {
  const air = createPoliceAir({ random: () => 0.1 });
  const player = playerAt();
  advance(air, 9, { stars: 4, player });
  const radii = [];
  let previousHeading = air.helicopters[0].heading;
  let headingChanged = false;
  for (let i = 0; i < 60; i++) {
    air.update(0.05, { stars: 4, player });
    const heli = air.helicopters[0];
    radii.push(horizontalDistance(heli, player));
    assert.ok(heli.y >= 18 && heli.y <= 30.001);
    if (Math.abs(heli.heading - previousHeading) > 1e-6) headingChanged = true;
    previousHeading = heli.heading;
  }
  const average = radii.reduce((sum, radius) => sum + radius, 0) / radii.length;
  assert.ok(Math.abs(average - 20) < 1.5, `average radius was ${average}`);
  assert.ok(Math.max(...radii) < 23);
  assert.ok(headingChanged);
  assert.ok(air.helicopters[0].rotor > 20);
});

test('five-star orbits tighten from their spawn distance to a 16 m radius', () => {
  const air = createPoliceAir({ random: () => 0.4 });
  const player = playerAt();
  advance(air, 9, { stars: 5, player });
  const radii = [];
  for (let i = 0; i < 60; i++) {
    air.update(0.05, { stars: 5, player });
    for (const heli of air.helicopters) radii.push(horizontalDistance(heli, player));
  }
  const average = radii.reduce((sum, radius) => sum + radius, 0) / radii.length;
  assert.ok(Math.abs(average - 16) < 1.5, `average radius was ${average}`);
  assert.ok(Math.max(...radii) < 19);
});

test('five-star orbits near the world corner stay bounded', () => {
  const air = createPoliceAir({ random: () => 0.8 });
  const player = playerAt(WORLD_LIMIT - 3, -WORLD_LIMIT + 2);
  advance(air, 10, { stars: 5, player });
  const radii = [];
  for (let i = 0; i < 40; i++) {
    air.update(0.05, { stars: 5, player });
    for (const heli of air.helicopters) {
      assert.ok(heli.x >= -WORLD_LIMIT && heli.x <= WORLD_LIMIT);
      assert.ok(heli.z >= -WORLD_LIMIT && heli.z <= WORLD_LIMIT);
      assert.ok(heli.y >= 18 && heli.y <= 30.001);
      radii.push(horizontalDistance(heli, player));
    }
  }
  // At the corner the world boundary necessarily truncates part of an orbit.
  const inward = air.helicopters.map(h => horizontalDistance(h, player));
  assert.ok(inward.some(radius => radius < 20));
  assert.ok(Math.min(...radii) < 17);
  for (const heli of air.helicopters) {
    heli.x = 200;
    heli.z = -200;
    heli.y = 0;
  }
  air.update(0, { stars: 5, player });
  for (const heli of air.helicopters) {
    assert.equal(heli.x, WORLD_LIMIT);
    assert.equal(heli.z, -WORLD_LIMIT);
    assert.equal(heli.y, 18);
  }
});

test('seen requires clear LOS within 45 m and searchlight follows the player', () => {
  const air = createPoliceAir({ random: () => 0 });
  const player = playerAt(3, -4);
  air.update(0, { stars: 4, player });
  const heli = air.helicopters[0];
  putInRange(heli, player.x + 44, player.z);
  let result = air.update(0, { stars: 4, player });
  assert.equal(result.seen, true);
  assert.equal(result.state, 'pursuit');
  assert.deepEqual(heli.searchlight, { x: 3, y: 0, z: -4 });
  result = air.update(0, { stars: 4, player, losBlocked: () => true });
  assert.equal(result.seen, false);
  assert.equal(result.state, 'search');
  heli.x = player.x + 46;
  result = air.update(0, { stars: 4, player });
  assert.equal(result.seen, false);
});

test('out of sight, the helicopter searches where it last saw the player and does not follow', () => {
  const air = createPoliceAir({ random: () => 0 }), start = playerAt();
  advance(air, 6, { stars: 4, player: start });
  const player = playerAt(80, 0); // walked off behind buildings
  let lost = 0, seen = 0;
  for (let t = 0; t < 12; t += 0.05) { const r = air.update(0.05, { stars: 4, player, losBlocked: () => true }); lost += r.lost ? 1 : 0; seen += r.seen ? 1 : 0; }
  const [heli] = air.helicopters;
  assert.equal(seen, 0);
  assert.equal(lost, 1, 'said once');
  assert.ok(horizontalDistance(heli, start) < 40 && horizontalDistance(heli, player) > 40);
  assert.ok(horizontalDistance(heli.searchlight, start) < 10, 'the light is off the player too');
  // Officers on the ground see the player: the crew comes along.
  advance(air, 8, { stars: 4, player, losBlocked: () => true, radio: true });
  assert.ok(horizontalDistance(heli, player) < 25);
});

test('while it searches, a glimpse between two walls gives nobody away', () => {
  const air = createPoliceAir({ random: () => 0 }), player = playerAt();
  advance(air, 6, { stars: 4, player });
  advance(air, 3, { stars: 4, player, losBlocked: () => true });
  assert.equal(advance(air, 0.5, { stars: 4, player }).result.seen, false);
  advance(air, 0.5, { stars: 4, player, losBlocked: () => true });
  assert.equal(advance(air, 0.9, { stars: 4, player }).result.seen, true, 'standing in the open does');
});

test('a shot follows the full 1.2 s aim telegraph and reports damage, hit and origin', () => {
  const air = createPoliceAir({ random: () => 0 });
  const player = playerAt();
  air.update(0, { stars: 4, player });
  const heli = air.helicopters[0];
  putInRange(heli);
  let result = air.update(1.19, { stars: 4, player });
  assert.equal(result.shots.length, 0);
  assert.ok(Math.abs(heli.aim - 1.19) < 1e-9);
  result = air.update(0.01, { stars: 4, player });
  assert.equal(result.shots.length, 1);
  const [shot] = result.shots;
  assert.equal(shot.heli, heli);
  assert.equal(shot.damage, 6);
  assert.equal(shot.hit, true);
  assert.deepEqual(shot.from, { x: heli.x, y: heli.y, z: heli.z });
  assert.equal(heli.aim, 0);
  assert.ok(Math.abs(heli.cooldown - 2.2) < 1e-9);
});

test('four-star fire cooldown is 2.2 s before another telegraph can begin', () => {
  const air = createPoliceAir({ random: () => 0 });
  const player = playerAt();
  air.update(0, { stars: 4, player });
  const heli = air.helicopters[0];
  putInRange(heli);
  const first = air.update(1.2, { stars: 4, player });
  assert.equal(first.shots.length, 1);
  const duringCooldown = advance(air, 2.19, { stars: 4, player }, 0.01);
  assert.equal(duringCooldown.shots.length, 0);
  assert.equal(heli.aim, 0);
  const second = advance(air, 1.21, { stars: 4, player }, 0.01);
  assert.equal(second.shots.length, 1);
});

test('five-star helicopters escalate to 9 damage and 1.6 s cooldowns', () => {
  const air = createPoliceAir({ random: () => 0.9 });
  const player = playerAt();
  air.update(0, { stars: 5, player });
  putInRange(air.helicopters[0], -20, 0);
  putInRange(air.helicopters[1], 20, 0);
  const first = air.update(1.2, { stars: 5, player });
  assert.equal(first.shots.length, 2);
  for (const shot of first.shots) {
    assert.equal(shot.damage, 9);
    assert.equal(shot.hit, false);
    assert.ok(Math.abs(shot.heli.cooldown - 1.6) < 1e-9);
  }
  const second = advance(air, 2.8, { stars: 5, player }, 0.01);
  assert.equal(second.shots.length, 2);
});

test('blocked or out-of-range targets cannot be aimed at or shot', () => {
  const air = createPoliceAir({ random: () => 0 });
  const player = playerAt();
  air.update(0, { stars: 4, player });
  const heli = air.helicopters[0];
  putInRange(heli, 43, 0);
  let calls = 0;
  const result = air.update(0, {
    stars: 4, player,
    losBlocked: (from, to) => {
      calls++;
      assert.equal(from, heli);
      assert.equal(to, player);
      return false;
    },
  });
  assert.ok(calls > 0);
  assert.equal(result.shots.length, 0);
  assert.equal(result.seen, true, 'a 43 m target is visible but outside firing range');
  assert.equal(heli.aim, 0);
  heli.x = 20;
  air.update(0.8, { stars: 4, player });
  assert.ok(heli.aim > 0);
  const blocked = air.update(2, { stars: 4, player, losBlocked: () => true });
  assert.equal(blocked.shots.length, 0);
  assert.equal(heli.aim, 0);
});

test('hit chance uses speed modifiers deterministically', () => {
  const cases = [
    { speed: 0, roll: 0.64, hit: true, label: 'slow player bonus' },
    { speed: 5, roll: 0.44, hit: true, label: 'base chance' },
    { speed: 12, roll: 0.16, hit: false, label: 'fast player penalty' },
    { speed: 0, roll: 0.66, hit: false, label: 'roll above chance misses' },
  ];
  for (const { speed, roll, hit, label } of cases) {
    const air = createPoliceAir({ random: () => roll });
    const player = playerAt(0, 0, speed);
    air.update(0, { stars: 4, player });
    putInRange(air.helicopters[0]);
    const result = air.update(1.2, { stars: 4, player });
    assert.equal(result.shots[0].hit, hit, label);
  }
});

test('surplus helicopters leave, all leave below four stars, then despawn and dispose', () => {
  const disposed = [];
  const spawn = heli => ({
    sync() {},
    dispose() { disposed.push(heli.id); },
  });
  const air = createPoliceAir({ random: () => 0.25, spawn });
  const player = playerAt();
  air.update(0, { stars: 5, player });
  const ids = air.helicopters.map(h => h.id);
  air.update(0, { stars: 4, player });
  assert.equal(air.count, 2, 'leaving helicopters remain until they have flown away');
  assert.equal(air.helicopters.filter(h => h.mode === 'orbit').length, 1);
  assert.equal(air.helicopters.filter(h => h.mode === 'leave').length, 1);
  air.update(0, { stars: 3, player });
  assert.ok(air.helicopters.every(h => h.mode === 'leave'));
  const startDistances = air.helicopters.map(h => horizontalDistance(h, player));
  advance(air, 1, { stars: 3, player });
  air.helicopters.forEach((h, i) => {
    assert.ok(horizontalDistance(h, player) > startDistances[i]);
    assert.ok(h.y >= 18);
  });
  const result = advance(air, 15, { stars: 3, player });
  assert.equal(result.result.count, 0);
  assert.equal(air.count, 0);
  assert.deepEqual(disposed.sort(), ids.sort());
  assert.equal(result.result.state, 'clear');
});

test('clear disposes views and reset also restarts identity and animation time', () => {
  const disposed = [];
  const air = createPoliceAir({
    random: () => 0.5,
    spawn: heli => ({ sync() {}, dispose() { disposed.push(heli.id); } }),
  });
  const context = { stars: 5, player: playerAt() };
  air.update(0.2, context);
  assert.equal(air.helicopters[0].rotor > 0, true);
  air.clear();
  assert.equal(air.count, 0);
  assert.equal(disposed.length, 2);
  air.update(0.2, context);
  const beforeReset = air.helicopters[0].id;
  air.reset();
  assert.equal(air.count, 0);
  air.update(0, context);
  assert.equal(air.helicopters[0].id, 1);
  assert.equal(air.helicopters[0].rotor, 0);
  assert.ok(beforeReset >= 1);
});

test('summon keeps a searchlighting helicopter orbiting at zero stars until it expires', () => {
  const air = createPoliceAir({ random: () => 0.5 });
  const player = playerAt(6, -2);
  air.summon(3);
  let result = air.update(0, { stars: 0, player });
  assert.equal(result.count, 1);
  assert.equal(air.count, 1);
  const heli = air.helicopters[0];
  assert.equal(heli.mode, 'orbit');
  assert.ok(Math.abs(horizontalDistance(heli, player) - 70) < 1e-9);
  assert.deepEqual(heli.searchlight, { x: 6, y: 0, z: -2 });

  const active = advance(air, 2.9, { stars: 0, player });
  assert.equal(active.result.count, 1);
  assert.equal(active.shots.length, 0, 'summoning does not arm a zero-star helicopter');
  assert.equal(heli.mode, 'orbit');
  assert.deepEqual(heli.searchlight, { x: 6, y: 0, z: -2 });

  result = air.update(0.2, { stars: 0, player });
  assert.equal(result.count, 1, 'the expired helicopter flies away before despawning');
  assert.equal(heli.mode, 'leave');
  assert.equal(result.seen, false);
  assert.equal(result.state, 'clear');
  const gone = advance(air, 15, { stars: 0, player });
  assert.equal(gone.result.count, 0);
  assert.equal(air.count, 0);
});

test('summon can spawn immediately once a player position is known', () => {
  const air = createPoliceAir({ random: () => 0.5 });
  const player = playerAt(2, 3);
  air.update(0, { stars: 0, player });
  air.summon(5);
  assert.equal(air.count, 1);
  assert.equal(air.helicopters[0].mode, 'orbit');
  air.reset();
  assert.equal(air.count, 0);
  air.update(0, { stars: 0, player });
  assert.equal(air.count, 0, 'reset also clears an active summon');
});

test('procedural view pool spawns, synchronizes, hides on dispose and reuses two slots', () => {
  const scene = new THREE.Scene();
  const views = createHelicopterViews({ scene, THREE });
  assert.equal(views.pool.length, 2);
  assert.equal(scene.children.length, 2);
  const names = views.pool[0].holder.children.map(child => child.name);
  assert.ok(names.includes('police_helicopter_body'));
  const heli = {
    id: 1, x: 4, y: 30, z: -3, heading: 0.7, rotor: 2, mode: 'orbit',
    searchlight: { x: 9, y: 0, z: 1 },
  };
  const view = views.spawn(heli);
  assert.ok(view);
  assert.equal(views.spawn({ ...heli, id: 2 }) !== null, true);
  assert.equal(views.spawn({ ...heli, id: 3 }), null, 'pool is capped at two');
  const slot = views.pool[0];
  view.sync(heli, 0.1);
  assert.equal(slot.holder.visible, true);
  assert.deepEqual(slot.holder.position.toArray(), [4, 30, -3]);
  assert.equal(slot.craft.rotation.y, heli.heading);
  assert.equal(slot.mainRotor.rotation.y, heli.rotor);
  assert.ok(slot.searchlight.scale.y > 20);
  assert.equal(slot.red.visible !== slot.blue.visible, true);
  view.sync(heli, 0.2);
  assert.equal(slot.red.visible !== slot.blue.visible, true);
  view.dispose();
  assert.equal(slot.holder.visible, false);
  assert.equal(slot.used, false);
  assert.ok(views.spawn(heli), 'a disposed slot can be reused');
});
