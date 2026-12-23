// Decides which animation frames the game uses, and lightens the picture when they come too late.
// Pure, tested in tests/frame-governor.test.mjs.

const IDLE_FRAMES = 60, IDLE_MIN = 20;

/** Holds the frame rate at a limit. Call ready() once per animation frame; false means skip this one. */
export function createPacer() {
  let step = 0, due = -Infinity, before = null, count = 0;
  const gaps = new Float32Array(IDLE_FRAMES), sorted = new Float32Array(IDLE_FRAMES);
  return {
    setLimit(fps) { step = fps > 0 ? 1000 / fps : 0; },
    /** idle: nothing is being drawn, so the gaps between calls are the screen's own rate. */
    ready(now, idle = false) {
      if (idle && before != null) gaps[count++ % IDLE_FRAMES] = now - before;
      before = idle ? now : null;
      if (!step) { due = -Infinity; return true; }
      if (now < due - 2) return false;                      // screens are never exactly on time
      due = now - due > step ? now + step : due + step;     // after a pause start afresh, no burst to catch up
      return true;
    },
    /** Milliseconds between two pictures of the screen, or null while unknown. */
    get gapMs() {
      const n = Math.min(count, IDLE_FRAMES);
      if (n < IDLE_MIN) return null;
      sorted.set(gaps);
      return sorted.subarray(0, n).sort()[Math.floor(n * 0.2)];
    },
  };
}

/** 60 fits only screens of 120, 180 ...: on a 90 Hz one the frames would come unevenly. */
export function halvesTo60(gapMs) {
  if (!gapMs) return false;
  const times = 1000 / gapMs / 60;
  return Math.round(times) >= 2 && Math.abs(times - Math.round(times)) < 0.1;   // some browsers round to whole ms
}

/**
 * The longest gap between frames that are all in time. A 40 Hz screen shows none sooner than 25 ms,
 * and a limit it does not divide comes unevenly: 30 on a 75 Hz screen is 27 and 40 ms in turn.
 * @param paced whether the frames are held at `fps`; without that every picture of the screen gets one
 */
export function longestGap(fps, gapMs, paced) {
  const step = 1000 / fps;
  if (!gapMs) return step;
  return Math.max(step, paced ? Math.ceil(step / gapMs - 0.2) * gapMs : gapMs);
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
    get pending() { return left > 0; },
    /** Something changed that the next picture should show: size, preset, trees, a new context. */
    wake() { left = frames; },
  };
}

const WINDOW = 180, ENOUGH = 60, CPU_WINDOW = 60;
const SLOW_SHARE = 0.2, FINE_SHARE = 0.03;
const TRIM_MS = 3000, GIVE_UP_MS = 8000, FINE_MS = 10000, REGRET_MS = 6000;
const HOLD_OFF_MS = 60000, MAX_HOLD_OFF_MS = 300000, RETRY_60_MS = 300000;

/**
 * Keeps play smooth when the preset turns out too heavy, for example once a phone is warm.
 * Resolution moves first (`dyn`, js/settings.js). Then come two trims that recompile nothing:
 * 'effects' (mirror, shadow rate, rain, billboards) and 'crowd' (how far people, cars and small
 * parts are drawn). Then a phone aims for a steady 30, and last it asks for a lower preset.
 *
 * It looks at the share of late frames, not at the median: on a 60 Hz screen that jumps between
 * 16.7 and 33.3 ms and every timer would start again.
 * @param dynamic () => whether the player allows a lower resolution
 */
