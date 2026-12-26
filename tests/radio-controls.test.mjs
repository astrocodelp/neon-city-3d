import test from 'node:test';
import assert from 'node:assert/strict';
import { bindRadioButton, createWheelTuner } from '../js/radio-controls.js';

test('one notch of the wheel is one station, down is the next one', () => {
  const tune = createWheelTuner();
  assert.deepEqual([tune({ deltaY: 100 }, 1), tune({ deltaY: 100 }, 1.5), tune({ deltaY: -100 }, 2), tune({ deltaY: 3, deltaMode: 1 }, 3)], [1, 1, -1, 1]);
});

test('a trackpad needs a real movement and does not race through the stations', () => {
  const tune = createWheelTuner();
  let steps = 0;
  for (let t = 0; t < 1; t += 1 / 60) steps += tune({ deltaY: 20 }, t);
  assert.ok(steps >= 2 && steps <= 5, `${steps}`);
  assert.equal(createWheelTuner()({ deltaY: 5 }, 0), 0);
});

test('a finger on the button: tap or swipe, never both', () => {
  const log = [], button = {};
  bindRadioButton(button, { onTap: () => log.push('tap'), onSwipe: step => log.push(step) });
  const go = (x, y) => {
    button.onpointerdown({ pointerId: 1, clientX: 100, clientY: 100 });
    button.onpointermove({ pointerId: 1, clientX: 100 + x / 2, clientY: 100 + y / 2 });
    button.onpointerup({ pointerId: 1, clientX: 100 + x, clientY: 100 + y });
    button.onclick({ detail: 1 });
  };
  go(4, 2); go(-60, 5); go(60, 5); go(10, 80);
  assert.deepEqual(log, ['tap', 1, -1, 'tap']);
  button.onclick({ detail: 0 });
  assert.equal(log.at(-1), 'tap');
});
