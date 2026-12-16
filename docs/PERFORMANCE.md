# Neon City performance

How to measure the game on real hardware, what the quality presets do, and the numbers so far.

## Measuring on your machine

Serve the repository root with any static server (for example `python3 -m http.server 8080`) or
use the deployed site, then open it in desktop Chrome or Edge with hardware acceleration on.

| URL | What it does |
| --- | --- |
| `/?stats` or press **F3** in game | Live HUD, bottom left: FPS, frame time p50/p95, CPU time inside `renderer.render`, GPU time (from `EXT_disjoint_timer_query_webgl2` where the browser exposes it), draw calls, triangles, textures, shader programs, geometries, JS heap, pixel ratio, preset and the unmasked GPU name. |
| `/?bench` | The 60 second benchmark (below). |
| `/?bench=20` | A shorter run, for a quick check. |
| `/?bench&quality=low` (or `medium`, `high`) | Benchmark one preset. Without `quality` the benchmark runs **Medium**. |
| `/?quality=low` and `/?dynres=0` | Force a preset, or turn dynamic resolution off, for normal play. |

### Running the benchmark

1. Close other heavy tabs, plug in the laptop and use its default power mode.
2. Use a 1920x1080 window (or full screen with F11) so results compare between machines.
3. Open `/?bench`. Do not touch the mouse or keyboard. The start screen is hidden while it runs.
4. The camera waits 4 seconds at the spawn (and until the first city tiles have loaded), then
   follows a fixed route for 60 seconds: spawn, east to the downtown corner, along the downtown
   edge, west to the west blocks, then a driving-height run south and east across five tile borders,
   so tile streaming is part of the measurement.
5. A result panel opens. Press **Copy JSON** and paste it into the table below (or into an issue).
   The same object is at `window.__ncBench` and in the console as `[bench] {...}`.

Traffic and pedestrians use fixed seeds during the benchmark (`BENCH_SEED` in `js/perf-hud.js`),
and dynamic resolution and the automatic preset pick are off, so two runs on one machine compare.

### Result fields

| Field | Meaning |
| --- | --- |
| `gpu` | Unmasked renderer string (`WEBGL_debug_renderer_info`). |
| `preset`, `dpr`, `canvas` | Preset, device pixel ratio used and drawing-buffer size in pixels. |
| `fps` | Frames divided by run time. |
| `p50`, `p95`, `p99` | Frame time percentiles in ms (time between animation frames). |
| `low1` | "1% low": frame rate of the slowest 1% of frames. Tracks visible hitching. |
| `longFrames` | Frames over 50 ms (hitches you can see). |
| `cpuRenderP50/P95` | CPU ms inside `renderer.render` (scene traversal, culling, state, draw submission). |
| `gpuP50/P95` | GPU ms per frame from the timer query; `null` when the extension is unavailable (Firefox, Safari, some drivers). |
| `maxDraws`, `avgDraws`, `maxTris` | `renderer.info.render` per frame. |
| `programs`, `textures`, `geometries`, `heapMB` | Totals at the end of the run. |
| `tiles`, `cars`, `peds` | City tiles loaded and agent counts at the end. |

### Results table

Target (plan P0-3): **p95 under 20 ms at Medium on Intel Iris Xe or Apple M1, under 300 draw calls.**

| Date | Commit | Machine / GPU | Browser | Preset | Canvas | fps | p50 | p95 | p99 | 1% low | max draws | GPU p50 | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| _yyyy-mm-dd_ | _sha_ | _e.g. Dell XPS 13, Iris Xe_ | _Chrome 1xx_ | Medium | 1920x1080 | | | | | | | | |
| _yyyy-mm-dd_ | _sha_ | _e.g. MacBook Air M1_ | | Medium | | | | | | | | | |
| _yyyy-mm-dd_ | _sha_ | _e.g. desktop, RTX 3060_ | | High | | | | | | | | | |

Please run each machine before and after a performance change, at the same window size.

## Quality presets

`js/settings.js` holds the rules (tested in `tests/render-perf.test.mjs`); `js/graphics.js` applies
them. The panel on the start and pause screen picks Auto, Low, Medium or High and turns dynamic
resolution on or off. The choice is saved in `localStorage`.

