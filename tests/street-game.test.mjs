import test from 'node:test';
import assert from 'node:assert/strict';
import { createGamepad } from '../js/gamepad.js';
import { createStreetGame } from '../js/street/street-game.js';
import { createWanted } from '../js/wanted-system.js';

function setup() {
  const elements = new Map();
  const element = () => ({ hidden: true, textContent: '', value: 0, before() {} });
  const doc = {
    getElementById: id => elements.get(id) ?? elements.set(id, element()).get(id),
    createElement: element,
  };
  const listeners = new Map(), sent = [], said = [], toasts = [];
  const events = {
    on: (name, fn) => listeners.set(name, [...(listeners.get(name) ?? []), fn]),
    emit(name, detail) { sent.push([name, detail]); for (const fn of listeners.get(name) ?? []) fn(detail); },
  };
  const camera = { x: 2.5, z: -1.4 };
  const venues = { current: { door: { file: 'Daybreak_Market' }, worker: {} }, station: { id: 'shop' },
    service: {}, speak: {}, status: { textContent: '' } };
  const state = { money: 100, day: 3, rep: {} };
  let inside = true, playtime = 0, saves = 0;
  const wanted = createWanted();
  const game = createStreetGame({
    state, wanted, wantedGame: () => null, events, doc, words: keys => keys, say: text => said.push(text),
    toasts: { push: (kind, text) => toasts.push(text) }, venues: () => (inside ? venues : { current: null }),
    save: () => saves++,
    view: { pos: () => camera, peds: () => [], lineOfSight: () => true, onStreet: () => false, onFoot: () => true,
      armed: () => false, stageRoom: () => null, playtime: () => playtime, hidden: () => false, quiet: () => false },
  });
  return { game, venues, state, wanted, sent, said, toasts, doc, camera,
    leave() { inside = false; venues.current = null; }, enter() { inside = true; venues.current = { door: { file: 'Daybreak_Market' }, worker: {} }; },
    later(seconds) { playtime += seconds; }, saves: () => saves };
}

test('a clean hold-up: saved at the start, paid at the door, refused for the day', () => {
  const s = setup();
  assert.equal(s.game.action().id, 'holdup');
  assert.equal(s.game.act(), true);
  assert.equal(s.saves(), 1);
  assert.equal(s.game.action().id, 'push');
  assert.equal(s.venues.service.hidden, true);
  assert.equal(s.venues.current.worker.handsUp, true);
  for (let i = 0; i < 30; i++) s.game.tickIndoors(0.1);
  assert.match(s.game.useBlocked('Daybreak_Market'), /Rin/);
  s.leave();
  s.game.tick(0.1);
  assert.ok(s.state.money > 120);
  assert.match(s.toasts[0], /^Clean job\. \$\d+\. Nobody called it in\.$/);
  const end = s.sent.find(([name]) => name === 'holdup:end')[1];
  assert.equal(end.clean, true);
  assert.equal(end.shop, 'Daybreak Market');
  assert.ok(!s.sent.some(([name]) => name === 'crime'));
  s.enter();
  assert.equal(s.game.action(), null);
  assert.equal(s.game.useBlocked('Daybreak_Market'), 'Rin will not serve you today.');
  s.state.day++;
  assert.equal(s.game.action(), null, 'sleeping does not reopen it');
  assert.equal(s.game.useBlocked('Daybreak_Market'), null, 'but the shop serves again');
  s.later(720);
  assert.equal(s.game.action().id, 'holdup');
});

test('the alarm gives one star, waiting indoors two, and then they come in', () => {
  const s = setup();
  s.game.act();
  let storm = false, most = 0;
  for (let i = 0; i < 600 && !storm; i++) {
    const out = s.game.tickIndoors(0.1);
    storm = out.storm;
    most = Math.max(most, s.wanted.stars);
    assert.equal(out.hold, s.wanted.stars > 0);
  }
  assert.equal(most, 2);
  assert.equal(storm, true);
  assert.ok(s.sent.some(([name]) => name === 'holdup:alarm'));
  s.game.holdup.clear();
  assert.equal(s.game.holdup.state, 'idle');
});

test('with a star already on there is no hold-up', () => {
  const s = setup();
  s.wanted.addHeat(20);
  s.game.act();
  assert.deepEqual(s.said, ['Lose the police first.']);
  assert.equal(s.game.holdup.state, 'idle');
});

test('D-pad right moves the focus unless there is a street action', () => {
  for (const busy of [false, true]) {
    const calls = [];
    const down = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: false, value: 0, i })) };
    const actions = new Proxy({}, { get: (_, name) => () => { calls.push(name); return name === 'street' && busy; } });
    const pad = createGamepad({ getPads: () => [down], held: new Set(), axes: { move: {}, look: {} },
      context: () => ({ mode: 'play', driving: false, indoor: false }), actions, onActive() {} });
    pad.update(0.016);
    down.buttons[15] = { pressed: true, value: 1 };
    pad.update(0.016);
    assert.equal(calls.includes('street'), true);
    assert.equal(calls.includes('navigate'), !busy);
  }
});

test('the police wait at the robbed shop only, not at the door of any other room', () => {
  const s = setup();
  s.game.act();
  for (let i = 0; i < 300 && !s.wanted.stars; i++) s.game.tickIndoors(0.1);
  assert.equal(s.game.tickIndoors(0.1).hold, true);
  s.venues.current = { door: { file: 'Prism_Strand_Salon' }, worker: {} };
  assert.equal(s.game.tickIndoors(0.1).hold, false);
});
