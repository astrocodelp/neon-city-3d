// Longer soak run with stats (not part of node --test). Usage: node tests/soak.mjs [seconds] [seeds]
import { TrafficSim, CAR_LEN, CAR_WID } from '../js/traffic-sim.js';
const secs = +(process.argv[2] || 300), seeds = +(process.argv[3] || 20), DT = 1 / 60;
const breakLights = process.argv.includes('--no-lights');
function corners(c) { const l = CAR_LEN / 2, w = CAR_WID / 2, rx = -c.hz, rz = c.hx; return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [c.x + c.hx * l * a + rx * w * b, c.z + c.hz * l * a + rz * w * b]); }
function overlap(A, B) { for (const P of [A, B]) for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i + 1) % 4], nx = q[1] - p[1], nz = p[0] - q[0]; const pa = A.map(v => v[0] * nx + v[1] * nz), pb = B.map(v => v[0] * nx + v[1] * nz); if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false; } return true; }
let crashes = 0, frames = 0, vSum = 0, stopped = 0, minDist = Infinity, maxDecel = 0;
for (let seed = 1; seed <= seeds; seed++) {
  const sim = new TrafficSim({ seed, count: 20 });
  if (breakLights) sim.lights.state = () => 'G';
  for (let f = 0; f < secs / DT; f++) {
    sim.update(DT); frames++;
    for (const c of sim.cars) { vSum += c.v; if (c.v < 0.1) stopped++; maxDecel = Math.max(maxDecel, -c.a); }
    for (let i = 0; i < sim.cars.length; i++) for (let j = i + 1; j < sim.cars.length; j++) {
      const a = sim.cars[i], b = sim.cars[j], d = Math.hypot(a.x - b.x, a.z - b.z); minDist = Math.min(minDist, d);
      if (d < 6 && overlap(corners(a), corners(b))) crashes++;
    }
  }
}
const n = frames * 20;
console.log(JSON.stringify({ secs, seeds, crashFrames: crashes, meanSpeed: +(vSum / n).toFixed(2), stoppedShare: +(stopped / n).toFixed(3), minCentreDist: +minDist.toFixed(2), maxDecel: +maxDecel.toFixed(2) }));
