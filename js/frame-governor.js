// Decides which animation frames the game uses. Pure, tested in tests/frame-governor.test.mjs.

/** Holds the frame rate at a limit. Call ready() once per animation frame; false means skip this one. */
export function createPacer() {
  let step = 0, due = -Infinity;
  return {
    setLimit(fps) { step = fps > 0 ? 1000 / fps : 0; },
    ready(now) {
      if (!step) { due = -Infinity; return true; }
      if (now < due - 2) return false;                      // screens are never exactly on time
      due = now - due > step ? now + step : due + step;     // after a pause start afresh, no burst to catch up
      return true;
    },
  };
}

/**
 * Whether to draw, given that the menu covers the whole city. A few frames still go through: they
 * tell the billboards that the game is paused, and get shaders and textures ready behind the menu.
 */
export function createCoverGate(frames = 4) {
  let left = frames;
  return {
    draw(covered) {
      if (!covered) { left = frames; return true; }
      return left > 0 && left-- > 0;
    },
    /** Something changed that the next picture should show: size, preset, trees, a new context. */
    wake() { left = frames; },
  };
}
