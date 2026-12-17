import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustApartmentTv, APARTMENTS, GARDEN_FLAT, SWITCHBACK_SUITE, manageApartmentPieces, readApartments, switchApartmentTv } from '../js/apartments.js';
import { CATALOG, furnitureFootprint, initialFurniturePose, placementError } from '../js/furniture-layout.js';

test('furniture purchases, rotations and storage persist with collision-safe placement', () => {
  const homes = readApartments({garden: true});
  const state = {money: 200};
  const use = (action, key, pose, player) => manageApartmentPieces({file: GARDEN_FLAT, homes, state, action, key, pose, player, save: () => true});
  const id = use('buy', 'table').id;
  assert.equal(state.money, 200 - CATALOG.table.price);
  assert.equal(homes.pieces[GARDEN_FLAT][0].pose, null);
  assert.match(use('place', id, {x: 0, z: -1, turn: 0}).message, /highlighted/);
  assert.match(use('place', id, {x: 2.5, z: 0, turn: 1}, {x: 2.5, z: 0}).message, /Step away/);
  assert.equal(use('place', id, {x: 2.5, z: .02, turn: 1}).id, id);
  const item = homes.pieces[GARDEN_FLAT][0];
  const box = furnitureFootprint(item.type, item.pose);
  assert.ok(box.maxX - box.minX < box.maxZ - box.minZ);
  const other = use('buy', 'chair').id;
  assert.match(use('place', other, {x: 2.5, z: 0, turn: 0}).message, /overlaps/);
  assert.deepEqual(readApartments(homes).pieces[GARDEN_FLAT], homes.pieces[GARDEN_FLAT]);
  use('store', id);
  assert.equal(homes.pieces[GARDEN_FLAT][0].pose, null);
  assert.equal(use('place', other, {x: 2.5, z: 0, turn: 0}).id, other);
});

test('unowned homes and failed saves cannot charge cash', () => {
  const homes = readApartments();
  const state = {money: 450};
  const attempt = () => manageApartmentPieces({file: SWITCHBACK_SUITE, homes, state, action: 'buy', key: 'chair', save: () => false});
  assert.match(attempt().message, /Own this home/);
  homes.switchback = true;
  assert.match(attempt().message, /Save unavailable/);
  assert.equal(state.money, 450);
  assert.deepEqual(homes.pieces[SWITCHBACK_SUITE], []);
});


test('each apartment has valid space for the platform bed, sofa and TV', () => {
  for (const {layout} of Object.values(APARTMENTS)) {
    for (const type of ['bed', 'sofa', 'tv']) {
      const item = {id: 1, type};
      const pose = initialFurniturePose(layout, [], item);
      assert.ok(pose, type);
      assert.equal(placementError(layout, [], item, pose), '');
    }
  }
});


test('TV power belongs to the placed piece, persists through reload, and rolls back on failure', () => {
  const homes = readApartments({garden: true, pieces: {
    [GARDEN_FLAT]: [
      {id: 1, type: 'tv', pose: {x: 3, z: 0, turn: 1}},
      {id: 2, type: 'tv', pose: null, powered: true},
    ],
  }});
  const toggle = (id, save = () => true) => switchApartmentTv(GARDEN_FLAT, id, homes, save);
  assert.equal(toggle(1).powered, true);
  assert.equal(readApartments(homes).pieces[GARDEN_FLAT][0].powered, true);
  assert.match(toggle(2).message, /Place the TV/);
  assert.match(toggle(1, () => false).message, /Save unavailable/);
  assert.equal(homes.pieces[GARDEN_FLAT][0].powered, true);
  const result = manageApartmentPieces({file: GARDEN_FLAT, homes, state: {money: 0}, action: 'store', key: 1, save: () => true});
  assert.equal(result.id, 1);
  assert.deepEqual(homes.pieces[GARDEN_FLAT][0], {id: 1, type: 'tv', pose: null});
});


test('TV channel changes wrap in both directions and survive power cycles and storage', () => {
  const homes = readApartments({garden: true, pieces: {
    [GARDEN_FLAT]: [{id: 1, type: 'tv', pose: {x: 3, z: 0, turn: 1}}],
  }});
  const change = step => switchApartmentTv(GARDEN_FLAT, 1, homes, () => true, step);
  assert.equal(change(-1).channel, 3);
  assert.equal(change(1).channel, 0);
  assert.equal(change(1).channel, 1);
  assert.equal(change(0).powered, false);
  assert.equal(readApartments(homes).pieces[GARDEN_FLAT][0].channel, 1);
  assert.equal(change(0).channel, 1);
  manageApartmentPieces({file: GARDEN_FLAT, homes, state: {money: 0}, action: 'store', key: 1, save: () => true});
  assert.deepEqual(readApartments(homes).pieces[GARDEN_FLAT][0], {id: 1, type: 'tv', pose: null, channel: 1});
});


test('TV volume and mute survive channel changes and reload without changing other sets', () => {
  const homes = readApartments({garden: true, pieces: {
    [GARDEN_FLAT]: [
      {id: 1, type: 'tv', pose: {x: 2.25, z: 0, turn: 0}},
      {id: 2, type: 'tv', pose: {x: 4, z: 0, turn: 0}},
    ],
  }});
  const adjust = (action, value, save = () => true) => adjustApartmentTv(GARDEN_FLAT, 1, homes, save, action, value);
  assert.equal(adjust('volume', 35).volume, 35);
  assert.equal(adjust('mute').muted, true);
  assert.equal(switchApartmentTv(GARDEN_FLAT, 1, homes, () => true, 1).channel, 1);
  const [first, second] = readApartments(homes).pieces[GARDEN_FLAT];
  assert.equal(first.volume, 35);
  assert.equal(first.muted, true);
  assert.equal(first.powered, true);
  assert.equal(second.volume, undefined);
  assert.equal(second.muted, undefined);
  assert.match(adjust('volume-step', 10, () => false).message, /Save unavailable/);
  assert.equal(homes.pieces[GARDEN_FLAT][0].volume, 35);
  assert.equal(adjust('mute').muted, false);
});
