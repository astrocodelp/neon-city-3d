import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AIM_TIME,
  POLICE_COMBAT,
  createPoliceCombat,
  hitChanceForSpeed,
} from '../js/police-combat.js';

const clearLOS = () => false;
const makePlayer = (overrides = {}) => ({
  x: 0, z: 0, driving: false, speed: 0, health: 100, ...overrides,
});
const makeOfficer = (overrides = {}) => ({
  id: 'officer-1', x: 5, z: 0, health: 100,
  incapacitated: false, engage: true, aim: 0, cooldown: 0, policeBurst: 0,
  ...overrides,
});

function step(combat, dt, officers, {
  stars = 2, player = makePlayer(), losBlocked = clearLOS,
} = {}) {
  return combat.update(dt, { stars, officers, player, losBlocked });
}

test('combat constants describe the wanted-star escalation', () => {
  assert.equal(AIM_TIME, 0.7);
  assert.equal(POLICE_COMBAT.minStars, 2);
  assert.deepEqual(
    Object.values(POLICE_COMBAT.byStars).map(rule => rule.range),
    [18, 22, 26, 30],
  );
  assert.deepEqual(
    Object.values(POLICE_COMBAT.byStars).map(rule => rule.burst),
    [2, 2, 3, 3],
  );
  assert.deepEqual(
    Object.values(POLICE_COMBAT.byStars).map(rule => rule.cooldown),
    [2.4, 1.9, 1.5, 1.1],
  );
  assert.deepEqual(
    Object.values(POLICE_COMBAT.byStars).map(rule => rule.damage),
    [5, 7, 9, 12],
  );
});

test('officers never aim or fire below two wanted stars', () => {
  const combat = createPoliceCombat({ random: () => 0 });
  for (const stars of [0, 1]) {
    const officer = makeOfficer({ aim: 0.4 });
    const player = makePlayer();
    const result = step(combat, 2, [officer], { stars, player });
    assert.deepEqual(result, { shots: [], damage: 0 });
    assert.equal(officer.aim, 0);
    assert.equal(player.health, 100);
  }
});

test('disengaged and incapacitated officers do not fire', () => {
  const combat = createPoliceCombat({ random: () => 0 });
  const disengaged = makeOfficer({ id: 'disengaged', engage: false, aim: 0.5 });
  const incapacitated = makeOfficer({ id: 'incapacitated', incapacitated: true, aim: 0.5 });
  const result = step(combat, AIM_TIME, [disengaged, incapacitated]);
  assert.deepEqual(result, { shots: [], damage: 0 });
  assert.equal(disengaged.aim, 0);
  assert.equal(incapacitated.aim, 0);
});

test('line-of-sight blocking prevents fire and resets a partial telegraph', () => {
  const combat = createPoliceCombat({ random: () => 0 });
  const officer = makeOfficer();
  let blocked = false;
  const losBlocked = () => blocked;

  step(combat, 0.4, [officer], { losBlocked });
  assert.equal(officer.aim, 0.4);
  blocked = true;
  const result = step(combat, 0.4, [officer], { losBlocked });
  assert.deepEqual(result, { shots: [], damage: 0 });
  assert.equal(officer.aim, 0);

  blocked = false;
  assert.equal(step(combat, 0.69, [officer], { losBlocked }).shots.length, 0);
  assert.equal(step(combat, 0.01, [officer], { losBlocked }).shots.length, 2);
});

test('each wanted level includes its exact range and excludes targets beyond it', () => {
  for (const stars of [2, 3, 4, 5]) {
    const rule = POLICE_COMBAT.byStars[stars];
    const atBoundary = createPoliceCombat({ random: () => 0 });
    const boundaryOfficer = makeOfficer({ x: rule.range });
    const boundaryResult = step(atBoundary, AIM_TIME, [boundaryOfficer], { stars });
    assert.equal(boundaryResult.shots.length, rule.burst, `${stars} stars at ${rule.range}m`);

    const outside = createPoliceCombat({ random: () => 0 });
    const outsideOfficer = makeOfficer({ x: rule.range + 0.001 });
    const outsideResult = step(outside, AIM_TIME, [outsideOfficer], { stars });
    assert.deepEqual(outsideResult, { shots: [], damage: 0 }, `${stars} stars outside range`);
  }
});

