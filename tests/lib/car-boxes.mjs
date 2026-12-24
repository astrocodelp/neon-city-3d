// The ground a vehicle covers, for tests that look for crashes: its real length and width.
import { specOf } from '../../js/vehicle-classes.js';

export function corners(c, shrink = 0) {
  const { L, W } = specOf(c), l = L / 2 - shrink, w = W / 2 - shrink;
  const hx = c.hx ?? Math.sin(c.heading), hz = c.hz ?? Math.cos(c.heading);
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [c.x + hx * l * a - hz * w * b, c.z + hz * l * a + hx * w * b]);
}
export function overlap(A, B) {
  for (const P of [A, B]) for (let i = 0; i < 4; i++) {
    const p = P[i], q = P[(i + 1) % 4], nx = q[1] - p[1], nz = p[0] - q[0];
    const a = A.map(v => v[0] * nx + v[1] * nz), b = B.map(v => v[0] * nx + v[1] * nz);
    if (Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a)) return false;
  }
  return true;
}
