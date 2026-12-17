import test from 'node:test';
import assert from 'node:assert/strict';
import { LOFT_PRICE, SKYLINE_LOFT, STARTER_HOME, apartmentStation, readApartments, useApartment } from '../js/apartments.js';

test('the loft purchase unlocks the bed and terminal and charges the wallet once', () => {
  const homes = readApartments();
  const state = {money: LOFT_PRICE, health: 35, day: 1, minutes: 480};
  const advanceTime = minutes => { state.minutes += minutes; };
  const use = action => useApartment({file: SKYLINE_LOFT, action, homes, state, advanceTime, save: () => true});
  assert.equal(apartmentStation(SKYLINE_LOFT, homes, {x: -2.45, z: -2.75}), undefined);
  assert.equal(apartmentStation(SKYLINE_LOFT, homes, {x: 2.12, z: 2.55}).id, 'buy');
  assert.match(use('buy'), /now yours/);
  assert.match(use('buy'), /already own/);
  assert.equal(state.money, 0);
  assert.equal(apartmentStation(SKYLINE_LOFT, homes, {x: -2.45, z: -2.75}).id, 'rest');
  use('rest');
  assert.equal(state.health, 95);
  assert.equal(state.minutes, 840);
});

test('a failed apartment save rolls back ownership, wallet, health and time', () => {
  const homes = readApartments();
  const state = {money: LOFT_PRICE, health: 50, day: 1, minutes: 1430};
  const advanceTime = minutes => { state.minutes += minutes - 1440; state.day++; };
  const original = {...state};
  for (const [file, action] of [[SKYLINE_LOFT, 'buy'], [STARTER_HOME, 'meal'], [STARTER_HOME, 'rest'], [STARTER_HOME, 'lights']]) {
    assert.match(useApartment({file, action, homes, state, advanceTime, save: () => false}), /Save unavailable/);
    assert.deepEqual(state, original);
    assert.deepEqual(homes, readApartments());
  }
});
