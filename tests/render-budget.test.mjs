import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pixelRatioForWidth,
  createWorldRegistry,
  beginWorldTile,
  cancelWorldTile,
  releaseWorldTile,
  registerWorldTile,
  disposeWorldTile,
  updateSignalLamps,
} from '../js/render-budget.js';

function resource(name, log, extra = {}) {
  return {
    name,
    disposed: 0,
    dispose() { this.disposed++; log.push(name); },
    ...extra,
  };
}

function tree(geometry, texture, material) {
  material.isMeshStandardMaterial = true;
  material.map = texture;
  const mesh = { isMesh: true, geometry, material };
  return { traverse(visit) { visit(mesh); } };
}

test('pixel ratio is bounded on phone and desktop', () => {
  assert.equal(pixelRatioForWidth(390, 3), 1.25);
  assert.equal(pixelRatioForWidth(1440, 2), 1.5);
  assert.equal(pixelRatioForWidth(1440, 1), 1);
  assert.equal(pixelRatioForWidth(1440, 0), 1);
});

test('a loaded tile releases its resources exactly once', () => {
  const log = [];
  const registry = createWorldRegistry();
  const geometry = resource('geometry', log);
  const texture = resource('texture', log, { isTexture: true });
  const material = resource('material', log);
  beginWorldTile(registry, '0_0');
  const owner = registerWorldTile(registry, '0_0', tree(geometry, texture, material));
  assert.equal(owner.isCancelled(), false);
  assert.equal(registry.references.size, 3);
  releaseWorldTile(registry, owner);
  assert.deepEqual(log.sort(), ['geometry', 'material', 'texture']);
  assert.equal(registry.references.size, 0);
  releaseWorldTile(registry, owner);
  assert.deepEqual(log.sort(), ['geometry', 'material', 'texture'], 'double release must not dispose twice');
});

test('two tiles can share resources without one disposing the other', () => {
  const log = [];
  const registry = createWorldRegistry();
  const geometry = resource('geometry', log);
  const texture = resource('texture', log, { isTexture: true });
  const material = resource('material', log);
  const root = tree(geometry, texture, material);
  const a = registerWorldTile(registry, '0_0', root);
  const b = registerWorldTile(registry, '0_1', root);
  releaseWorldTile(registry, a);
  assert.deepEqual(log, [], 'shared resources must stay alive for the second tile');
  releaseWorldTile(registry, b);
  assert.deepEqual(log.sort(), ['geometry', 'material', 'texture']);
});

test('cancelling a loaded tile releases once and invalidates its owner', () => {
  const log = [];
  const registry = createWorldRegistry();
  const geometry = resource('geometry', log);
  const texture = resource('texture', log, { isTexture: true });
  const material = resource('material', log);
  const owner = registerWorldTile(registry, '0_0', tree(geometry, texture, material));
  assert.equal(cancelWorldTile(registry, '0_0'), true);
  assert.deepEqual(log.sort(), ['geometry', 'material', 'texture']);
  assert.equal(owner.isCancelled(), true);
  disposeWorldTile(registry, owner);
  assert.equal(log.length, 3);
});

test('cancelling in flight makes a late callback release exactly once', () => {
  const log = [];
  const registry = createWorldRegistry();
  const geometry = resource('geometry', log);
  const texture = resource('texture', log, { isTexture: true });
  const material = resource('material', log);
  beginWorldTile(registry, '0_0');
  assert.equal(cancelWorldTile(registry, '0_0'), true);
  assert.equal(registry.pending.has('0_0'), true, 'late callback still needs its cancellation token');
  const owner = registerWorldTile(registry, '0_0', tree(geometry, texture, material));
  assert.equal(owner.isCancelled(), true);
  assert.deepEqual(log.sort(), ['geometry', 'material', 'texture']);
  assert.equal(registry.pending.has('0_0'), false);
  assert.equal(registry.references.size, 0);
  owner.release();
  assert.equal(log.length, 3);
});

test('cancelling an unknown key is a safe no-op', () => {
  const registry = createWorldRegistry();
  assert.equal(cancelWorldTile(registry, 'missing'), false);
});

test('releaseOwned drops only the callback reference', () => {
  const log = [];
  const registry = createWorldRegistry();
  const geometry = resource('geometry', log);
  const texture = resource('texture', log, { isTexture: true });
  const material = resource('material', log);
  const owner = registerWorldTile(registry, '0_0', tree(geometry, texture, material));
  owner.releaseOwned();
  assert.deepEqual(log, []);
  assert.equal(registry.references.get(geometry), 1);
  owner.release();
  assert.deepEqual(log.sort(), ['geometry', 'material', 'texture']);
});

test('signal lamps only change when their phase changes', () => {
  const changes = [];
  const lamp = { n: 0, d: 0, lit: null, setState(value) { changes.push(value); } };
  const lights = { state: (n, d, time) => (time > 1 ? 'green' : 'red') };
  updateSignalLamps([lamp], lights, 0);
  updateSignalLamps([lamp], lights, 0.5);
  updateSignalLamps([lamp], lights, 2);
  updateSignalLamps([lamp], lights, 3);
  assert.deepEqual(changes, ['red', 'green']);
});

test('cancelling twice never disposes twice', () => {
  const log = [];
  const registry = createWorldRegistry();
  const geometry = resource('geometry', log);
  const texture = resource('texture', log, { isTexture: true });
  const material = resource('material', log);
  registerWorldTile(registry, '0_0', tree(geometry, texture, material));
  assert.equal(cancelWorldTile(registry, '0_0'), true);
  assert.equal(cancelWorldTile(registry, '0_0'), false, 'the released key no longer has an owner');
  assert.deepEqual(log.sort(), ['geometry', 'material', 'texture']);
  assert.equal(registry.references.size, 0);
});

test('releaseWorldTile accepts a raw pending entry without throwing', () => {
  const registry = createWorldRegistry();
  const entry = beginWorldTile(registry, '0_0');
  assert.equal(releaseWorldTile(registry, entry), true);
  assert.equal(registry.pending.has('0_0'), false);
});

test('releaseWorldTile accepts a raw loaded entry without throwing', () => {
  const log = [];
  const registry = createWorldRegistry();
  const geometry = resource('geometry', log);
  const texture = resource('texture', log, { isTexture: true });
  const material = resource('material', log);
  const owner = registerWorldTile(registry, '0_0', tree(geometry, texture, material));
  assert.equal(releaseWorldTile(registry, owner.entry), true);
  assert.deepEqual(log.sort(), ['geometry', 'material', 'texture']);
});

test('restarting a key releases the previous loaded tile', () => {
  const log = [];
  const registry = createWorldRegistry();
  const oldRoot = tree(resource('old-geometry', log), resource('old-texture', log, { isTexture: true }), resource('old-material', log));
  const newRoot = tree(resource('new-geometry', log), resource('new-texture', log, { isTexture: true }), resource('new-material', log));
  const old = registerWorldTile(registry, '0_0', oldRoot);
  const replacement = registerWorldTile(registry, '0_0', newRoot);
  assert.equal(old.isCancelled(), true);
  assert.deepEqual(log.sort(), ['old-geometry', 'old-material', 'old-texture']);
  assert.equal(registry.references.size, 3);
  replacement.release();
  assert.deepEqual(log.sort(), ['new-geometry', 'new-material', 'new-texture', 'old-geometry', 'old-material', 'old-texture']);
});
