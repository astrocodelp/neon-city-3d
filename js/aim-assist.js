// Aim help for a thumb or a stick: pulls a shot to whoever is fighting you and keeps it off
// bystanders. Pure; combat-system.js still decides what is hit, the player still has to fire.
export const HELP_CONE = 0.28; // radians; combat itself uses 0.16
export const crowdCone = d => Math.min(0.16, Math.max(0.08, Math.atan2(0.45, d))); // a body width up close

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// yaw as the camera's: 0 looks down -z. locked is the person the shot will go to, else null.
// swing: half angle of something swung, which reaches wider than a shot.
export function helpShot({ x, z, yaw, targets, range, threat, swing = 0, losBlocked = () => false }) {
  const spared = [], threats = [];
  for (const target of targets) {
    if (target.incapacitated) continue;
    const dx = target.x - x, dz = target.z - z, d = Math.hypot(dx, dz);
    if (d < 0.01 || d > range) continue;
    const to = Math.atan2(-dx, -dz), off = Math.abs(wrap(to - yaw));
    if (threat(target)) {
      spared.push(target);
      if (off <= Math.max(HELP_CONE, swing)) threats.push({ target, to, off });
    } else if (off <= (swing || crowdCone(d))) spared.push(target);
  }
  threats.sort((a, b) => a.off - b.off);
  // The wall test is the costly one: only for people in the cone, nearest to the aim first.
  const best = threats.find(t => !losBlocked(t.target));
  return best ? { yaw: best.to, targets: [best.target], locked: best.target } : { yaw, targets: spared, locked: null };
}
