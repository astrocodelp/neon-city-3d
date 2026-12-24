// The DOM side of street jobs, on a minimal document: the two-press abandon, retry and the HUD writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createJobsGame, fmt, money } from '../js/jobs-ui.js';
import { generateJob } from '../js/jobs.js';

function element(tag = 'div') {
  const listeners = {};
  let hidden = false;
  const node = {
    tag, children: [], dataset: {}, style: {}, className: '', textContent: '', hiddenWrites: 0, focused: 0,
    classList: { toggle() {} },
    get hidden() { return hidden; },
    set hidden(v) { hidden = v; node.hiddenWrites++; },
    append(...items) { node.children.push(...items); },
    after() {}, setAttribute() {}, replaceChildren() { node.children = []; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    click() { for (const fn of listeners.click || []) fn(); },
    focus() { node.focused++; },
  };
  return node;
}
const all = node => [node, ...(node.children || []).flatMap(all)];

function setup(options = {}) {
  const body = element('body');
  const doc = { body, head: element('head'), createElement: element, querySelector: () => null, addEventListener() {} };
  const player = { x: 0, z: 26 };
  const state = { money: 500 };
  const jobs = createJobsGame({ state, doc, getPlayer: () => player, getContext: () => ({ inVehicle: false, health: 100 }), ...options });
  let dialog;
  const helpers = {
    button(label, className, handler) { const b = element('button'); b.textContent = label; b.addEventListener('click', handler); return b; },
    hide() { jobs.panel.closed(); },
    rerender() { render(); },
  };
  function render() { dialog = element(); jobs.panel.top(dialog, helpers); jobs.panel.bottom(dialog, helpers); }
  const button = pattern => all(dialog).find(n => n.tag === 'button' && pattern.test(n.textContent));
  return { jobs, state, player, body, open() { jobs.panel.opened(); render(); }, close: () => helpers.hide(), button };
}

test('money keeps the en-US grouping', () => {
  assert.equal(fmt(25000.4), '25,000');
  assert.equal(money(1234567), '$1,234,567');
});

test('giving up the contract from the board takes two presses, and closing resets it', () => {
  let abandoned = 0;
  const ui = setup({ canStart: () => 'Finish the contract first.', hooks: { contractActive: () => true, abandonContract: () => abandoned++ } });
  ui.open();
  ui.button(/^Abandon contract to take street jobs$/).click();
  assert.equal(abandoned, 0);
  assert.equal(ui.button(/^Abandon\? Progress is lost$/).focused, 1);
  ui.close(); ui.open();
  ui.button(/^Abandon contract to take street jobs$/).click();
  ui.button(/^Abandon\?/).click();
  assert.equal(abandoned, 1);
});

test('retry at the drop-off pays nothing until a new target is reached', () => {
  const ui = setup();
  const job = generateJob(5, { template: 'courier', origin: ui.player });
  assert.equal(ui.jobs.start(job), true);
  Object.assign(ui.player, { x: job.stages[0].x, z: job.stages[0].z });
  ui.jobs.tick(0.1);
  const paid = ui.state.money;
  assert.ok(paid > 500);
  ui.open();
  assert.equal(ui.button(/^Retry this job$/), undefined);
  ui.button(/^Another job like this$/).click();
  assert.equal(ui.jobs.active, true);
  for (let i = 0; i < 20; i++) ui.jobs.tick(0.1);
  assert.equal(ui.jobs.active, true);
  assert.equal(ui.state.money, paid);
});

test('the job HUD is not rewritten while nothing changes', () => {
  const ui = setup();
  const hud = ui.body.children.find(n => n.id === 'job-hud');
  ui.jobs.updateHud();
  const writes = hud.hiddenWrites;
  ui.jobs.updateHud(); ui.jobs.updateHud();
  assert.equal(hud.hiddenWrites, writes);
});

test('a tail follows the nearest car, never a bus, a motorcycle or the police', () => {
  let cars = [{ x: 1, z: 26, model: 'CityBus' }, { x: 2, z: 26, model: 'Cop' }, { x: 3, z: 26, model: 'Bike' }];
  const { jobs } = setup({ getTraffic: () => cars });
  const tail = { ...generateJob(3, { template: 'tail' }) };
  assert.equal(jobs.start(tail), false, 'nothing here to follow');
  cars = [...cars, { x: 60, z: 26, model: 'Taxi' }, { x: 20, z: 26, model: 'Compact' }];
  assert.equal(jobs.start(tail), true);
  assert.deepEqual([jobs.markerTarget().x, jobs.markerTarget().z], [20, 26]);
});
