// Controller play (standard mapping). Pure rules, no DOM and no three.js: game.js says what the
// screen is showing and supplies the actions the touch buttons already call.
export const PAD_DEADZONE = 0.18;
const TRIGGER = 0.35;
const REPEAT_DELAY = 0.4, REPEAT_EVERY = 0.13; // a held D-pad walks a long menu
const BUTTONS = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
const DIRECTIONS = ['up', 'down', 'left', 'right'];

// Radial, so a diagonal is not cut off, and rescaled so movement starts at zero past the edge.
export function radial(x = 0, y = 0, deadzone = PAD_DEADZONE) {
  const length = Math.hypot(x, y);
  if (!(length > deadzone)) return { x: 0, y: 0 };
  const scale = (Math.min(1, length) - deadzone) / (1 - deadzone) / length;
  return { x: x * scale, y: y * scale };
}

export function readPad(pad) {
  const down = new Set();
  BUTTONS.forEach((name, i) => {
    const button = pad.buttons?.[i];
    if (!button) return;
    const trigger = name === 'lt' || name === 'rt';
    if (trigger ? (button.value ?? Number(button.pressed)) >= TRIGGER : button.pressed) down.add(name);
  });
  const axes = pad.axes || [];
  return { move: radial(axes[0], axes[1]), look: radial(axes[2], axes[3]), down };
}

const busy = state => state.down.size > 0 || state.move.x !== 0 || state.move.y !== 0 || state.look.x !== 0 || state.look.y !== 0;

