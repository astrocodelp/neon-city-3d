import test from 'node:test';
import assert from 'node:assert/strict';
import { createLapTrial, lapText, MEDALS, RING_GATES } from '../js/lap-trial.js';
import { onRoad } from '../js/city-layout.js';

const car = (g, more) => ({ x: g.x, z: g.z, driving: true, stars: 0, ...more });
const between = { x: 140, z: -40 };
// Drives the gates in order; each stretch takes `leg` seconds.
function lap(trial, leg, way = 1) {
  trial.tick(.1, car(between));
  const events = [trial.tick(.1, car(RING_GATES[0]))];
  for (let k = 1; k <= 8; k++) {
    for (let t = 0; t < leg - .001; t += .5) trial.tick(Math.min(.5, leg - t), car({ x: 70, z: 70 }));
    events.push(trial.tick(0, car(RING_GATES[(way * k + 16) % 8])));
  }
  return events;
}

test('the gates are on the ring road', () => { for (const g of RING_GATES) assert.ok(onRoad(g.x, g.z)); });

test('a lap counts eight gates either way round and ends at the first', () => {
  for (const way of [1, -1]) {
    const trial = createLapTrial(), events = lap(trial, 8, way);
    assert.deepEqual(events.map(e => e.type), ['start', ...Array(7).fill('gate'), 'finish']);
    assert.equal(events[3].gate, 3);
    assert.equal(lapText(events[3]), 'Gate 3 of 8 · 0:24');
    assert.equal(events[8].seconds, 64);
    assert.equal(lapText(events[8]), 'Lap 1:04. Silver. $200.');
    assert.equal(trial.running, false);
  }
});

test('the next gate is known once the way round is', () => {
  const trial = createLapTrial();
  assert.deepEqual(trial.next, [RING_GATES[0]]);
  trial.tick(.1, car(between)); trial.tick(.1, car(RING_GATES[0]));
  assert.deepEqual(trial.next, [RING_GATES[1], RING_GATES[7]]);
  trial.tick(.1, car(RING_GATES[7]));
  assert.deepEqual(trial.next, [RING_GATES[6]]);
});

test('a skipped gate, leaving the car, the police and a long pause each end the lap', () => {
  const start = () => { const t = createLapTrial(); t.tick(.1, car(between)); assert.equal(t.tick(.1, car(RING_GATES[0])).type, 'start'); return t; };
  let t = start(); t.tick(1, car(RING_GATES[1]));
  assert.equal(lapText(t.tick(1, car(RING_GATES[3]))), 'Lap cancelled. You missed a gate.');
  t = start(); assert.equal(t.tick(1, car(RING_GATES[4])).type, 'cancel');
  t = start(); assert.equal(lapText(t.tick(.1, car(between, { driving: false }))), 'Lap cancelled. You left the car.');
  t = start(); assert.equal(lapText(t.tick(.1, car(between, { stars: 2 }))), 'Lap cancelled. Police are after you.');
  t = start(); let end = null;
  for (let i = 0; i < 61 && !end; i++) end = t.tick(1, car(between));
  assert.equal(end.reason, 'You missed a gate.');
  assert.equal(t.running, false);
});

test('no lap starts on foot, with stars, or by getting into a car inside the gate', () => {
  const t = createLapTrial(), gate = RING_GATES[0];
  t.tick(.1, car(between, { driving: false }));
  assert.equal(t.tick(.1, car(gate, { driving: false })), null);
  assert.equal(t.tick(.1, car(gate)), null);
  t.tick(.1, car(between));
  assert.equal(t.tick(.1, car(gate, { stars: 1 })), null);
});

test('only a better medal pays, and a reload changes nothing', () => {
  const t = createLapTrial(), pays = [];
  for (const leg of [11, 11, 9, 7, 7]) pays.push(lap(t, leg).at(-1).pay);
  assert.deepEqual(pays, [100, 0, 100, 100, 0]);
  assert.equal(t.best, 56);
  const again = createLapTrial();
  again.restore(JSON.parse(JSON.stringify(t.serialize())));
  assert.equal(lap(again, 7).at(-1).pay, 0);
  assert.equal(lap(createLapTrial(), 13).at(-1).medal, null);
  assert.equal(MEDALS[0].pay, 300);
});

test('a broken save is no best time', () => {
  const t = createLapTrial();
  for (const bad of [null, undefined, 4, {}, { ring: 'x' }, { ring: 3 }, { ring: 9999 }, { ring: NaN }, { ring: null }]) { t.restore(bad); assert.equal(t.best, null); }
  t.restore({ ring: 70 });
  assert.equal(t.best, 70);
});
