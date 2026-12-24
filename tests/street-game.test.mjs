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
  let inside = true, playtime = 0, saves = 0, stages = [];
  const wanted = createWanted();
  const game = createStreetGame({
    state, wanted, wantedGame: () => null, events, doc, words: keys => keys, say: text => said.push(text),
    toasts: { push: (kind, text) => toasts.push(text) }, venues: () => (inside ? venues : { current: null }),
    save: () => saves++,
    view: { pos: () => camera, peds: () => [], lineOfSight: () => true, onStreet: () => false, onFoot: () => true,
      armed: () => false, stageRoom: () => null, contractRooms: () => stages, playtime: () => playtime, hidden: () => false, quiet: () => false },
  });
  return { game, venues, contract(rooms) { stages = rooms; },
    room(file, worker = {}, station = { id: 'shop' }) { inside = true; venues.current = { door: { file }, worker, model: { userData: {} } }; venues.station = station; }, state, wanted, sent, said, toasts, doc, camera,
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

test('every shop and both banks offer a hold-up at their counter, the gym and The Pit do not', () => {
  const s = setup();
  for (const file of ['Sunburst_Market', 'Prism_Strand_Salon', 'Ironcomb_Barber', 'Meridian_Motors', 'Ionworks_Armory']) {
    s.room(file);
    assert.equal(s.game.action().label[1], 'Hold up the till', file);
  }
  s.room('Meridian_Bank');
  assert.equal(s.game.action().label[1], 'Rob the bank');
  for (const file of ['Neon_Gym', 'Underground_Fight_Club', 'Neon_Casino']) { s.room(file); assert.equal(s.game.action(), null, file); }
  // Meridian Trust has no counter of its own: the place is where Jo stands.
  s.room('Neon_Bank', { x: 0, z: 0 }, undefined);
  Object.assign(s.camera, { x: 2.5, z: 0 });
  assert.equal(s.game.action(), null);
  s.camera.x = 2;
  assert.equal(s.game.act(), true);
  for (let i = 0; i < 10; i++) s.game.tickIndoors(0.1);
  assert.equal(s.game.holdup.packing, true);
  s.camera.x = 3;
  s.game.tickIndoors(0.1);
  assert.equal(s.game.holdup.packing, false, 'walked away from the teller');
});

test('no hold-up in any room of the running contract, in whatever step it is', () => {
  const s = setup();
  s.room('Neon_Bank', { x: 2.5, z: -1.4 }, undefined);
  assert.equal(s.game.action().id, 'holdup');
  s.contract([undefined, 'Neon_Bank']);
  assert.equal(s.game.action(), null);
  assert.equal(s.game.act(), false);
  assert.equal(s.game.useBlocked('Neon_Bank'), null);
});

test('after a hold-up the city is on guard: said once, and again when asked', () => {
  const s = setup();
  s.game.act();
  s.leave();
  s.game.tick(0.1);
  s.room('Ironcomb_Barber');
  for (let i = 0; i < 5; i++) s.game.tickIndoors(0.1);
  const line = 'The whole city is on guard. Try again later.';
  assert.deepEqual(s.said, [line]);
  assert.equal(s.game.action(), null);
  assert.equal(s.game.act(), true);
  assert.deepEqual(s.said, [line, line]);
  s.later(301);
  assert.equal(s.game.action().id, 'holdup');
});

test('the vault: the room is told where to go and what is done, and the bank menu waits', () => {
  const s = setup(), steps = [];
  s.room('Meridian_Bank', {}, { id: 'service' });
  s.venues.current.model.userData.step = view => steps.push(view);
  Object.assign(s.camera, { x: 3.1, z: 0.05 });
  assert.equal(s.game.robbing, false);
  s.game.act();
  assert.equal(s.game.robbing, true);
  const work = (x, z, seconds) => { Object.assign(s.camera, { x, z }); for (let t = 0; t < seconds; t += 0.05) { if (s.game.holdup.nerve < 45) s.game.act(); s.game.tickIndoors(0.05); } };
  s.game.tickIndoors(0.1);
  assert.deepEqual(steps.at(-1).spot, { x: -2.62, z: 0.33, hold: 4 });
  work(0, 2, 2.3);
  assert.equal(s.venues.status.textContent, 'Go to the accounts screen on the left.');
  work(-2.62, 0.33, 4.5);
  assert.equal(s.venues.status.textContent, 'Go to the vault door.');
  work(0, 0.12, 6.5);
  assert.equal(steps.at(-1).vault, 1);
  work(0.81, -2.79, 1);
  assert.ok(steps.at(-1).gold > 0 && steps.at(-1).cash === 0);
  assert.ok(s.game.holdup.bag > 0);
  s.leave();
  s.game.tick(0.1);
  assert.equal(s.game.robbing, false);
  assert.ok(s.state.money > 100);
});
