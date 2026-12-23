// The contract actions as rules: each can be won, missed, and gets easier; the contract survives a
// miss, a reload and a save made before actions existed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, CLOCK, EASY_AFTER, createAction, stepAction, goodInput, isEasy, watched, manifestCode, seedOf } from '../js/heist-actions.js';
import { HEISTS, createHeistSystem } from '../js/heists.js';
import { createWanted } from '../js/wanted-system.js';

const DT = 1 / 30;
const all = Object.entries(ACTIONS).flatMap(([id, steps]) => Object.entries(steps).map(([stage, play]) => ({ id, stage: +stage, play })));
const run = (a, input, seconds) => {
  const events = [];
  for (let t = 0; t < seconds && !a.done; t += DT) events.push(stepAction(a, DT, input(a)));
  return events;
};
// A person is slower than the bot: decides ten times a second and uses what it saw last.
const person = () => { let last = {}, t = 0; return a => { t += DT; if (t >= .2) { t = 0; last = goodInput(a); } else if (last.press !== undefined) last = { ...last, press: null }; return last; }; };

test('every contract has an action of its own and only middle tasks have one', () => {
  for (const h of HEISTS) assert.ok(h.id === 'heights-ransom' ? CLOCK.id === h.id : ACTIONS[h.id], h.id);
  for (const { stage } of all) assert.ok(stage >= 1 && stage <= 3);
});

test('a good player finishes each action in a few seconds, without a miss, on many seeds', () => {
  for (const { id, play } of all) for (let seed = 1; seed <= 40; seed++) {
    const a = createAction(play, { seed });
    let t = 0;
    while (!a.done && t < 30) { stepAction(a, DT, goodInput(a)); t += DT; }
    assert.ok(a.done, `${id} ${play.type} seed ${seed}`);
    assert.equal(a.misses, 0, `${id} ${play.type} seed ${seed}`);
    assert.ok(t >= 3 && t <= 20, `${id} ${play.type} takes ${t.toFixed(1)}s`);
  }
});

test('a slower hand still finishes, and after two misses it is easier', () => {
  for (const { id, play } of all) for (let seed = 1; seed <= 20; seed++) {
    const a = createAction(play, { seed, misses: EASY_AFTER });
    assert.ok(isEasy(a));
    const hand = person();
    run(a, hand, 40);
    assert.ok(a.done, `${id} ${play.type} seed ${seed}`);
  }
});

test('a miss is counted, costs time and never ends the action', () => {
  const photo = createAction({ type: 'photo' }, { seed: 3 });
  assert.equal(stepAction(photo, DT, { press: true }), 'miss');
  assert.equal(photo.done, false);
  const gap = createAction({ type: 'gap' }, { seed: 3 });
  assert.ok(watched(gap), 'the camera starts on you');
  assert.equal(stepAction(gap, DT, { press: true }), 'miss');
  run(gap, () => ({}), 1);
  assert.equal(gap.work, null);
  const pick = createAction({ type: 'pick' }, { seed: 3 });
  const wrong = pick.boxes.findIndex(b => b !== pick.code);
  assert.equal(stepAction(pick, DT, { press: wrong }), 'miss');
  assert.ok(pick.ruled[wrong]);
  assert.equal(stepAction(pick, DT, { press: pick.boxes.indexOf(pick.code) }), null, 'locked for a moment');
  assert.equal(pick.opening, null);
  const tune = createAction({ type: 'tune' }, { seed: 3 });
  run(tune, goodInput, 2);
  assert.ok(tune.hold > 1);
  const events = run(tune, () => ({ x: tune.value > .5 ? -1 : 1 }), 6);
  assert.ok(events.includes('miss'), 'losing the signal is the miss');
});

test('three different boxes, one of them on the manifest', () => {
  for (let seed = 1; seed < 300; seed++) {
    const a = createAction({ type: 'pick' }, { seed });
    assert.equal(new Set(a.boxes).size, 3, `${seed} ${a.boxes}`);
    assert.equal(a.boxes.filter(b => b === a.code).length, 1);
    assert.equal(a.code, manifestCode(seed));
    for (const box of a.boxes) assert.match(box, /^HG-\d{4}$/);
  }
});

test('the same seed plays the same', () => {
  for (const { play } of all) {
    const a = createAction(play, { seed: seedOf('x', 1) }), b = createAction(play, { seed: seedOf('x', 1) });
    for (let i = 0; i < 200; i++) { stepAction(a, DT, goodInput(a)); stepAction(b, DT, goodInput(b)); }
    assert.deepEqual(a, b);
  }
});

// ---- inside a contract ----
const make = () => { const wanted = createWanted(); return { wanted, h: createHeistSystem({ wanted }) }; };
const at = h => { const s = h.stage(); return { x: s.x, z: s.z, inVehicle: s.kind === 'getaway', playerHealth: 100 }; };
const finish = h => {
  const b = h.begin(h.stage().x, h.stage().z, at(h));
  assert.ok(b, 'can start');
  h.solve();
  let result = b.type ? b : null;
  for (let i = 0; i < 200 && h.isBusy(); i++) result = h.tick(.1, at(h));
  return result;
};
const toStage = (h, id, stage) => { if (h.activeId !== id) h.accept(id); while (h.get(id).stage < stage) finish(h); };

test('an action step does not finish by waiting, and its bar follows the action', () => {
  const { h } = make();
  toStage(h, 'after-hours-ledger', 1);
  h.begin(h.stage().x, h.stage().z, at(h));
  for (let i = 0; i < 300; i++) h.tick(.1, at(h));
  assert.ok(h.isBusy());
  assert.equal(h.get('after-hours-ledger').stage, 1);
  h.solve();
  assert.ok(h.busy.remaining < .001);
  assert.equal(h.tick(.1, at(h)).type, 'stage-complete');
});

