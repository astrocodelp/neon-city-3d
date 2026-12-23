import test from 'node:test';
import assert from 'node:assert/strict';
import { PATTERNS, canBuzz, createHaptics } from '../js/fx/haptics.js';
import { createGameEvents } from '../js/game-events.js';

const phone = ({ coarse = true, reduced = false, ...more } = {}) => {
  const calls = [];
  return { calls, navigator: { vibrate: pattern => { calls.push(pattern); return true; } },
    matchMedia: query => ({ matches: query.includes('coarse') ? coarse : reduced }), ...more };
};

test('only a touch browser that can shake, outside the app and without reduced motion', () => {
  assert.equal(canBuzz(phone()), true);
  for (const win of [phone({ coarse: false }), phone({ reduced: true }), phone({ ReactNativeWebView: {} }), { ...phone(), navigator: {} }, {}]) {
    assert.equal(canBuzz(win), false);
  }
});

test('game events pick the pattern and a crash grows with the impact', () => {
  const win = phone(), events = createGameEvents();
  let time = 0;
  createHaptics({ events, win, now: () => (time += 1000) });
  events.emit('weapon:fire', { ok: true, hit: false });
  events.emit('weapon:fire', { ok: true, hit: true });
  events.emit('weapon:fire', { ok: false });
  events.emit('vehicle:collision', { type: 'vehicle-collision', impact: 10 });
  events.emit('vehicle:collision', { type: 'vehicle-collision', impact: 90 });
  events.emit('vehicle:collision', { type: 'vehicle-scrape', impact: 5 });
  events.emit('flow:near', {});
  events.emit('flow:bank', { pay: 12 });
  events.emit('heist:heist-complete', {});
  events.emit('police:detained', {});
  assert.deepEqual(win.calls, [PATTERNS.fire, PATTERNS.hit, 50, 80, PATTERNS.scrape, PATTERNS.near, PATTERNS.cash, PATTERNS.cash, PATTERNS.caught]);
});

test('one call per 60 ms, and a weak one never cuts a strong one', () => {
  const win = phone();
  let time = 0, on = true;
  const { buzz } = createHaptics({ win, now: () => time, enabled: () => on });
  assert.equal(buzz('crash'), true);
  time = 50; assert.equal(buzz('caught'), false);
  time = 80; assert.equal(buzz('near'), false);
  time = 90; assert.equal(buzz('caught'), true);
  time = 200; assert.equal(buzz('near'), true);
  on = false; time = 400; assert.equal(buzz('crash'), false);
});
