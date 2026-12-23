import test from 'node:test';
import assert from 'node:assert/strict';
import { createPacer, createCoverGate, createGovernor, halvesTo60, longestGap } from '../js/frame-governor.js';
import { createDynamicResolution } from '../js/settings.js';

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

test('the pacer reads the rate of the screen from frames that draw nothing', () => {
  const pacer = createPacer();
  pacer.setLimit(30);
  assert.equal(pacer.gapMs, null);
  for (let i = 0; i < 50; i++) pacer.ready(i * 1000 / 60, false);
  assert.equal(pacer.gapMs, null, 'frames in play say nothing');
  for (let i = 0; i < 50; i++) pacer.ready(2000 + i * 1000 / 60 + (i % 3 ? 0 : 4), true);
  assert.ok(pacer.gapMs > 11 && pacer.gapMs < 17.5);
  for (let i = 0; i < 80; i++) pacer.ready(9000 + i * 1000 / 30, true);
  assert.ok(Math.abs(pacer.gapMs - 1000 / 30) < 0.1, 'and it follows a phone into power saving');
});

test('60 is a limit only for screens it divides', () => {
  assert.deepEqual([30, 60, 90, 120, 144, 180, 240].map(hz => halvesTo60(1000 / hz)), [false, false, false, true, false, true, true]);
  assert.equal(halvesTo60(null), false);
});

// Play on a screen of `hz`: a frame is shown at the first refresh after its work is done.
// work(scale, trims, seconds) -> { cpu, gpu } in ms.
function play({ hz = 60, limit = 0, mobile = false, seconds, work, options = {}, dynamic = () => true, lowEnd = false }) {
  const dyn = createDynamicResolution(mobile ? { min: 0.8, floor: 0.6 } : {});
  const log = [];
  const governor = createGovernor({ dyn, dynamic, onChange: kind => log.push([Math.round(now / 1000), kind, governor.trims.join('+'), governor.target]) });
  const pacer = createPacer(), refresh = 1000 / hz;
  let now = 0, last = 0;
  governor.begin({ auto: true, lowEnd, mayHalve: mobile, fps: 60, ...options });
  for (let i = -80; i < 0; i++) { pacer.setLimit(30); pacer.ready(i * refresh, true); }   // the menu comes first
  governor.resume(0, pacer.gapMs);
  governor.hold(2000, 0);
  const recent = [];
  while (now < seconds * 1000) {
    const { cpu, gpu } = work(dyn.scale, governor.trims, now / 1000);
    let next = now + Math.max(1, Math.ceil(Math.max(cpu, gpu) / refresh - 1e-6)) * refresh;
    pacer.setLimit(governor.target === 30 ? 30 : limit);
    while (!pacer.ready(next)) next += refresh;
    now = next;
    const ms = now - last;
    last = now;
    recent.push(ms); if (recent.length > 300) recent.shift();
    if (governor.frame(ms, cpu, now)) dyn.update(ms, now);
  }
  return { governor, dyn, log, fps: 1000 * recent.length / recent.reduce((a, b) => a + b, 0), worst: Math.max(...recent) };
}

test('a device that holds 60 is left alone', () => {
  const r = play({ seconds: 600, work: () => ({ cpu: 5, gpu: 12 }) });
  assert.deepEqual([r.log, r.dyn.scale, r.governor.wantsTier], [[], 1, 0]);
});

test('a slow processor gets a smaller crowd, not fewer pixels', () => {
  const r = play({ seconds: 60, work: (s, trims) => ({ cpu: trims.includes('crowd') ? 13 : 19, gpu: 6 }) });
  assert.deepEqual(r.governor.trims, ['crowd']);
  assert.equal(r.dyn.scale, 1);
  assert.ok(r.governor.cpuBound && !r.dyn.enabled);
  assert.ok(r.fps > 59);
});

test('a load that comes and goes does not make the picture flicker', () => {
  const r = play({ seconds: 600, work: (s, trims, t) => ({ cpu: 4, gpu: (Math.floor(t / 10) % 2 ? 40 : 10) * s * s * (trims.includes('effects') ? 0.8 : 1) }) });
  assert.ok(r.log.length <= 3, JSON.stringify(r.log));
});

test('a phone that gets warm keeps 60 without its effects', () => {
  const r = play({ mobile: true, seconds: 400, work: (s, trims, t) => ({ cpu: 5, gpu: (4 + 11 * s * s) * (1 + 0.5 * Math.min(1, t / 150)) * (trims.includes('effects') ? 0.8 : 1) }) });
  assert.ok(r.governor.trims.includes('effects') || r.dyn.scale < 1);
  assert.ok(r.fps > 58, `${r.fps} fps, ${JSON.stringify(r.log)}`);
  assert.equal(r.governor.target, 60);
});

test('a phone far too slow for 60 holds a steady 30', () => {
  const r = play({ mobile: true, seconds: 120, work: (s, trims) => ({ cpu: 8, gpu: (15 + 45 * s * s) * 0.8 ** trims.length }) });
  assert.equal(r.governor.target, 30);
  assert.ok(r.fps > 29 && r.worst < 34, `${r.fps} fps, worst ${r.worst}`);
  assert.equal(r.governor.wantsTier, 0);
});

