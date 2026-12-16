// Frame statistics and the ?bench camera path. Pure functions: no three.js, no DOM,
// tested in node (tests/render-perf.test.mjs) and used by js/perf-hud.js.

// Nearest-rank percentile of an unsorted list (p in 0..100). Empty input gives null.
export function percentile(values, p) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const rank = Math.ceil((p / 100) * v.length);
  return v[Math.min(v.length - 1, Math.max(0, rank - 1))];
}
const round = (v, d = 2) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);

// "1% low": the frame rate of the slowest 1% of frames (at least one frame), the number that
// tracks visible hitching better than an average does.
export function onePercentLowFps(frameMs) {
  const v = frameMs.filter(Number.isFinite).sort((a, b) => b - a);
  if (!v.length) return null;
  const n = Math.max(1, Math.floor(v.length / 100));
  const mean = v.slice(0, n).reduce((a, b) => a + b, 0) / n;
  return mean > 0 ? 1000 / mean : null;
}

// A ring of recent samples for the live HUD.
export function createWindow(size = 240) {
  const buf = new Float64Array(size);
  let n = 0, i = 0;
  return {
    push(v) { buf[i] = v; i = (i + 1) % size; n = Math.min(size, n + 1); },
    values() { return Array.from(n < size ? buf.subarray(0, n) : buf); },
    get size() { return n; },
    clear() { n = 0; i = 0; },
  };
}

// Bench samples -> the JSON a human pastes into docs/PERFORMANCE.md.
// samples: { frameMs[], cpuMs[], gpuMs[], draws[], tris[] }; meta is copied through.
export function summarizeBench(samples, meta = {}) {
  const f = samples.frameMs || [];
  const total = f.reduce((a, b) => a + b, 0);
  const max = a => (a && a.length ? Math.max(...a) : null);
  const mean = a => (a && a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  return {
    ...meta,
    frames: f.length,
    seconds: round(total / 1000, 1),
    fps: round(total > 0 ? (f.length * 1000) / total : null, 1),
    p50: round(percentile(f, 50)),
    p95: round(percentile(f, 95)),
    p99: round(percentile(f, 99)),
    low1: round(onePercentLowFps(f), 1),
    longFrames: f.filter(v => v > 50).length,
    cpuRenderP50: round(percentile(samples.cpuMs || [], 50)),
    cpuRenderP95: round(percentile(samples.cpuMs || [], 95)),
    gpuP50: round(percentile(samples.gpuMs || [], 50)),
    gpuP95: round(percentile(samples.gpuMs || [], 95)),
    maxDraws: max(samples.draws),
    avgDraws: round(mean(samples.draws), 0),
    maxTris: max(samples.tris),
  };
}

// The ?bench route, on the road grid (road centre lines at x, z = -84, -28, 28, 84; tiles are
// 60 m, so the last two legs cross the tile borders at 0 and +-60). Times are fractions of the
// run; y is the eye height: walking legs first, then a driving-height camera.
export const BENCH_PATH = Object.freeze([
  { t: 0.00, x: 0, y: 2.1, z: 26 },      // spawn, south of the central junction
  { t: 0.12, x: 25, y: 2.1, z: 25 },     // walk east to the downtown corner
  { t: 0.30, x: 25, y: 2.1, z: -25 },    // north along the downtown edge
  { t: 0.52, x: -81, y: 3.2, z: -25 },   // west blocks
  { t: 0.74, x: -81, y: 3.2, z: 81 },    // drive south across two tile borders
  { t: 1.00, x: 81, y: 3.2, z: 81 },     // drive east across three tile borders
]);

// Position at u in [0, 1]: piecewise linear between keys.
export function samplePath(u, path = BENCH_PATH) {
  const t = Math.max(0, Math.min(1, u));
  let k = 0;
  while (k < path.length - 2 && t > path[k + 1].t) k++;
  const a = path[k], b = path[k + 1];
  const s = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
  return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, z: a.z + (b.z - a.z) * s };
}

// Camera pose at u: where it is and a point it looks at a little further along the path, so
// corners turn smoothly instead of snapping.
export function benchPose(u, lead = 0.025) {
  const p = samplePath(u);
  let ahead = samplePath(Math.min(1, u + lead));
  if (Math.hypot(ahead.x - p.x, ahead.z - p.z) < 1e-3) {
    const back = samplePath(Math.max(0, u - lead));
    ahead = { x: 2 * p.x - back.x, y: p.y, z: 2 * p.z - back.z };
  }
  return { x: p.x, y: p.y, z: p.z, lookX: ahead.x, lookY: p.y - 0.15, lookZ: ahead.z };
}
