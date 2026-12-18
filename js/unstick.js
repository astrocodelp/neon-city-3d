// Escape helpers for collision bugs. Pure geometry: `blocked(x, z)` is supplied by the caller.
// A player can end up inside a solid after a save loads furniture onto their position, after a
// teleport, or when two colliders overlap. Axis-separated movement cannot escape a solid it is
// already inside (every small step is still blocked), so find the nearest clear point first.

export function findClearSpot(blocked, x, z, { maxRadius = 4, step = 0.25, angles = 16 } = {}) {
  if (typeof blocked !== 'function') return null;
  if (!blocked(x, z)) return { x, z };
  for (let radius = step; radius <= maxRadius + 1e-6; radius += step) {
    // Rotate alternate rings so a corridor or doorway is found even with a coarse angular step.
    const offset = (Math.round(radius / step) % 2) * Math.PI / angles;
    for (let i = 0; i < angles; i++) {
      const a = offset + i * Math.PI * 2 / angles;
      const nx = x + Math.cos(a) * radius, nz = z + Math.sin(a) * radius;
      if (!blocked(nx, nz)) return { x: nx, z: nz };
    }
  }
  return null;
}