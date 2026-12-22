// What officers and cruisers can see. Pure: walls come in as `losBlocked`. This is the only place
// that tests walls for sight; everyone else reads vis(id).
const DEG = Math.PI / 180;
const WALL_EVERY = 0.2;  // s between wall tests of one observer
const HOLD = 0.6;        // s a sighting survives a lost view
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * 0..1, how plainly `observer` { x, z, yaw, wide } sees `player` { x, z, driving }, walls aside.
 * yaw 0 = +z. A cruiser (wide) looks almost all round; a man on foot has nothing behind him.
 * `crowd` = people close to the player, who hide somebody on foot from further away.
 */
export function visibility(observer, player, { range, crowd = 0 }) {
  const dx = player.x - observer.x, dz = player.z - observer.z, d = Math.hypot(dx, dz);
  if (d < 3) return 1;
  if (d >= range) return 0;
  const off = Math.abs(wrap(Math.atan2(dx, dz) - (observer.yaw || 0)));
  const cone = observer.wide ? (off <= 110 * DEG ? 1 : 0.35) : off <= 60 * DEG ? 1 : off <= 100 * DEG ? 0.35 : 0;
  const hidden = player.driving || d < 8 || crowd < 3 ? 1 : crowd < 6 ? 0.75 : 0.55;
  return (1 - (d / range) ** 1.5) * cone * hidden;
}

export function createSenses() {
  const known = new Map();
  let time = 0, met = 0, frame = 0;
  /** True once any observer has watched long enough to be sure. */
  function update(dt, observers, player, { rangeOf, crowd = 0, lock = 0.8, losBlocked = null }) {
    time += dt; frame++;
    let seen = false;
    for (const observer of observers) {
      let m = known.get(observer.id);
      // The first wall test is at once; after it the observers drift apart, so they never all test on one frame.
      if (!m) known.set(observer.id, m = { timer: 0, vis: 0, wall: false, next: 0, stagger: (met++ % 5) * 0.04, gone: 0, locked: false });
      m.frame = frame;
      const v = visibility(observer, player, { range: rangeOf(observer), crowd });
      if (v > 0 && time >= m.next) {
        m.wall = !!losBlocked?.(observer, player);
        m.next = time + WALL_EVERY + m.stagger; m.stagger = 0;
      }
      m.vis = m.wall ? 0 : v;
      if (m.vis > 0) {
        m.gone = 0;
        m.timer = Math.min(lock, m.timer + dt * (0.4 + 0.6 * m.vis));
        if (m.timer >= lock - 1e-9) m.locked = true;
      } else {
        m.gone += dt;
        if (!m.locked || m.gone > HOLD) { m.locked = false; m.timer = Math.max(0, m.timer - dt / 0.6); }
      }
      if (m.locked) seen = true;
    }
    for (const [id, m] of known) if (m.frame !== frame) known.delete(id);
    return seen;
  }
  return { update, vis: id => known.get(id)?.vis || 0, clear: () => known.clear() };
}
