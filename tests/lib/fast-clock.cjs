// Runs the real game faster than real time. The page keeps its own frame function: only the clock it reads and
// the callback queue it waits in are ours, so every frame is a whole frame of the game (controls, driving,
// collision, maps) and takes the same step a slow computer would give it. Timers stay on real time.
//   await context.addInitScript(fastClock);  ...  __fast.on(); __fast.frame(); ... __fast.off();
module.exports.fastClock = () => {
  const real = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window), cancel = window.cancelAnimationFrame.bind(window);
  let on = false, now = 0, ahead = 0, id = 1e9, queue = new Map();
  performance.now = () => (on ? now : real() + ahead);
  window.requestAnimationFrame = f => { if (!on) return raf(f); queue.set(++id, f); return id; };
  window.cancelAnimationFrame = i => { if (!queue.delete(i)) cancel(i); };
  window.__fast = {
    /** From here on nothing moves until frame() is called. Waits for the frame that is already on its way. */
    async on() { now = real() + ahead; on = true; await new Promise(done => raf(() => raf(done))); if (!queue.size) throw Error('the game loop is not running'); },
    /** One frame of the game, `step` seconds after the last one. */
    frame(step = 1 / 30) {
      now += step * 1000;
      const due = queue; queue = new Map();
      for (const f of due.values()) f(now);
    },
    off() { ahead = now - real(); on = false; const due = queue; queue = new Map(); for (const f of due.values()) raf(f); },
    get now() { return now; },
  };
};
