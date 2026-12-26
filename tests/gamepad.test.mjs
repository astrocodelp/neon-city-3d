import test from 'node:test';
import assert from 'node:assert/strict';
import { PAD_DEADZONE, radial, readPad, createGamepad, adjustControl, activate } from '../js/gamepad.js';
import { objectivePrompt, stageToast, interruptedText } from '../js/heist-prompts.js';
import { hintFor } from '../js/onboarding.js';
import { guidance } from '../js/heist-route.js';

const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
function padState({ down = [], move = [0, 0], look = [0, 0] } = {}) {
  return { index: 0, connected: true, mapping: 'standard', axes: [...move, ...look],
    buttons: NAMES.map(name => ({ pressed: down.includes(name), value: down.includes(name) ? 1 : 0 })) };
}

function setup() {
  let state = padState(), where = { mode: 'play' }, device = null;
  const calls = [], held = new Set(), axes = { move: { x: 0, y: 0 }, look: { x: 0, y: 0 } };
  const actions = new Proxy({}, { get: (_, name) => (...args) => { calls.push(args.length ? `${name}:${args.join(',')}` : name); return false; } });
  const pad = createGamepad({ getPads: () => [state], held, axes, context: () => where, actions, onActive: on => { device = on; } });
  return {
    pad, held, axes, calls,
    set: (next) => { state = padState(next); },
    at: next => { where = next; },
    step: (dt = 0.016) => pad.update(dt),
    device: () => device,
    take() { return calls.splice(0).filter(call => call !== 'walk'); },
  };
}

test('the dead zone is radial and rescaled', () => {
  assert.deepEqual(radial(0.12, 0.12, PAD_DEADZONE), { x: 0, y: 0 });
  assert.ok(radial(0.2, 0, PAD_DEADZONE).x < 0.05, 'no jump at the edge');
  assert.equal(radial(1, 0, PAD_DEADZONE).x, 1);
  const corner = radial(1, 1, PAD_DEADZONE);
  assert.ok(Math.hypot(corner.x, corner.y) <= 1.0001);
  assert.ok(readPad(padState({ down: ['rt'] })).down.has('rt'));
});

test('a pad does nothing until it is used', () => {
  const t = setup();
  t.axes.move.x = 0.5; // a touch stick
  t.set({ move: [0.1, 0] });
  t.step();
  assert.equal(t.pad.active, false);
  assert.equal(t.axes.move.x, 0.5);
  assert.deepEqual(t.take(), []);
});

test('on foot the sticks and buttons drive the same actions as touch', () => {
  const t = setup();
  t.set({ move: [0, -1], look: [1, 0], down: ['rb'] });
  t.step();
  assert.equal(t.device(), true);
  assert.equal(t.axes.move.y, -1);
  assert.equal(t.axes.look.x, 1);
  assert.ok(t.held.has('ShiftLeft'));
  for (const [button, call] of [['a', 'interact'], ['b', 'back'], ['x', 'reload'], ['y', 'equip'], ['rt', 'fire'], ['lb', 'jump'],
    ['start', 'pause'], ['view', 'phone'], ['r3', 'photo'], ['up', 'heists']]) {
    t.set({}); t.step(); t.take();
    t.set({ down: [button] }); t.step(); t.step();
    assert.deepEqual(t.take(), button === 'rt' ? ['fire', 'firing'] : [call], `${button} is edge triggered`); // held, an automatic gun goes on
  }
  assert.ok(!t.held.has('ShiftLeft'));
});

test('driving uses the triggers as pedals and the left stick to steer', () => {
  const t = setup();
  t.at({ mode: 'play', driving: true });
  t.set({ move: [-1, -1], look: [1, 0], down: ['rt', 'lb'] });
  t.step();
  assert.deepEqual([...t.held].sort(), ['KeyW', 'Space']);
  assert.ok(t.axes.move.x < -0.6, "steers left");
  assert.equal(t.axes.move.y, 0);
  assert.equal(t.axes.look.x, 0);
  assert.deepEqual(t.take(), [], 'the handbrake does not jump and the trigger does not fire');
  t.set({ down: ['lt'] }); t.step();
  assert.deepEqual([...t.held], ['KeyS']);
});

test('opening a panel releases everything and ignores buttons still held', () => {
  const t = setup();
  t.set({ move: [1, 0], down: ['rb', 'a'] });
  t.step();
  t.take();
  t.at({ mode: 'ui', id: 'phone' });
  t.step();
  assert.equal(t.held.size, 0);
  assert.equal(t.axes.move.x, 0);
  assert.deepEqual(t.take(), [], 'the A that opened it does not also confirm');
  t.set({}); t.step();
  t.set({ down: ['a'] }); t.step();
  assert.deepEqual(t.take(), ['confirm']);
});

