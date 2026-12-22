// Performance HUD (?stats or F3) and the scripted benchmark (?bench).
//
// The HUD shows frame rate, frame time p50/p95, CPU time spent inside renderer.render, GPU
// time from EXT_disjoint_timer_query_webgl2 when the browser offers it, renderer.info
// counters, JS heap and the unmasked GPU name. ?bench drives the camera along a fixed route
// (js/perf-stats.js BENCH_PATH) with fixed traffic and crowd seeds, then shows the summary JSON
// with a Copy button and leaves it at window.__ncBench. docs/PERFORMANCE.md says how to run it.
import { createWindow, percentile, summarizeBench, benchPose } from './perf-stats.js';
import { gpuName } from './graphics.js';

export const BENCH_SEED = { traffic: 1601, peds: 2207 };

// ?bench -> 60 s, ?bench=20 -> 20 s (short runs for smoke tests). null when absent.
export function benchSeconds(search) {
  const q = new URLSearchParams(search);
  if (!q.has('bench')) return null;
  const s = Number(q.get('bench'));
  return Number.isFinite(s) && s >= 5 ? Math.min(600, s) : 60;
}

function gpuTimer(gl) {
  const ext = gl && gl.getExtension && gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return null;
  const pool = [], pending = [];
  let active = null;
  return {
    begin() {
      if (active) return;
      active = pool.pop() || gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, active);
    },
    end() {
      if (!active) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push(active); active = null;
    },
    // Results arrive a few frames later; read every finished one, oldest first.
    poll(out) {
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = pending.shift();
        const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
        if (!disjoint) out(ns / 1e6);
        pool.push(q);
      }
      if (pending.length > 8) pool.push(...pending.splice(0, pending.length - 8));
    },
  };
}