test('walking away, stopping and being arrested all put the action down cleanly', () => {
  const { h } = make();
  toStage(h, 'dead-drop-frequency', 1);
  const s = h.stage(), start = () => h.begin(s.x, s.z, at(h));
  start();
  assert.equal(h.tick(.1, { x: s.x + 40, z: s.z }).type, 'interrupted');
  assert.equal(h.busy, null);
  assert.equal(h.input({ press: true }), false);
  start();
  assert.ok(h.cancel());
  assert.equal(h.busy, null);
  assert.equal(h.get('dead-drop-frequency').stage, 1);
  start();
  h.fail('Detained by police');
  assert.equal(h.busy, null);
  assert.equal(h.activeId, null);
});

test('misses are kept through a new try and a reload, cost heat, and are forgotten once done', () => {
  const { h, wanted } = make();
  toStage(h, 'harbor-ghost', 2);
  const s = h.stage(), begin = () => h.begin(s.x, s.z, at(h));
  begin();
  for (let i = 0; i < 2; i++) {
    const a = h.busy.action, before = wanted.heat;
    h.input({ press: a.boxes.findIndex((b, n) => b !== a.code && !a.ruled[n]) });
    h.tick(.1, at(h));
    assert.ok(wanted.heat > before, 'a wrong box raises the alarm sooner');
    for (let t = 0; t < 25; t++) h.tick(.1, at(h));
  }
  h.cancel();
  const again = createHeistSystem();
  again.restore(h.serialize());
  again.begin(s.x, s.z, at(again));
  assert.ok(isEasy(again.busy.action), 'reload keeps the help');
  again.solve();
  assert.equal(again.tick(.1, at(again)).type, 'stage-complete');
  assert.equal(again.get('harbor-ghost').misses, 0);
});

test('a reload in the middle of any action starts it again and finishes', () => {
  for (const { id, stage } of all) {
    const { h } = make();
    toStage(h, id, stage);
    h.begin(h.stage().x, h.stage().z, at(h));
    for (let i = 0; i < 10; i++) h.tick(.1, at(h));
    const again = createHeistSystem();
    again.restore(h.serialize());
    assert.equal(again.busy, null);
    assert.equal(again.get(id).stage, stage);
    assert.equal(finish(again).type, 'stage-complete', id);
  }
});

test('the manifest step tells the box number that the next step asks for', () => {
  const { h } = make();
  toStage(h, 'harbor-ghost', 1);
  const told = finish(h).stage.done.match(/HG-\d{4}/)?.[0];
  assert.ok(told);
  h.begin(h.stage().x, h.stage().z, at(h));
  assert.equal(h.busy.action.code, told);
});

// A save written by the build before actions: no misses, no clock.
const oldSave = (id, stage) => ({ activeId: id, heat: 0, progress: { [id]: { status: 'active', stage, attempt: 1, rewarded: 0, failures: 0, runFailures: 0, checkpoint: stage >= 4 ? 4 : 0, elapsed: 20, peakStars: 0 } } });

test('a save from before, in the middle of every step of every contract, loads and finishes', () => {
  for (const spec of HEISTS) for (let stage = 0; stage < spec.stages.length; stage++) {
    const { h, wanted } = make();
    assert.ok(h.restore(oldSave(spec.id, stage)));
    assert.equal(h.get(spec.id).stage, stage);
    let result;
    while (h.stage()) { wanted.reset(); result = finish(h); assert.ok(result, `${spec.id} from ${stage}`); }
    assert.equal(result.type, 'heist-complete');
    assert.equal(result.reward, spec.reward);
  }
});

test('the Heights: cutting the grid starts a clock; running out means cutting again, never failing', () => {
  const { h } = make();
  toStage(h, CLOCK.id, CLOCK.stage);
  assert.equal(h.get(CLOCK.id).clock, CLOCK.seconds);
  const far = { x: 0, z: 0, playerHealth: 100 };
  let result = null;
  for (let t = 0; t < CLOCK.seconds + 1 && !result; t += .1) result = h.tick(.1, far);
  assert.equal(result.type, 'power-back');
  assert.equal(h.activeId, CLOCK.id);
  assert.equal(h.get(CLOCK.id).stage, CLOCK.stage - 1);
  assert.equal(h.get(CLOCK.id).failures, 0);
  // Late again: from then on there is more time.
  finish(h);
  for (let t = 0; t < CLOCK.seconds + 1; t += .1) h.tick(.1, far);
  finish(h);
  assert.equal(h.get(CLOCK.id).clock, CLOCK.easy);
  // A reload keeps the seconds that were left.
  for (let i = 0; i < 100; i++) h.tick(.1, far);
  const again = createHeistSystem();
  again.restore(h.serialize());
  assert.ok(Math.abs(again.get(CLOCK.id).clock - (CLOCK.easy - 10)) < .2);
  assert.equal(finish(again).next.kind, 'getaway');
  assert.equal(again.get(CLOCK.id).clock, 0);
});

test('a task that began before the power came back is put down', () => {
  const { h } = make();
  toStage(h, CLOCK.id, CLOCK.stage);
  for (let t = 0; t < CLOCK.seconds - 1; t += .1) h.tick(.1, at(h));
  h.begin(h.stage().x, h.stage().z, at(h));
  let result = null;
  for (let t = 0; t < 2 && !result; t += .1) result = h.tick(.1, at(h));
  assert.equal(result.type, 'power-back');
  assert.equal(h.busy, null);
});