test('release, disconnect and another device all let go', () => {
  const t = setup();
  t.set({ move: [1, 0], down: ['rb'] });
  t.step();
  t.pad.release();
  assert.equal(t.held.size, 0);
  assert.equal(t.axes.move.x, 0);
  t.step();
  t.pad.otherInput();
  assert.equal(t.device(), false);
});

test('menu movement repeats while the D-pad is held', () => {
  const t = setup();
  t.at({ mode: 'ui', id: 'start' });
  t.set({ down: ['down'] });
  t.step();
  assert.deepEqual(t.take(), ['navigate:down']);
  t.step(0.2);
  assert.deepEqual(t.take(), []);
  t.step(0.3); t.step(0.2);
  assert.deepEqual(t.take(), ['navigate:down', 'navigate:down']);
});

test('photo mode and the arcade get their own keys, released on the way out', () => {
  const t = setup();
  t.at({ mode: 'photo' });
  t.set({ move: [0, -1], down: ['rb'] });
  t.step();
  assert.deepEqual(t.take(), ['photoKey:KeyW,true', 'photoKey:KeyE,true']);
  t.set({}); t.step();
  assert.deepEqual(t.take(), ['photoKey:KeyW,false', 'photoKey:KeyE,false']);
  t.at({ mode: 'arcade' });
  t.step();
  t.set({ down: ['a', 'left'] }); t.step();
  assert.deepEqual(t.take().sort(), ['arcadeKey:KeyA,true', 'arcadeKey:Space,true']);
  t.set({ down: ['b'] }); t.step();
  assert.ok(t.take().includes('arcadeStop'));
});

test('D-pad changes sliders and lists; A cycles a list', () => {
  const events = [];
  const select = { tagName: 'SELECT', selectedIndex: 0, options: [1, 2, 3], dispatchEvent: e => events.push(e.type) };
  assert.equal(adjustControl(select, 'right'), true);
  assert.equal(select.selectedIndex, 1);
  assert.equal(adjustControl(select, 'up'), false);
  activate(select); activate(select);
  assert.equal(select.selectedIndex, 0);
  assert.deepEqual(events.slice(0, 2), ['input', 'change']);
  assert.equal(adjustControl({ tagName: 'BUTTON' }, 'left'), false);
});

test('prompts name the controller buttons in pad mode', () => {
  assert.equal(objectivePrompt({ stage: { prompt: 'hack' }, touch: 'pad' }), 'Press A to hack');
  assert.equal(stageToast({ stage: { done: 'Done.' }, next: { title: 'Vault', room: 'x' } }, 'pad'), 'Done. Next: Vault. Go inside and press A at the task.');
  assert.match(interruptedText('pad'), /press A to start/);
  const hint = hintFor({ started: true, driving: true, pad: true, touch: true });
  assert.match(hint, /\[RT\] accelerate/);
  assert.doesNotMatch(hintFor({ started: true, moved: true, pad: true }), /\[H\]|\[F1\]/);
  const heists = { stage: () => ({ action: 'Meet', x: 0, z: 0, kind: 'talk' }) };
  assert.equal(guidance(heists, { x: 0, z: 0 }, false, [], null, [], 'pad').key, 'A');
});

test('another device taking over lets go of everything the pad held', () => {
  const t = setup();
  t.set({ move: [0, -1], look: [1, 0], down: ['rb'] });
  t.step();
  t.pad.otherInput();
  t.step();
  assert.ok(t.held.has('ShiftLeft'), 'a pad that is still pushed takes straight back over');
  assert.equal(t.axes.move.y, -1);
  t.pad.otherInput();
  t.set({}); // let go in the same frame as the mouse moved
  t.step(); t.step();
  assert.equal(t.held.size, 0);
  assert.deepEqual(t.axes, { move: { x: 0, y: 0 }, look: { x: 0, y: 0 } });

  t.at({ mode: 'play', driving: true });
  t.set({ down: ['rt'] });
  t.step(); t.step();
  t.set({}); t.step(); t.set({ down: ['rt'] }); t.step();
  assert.ok(t.held.has('KeyW'));
  t.pad.otherInput();
  t.set({});
  t.step();
  assert.equal(t.held.size, 0);

  for (const [mode, call] of [['photo', 'photoKey'], ['arcade', 'arcadeKey']]) {
    t.at({ mode });
    t.set({}); t.step(); t.take();
    t.set({ move: [-1, 0] }); t.step();
    assert.ok(t.take().includes(`${call}:KeyA,true`), mode);
    t.pad.otherInput();
    t.set({});
    t.step();
    assert.ok(t.take().includes(`${call}:KeyA,false`), mode);
  }
});