export function createPerf({ renderer, graphics = null, search = location.search, extra = () => ({}), onBenchEnd = () => {} }) {
  const gl = renderer.getContext();
  const gpu = gpuName(gl);
  const timer = gpuTimer(gl);
  const frames = createWindow(240), cpu = createWindow(240), gpuMs = createWindow(240);
  const seconds = benchSeconds(search);
  let visible = new URLSearchParams(search).has('stats') || seconds != null;
  let el = null, last = 0, began = 0, hudT = 0, lastCalls = 0, lastTris = 0;

  const bench = seconds == null ? null : {
    seconds, state: 'warmup', t0: 0, start: 0,
    samples: { frameMs: [], cpuMs: [], gpuMs: [], draws: [], tris: [] },
  };
  if (bench) window.__ncBench = { running: true, progress: 0, seconds };

  function hud() {
    if (el) return el;
    el = document.createElement('div');
    el.id = 'perf-hud';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'off');
    el.setAttribute('aria-label', 'Performance statistics');
    document.body.appendChild(el);
    return el;
  }
  function counters() {
    const i = renderer.info;
    const heap = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
    return { calls: lastCalls, tris: lastTris, textures: i.memory.textures, geometries: i.memory.geometries, programs: i.programs ? i.programs.length : null, heapMB: heap };
  }
  function paint() {
    const f = frames.values(), c = counters();
    const p50 = percentile(f, 50), p95 = percentile(f, 95);
    const mean = f.length ? f.reduce((a, b) => a + b, 0) / f.length : 0;
    const g = percentile(gpuMs.values(), 50);
    const fix = (v, d = 1) => (v == null ? 'n/a' : v.toFixed(d));
    const p = graphics?.preset;
    const lines = [
      `FPS ${fix(mean ? 1000 / mean : null)}   frame p50 ${fix(p50)} / p95 ${fix(p95)} ms`,
      `CPU render ${fix(percentile(cpu.values(), 50), 2)} ms   GPU ${timer ? fix(g, 2) + ' ms' : 'n/a (no timer query)'}`,
      `draws ${c.calls}   tris ${(c.tris / 1000).toFixed(0)}k   tex ${c.textures}   prog ${c.programs ?? 'n/a'}   geo ${c.geometries}`,
      `heap ${c.heapMB ?? 'n/a'} MB   DPR ${renderer.getPixelRatio().toFixed(2)}${graphics?.dyn?.enabled ? ` (dyn ${Math.round(graphics.dyn.scale * 100)}%)` : ''}   ${p ? p.label : ''}`,
      gpu,
    ];
    if (bench && bench.state !== 'done') lines.unshift(bench.state === 'warmup' ? 'BENCH warming up…' : `BENCH ${Math.round((window.__ncBench?.progress || 0) * 100)}%`);
    hud().textContent = lines.join('\n');
  }

  function finish(now) {
    bench.state = 'done';
    const c = counters();
    const canvas = renderer.domElement;
    const result = {
      version: 1, date: new Date().toISOString(),
      gpu, userAgent: navigator.userAgent,
      preset: graphics?.preset?.id || null,
      dpr: renderer.getPixelRatio(), canvas: [canvas.width, canvas.height],
      gpuTimer: !!timer, benchSeconds: bench.seconds, seeds: BENCH_SEED,
      ...summarizeBench(bench.samples),
      programs: c.programs, textures: c.textures, geometries: c.geometries, heapMB: c.heapMB,
      ...extra(),
    };
    window.__ncBench = result;
    console.log('[bench]', JSON.stringify(result));
    showResult(result);
    onBenchEnd(result);
  }
  // The benchmark is a page of its own, and the desktop app has no address bar to leave it with.
  const leaveBench = () => location.replace(location.pathname);
  if (bench) addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); leaveBench(); } }, true);
  function showResult(result) {
    const box = document.createElement('section');
    box.id = 'bench-result';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-labelledby', 'bench-title');
    const h = document.createElement('h2'); h.id = 'bench-title';
    h.textContent = `Benchmark: ${result.fps} fps, p95 ${result.p95} ms, 1% low ${result.low1} fps`;
    const pre = document.createElement('pre'); pre.textContent = JSON.stringify(result, null, 1); pre.tabIndex = 0;
    const copy = document.createElement('button'); copy.type = 'button'; copy.textContent = 'Copy JSON';
    const status = document.createElement('span'); status.setAttribute('role', 'status');
    copy.onclick = async () => {
      const text = JSON.stringify(result);
      try { await navigator.clipboard.writeText(text); status.textContent = 'Copied.'; }
      catch { const r = document.createRange(); r.selectNodeContents(pre); getSelection().removeAllRanges(); getSelection().addRange(r); status.textContent = 'Selected: press Ctrl+C.'; }
    };
    const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Back to the game';
    close.onclick = leaveBench;
    box.append(h, pre, copy, close, status);
    document.body.appendChild(box);
    copy.focus();
  }

  const api = {
    gpu, timer: !!timer, bench,
    get visible() { return visible; },
    toggle() { visible = !visible; if (el) el.hidden = !visible; if (visible) paint(); },
    // Once per animation frame, before any work.
    beginFrame(now = performance.now()) {
      if (last) {
        const ms = now - last;
        frames.push(ms);
        graphics?.onFrame(ms, now);
        if (bench?.state === 'running') bench.samples.frameMs.push(ms);
      }
      last = now;
      began = performance.now();
      if (visible && now - hudT > 250) { hudT = now; paint(); }
    },
    /** After the last work of a frame: what the main thread needed for all of it. */
    endFrame() { if (graphics) graphics.cpuMs = performance.now() - began; },
    // One frame through graphics.render (city look and glow pass) with CPU and GPU timing around it.
    render(scene, camera) {
      const measureGpu = timer && (visible || bench?.state === 'running');
      if (measureGpu) timer.begin();
      const t0 = performance.now();
      if (graphics?.render) graphics.render(scene, camera); else renderer.render(scene, camera);
      const ms = performance.now() - t0;
      if (measureGpu) timer.end();
      cpu.push(ms);
      lastCalls = renderer.info.render.calls; lastTris = renderer.info.render.triangles;
      const running = bench?.state === 'running';
      if (timer && (visible || running)) timer.poll(g => { gpuMs.push(g); if (running) bench.samples.gpuMs.push(g); });
      if (running) { bench.samples.cpuMs.push(ms); bench.samples.draws.push(lastCalls); bench.samples.tris.push(lastTris); }
    },
    // ?bench: owns the camera. Returns true while it does.
    driveBench(camera, now = performance.now(), ready = true) {
      if (!bench || bench.state === 'done') return false;
      if (bench.state === 'warmup') {
        if (!bench.t0) bench.t0 = now;
        // Four seconds at the spawn for the first tiles, shaders and uploads, then the run.
        if (ready && now - bench.t0 > 4000) { bench.state = 'running'; bench.start = now; }
      }
      const u = bench.state === 'running' ? (now - bench.start) / (bench.seconds * 1000) : 0;
      const p = benchPose(Math.min(1, u));
      camera.position.set(p.x, p.y, p.z);
      camera.lookAt(p.lookX, p.lookY, p.lookZ);
      if (bench.state === 'running') {
        window.__ncBench.progress = Math.min(1, u);
        if (u >= 1) finish(now);
      }
      return true;
    },
  };
  if (visible) paint();
  return api;
}
