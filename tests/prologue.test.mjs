import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BEATS, createTimeline, shotAt, wantsPrologue, yawTo } from '../js/prologue.js';
import { gameColliders, insideBox } from './lib/footprints.mjs';

const manifest = JSON.parse(readFileSync(new URL('../assets/ai/manifest.json', import.meta.url), 'utf8')).assets;
const seconds = id => manifest[id].duration ?? manifest[id].seconds;

test('a new game sees it once; test pages and old saves never', () => {
  const page = { fresh: true, seen: false, debug: false, nogl: false, bench: false };
  assert.equal(wantsPrologue(page), true);
  for (const off of [{ fresh: false }, { seen: true }, { debug: true }, { nogl: true }, { bench: true }, { skip: true }]) {
    assert.equal(wantsPrologue({ ...page, ...off }), false, JSON.stringify(off));
  }
  assert.equal(wantsPrologue({ ...page, debug: true, force: true }), true);
  assert.equal(wantsPrologue({ ...page, fresh: false, force: true }), false, 'forcing it cannot replay over a save');
});

test('every beat has a recorded voice that fits in it, and the film is about half a minute', () => {
  for (const beat of BEATS) {
    assert.ok(manifest[beat.clip], beat.clip);
    const length = seconds(beat.clip);
    assert.ok(!(length > beat.max), `${beat.clip} is ${length} s, beat allows ${beat.max}`);
  }
  const least = BEATS.reduce((sum, b) => sum + b.min, 0);
  assert.ok(least >= 25 && least <= 35, String(least));
});

test('a beat waits for its voice, the last one for Start', () => {
  const line = createTimeline(BEATS);
  line.tick(BEATS[0].min, { speaking: true });
  assert.equal(line.index, 0, 'still speaking');
  line.tick(0.1, { speaking: false });
  assert.equal(line.index, 1);
  line.tick(BEATS[1].max, { speaking: true });
  assert.equal(line.index, 2, 'never longer than max');
  line.next();
  line.tick(BEATS[3].min + 1, { speaking: false });
  assert.equal(line.done, false, 'waits for Start');
  line.tick(BEATS[3].max, { speaking: false });
  assert.equal(line.done, true);
});

test('the camera never flies through a building', () => {
  const boxes = gameColliders();
  const at = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  for (const beat of BEATS) {
    if (!beat.cam) continue;
    for (let k = 0; k <= 1.0001; k += 0.02) {
      shotAt(beat.cam, k, at);
      const hit = boxes.find(c => insideBox(at.x, at.z, c, 0.5) && at.y < c.top + 0.5);
      assert.equal(hit, undefined, `${beat.id} at ${k.toFixed(2)}: ${JSON.stringify(at)}`);
    }
  }
  assert.ok(Math.abs(yawTo({ x: 0, z: 26 }, { x: -10, z: 35 }) - 2.3) < 0.02);
});
