import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgression, levelInfo, perkRequirement, PERKS } from '../js/progression.js';
import { DISTRICTS } from '../js/districts.js';
import { createVehicleSystem } from '../js/vehicle-system.js';
import { useApartment, readApartments, STARTER_HOME } from '../js/apartments.js';

test('distinct district visits earn XP once and date the milestone', () => {
  const progress = createProgression();
  assert.equal(progress.award('district', 'fake district', 1), false);
  DISTRICTS.forEach(district => {
    assert.equal(progress.award('district', district.name, 3), true);
    assert.equal(progress.award('district', district.name, 4), false);
  });
  assert.equal(progress.data.xp.endurance, 126);
  assert.equal(progress.data.earned.explorer, 3);
  assert.equal(levelInfo(progress.data).points, 2);
  assert.equal(createProgression(progress.data).data.earned.explorer, 3);
});

test('perks require level, training, a predecessor, and an available point', () => {
  const progress = createProgression();
  DISTRICTS.forEach(district => progress.award('district', district.name, 1));
  const recovery = PERKS.find(perk => perk.id === 'recovery');
  assert.match(perkRequirement(progress.data, recovery), /Conditioning/);
  assert.match(progress.unlock('conditioning', 2, () => false), /still available/);
  assert.equal(levelInfo(progress.data).points, 2);
  assert.match(progress.unlock('conditioning', 2, () => true), /unlocked/);
  assert.match(progress.unlock('recovery', 2, () => true), /unlocked/);
  assert.equal(levelInfo(progress.data).points, 0);
  assert.equal(progress.data.earned.skill, 2);
  assert.equal(createProgression(progress.data).has('recovery'), true);
  assert.match(progress.unlock('recovery', 2, () => true), /Unlocked/);
});

test('XP awards recognize completed activities and prevent duplicate one-time awards', () => {
  const progress = createProgression();
  progress.award('property', 'Garden_Flat', 4);
  progress.award('property', 'Garden_Flat', 4);
  progress.award('contact', 'Victor', 4);
  progress.award('contact', 'Victor', 4);
  progress.award('shift', null, 4);
  progress.award('shift', null, 4);
  progress.award('job', 'steal', 4);
  progress.award('contract', 'ledgers', 5);
  progress.award('contract', 'ledgers', 5);
  progress.award('arcade', 250, 6);
  progress.award('arcade', 255, 6);
  assert.deepEqual(progress.data.xp, {driving: 32, endurance: 24, communication: 40, technology: 103});
  assert.deepEqual(progress.data.earned, {homeowner: 4, shift: 4, arcade: 6});
});

test('braking and apartment rest use their progression bonuses', () => {
  const player = {x: 0, z: 0};
  const system = createVehicleSystem({brakingScale: () => 1.2});
  system.enter({x: 0, z: 0, speed: 20, heading: 0}, player);
  assert.equal(system.step({brake: true}, .05).speed, 18.2);
  const state = {health: 25, day: 1, minutes: 0, money: 10};
  useApartment({file: STARTER_HOME, action: 'rest', homes: readApartments(), state,
    advanceTime: minutes => { state.minutes += minutes; }, save: () => true, restBonus: 10});
  assert.equal(state.health, 75);
  assert.equal(state.minutes, 480);
});
