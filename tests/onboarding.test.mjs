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
  assert.match(hintFor({ ...base, elapsed: 90, moved: true }), /\[H\] contracts/);
  assert.equal(hintFor({ ...base, elapsed: HINT_WINDOW_S + 1, moved: true }), null);
});

test('hint text splits into text and key-cap parts', () => {
  assert.deepEqual(hintParts('Press [E] now'), [{ text: 'Press ' }, { key: 'E' }, { text: ' now' }]);
  assert.deepEqual(hintParts(null), []);
});
