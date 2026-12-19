import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSET_VERSION, versioned } from '../js/asset-version.js';

test('immutable asset URLs carry a version query to bypass stale cached responses', () => {
  assert.equal(versioned('assets/models/Vehicles/Taxi.glb'), `assets/models/Vehicles/Taxi.glb?v=${ASSET_VERSION}`);
  assert.equal(versioned('assets/models/Interiors/Player_Apartment.glb?v=3'), `assets/models/Interiors/Player_Apartment.glb?v=3&v=${ASSET_VERSION}`);
  assert.equal(versioned(''), '');
});