export function createGovernor({ dyn, dynamic = () => true, onChange = () => {} }) {
  const late = new Uint8Array(WINDOW), cpu = new Float32Array(CPU_WINDOW), sorted = new Float32Array(CPU_WINDOW);
  let count = 0, lateCount = 0, cpuCount = 0, cpuBound = false;
  let auto = false, lowEnd = false, mayHalve = false, paced = false, screenMs = null, base = 60, target = 60, high = 18;
  let trims = [], wantsTier = 0;
  let heldUntil = -Infinity, slowSince = null, fineSince = null;
  let undone = null, undoneAt = -Infinity, noUndoUntil = -Infinity, holdOff = HOLD_OFF_MS, halvedAt = -Infinity;

  function forget() { count = lateCount = 0; slowSince = fineSince = null; }
  function setTarget(fps) {
    const step = 1000 / fps, longest = longestGap(fps, screenMs, paced || fps === 30);
    target = fps;
    high = longest * 1.08;
    dyn.setLimits({ high, low: longest > step * 1.08 ? longest * 1.04 : step * 0.72, slowMs: Math.max(33, longest * 1.2) });
    forget();
  }
  // More than 0.7 of the frame on the processor: fewer pixels would not help.
  function watchCpu(ms) {
    if (!(ms > 0)) return;
    cpu[cpuCount++ % CPU_WINDOW] = ms;
    if (cpuCount % 10) return;
    const n = Math.min(cpuCount, CPU_WINDOW);
    sorted.set(cpu);
    cpuBound = sorted.subarray(0, n).sort()[n >> 1] > (cpuBound ? 0.6 : 0.7) * 1000 / target;
  }
  function nextTrim() {
    const order = lowEnd ? ['crowd'] : cpuBound ? ['crowd', 'effects'] : ['effects', 'crowd'];
    return order.find(name => !trims.includes(name));
  }
  function setTrims(next) { trims = next; forget(); onChange('trims'); }

  return {
    get trims() { return trims; },
    get target() { return target; },
    get cpuBound() { return cpuBound; },
    /** -1: this preset is too heavy even with everything trimmed. */
    get wantsTier() { return wantsTier; },
    /** A preset was applied, or the player chose something. Without `auto` only the resolution moves. paced: the player asked for 60. */
    begin(options) {
      ({ auto, lowEnd, mayHalve, paced = false, fps: base } = options);
      wantsTier = 0; undone = null; noUndoUntil = -Infinity; holdOff = HOLD_OFF_MS;
      const had = trims.length;
      trims = [];
      setTarget(base);
      if (had) onChange('trims');
    },
    /** Frames after a door, a pause or a hidden page say nothing about the city. */
    hold(ms, now) { heldUntil = Math.max(heldUntil, now + ms); forget(); },
    /** Back in play. gapMs: the screen's own rate, read behind the menu. A phone that went down to 30 may try 60 again, now and then. */
    resume(now, gapMs = screenMs) {
      if (gapMs !== screenMs) { screenMs = gapMs; setTarget(target); }
      if (target < base && now - halvedAt > RETRY_60_MS) { halvedAt = now; setTarget(base); onChange('target'); }
    },
    /** One frame in play. False while the numbers do not count; then leave the resolution alone too. */
    frame(frameMs, cpuMs, now) {
      watchCpu(cpuMs);
      if (frameMs > 500) this.hold(2000, now);
      dyn.enabled = dynamic() && !(auto && cpuBound);
      if (now < heldUntil) return false;
      if (!auto) return true;

      const i = count++ % WINDOW, isLate = frameMs > high ? 1 : 0;
      lateCount += isLate - (count > WINDOW ? late[i] : 0);
      late[i] = isLate;
      const n = Math.min(count, WINDOW);
      if (n < ENOUGH) return true;
      const share = lateCount / n, slow = share > SLOW_SHARE;
      const full = !dyn.enabled || dyn.scale >= 0.999, lowest = !dyn.enabled || dyn.scale <= dyn.limits.min + 1e-6;
      const fine = share < FINE_SHARE && dyn.typical != null && dyn.typical < dyn.upThreshold;
      slowSince = slow ? slowSince ?? now : null;
      fineSince = fine && full ? fineSince ?? now : null;

      if (undone && now - undoneAt < REGRET_MS) {
        if (slow || !full) {                                // it was needed after all
          noUndoUntil = now + holdOff;
          holdOff = Math.min(MAX_HOLD_OFF_MS, holdOff * 2);
          const back = undone;
          undone = null;
          setTrims([...trims, back]);
        }
        return true;
      }
      undone = null;
      if (slow && lowest) {
        const more = nextTrim();
        if (more) { if (now - slowSince >= TRIM_MS) setTrims([...trims, more]); }
        else if (now - slowSince >= GIVE_UP_MS && !wantsTier) {
          if (mayHalve && target > 30) { halvedAt = now; setTarget(30); onChange('target'); }
          else { wantsTier = -1; onChange('tier'); }
        }
      } else if (fine && full && trims.length && now >= noUndoUntil && now - fineSince >= FINE_MS) {
        undone = trims.at(-1);
        undoneAt = now;
        setTrims(trims.slice(0, -1));
      }
      return true;
    },
  };
}