test('a computer that cannot keep up asks for a lower preset, and so does a phone at 30', () => {
  assert.equal(play({ seconds: 60, work: () => ({ cpu: 5, gpu: 40 }) }).governor.wantsTier, -1);
  const phone = play({ mobile: true, seconds: 90, work: () => ({ cpu: 5, gpu: 70 }) });
  assert.deepEqual([phone.governor.target, phone.governor.wantsTier], [30, -1]);
});

test('a screen limited to 30 keeps the full resolution', () => {
  const r = play({ hz: 30, mobile: true, seconds: 60, options: { fps: 30 }, work: () => ({ cpu: 5, gpu: 10 }) });
  assert.deepEqual([r.dyn.scale, r.log], [1, []]);
});

test('a screen of another rate is not a slow device, with or without a limit', () => {
  const easy = () => ({ cpu: 3, gpu: 4 });
  for (const hz of [40, 48, 50, 60, 75, 90, 100, 120, 144, 165, 240]) for (const own of [0, 30, 60]) for (const dynamic of [true, false]) {
    if (own === 60 && hz < 67) continue;                   // graphics.js does not limit these
    const r = play({ hz, seconds: 60, limit: own, dynamic: () => dynamic, work: easy, options: own ? { fps: own, paced: own === 60 } : {} });
    assert.deepEqual([r.dyn.scale, r.log], [1, []], `${hz} Hz, limit ${own}`);
  }
  const slow = play({ hz: 40, seconds: 60, work: () => ({ cpu: 5, gpu: 40 }) });
  assert.equal(slow.governor.wantsTier, -1, 'a slow device is still found on a 40 Hz screen');
  const busy = play({ hz: 40, seconds: 90, work: (s, trims, t) => ({ cpu: 3, gpu: t > 10 && t < 25 ? 45 * s * s : 6 }) });
  assert.deepEqual([busy.dyn.scale, busy.governor.trims], [1, []], 'and what a busy moment took comes back');
});

test('the longest gap that is still in time', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.1, `${a} is not ${b}`);
  near(longestGap(60, null, true), 16.7);
  near(longestGap(60, 1000 / 144, false), 16.7);
  near(longestGap(60, 25, false), 25);
  near(longestGap(30, 1000 / 60, true), 33.3);
  near(longestGap(30, 1000 / 75, true), 40);
  near(longestGap(60, 1000 / 90, true), 22.2);
});

test('with a fixed quality only the resolution moves', () => {
  const r = play({ seconds: 60, options: { auto: false }, work: () => ({ cpu: 15, gpu: 40 }) });
  assert.deepEqual([r.governor.trims, r.governor.wantsTier, r.governor.target, r.log], [[], 0, 60, []]);
  assert.equal(r.dyn.scale, 0.6);
});

test('Low has no effects to take away, and a fixed resolution counts as the lowest', () => {
  const low = play({ seconds: 30, lowEnd: true, dynamic: () => false, work: (s, trims) => ({ cpu: 5, gpu: trims.length ? 14 : 20 }) });
  assert.deepEqual([low.governor.trims, low.dyn.scale], [['crowd'], 1]);
});

test('a trim is taken back when there is room, and stays when that was too early', () => {
  const room = play({ seconds: 80, work: (s, trims, t) => ({ cpu: 5, gpu: t < 20 ? 40 : 10 }) });
  assert.deepEqual([room.governor.trims, room.dyn.scale, room.governor.wantsTier], [[], 1, 0]);
  const needed = play({ seconds: 300, dynamic: () => false, work: (s, trims) => ({ cpu: 5, gpu: trims.length ? 15 : 18 }) });
  assert.deepEqual(needed.governor.trims, ['effects']);
  assert.ok(needed.log.length <= 9, JSON.stringify(needed.log));
});

test('after a pause a phone at 30 tries 60 again, at most every five minutes', () => {
  const dyn = createDynamicResolution(), governor = createGovernor({ dyn });
  governor.begin({ auto: true, lowEnd: true, mayHalve: true, fps: 60 });
  let now = 0;
  const slow = seconds => { for (const end = now + seconds * 1000; now < end;) { now += 50; if (governor.frame(50, 5, now)) dyn.update(50, now); } };
  slow(40);
  assert.equal(governor.target, 30);
  governor.resume(now);
  assert.equal(governor.target, 30, 'too soon');
  governor.resume(now + 301000);
  assert.equal(governor.target, 60);
});

test('one frame of the governor costs next to nothing', () => {
  const dyn = createDynamicResolution(), governor = createGovernor({ dyn });
  governor.begin({ auto: true, lowEnd: false, mayHalve: false, fps: 60 });
  const start = performance.now();
  for (let i = 0; i < 20000; i++) governor.frame(16.7, 6, i * 16.7);
  assert.ok((performance.now() - start) / 20000 < 0.1);
});
