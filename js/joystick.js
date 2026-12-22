// Analog touch thumbsticks: left moves/drives, right looks/steers.
// Pure vector/key helpers are exported for tests; attachJoystick wires pointer events to session.held.
export const JOYSTICK_DEADZONE = 0.22;
// Full push runs. The lower release point stops a thumb resting at the rim from flickering.
export const SPRINT_ON = 0.85, SPRINT_OFF = 0.78;
const SNAP = 0.383; // sin 22.5 deg: a few pixels of wobble must not become a second direction

export function joystickVector(dx, dy, radius, deadzone = JOYSTICK_DEADZONE) {
  if (!(radius > 0)) return { x: 0, y: 0, magnitude: 0 };
  const rawLength = Math.hypot(dx, dy);
  if (!rawLength) return { x: 0, y: 0, magnitude: 0 };
  const clamped = Math.min(rawLength, radius) / radius;
  if (clamped < deadzone) return { x: 0, y: 0, magnitude: 0 };
  const magnitude = (clamped - deadzone) / (1 - deadzone);
  return {
    x: (dx / rawLength) * magnitude,
    y: (dy / rawLength) * magnitude,
    magnitude,
  };
}

export function snapVector({ x = 0, y = 0 } = {}) {
  const size = Math.hypot(x, y);
  return { x: Math.abs(x) < size * SNAP ? 0 : x, y: Math.abs(y) < size * SNAP ? 0 : y };
}

export function stickKeys(kind, vector = {}, sprinting = false) {
  const { x, y } = snapVector(vector);
  const keys = [];
  if (kind === 'move') {
    if (y < 0) keys.push('KeyW');
    if (y > 0) keys.push('KeyS');
    if (x < 0) keys.push('KeyA');
    if (x > 0) keys.push('KeyD');
    if (keys.length && Math.hypot(vector.x || 0, vector.y || 0) >= (sprinting ? SPRINT_OFF : SPRINT_ON)) keys.push('ShiftLeft');
  } else if (kind === 'look') {
    if (x < 0) keys.push('ArrowLeft');
    if (x > 0) keys.push('ArrowRight');
    if (y < 0) keys.push('ArrowUp');
    if (y > 0) keys.push('ArrowDown');
  }
  return keys;
}

// `axis` is the live {x,y} of this stick (session.axes.move / .look). `route` may send parts of
// the snapped vector elsewhere (js/touch-options.js stickRoute): { move, look }, look going to
// `lookAxis`. Returns release(), with .begin(event, at) for a floating stick and .refresh().
export function attachJoystick(element, kind, held, axis = null, { route = null, lookAxis = null } = {}) {
  if (!element || !held) return Object.assign(() => {}, { begin() {}, refresh() {} });
  const base = element.querySelector('.joystick-base') || element;
  const knob = element.querySelector('.joystick-knob');
  let pointerId = null;
  let owned = new Set();
  let last = null, turning = false; // the last vector, and whether lookAxis holds our value

  const setKeys = keys => {
    const next = new Set(keys);
    for (const key of owned) if (!next.has(key)) held.delete(key);
    for (const key of next) held.add(key);
    owned = next;
  };
  const setAxis = ({ x = 0, y = 0 }) => { if (axis) { axis.x = x; axis.y = y; } };
  const setTurn = look => {
    if (!lookAxis || (!look && !turning)) return;
    lookAxis.x = look?.x || 0;
    lookAxis.y = 0;
    turning = !!look;
  };
  const apply = vector => {
    last = vector;
    const out = route ? route(snapVector(vector)) : null;
    setAxis(out ? out.move : snapVector(vector));
    setTurn(out?.look);
    setKeys(stickKeys(kind, out ? out.move : vector, owned.has('ShiftLeft')));
  };

  const update = (clientX, clientY) => {
    const rect = base.getBoundingClientRect();
    if (!rect.width) return;
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const radius = Math.max(24, rect.width / 2 - 14);
    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const length = Math.hypot(dx, dy);
    const clamped = length > radius ? radius / length : 1;
    const px = dx * clamped;
    const py = dy * clamped;
    if (knob) knob.style.transform = `translate(${px}px, ${py}px)`;
    apply(joystickVector(px, py, radius));
  };

  const release = event => {
    if (pointerId === null) return;
    if (event && event.pointerId !== undefined && event.pointerId !== pointerId) return;
    pointerId = null;
    last = null;
    element.classList.remove('active');
    if (knob) knob.style.transform = '';
    if (element.style) element.style.translate = '';
    setKeys([]);
    setAxis({});
    setTurn(null);
  };

  const onDown = event => {
    if (pointerId !== null) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    pointerId = event.pointerId;
    element.classList.add('active');
    try { element.setPointerCapture?.(pointerId); } catch { /* optional */ }
    update(event.clientX, event.clientY);
  };
  const onMove = event => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    event.preventDefault();
    update(event.clientX, event.clientY);
  };

  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', release);
  element.addEventListener('pointercancel', release);
  element.addEventListener('lostpointercapture', release);
  element.addEventListener('contextmenu', event => event.preventDefault());

  const stick = () => release();
  // The stick comes to the thumb: its centre moves under `event`, kept whole on screen.
  stick.begin = (event, at = event) => {
    if (pointerId !== null) return;
    element.style.translate = '';
    const home = element.getBoundingClientRect();
    if (!home.width) return;
    const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
    // The resting place already clears the safe areas, so it bounds the move on those sides.
    const left = clamp(event.clientX - home.width / 2, Math.min(8, home.left), Math.max(innerWidth - 8, home.right) - home.width);
    const top = clamp(event.clientY - home.height / 2, 8, home.top + 6);
    element.style.translate = `${left - home.left}px ${top - home.top}px`;
    onDown(event);
    if (pointerId !== null) update(at.clientX, at.clientY);
  };
  stick.release = release;
  stick.refresh = () => { if (last) apply(last); };
  return stick;
}
