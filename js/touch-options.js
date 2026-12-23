// The Touch controls box. A device setting: it is not part of any save slot.
export const TOUCH_KEY = 'neon-city-touch-v1';
export const DEFAULTS = Object.freeze({
  hand: 'right',        // 'right' | 'left'
  walk: 'two',          // 'two' | 'one'
  drive: 'sticks',      // 'sticks' | 'pedals'
  steerHelp: true, aimHelp: true, buzz: true, large: false,
  look: 1,              // 0.5 .. 2
  steerTold: false,     // the steering help line was shown once
  slideTold: false,     // so was the line about sliding (every device)
});
const CHOICES = { hand: ['right', 'left'], walk: ['two', 'one'], drive: ['sticks', 'pedals'] };

// A clean copy; each bad value falls back on its own.
function clean(raw) {
  const out = { ...DEFAULTS };
  for (const [key, standard] of Object.entries(DEFAULTS)) {
    const value = raw?.[key];
    if (CHOICES[key]) { if (CHOICES[key].includes(value)) out[key] = value; }
    else if (typeof standard === 'boolean') { if (typeof value === 'boolean') out[key] = value; }
    else if (Number.isFinite(value)) out[key] = Math.max(0.5, Math.min(2, value));
  }
  return out;
}

export function readTouchOptions(storage) {
  try { return clean(JSON.parse(storage?.getItem(TOUCH_KEY) || 'null')); } catch { return clean(null); }
}

export function writeTouchOptions(storage, options) {
  if (!storage) return false;
  try { storage.setItem(TOUCH_KEY, JSON.stringify(clean(options))); return true; } catch { return false; }
}

export function bodyClasses(options, touch) {
  return {
    'hand-left': touch && options.hand === 'left',
    'one-thumb': touch && options.walk === 'one',
    pedals: touch && options.drive === 'pedals',
    'text-large': touch && options.large,
  };
}

// Where the move stick goes. One thumb walks and turns; with pedals the stick only steers, so
// it never owns the W or S that the thumb on Gas or Brake is holding.
export function stickRoute(vector, options, driving) {
  const { x = 0, y = 0 } = vector;
  if (driving) return { move: { x, y: options.drive === 'pedals' ? 0 : y }, look: null };
  if (options.walk === 'one') return { move: { x: 0, y }, look: { x } };
  return { move: { x, y }, look: null };
}

// Lines are written for two sticks, right-handed; this says them for the controls in use.
export function touchWords(text, options) {
  if (!text) return text;
  let out = text;
  if (options.drive === 'pedals') {
    out = out.replace(/left stick drives · right stick steers/i, 'The stick steers · Gas drives').replaceAll('tap Jump / Brake', 'hold Brake')
      .replaceAll('Tap Jump / Brake', 'Hold Brake').replaceAll('Jump / Brake', 'Brake');
  }
  if (options.walk === 'one') {
    out = out.replace(/left stick moves/i, 'The stick walks and turns').replace(/right stick looks/i, 'drag the view to look').replace('the right stick', 'the stick');
  }
  if (options.hand === 'left') {
    out = out.replace(/\b(left|right)( stick)/gi, (all, side, rest) => ({ left: 'right', Left: 'Right', right: 'left', Right: 'Left' })[side] + rest);
  }
  return out;
}

// Gas and Brake are ordinary held-key buttons; touch.css shows them with body.pedals.driving.
export function mountPedals(buttons, doc = document) {
  for (const [id, key, label] of [['pedal-gas', 'KeyW', 'Gas'], ['pedal-brake', 'KeyS', 'Brake']]) {
    const button = Object.assign(doc.createElement('button'), { type: 'button', id, className: 'pedal', textContent: label });
    button.dataset.walk = key;
    buttons?.appendChild(button);
  }
}

const NOTES = {
  walk: { one: 'One stick walks and turns. Drag the view to look around.', two: 'One stick walks, the other looks.' },
  drive: { pedals: 'The stick steers. Gas and Brake are on the other side.', sticks: 'The stick drives and steers.' },
  steerHelp: { true: 'Follows the gold route when you let go of the wheel.', false: 'The wheel is all yours.' },
  aimHelp: { true: 'Pulls shots to anyone fighting you and away from bystanders.', false: 'Shots go exactly where you point.' },
  buzz: { true: 'The phone shakes a little when you shoot, crash or get paid.', false: 'No vibration.' },
  hand: { left: 'Buttons on the left, walking stick on the right.', right: 'Buttons on the right, walking stick on the left.' },
};
const SELECTS = { 'touch-hand': 'hand', 'touch-walk': 'walk', 'touch-drive': 'drive' };
const CHECKS = { 'touch-steer': 'steerHelp', 'touch-aim': 'aimHelp', 'touch-buzz': 'buzz', 'touch-large': 'large' };

export function createTouchOptions({ root, storage, body, touch, onChange = () => {} }) {
  const options = readTouchOptions(storage);
  const save = () => writeTouchOptions(storage, options);
  const apply = () => {
    for (const [name, on] of Object.entries(bodyClasses(options, touch))) body.classList.toggle(name, on);
  };
  const set = (key, value) => {
    options[key] = value;
    save();
    apply();
    const note = root?.querySelector('#touch-note');
    if (note && NOTES[key]) note.textContent = NOTES[key][value];
    onChange(key);
  };
  const bind = (id, key, property, event, read = v => v) => {
    const input = root?.querySelector('#' + id);
    if (!input) return;
    input[property] = options[key];
    input.addEventListener(event, () => set(key, read(input[property])));
  };
  for (const [id, key] of Object.entries(SELECTS)) bind(id, key, 'value', 'change');
  for (const [id, key] of Object.entries(CHECKS)) bind(id, key, 'checked', 'change');
  bind('touch-look', 'look', 'value', 'input', Number);
  apply();
  return { get value() { return options; }, set };
}
