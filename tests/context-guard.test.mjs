import test from 'node:test';
import assert from 'node:assert/strict';
import { createContextGuard, lossMeansTooHeavy, afterCrash } from '../js/context-guard.js';

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const canvas = new EventTarget(), win = new EventTarget(), doc = Object.assign(new EventTarget(), { hidden: false });
  const log = [], open = [];
  let now = 0;
  const guard = createContextGuard({
    canvas, win, doc, now: () => now, remember: value => open.push(value),
    onLost: ({ heavy }) => log.push(['lost', heavy]), onRestored: ({ heavy }) => log.push(['back', heavy]), onGiveUp: () => log.push(['gave up']),
  });
  const fire = (target, type) => target.dispatchEvent(new Event(type));
  return { guard, log, open, canvas, win, fire, at(ms) { now = ms; }, show(on) { doc.hidden = !on; fire(doc, 'visibilitychange'); }, tick: ms => t.mock.timers.tick(ms) };
}

test('a loss is about the load only after some time in view', t => {
  assert.equal(lossMeansTooHeavy({ shownAt: 0, lostAt: 9000, visible: true }), true);
  assert.equal(lossMeansTooHeavy({ shownAt: 0, lostAt: 9000, visible: false }), false);
  const g = setup(t);
  g.at(10000); g.fire(g.canvas, 'webglcontextlost'); g.fire(g.canvas, 'webglcontextrestored');
  g.show(false); g.at(90000); g.show(true);
  g.at(90100); g.fire(g.canvas, 'webglcontextlost'); g.fire(g.canvas, 'webglcontextrestored');
  assert.deepEqual(g.log, [['lost', true], ['back', true], ['lost', false], ['back', false]]);
});

test('it gives up after six seconds in view, not in the background', t => {
  const g = setup(t);
  g.fire(g.canvas, 'webglcontextlost');
  g.show(false); g.tick(60000);
  assert.deepEqual(g.log, [['lost', false]]);
  g.show(true); g.tick(5900);
  assert.equal(g.log.length, 1);
  g.tick(200);
  assert.deepEqual(g.log.at(-1), ['gave up']);
  g.fire(g.canvas, 'webglcontextrestored');
  assert.deepEqual(g.log.at(-1), ['back', false], 'late is still welcome');
});

test('play is marked open, and closed on every ordinary way out', t => {
  const g = setup(t);
  g.show(false); g.show(true);
  assert.deepEqual(g.open, [], 'the menu marks nothing');
  g.guard.markPlaying(true); g.guard.markPlaying(true);
  g.show(false); g.show(true);
  g.fire(g.win, 'pagehide');
  g.guard.markPlaying(false);
  assert.deepEqual(g.open, [true, false, true, false, false]);
  g.guard.dispose();
  g.fire(g.canvas, 'webglcontextlost');
  assert.deepEqual(g.log, []);
});

test('a crash costs one preset, twice at most', () => {
  const first = afterCrash({ preset: null, drops: 0, open: true }, 'medium');
  assert.deepEqual([first.preset, first.drops], ['low', 1]);
  const second = afterCrash(first, 'low');
  assert.deepEqual([second.preset, second.drops], ['very-low', 2]);
  assert.equal(afterCrash({ preset: 'medium', drops: 2 }, 'medium'), null);
  assert.equal(afterCrash({ preset: 'very-low', drops: 0 }, 'very-low'), null);
});