| | Low | Medium (default) | High |
| --- | --- | --- | --- |
| Pixel ratio cap | 1.0 | 1.5 | 2.0 |
| Antialiasing (MSAA) | off | on | on |
| Traffic cars | 12 | 20 | 28 |
| Pedestrians | 24 | 40 | 56 |
| Far plane / fog end | 220 m / 200 m | 400 m / 340 m | 400 m / 380 m |
| Pedestrians hidden beyond | 45 m | 60 m | 80 m |
| Full-rate animation within | 18 m | 25 m | 35 m |
| Contact shadows under people | off | on | on |

Pixel ratio, draw distance, fog and pedestrian distances change at once. Car and crowd counts and
antialiasing change after a reload (the panel says so).

**Auto** starts from the GPU name (software renderers and phone GPUs start Low, known discrete GPUs
and Apple Pro/Max start High, everything else Medium), then times about two seconds of frames after
the first 45. A median over 33 ms steps down two presets, over 20 ms one, under 9 ms steps up one.
The pick is remembered, so the next visit builds the scene with the right counts.

**Dynamic resolution** keeps an exponential moving average of frame time. Above 18 ms it lowers the
render scale by 0.1 (down to 0.6), below 12 ms it raises it again, at most once a second.

Automated browsers (`navigator.webdriver`) always get Medium with dynamic resolution off, unless
the URL says otherwise, so the browser harnesses see the same scene every run.

## What changed in the renderer (lane C quick wins)

- **One three.js.** `js/PointerLockControls.js` imported `vendor/three.module.js`, a second
  1.27 MB copy of three.js with its own classes. It now imports `js/three.module.js`; the unused
  vendor copies were removed (`vendor/LICENSE.three.txt` stays).
- **Front faces.** Every city, character and car material was exported double-sided. City
  materials are now front-sided except glass, neon, signs, displays, foliage, windows and the
  skyline (`DOUBLE_SIDED` in `js/world.js`); characters and cars except hair, brows and glass
  (`characterSide` in `js/material-fix.js`). A headless pixel comparison over ten views (street
  level, aerial, inside a block) differed only along silhouette edges (0.2 to 1.7% of pixels,
  0.02 to 0.23% strongly), not in holes.
- **Pedestrian culling.** People now have a fixed body bounding sphere, so three.js frustum-culls
  them, are hidden beyond the preset distance, skip skeleton updates while off screen and update
  at about 10 Hz beyond the full-rate distance.
- **Instanced signals.** The 40 traffic signals were 360 meshes. They are four instanced meshes
  (poles, heads, lenses, stop lines); lens colours upload only when a phase changes.
- **Main loop.** HUD and prompt text are written only when they change; the minimap redraws at
  15 Hz; `matchMedia` and URL flags are read once; collision reads 16 m buckets of building
  footprints (`js/collider-grid.js`) instead of every footprint, with identical results (tested
  against 20,000 random points).
- **Debug globals.** `window.__ncGameplay` and `window.__ncDirector` exist only with `?debug`,
  like `window.__nc`.
- **Caching.** `vercel.json` serves binary assets (GLB, textures, films) and `js/three.module.js`
  with a one-year immutable cache; asset JSON (manifest, colliders) always revalidates. A binary
  asset must get a new file name when its content changes.

### Headless numbers at the spawn (SwiftShader, 1280x720, camera at the spawn facing -z)

These come from a software renderer, so only the counts are meaningful, not the timings.
`renderer.info` after one render with all nine spawn tiles loaded:

| | Draw calls | Triangles | Programs | Textures uploaded | Meshes in scene |
| --- | --- | --- | --- | --- | --- |
| Before (base `631d52b`) | 1,044 | 300,148 | 13 | 265 | 2,207 |
| After, Medium | 680 | 249,096 | 18 | 91 | 1,851 |
| After, Low | 561 | 219,296 | 18 | 46 | 1,558 |
| After, High | 833 | 279,376 | 18 | 175 | 2,114 |

Medium cuts draw calls by 35% at the spawn. Programs rise by five because front-sided and
double-sided variants of a material compile separately (a one-time cost). The texture count is
lower mostly because culled people have not been drawn yet, so their textures are not uploaded.

The remaining draw calls are mostly the city tiles themselves (about 1,100 meshes across the
manifest, 275 textures). Getting under 300 needs the asset pipeline in plan P0-3 (merge by
material, meshopt, shared textures), which is a separate lane.