export function createGamepad({ getPads, held, axes, context, actions, onActive = () => {} }) {
  let active = false;      // a pad was the last device used
  let previous = new Set(), stale = new Set();
  let screen = '';
  let index = null;
  const owned = new Set(); // keys this pad holds in session.held
  const virtual = new Map(); // keys it holds in photo mode and the arcade
  const stick = { move: false, look: false };
  const repeat = { name: null, wait: 0 };

  function setActive(value) {
    if (active === value) return;
    active = value;
    onActive(value);
  }

  function hold(keys) {
    for (const key of owned) if (!keys.has(key)) { held.delete(key); owned.delete(key); }
    for (const key of keys) { held.add(key); owned.add(key); }
  }

  function setAxis(name, value) {
    const on = value.x !== 0 || value.y !== 0;
    // A centred pad stick never overwrites the touch stick.
    if (!on && !stick[name]) return;
    axes[name].x = value.x;
    axes[name].y = value.y;
    stick[name] = on;
  }

  function press(send, codes) {
    for (const [code, release] of virtual) if (!codes.has(code)) { release(code, false); virtual.delete(code); }
    for (const code of codes) if (!virtual.has(code)) { send(code, true); virtual.set(code, send); }
  }

  function release() {
    hold(new Set());
    setAxis('move', { x: 0, y: 0 });
    setAxis('look', { x: 0, y: 0 });
    press(null, new Set());
    repeat.name = null;
  }

  function pick() {
    const pads = [...(getPads() || [])].filter(p => p && p.connected !== false && p.mapping === 'standard');
    const used = pads.find(p => p.index !== index && busy(readPad(p)));
    return used || pads.find(p => p.index === index) || pads[0] || null;
  }

  // Menu movement: once on the press, then repeating while held.
  function navigate(pressed, down, dt) {
    let name = DIRECTIONS.find(d => pressed.has(d));
    if (name) { repeat.name = name; repeat.wait = REPEAT_DELAY; }
    else if (repeat.name && down.has(repeat.name)) {
      repeat.wait -= dt;
      if (repeat.wait <= 0) { repeat.wait = REPEAT_EVERY; name = repeat.name; }
    } else repeat.name = null;
    if (name) actions.navigate(name);
  }

  function play(state, down, pressed, { driving, indoor }, dt) {
    const keys = new Set();
    if (driving) {
      if (down.has('rt')) keys.add('KeyW');
      if (down.has('lt')) keys.add('KeyS');
    } else if (down.has('rb') || down.has('l3')) keys.add('ShiftLeft');
    if (down.has('lb')) keys.add('Space');
    hold(keys);
    // Driving: the left stick steers and the triggers are the pedals.
    setAxis('move', driving ? { x: state.move.x, y: 0 } : state.move);
    setAxis('look', driving ? { x: 0, y: 0 } : state.look);
    if (!driving && (state.move.x || state.move.y)) actions.walk();
    if (pressed.has('lb') && !driving) actions.jump();
    if (pressed.has('rt') && !driving) actions.fire();
    else if (down.has('rt') && !driving) actions.firing?.();
    if (pressed.has('lt') && !driving && !indoor) actions.inject?.();
    if (pressed.has('x')) actions.reload();
    if (pressed.has('y')) actions.equip();
    if (pressed.has('a')) actions.interact();
    else if (pressed.has('b')) actions.back();
    else if (pressed.has('start')) actions.pause();
    else if (pressed.has('view')) actions.phone();
    else if (pressed.has('r3')) actions.photo();
    else if (pressed.has('up') && !indoor) actions.heists();
    else if (driving && (pressed.has('left') || pressed.has('right'))) actions.radio(pressed.has('right') ? 1 : 0); // right: next station, left: on or off
    else if (pressed.has('down') && actions.skip()) return;
    // D-pad right is the street action while there is one; otherwise it moves the focus as ever.
    else if (!driving && !indoor && pressed.has('right') && actions.street?.()) return;
    // With a weapon out D-pad left is the next one of those carried.
    else if (!driving && !indoor && pressed.has('left') && actions.nextWeapon?.()) return;
    // Outdoors a door panel can be open beside the player; indoors the venue panel is the menu.
    else if (!driving) navigate(pressed, down, dt);
  }

  function menu(state, down, pressed, dt) {
    if (pressed.has('a')) actions.confirm();
    else if (pressed.has('b')) actions.back();
    else if (pressed.has('start')) actions.start();
    else if (pressed.has('view')) actions.view();
    else navigate(pressed, down, dt);
    if (state.look.y) actions.scroll(state.look.y * dt);
  }

  function photo(state, down, pressed, dt) {
    const codes = new Set();
    if (state.move.y < -0.3) codes.add('KeyW');
    if (state.move.y > 0.3) codes.add('KeyS');
    if (state.move.x < -0.3) codes.add('KeyA');
    if (state.move.x > 0.3) codes.add('KeyD');
    if (state.look.y < -0.3) codes.add('ArrowUp');
    if (state.look.y > 0.3) codes.add('ArrowDown');
    if (state.look.x < -0.3) codes.add('ArrowLeft');
    if (state.look.x > 0.3) codes.add('ArrowRight');
    if (down.has('lb')) codes.add('KeyQ');
    if (down.has('rb')) codes.add('KeyE');
    press(actions.photoKey, codes);
    if (pressed.has('a')) actions.confirm();
    else if (pressed.has('b') || pressed.has('view') || pressed.has('r3') || pressed.has('start')) actions.back();
    else navigate(pressed, down, dt);
  }

  // The full-screen map: the left stick or D-pad moves the city under a cross, the triggers zoom.
  function map(state, down, pressed, dt) {
    const x = state.move.x * 400 * dt + (pressed.has('right') ? 40 : 0) - (pressed.has('left') ? 40 : 0);
    const y = state.move.y * 400 * dt + (pressed.has('down') ? 40 : 0) - (pressed.has('up') ? 40 : 0);
    if (x || y) actions.map.pan(-x, -y);
    const zoom = Number(down.has('rt')) - Number(down.has('lt'));
    if (zoom) actions.map.zoom(2.5 ** (zoom * dt));
    if (pressed.has('a')) actions.map.pick();
    else if (pressed.has('y')) actions.map.centre();
    else if (pressed.has('x')) actions.map.clear();
    else if (pressed.has('b') || pressed.has('view') || pressed.has('start')) actions.back();
  }

  function arcade(state, down, pressed, dt) {
    const codes = new Set();
    if (down.has('left') || state.move.x < -0.4) codes.add('KeyA');
    if (down.has('right') || state.move.x > 0.4) codes.add('KeyD');
    if (down.has('a') || down.has('rt')) codes.add('Space');
    press(actions.arcadeKey, codes);
    if (pressed.has('b')) actions.arcadeStop();
    else if (pressed.has('start')) actions.pause();
    else if (pressed.has('up') || pressed.has('down')) navigate(pressed, down, dt);
  }

  return {
    get active() { return active; },
    // Keyboard, mouse or touch was used.
    otherInput() { setActive(false); },
    release,
    update(dt = 1 / 60) {
      const pad = pick();
      if (!pad) { release(); previous = new Set(); stale = new Set(); index = null; return; }
      index = pad.index;
      const state = readPad(pad);
      if (busy(state)) setActive(true);
      const where = context();
      const key = where.mode + (where.id || '') + (where.driving ? ':car' : '') + (where.indoor ? ':room' : '');
      if (key !== screen) {
        // A panel opened or closed: let everything go, and ignore what is still held down.
        screen = key;
        release();
        // Buttons first pressed on this very frame still count.
        stale = new Set([...state.down].filter(name => previous.has(name)));
      }
      for (const name of stale) if (!state.down.has(name)) stale.delete(name);
      const down = new Set([...state.down].filter(name => !stale.has(name)));
      const pressed = new Set([...down].filter(name => !previous.has(name)));
      previous = state.down;
      // Another device took over and the pad is now at rest: drop what it was holding. Done here,
      // not in otherInput, so a jittery mouse does not stutter a stick that is still pushed.
      if (!active) { release(); return; }
      if (where.mode === 'play') play(state, down, pressed, where, dt);
      else if (where.mode === 'photo') photo(state, down, pressed, dt);
      else if (where.mode === 'map') map(state, down, pressed, dt);
      else if (where.mode === 'arcade') arcade(state, down, pressed, dt);
      else menu(state, down, pressed, dt);
    },
  };
}

// D-pad left and right change a slider or a list; returns false for anything else.
export function adjustControl(element, direction) {
  const step = direction === 'right' ? 1 : direction === 'left' ? -1 : 0;
  if (!step || !element) return false;
  if (element.tagName === 'SELECT') {
    element.selectedIndex = Math.max(0, Math.min(element.options.length - 1, element.selectedIndex + step));
  } else if (element.tagName === 'INPUT' && (element.type === 'range' || element.type === 'number')) {
    try { if (step > 0) element.stepUp(); else element.stepDown(); } catch { return false; }
  } else return false;
  for (const type of ['input', 'change']) element.dispatchEvent(new Event(type, { bubbles: true }));
  return true;
}

export function activate(element) {
  if (element.tagName === 'SELECT') {
    element.selectedIndex = (element.selectedIndex + 1) % element.options.length;
    for (const type of ['input', 'change']) element.dispatchEvent(new Event(type, { bubbles: true }));
  } else element.click();
}
