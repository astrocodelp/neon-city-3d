import test from 'node:test';
import assert from 'node:assert/strict';
import { createTvLoop } from '../js/tv-audio.js';
import { TV_CHANNELS } from '../js/tv-channels.js';

test('each TV channel produces distinct, audible samples with quiet loop boundaries', () => {
  const context = {
    createBuffer(channels, length, rate) {
      assert.equal(channels, 1);
      assert.equal(rate, 22050);
      const data = new Float32Array(length);
      return {getChannelData: () => data};
    },
  };
  const unique = new Set();
  for (const [channel] of TV_CHANNELS.entries()) {
    const samples = createTvLoop(context, channel).getChannelData(0);
    assert.equal(samples[0], 0);
    assert.equal(Math.abs(samples.at(-1)), 0);
    let peak = 0;
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    assert.ok(peak > .04 && peak < 1);
    unique.add(Array.from(samples.slice(1400, 1432)).join(','));
  }
  assert.equal(unique.size, TV_CHANNELS.length);
});
