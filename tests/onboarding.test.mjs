import test from 'node:test';
import assert from 'node:assert/strict';
import { autoAcceptTarget, hintFor, hintParts, HINT_WINDOW_S } from '../js/onboarding.js';
import { HEISTS, createHeistSystem } from '../js/heists.js';

test('PLAY auto-accepts the first contract (Mara) only for a brand-new player', () => {
  const sys = createHeistSystem();
  const target = autoAcceptTarget({ get: sys.get, activeId: sys.activeId });
  assert.equal(target, HEISTS[0]);
  assert.equal(target.fixer, 'Mara Chen');
  assert.equal(sys.accept(target.id), true);
  assert.equal(sys.active()?.id, target.id, 'the contract is really active, so guidance and the route appear');
  assert.equal(sys.stage()?.title, 'Meet the fixer');
});

test('no auto-accept when a contract is active, started, failed, or paid', () => {
  const fresh = createHeistSystem();
  assert.equal(autoAcceptTarget({ get: fresh.get, activeId: 'x' }), null);
  const used = createHeistSystem(); used.accept(HEISTS[0].id);
  assert.equal(autoAcceptTarget({ get: used.get }), null, 'an attempted contract is not re-accepted');
  const saved = createHeistSystem();
  saved.restore({ activeId: null, progress: { [HEISTS[1].id]: { status: 'complete', stage: 5, attempt: 1, rewarded: 1200, failures: 0 } } });
  assert.equal(autoAcceptTarget({ get: saved.get }), null, 'a returning player keeps their progress');
  assert.equal(autoAcceptTarget({ heists: [], get: fresh.get }), null);
});

test('hints are contextual, quiet in panels and venues, and expire', () => {
  const base = { started: true, elapsed: 5, hasContract: true };
  assert.equal(hintFor({ ...base, started: false }), null);
  assert.equal(hintFor({ ...base, panelOpen: true }), null);
  assert.equal(hintFor({ ...base, indoor: true }), null);
  assert.match(hintFor({ ...base, moved: false }), /\[W\]\[A\]\[S\]\[D\]/);
  assert.match(hintFor({ ...base, moved: true }), /gold route/);
  assert.match(hintFor({ ...base, moved: true, nearObjective: true }), /Press \[E\]/);
  assert.match(hintFor({ ...base, driving: true, speed: 0 }), /accelerate/);
  assert.match(hintFor({ ...base, driving: true, speed: 15 }), /chevrons/);
  assert.match(hintFor({ ...base, elapsed: 90, moved: true }), /\[H\] Heists/);
  assert.equal(hintFor({ ...base, elapsed: HINT_WINDOW_S + 1, moved: true }), null);
});

test('touch hints use phone controls, not WASD or keyboard keys', () => {
  const base = { started: true, elapsed: 5, hasContract: true, touch: true };
  const hints = [
    hintFor({ ...base, moved: false }),
    hintFor({ ...base, moved: true }),
    hintFor({ ...base, moved: true, nearObjective: true }),
    hintFor({ ...base, driving: true, speed: 0 }),
    hintFor({ ...base, driving: true, speed: 15 }),
    hintFor({ ...base, elapsed: 90, moved: true }),
  ];
  for (const hint of hints) {
    assert.ok(hint, 'touch hint is shown');
    assert.doesNotMatch(hint, /WASD|\[W\]|\[A\]|\[S\]|\[D\]|\[E\]|\[H\]|\[F1\]|\[Space\]|mouse or arrow/i);
  }
  assert.match(hintFor({ ...base, moved: false }), /Left stick/i);
  assert.match(hintFor({ ...base, moved: false }), /push fully to run/);
  assert.match(hintFor({ ...base, nearObjective: true, moved: true }), /Tap Use/);
  assert.match(hintFor({ ...base, driving: true, speed: 15 }), /Jump \/ Brake/);
});

test('hint text splits into text and key-cap parts', () => {
  assert.deepEqual(hintParts('Press [E] now'), [{ text: 'Press ' }, { key: 'E' }, { text: ' now' }]);
  assert.deepEqual(hintParts(null), []);
});

test('task, door, block and getaway hints replace the wrong directions', () => {
  const base = { started: true, elapsed: 5, hasContract: true, moved: true };
  for (const touch of [false, true]) {
    const hint = extra => hintFor({ ...base, touch, ...extra });
    assert.equal(hint({ busy: true }), 'Stay in the ring until the bar fills');
    assert.match(hint({ atDoor: true }), /Task|\[R\]/);
    assert.match(hint({ stageKind: 'getaway', block: 'need-car' }), /car/);
    assert.match(hint({ block: 'wanted', wantedState: 'pursuit' }), /line of sight/);
    assert.match(hint({ block: 'wanted', wantedState: 'search' }), /hidden/);
    assert.match(hint({ block: 'moving', driving: true }), /gold ring/);
    assert.match(hint({ driving: true, speed: 0, nearObjective: true }), /at the marker/);
    assert.match(hint({ stageKind: 'getaway' }), /car for the getaway/);
    assert.match(hint({ stageKind: 'getaway', driving: true, wantedState: 'pursuit' }), /star/);
    if (touch) for (const extra of [{ atDoor: true }, { atDoor: true, driving: true }, { block: 'moving' }]) {
      assert.doesNotMatch(hint(extra), /\[|\bPress\b/);
    }
  }
});

test('the hint does not send a wanted player through a door that will refuse them', () => {
  const at = { started: true, atDoor: true, barred: true };
  for (const input of [{}, { touch: true }, { pad: true }]) {
    assert.equal(hintFor({ ...at, ...input }), 'Lose the police before going inside');
  }
});

test('the first contract keeps its hints past the window, without control lessons', () => {
  const late = { started: true, elapsed: HINT_WINDOW_S + 50, hasContract: true, moved: true, firstContract: true };
  assert.match(hintFor(late), /gold route/);
  assert.match(hintFor({ ...late, nearObjective: true }), /marker/);
  assert.equal(hintFor({ ...late, driving: true, speed: 0 }), null);
  assert.equal(hintFor({ ...late, hasContract: false }), null);
});

test('the long walking line stops once the player has gone a fair way', () => {
  const on = { started: true, moved: true, hasContract: true, elapsed: 20 };
  assert.match(hintFor(on), /parked car is faster/);
  assert.equal(hintFor({ ...on, walked: true }), null);
  assert.equal(hintFor({ ...on, walked: true, pad: true }), null);
  assert.match(hintFor({ ...on, walked: true, nearObjective: true }), /marker/);
});
