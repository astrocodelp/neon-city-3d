// A room never writes the player's save. What a crew earns waits here and is paid into the player's
// own game the next time it starts.
const KEY = 'neon-city-crew-bank-v1';
const whole = (v, max) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);

export function createCrewBank(storage) {
  function read() {
    let d = null;
    try { d = JSON.parse(storage.getItem(KEY)); } catch { /* empty */ }
    const rep = {};
    for (const [k, v] of Object.entries(d?.rep ?? {})) rep[k] = whole(v, 99);
    return { money: whole(d?.money, 999999), rep, jobs: whole(d?.jobs, 9999) };
  }
  return {
    read,
    add(money, rep = {}) {
      const d = read();
      d.money += money; d.jobs++;
      for (const [k, v] of Object.entries(rep)) d.rep[k] = (d.rep[k] || 0) + v;
      try { storage.setItem(KEY, JSON.stringify(d)); return true; } catch { return false; }
    },
    clear() { try { storage.removeItem(KEY); } catch { /* storage is optional */ } },
  };
}
