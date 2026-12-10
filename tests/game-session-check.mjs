import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applyKeyboardLook } from '../js/input.js';

const rotation = { x: 0, y: 0, order: 'YXZ' };

test('arrow-key look is dt-based, clamped, and modifier-safe', () => {
  applyKeyboardLook(rotation, new Set(['ArrowLeft', 'ArrowUp']), 0.5);
  assert.ok(Math.abs(rotation.y - 0.9) < 1e-9);
  assert.ok(Math.abs(rotation.x - 0.9) < 1e-9);
  assert.equal(rotation.order, 'YXZ');
  const y = rotation.y;
  applyKeyboardLook(rotation, new Set(['ArrowRight']), 0, { shiftKey: true });
  assert.equal(rotation.y, y);
  rotation.x = -1.4;
  applyKeyboardLook(rotation, new Set(['ArrowDown']), 1);
  assert.equal(rotation.x, -1.45);
});

test('gameplay freeze no longer bypasses the player input loop', async () => {
  const source = await readFile(new URL('../js/game.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /__nc\.freeze\) return/);
  assert.match(source, /syncPlayerInput\(dt\);\n  updatePlayer/);
  assert.doesNotMatch(source, /addEventListener\(['"]keydown['"]/);
});

test('pointer-lock rejection emits an error without an unhandled rejection', async () => {
  const { PointerLockControls } = await import('../js/PointerLockControls.js');
  const controls = new PointerLockControls({ rotation: { order: 'YXZ' } }, {
    ownerDocument: { addEventListener() {}, removeEventListener() {} },
    requestPointerLock: () => Promise.reject(new Error('declined')),
  });
  let error;
  controls.addEventListener('error', event => { error = event.error; });
  const unhandled = [];
  const capture = reason => unhandled.push(reason);
  process.on('unhandledRejection', capture);
  try {
    assert.equal(controls.lock(), true);
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(error?.message, 'declined');
    assert.deepEqual(unhandled, []);
  } finally { process.off('unhandledRejection', capture); }
});
