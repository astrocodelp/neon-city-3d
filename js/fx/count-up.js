// "+$X" money count-up. update() is called each frame with the real balance; it returns the
// number to display (counting up toward gains, snapping on spending) and the recent gain to show
// as a floating "+$X" label, accumulating gains that arrive within `popMs` of each other.
export function createCountUp({ duration = 700, popMs = 1800 } = {}) {
  let target = null, from = 0, start = 0, shown = 0, gain = 0, lastGain = -Infinity;
  const ease = p => 1 - Math.pow(1 - p, 3);
  return {
    update(value, now) {
      if (!Number.isFinite(value)) return { display: shown, gain: 0, popping: false };
      if (target === null) { target = shown = from = value; }
      if (value !== target) {
        if (value > target) {
          from = shown; start = now;
          gain = (now - lastGain <= popMs ? gain : 0) + (value - target);
          lastGain = now;
        } else { shown = from = value; gain = 0; }
        target = value;
      }
      if (shown !== target && value >= from) {
        const p = Math.min(1, (now - start) / duration);
        shown = p >= 1 ? target : Math.round(from + (target - from) * ease(p));
      } else if (value < shown) shown = value;
      const popping = gain > 0 && now - lastGain <= popMs;
      if (!popping) gain = 0;
      return { display: shown, gain: popping ? gain : 0, popping };
    },
    reset(value = null) { target = value; shown = from = value ?? 0; gain = 0; lastGain = -Infinity; },
  };
}