test('a visible aim timer must reach 0.7 seconds before the first shot', () => {
  const combat = createPoliceCombat({ random: () => 0 });
  const officer = makeOfficer();

  const early = step(combat, AIM_TIME - 0.01, [officer]);
  assert.deepEqual(early, { shots: [], damage: 0 });
  assert.ok(Math.abs(officer.aim - (AIM_TIME - 0.01)) < 1e-12);

  const ready = step(combat, 0.01, [officer]);
  assert.equal(ready.shots.length, 2);
  assert.equal(officer.aim, 0, 'the telegraph ends when the burst starts');
});

test('burst size and damage escalate at three and four stars', () => {
  for (const stars of [2, 3, 4, 5]) {
    const combat = createPoliceCombat({ random: () => 0 });
    const officer = makeOfficer();
    const player = makePlayer();
    const result = step(combat, AIM_TIME, [officer], { stars, player });
    const rule = POLICE_COMBAT.byStars[stars];

    assert.equal(result.shots.length, rule.burst);
    assert.ok(result.shots.every(shot => shot.hit));
    assert.ok(result.shots.every(shot => shot.damage === rule.damage));
    assert.equal(result.damage, rule.burst * rule.damage);
    assert.equal(officer.policeBurst, rule.burst);
    assert.equal(player.health, 100, 'the caller applies damage, not the rules module');
  }
});

test('a fired officer waits for cooldown and a fresh telegraph before another burst', () => {
  const combat = createPoliceCombat({ random: () => 0 });
  const officer = makeOfficer();
  const cooldown = POLICE_COMBAT.byStars[2].cooldown;

  assert.equal(step(combat, AIM_TIME, [officer]).shots.length, 2);
  assert.equal(officer.cooldown, cooldown);
  assert.equal(step(combat, 0.2, [officer]).shots.length, 0);
  assert.equal(step(combat, cooldown - 0.2, [officer]).shots.length, 0);
  assert.equal(officer.cooldown, 0);
  assert.equal(step(combat, AIM_TIME - 0.01, [officer]).shots.length, 0);
  assert.equal(step(combat, 0.01, [officer]).shots.length, 2);
});

test('a single large update accounts for cooldown time without double-counting it as aim time', () => {
  const combat = createPoliceCombat({ random: () => 0 });
  const officer = makeOfficer();
  const cooldown = POLICE_COMBAT.byStars[2].cooldown;
  step(combat, AIM_TIME, [officer]);

  const result = step(combat, cooldown + AIM_TIME - 0.01, [officer]);
  assert.equal(result.shots.length, 0);
  assert.ok(Math.abs(officer.aim - (AIM_TIME - 0.01)) < 1e-12);
  assert.equal(step(combat, 0.01, [officer]).shots.length, 2);
});

test('moving off target or out of range resets aim and requires a full new telegraph', () => {
  const combat = createPoliceCombat({ random: () => 0 });
  const officer = makeOfficer({ x: 10 });
  step(combat, 0.5, [officer]);
  assert.equal(officer.aim, 0.5);

  officer.x = 18.1;
  assert.equal(step(combat, 0.3, [officer]).shots.length, 0);
  assert.equal(officer.aim, 0);

  officer.x = 10;
  assert.equal(step(combat, 0.69, [officer]).shots.length, 0);
  assert.equal(step(combat, 0.01, [officer]).shots.length, 2);
});

test('dropping below two stars cancels an in-progress telegraph', () => {
  const combat = createPoliceCombat({ random: () => 0 });
  const officer = makeOfficer();
  step(combat, 0.5, [officer], { stars: 3 });
  step(combat, 0.1, [officer], { stars: 1 });
  assert.equal(officer.aim, 0);
  assert.equal(step(combat, 0.69, [officer], { stars: 3 }).shots.length, 0);
  assert.equal(step(combat, 0.01, [officer], { stars: 3 }).shots.length, 2);
});

