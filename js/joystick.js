// Analog touch thumbsticks: left moves/drives, right looks/steers.
// Pure vector/key helpers are exported for tests; attachJoystick wires pointer events to session.held.
export const JOYSTICK_DEADZONE = 0.22;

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

export function stickKeys(kind, vector = {}) {
  const { x = 0, y = 0 } = vector;
  const keys = [];
  if (kind === 'move') {
    if (y < 0) keys.push('KeyW');
    if (y > 0) keys.push('KeyS');
    if (x < 0) keys.push('KeyA');
    if (x > 0) keys.push('KeyD');
  } else if (kind === 'look') {
    if (x < 0) keys.push('ArrowLeft');
    if (x > 0) keys.push('ArrowRight');
    if (y < 0) keys.push('ArrowUp');
    if (y > 0) keys.push('ArrowDown');
  }
  return keys;
}

export function attachJoystick(element, kind, held) {
  if (!element || !held) return () => {};
  const base = element.querySelector('.joystick-base') || element;
  const knob = element.querySelector('.joystick-knob');
  let pointerId = null;
  let owned = new Set();

  const setKeys = keys => {
    const next = new Set(keys);
    for (const key of owned) if (!next.has(key)) held.delete(key);
    for (const key of next) held.add(key);
    owned = next;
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
    setKeys(stickKeys(kind, joystickVector(px, py, radius)));
  };

  const release = event => {
    if (pointerId === null) return;
    if (event && event.pointerId !== undefined && event.pointerId !== pointerId) return;
    pointerId = null;
    element.classList.remove('active');
    if (knob) knob.style.transform = '';
    setKeys([]);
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
  return () => release();
}
