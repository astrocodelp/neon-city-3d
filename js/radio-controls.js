// Changing the station with the mouse wheel, and by swiping on the radio button on a phone.

const NOTCH = 60;   // pixels of scrolling for one station; a wheel's notch is about 100
const REST = 0.22;  // seconds between two stations, so a trackpad's long roll does not race through them
const SWIPE = 24;   // pixels a finger moves before it is a swipe and no longer a tap

/** (event, seconds) -> 1 next station (scrolled down), -1 the one before, 0 nothing yet. */
export function createWheelTuner() {
  let sum = 0, last = -Infinity, stepped = -Infinity;
  return ({ deltaY = 0, deltaMode = 0 }, now) => {
    const d = deltaY * (deltaMode ? 33 : 1);
    if (now - last > REST || d * sum < 0) sum = 0;
    last = now; sum += d;
    if (Math.abs(sum) < NOTCH || now - stepped < REST) return 0;
    const step = Math.sign(sum);
    sum = 0; stepped = now;
    return step;
  };
}

/** A finger drawn to the left is the next station, to the right the one before; a tap is onTap. */
export function bindRadioButton(button, { onTap, onSwipe }) {
  let from = null, swiped = false;
  const move = e => {
    if (!from || e.pointerId !== from.id || swiped) return;
    const dx = e.clientX - from.x;
    if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(e.clientY - from.y)) return;
    swiped = true;
    onSwipe(dx < 0 ? 1 : -1);
  };
  button.onpointerdown = e => { from = { id: e.pointerId, x: e.clientX, y: e.clientY }; swiped = false; button.setPointerCapture?.(e.pointerId); };
  button.onpointermove = move;
  button.onpointerup = e => { move(e); from = null; };
  button.onpointercancel = () => { from = null; };
  button.onclick = e => { // a keyboard's click has no pointer and is never the end of a swipe
    const tap = !swiped || !e.detail;
    swiped = false;
    if (tap) onTap();
  };
}
