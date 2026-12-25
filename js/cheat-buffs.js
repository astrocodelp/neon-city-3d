// Timed cheat effects (ghost mode, low gravity, time warp, rainbow, vehicle boost, showcase heli).
// Kept pure with an injected clock so durations can be tested without waiting.
export function createCheatBuffs({ now = () => Date.now() } = {}) {
  const until = new Map();
  const active = name => (Number(now()) || 0) < (until.get(name) || 0);
  return {
    set(name, seconds) {
      const t = Number(now()) || 0;
      until.set(name, t + Math.max(0, Number(seconds) || 0) * 1000);
      return until.get(name);
    },
    active,
    remaining(name) {
      return Math.max(0, ((until.get(name) || 0) - (Number(now()) || 0)) / 1000);
    },
    clear(name) {
      if (name === undefined) until.clear();
      else until.delete(name);
    },
  };
}
