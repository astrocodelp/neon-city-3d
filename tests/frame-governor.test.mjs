import test from 'node:test';
import assert from 'node:assert/strict';
import { createPacer, createCoverGate } from '../js/frame-governor.js';

const count = (pacer, hz, seconds) => {
  let n = 0;
  for (let i = 0; i < hz * seconds; i++) if (pacer.ready(1000 + i * 1000 / hz)) n++;
  return n;
};

test('the pacer passes every frame without a limit, and holds 30 on any screen with one', () => {
  assert.equal(count(createPacer(), 144, 2), 288);
  for (const hz of [30, 60, 90, 120, 144]) {
    const pacer = createPacer();
    pacer.setLimit(30);
    const n = count(pacer, hz, 4);
    assert.ok(n >= 117 && n <= 122, `${hz} Hz gave ${n} frames in 4 s`);
  }
});

test('a pause gives no burst of frames, and lifting the limit works at once', () => {
  const pacer = createPacer();
  pacer.setLimit(30);
  assert.equal(pacer.ready(0), true);
  assert.equal(pacer.ready(5000), true);
  assert.equal(pacer.ready(5008), false);
  assert.equal(pacer.ready(5016), false);
  pacer.setLimit(0);
  assert.equal(pacer.ready(5017), true);
});

test('behind the menu a few frames are drawn, then none until something changes', () => {
  const gate = createCoverGate(4);
  const drawn = n => Array.from({ length: n }, () => gate.draw(true)).filter(Boolean).length;
  assert.equal(drawn(20), 4);
  gate.wake();
  assert.equal(drawn(20), 4);
  assert.equal(gate.draw(false), true, 'the city is drawn as soon as the menu is gone');
  assert.equal(drawn(20), 4, 'pausing draws the last frames again');
});
