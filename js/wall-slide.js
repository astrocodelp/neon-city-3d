// A car that meets a wall at a shallow angle runs along it instead of bouncing back.
// City walls are axis-aligned, so "along the wall" is one of the two axes of the move.
export const SLIDE_KEEP = 0.5; // cos 60 degrees: flatter than this slides, steeper crashes

// v is still at its old pose. free(x, z, heading) -> boolean.
export function wallSlide(v, { dx, dz }, free) {
  const total = Math.hypot(dx, dz);
  if (!total) return null;
  const parts = Math.abs(dx) >= Math.abs(dz) ? [[dx, 0], [0, dz]] : [[0, dz], [dx, 0]];
  for (const [x, z] of parts) {
    const keep = Math.hypot(x, z) / total;
    if (keep < SLIDE_KEEP) return null;
    if (!free(v.x + x, v.z + z, v.heading)) continue;
    const travel = Math.atan2(x, z);
    return {
      dx: x, dz: z, keep,
      heading: v.speed < 0 ? travel + Math.PI : travel, // where the nose points when flush
      impact: Math.abs(v.speed) * Math.sqrt(Math.max(0, 1 - keep * keep)),
    };
  }
  return null;
}
