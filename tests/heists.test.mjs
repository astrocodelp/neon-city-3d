import test from 'node:test';
import assert from 'node:assert/strict';
import { HEISTS, createHeistSystem, heistById } from '../js/heists.js';

test('five heists with four reachable objectives and real rewards', () => {
  assert.equal(HEISTS.length, 5);
  for (const h of HEISTS) {
    assert.ok(h.title && h.brief.length > 40, h.id + ' needs a briefing');
    assert.equal(h.stages.length, 4);
    assert.ok(h.reward > 0);
    assert.ok(h.stages.every(s => Number.isFinite(s.x) && Number.isFinite(s.z) && s.duration > 0));
    assert.ok(h.stages.every(s => s.chance > 0 && s.chance <= 1));
    assert.ok(h.stages.every(s => Math.abs(s.x) <= 90 && Math.abs(s.z) <= 90), h.id + ' objective outside playable city');
  }
});

test('only one contract can be active; abandoning resets its stage', () => {
  const h = createHeistSystem({ rng: () => 0 });
  assert.equal(h.accept('after-hours-ledger'), true);
  assert.equal(h.accept('harbor-ghost'), false);
  assert.equal(h.activeId, 'after-hours-ledger');
  h.abandon();
  assert.equal(h.activeId, null);
  assert.deepEqual(h.get('after-hours-ledger'), { status: 'available', stage: 0 });
  assert.equal(h.accept('harbor-ghost'), true);
});

test('staged heist interaction completes and pays exactly once', () => {
  const h = createHeistSystem({ rng: () => 0 });
  h.accept('eastside-dawn');
  let completions = 0;
  for (let i = 0; i < 4; i++) {
    const s = h.stage();
    assert.equal(h.canInteract(s.x, s.z), true);
    assert.equal(h.begin(s.x, s.z).stage, s);
    assert.equal(h.isBusy(), true);
    for (let t = 0; t < 200 && h.isBusy(); t++) {
      const result = h.tick(0.1);
      if (result && result.type === 'heist-complete') {
        completions++;
        assert.equal(result.reward, 1600);
        assert.equal(h.get('eastside-dawn').status, 'complete');
      }
    }
  }
  assert.equal(completions, 1);
  assert.equal(h.accept('eastside-dawn'), false);
  assert.equal(h.tick(1), null);
});

test('failure raises heat and does not advance', () => {
  const h = createHeistSystem({ rng: () => 1 });
  h.accept('void-frequency');
  const s = h.stage();
  h.begin(s.x, s.z);
  let failed = null;
  for (let i = 0; i < 100 && !failed; i++) failed = h.tick(0.1);
  assert.equal(failed.type, 'failed');
  assert.equal(h.get('void-frequency').stage, 0);
  assert.ok(h.heat > 0);
  assert.ok(failed.damage > 0);
});

test('save round-trip restores active stage and heat, ignores tampering', () => {
  const a = createHeistSystem({ rng: () => 0 });
  a.accept('harbor-ghost');
  const s = a.stage();
  a.begin(s.x, s.z);
  for (let i = 0; i < 100 && a.isBusy(); i++) a.tick(0.1);
  a.tick(10);
  const saved = a.serialize();
  assert.equal(saved.activeId, 'harbor-ghost');
  assert.equal(saved.progress['harbor-ghost'].stage, 1);
  const b = createHeistSystem();
  b.restore(saved);
  assert.equal(b.activeId, 'harbor-ghost');
  assert.equal(b.get('harbor-ghost').stage, 1);
  assert.equal(b.get('harbor-ghost').status, 'active');
  const bad = JSON.parse(JSON.stringify(saved));
  bad.progress['harbor-ghost'].stage = 999;
  bad.activeId = 'not-a-heist';
  const c = createHeistSystem();
  c.restore(bad);
  assert.equal(c.get('harbor-ghost').stage, 4);
  assert.equal(c.activeId, 'harbor-ghost');
  assert.equal(heistById('missing'), null);
});
