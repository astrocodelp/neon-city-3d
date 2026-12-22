import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRunOptions, randomFor, runOptions } from '../js/run-options.js';

const draws = random => Array.from({ length: 4 }, random);

test('address options are read, and phase only with debug', () => {
  assert.deepEqual(parseRunOptions('?debug&nogl&seed=7&city=K3F9A&phase=1&quality=low'),
    { seed: 7, city: 'K3F9A', phase: 1, debug: true, nogl: true, bench: false, quality: 'low' });
  assert.equal(parseRunOptions('?phase=2&bench').phase, null);
  assert.equal(parseRunOptions('?bench').bench, true);
  assert.equal(parseRunOptions('?seed=abc').seed, null);
  assert.equal(parseRunOptions('?seed=0').seed, 0);
  assert.equal(runOptions.seed, null); // node has no address
});

test('one seed repeats, and each name has its own stream', () => {
  assert.deepEqual(draws(randomFor('police', 7)), draws(randomFor('police', 7)));
  assert.notDeepEqual(draws(randomFor('police', 7)), draws(randomFor('street', 7)));
  assert.notDeepEqual(draws(randomFor('police', 7)), draws(randomFor('police', 8)));
});

test('without a seed it follows Math.random, even when a test replaces it later', t => {
  const random = randomFor('feed');
  t.mock.method(Math, 'random', () => 0.25);
  assert.equal(random(), 0.25);
});