test('hit chance uses strict speed boundaries and clamps to the configured limits', () => {
  assert.equal(hitChanceForSpeed(0), 0.8);
  assert.equal(hitChanceForSpeed(1.999), 0.8);
  assert.equal(hitChanceForSpeed(2), 0.55);
  assert.equal(hitChanceForSpeed(9), 0.55);
  assert.equal(hitChanceForSpeed(9.001), 0.2);
  assert.equal(hitChanceForSpeed(-10), 0.2, 'speed magnitude determines the penalty');
  assert.ok(hitChanceForSpeed(0) <= POLICE_COMBAT.maxHitChance);
  assert.ok(hitChanceForSpeed(10) >= POLICE_COMBAT.minHitChance);
});

test('deterministic random values at hit probability boundaries produce hits and misses', () => {
  const cases = [
    { speed: 0, chance: 0.8 },
    { speed: 5, chance: 0.55 },
    { speed: 10, chance: 0.2 },
  ];
  for (const { speed, chance } of cases) {
    const values = [chance - 0.001, chance];
    const combat = createPoliceCombat({ random: () => values.shift() });
    const result = step(combat, AIM_TIME, [makeOfficer()], {
      player: makePlayer({ speed }),
    });
    assert.deepEqual(result.shots.map(shot => shot.hit), [true, false]);
    assert.equal(result.damage, POLICE_COMBAT.byStars[2].damage);
  }
});

test('misses still describe the shot but contribute no total damage', () => {
  const combat = createPoliceCombat({ random: () => 0.999 });
  const player = makePlayer({ health: 73 });
  const result = step(combat, AIM_TIME, [makeOfficer()], { stars: 4, player });
  assert.equal(result.shots.length, 3);
  assert.ok(result.shots.every(shot => !shot.hit && shot.damage === 9));
  assert.equal(result.damage, 0);
  assert.equal(player.health, 73);
});

test('multiple officers have independent timers and shots retain officer and origin', () => {
  const combat = createPoliceCombat({ random: () => 0 });
  const first = makeOfficer({ id: 'first', x: -3, z: 4 });
  const second = makeOfficer({ id: 'second', x: 8, z: 2 });
  step(combat, 0.4, [first, second]);
  const result = step(combat, 0.3, [first, second]);

  assert.equal(result.shots.length, 4);
  assert.equal(result.shots[0].officer, first);
  assert.equal(result.shots[2].officer, second);
  assert.deepEqual(result.shots[0].from, { x: -3, z: 4 });
  assert.deepEqual(result.shots[2].from, { x: 8, z: 2 });
  assert.notEqual(result.shots[0].from, first, 'origin is a plain position snapshot');
});

test('reset clears tracked aim, cooldown, and burst state', () => {
  const combat = createPoliceCombat({ random: () => 0 });
  const firing = makeOfficer({ id: 'firing' });
  const aiming = makeOfficer({ id: 'aiming', x: -5 });
  step(combat, 0.4, [aiming]);
  step(combat, AIM_TIME, [firing]);
  assert.ok(firing.cooldown > 0);
  assert.ok(aiming.aim > 0);

  combat.reset();
  for (const officer of [firing, aiming]) {
    assert.equal(officer.aim, 0);
    assert.equal(officer.cooldown, 0);
    assert.equal(officer.policeBurst, 0);
  }
  assert.equal(step(combat, AIM_TIME - 0.01, [firing]).shots.length, 0);
  assert.equal(step(combat, 0.01, [firing]).shots.length, 2);
});

test('negative and non-numeric dt do not advance timers', () => {
  const combat = createPoliceCombat({ random: () => 0 });
  const officer = makeOfficer();
  assert.deepEqual(step(combat, -1, [officer]), { shots: [], damage: 0 });
  assert.deepEqual(step(combat, undefined, [officer]), { shots: [], damage: 0 });
  assert.equal(officer.aim, 0);
  assert.equal(officer.cooldown, 0);
});
