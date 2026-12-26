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
| `/?bench&quality=low` (or `very-low`, `medium`, `high`, `ultra`) | Benchmark one preset. Without `quality` the benchmark runs **Medium**. |
| `/?quality=low` and `/?dynres=0` | Force a preset, or turn dynamic resolution off, for normal play. |
| `/?quality=auto&probe=1` | Let an automated browser run the device test too (it is off there by default). |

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
them. The Graphics box on the start and pause screen (`js/graphics-panel.js`) picks Auto or one of five
presets and a frame rate; the rows under Advanced change single parts of a preset. All of it is saved
in `localStorage`, for the device and not in a save slot.

| | Very low | Low | Medium (default) | High | Ultra |
| --- | --- | --- | --- | --- | --- |
| Pixel ratio cap | 1.0 | 1.0 | 1.5 | 2.0 | 2.0 |
| Most pixels drawn (`maxPixels`) | 0.55 million | 2.1 million | 3.7 million | 4.7 million | 8.3 million |
| Antialiasing (MSAA) | off | off | on | on | on |
| Traffic cars | 8 | 12 | 20 | 28 | 32 |
| Pedestrians | 14 | 24 | 40 | 56 | 64 |
| Far plane / fog end | 160 m / 150 m | 220 m / 200 m | 400 m / 340 m | 400 m / 380 m | 400 m / 380 m |
| Pedestrians hidden beyond | 32 m | 45 m | 60 m | 80 m | 100 m |
| Cars hidden beyond (`carHide`) | 110 m | 150 m | 260 m | 300 m | 340 m |
| Full-rate animation within | 12 m | 18 m | 25 m | 35 m | 45 m |
| Contact shadows under people | off | off | on | on | on |
| City materials | stock | stock | neon light, wet roads, haze | same, plus stars, clouds and a far skyline | as High |
| Glow pass (bloom) | none | none | quarter size, 4 levels | half size, 6 levels | half size, 6 levels |
| Street mirrored in wet asphalt | off | off | off | half size, only when wet | as High |
| Sun and moon shadow | none | none | none | 2048, 92 m wide | 4096, 128 m wide |
| Rain streaks / glow sprites | 0 / 40 | 0 / 72 | 500 / 320 | 1300 / 640 | 1800 / 900 |
| Small parts hidden beyond | 30 m | 45 m | 90 m | 160 m | 240 m |
| Billboards playing at once | 0 | 0 | 1 | 2 | 3 |

Pixel ratio, draw distance, fog and pedestrian distances change at once. Car and crowd counts and
antialiasing change after a reload (the panel says so). Ask `isLowEnd(id)` for the weak presets, never
`id === 'low'`.

`maxPixels` only touches very large screens: 1080p on Low and 1440p on Medium keep a ratio of 1. A 4K
screen at 150% goes from 8.3 to 3.7 million pixels on Medium, one at 200% from 4.7 to 3.7. High starts
from the real pixel ratio (up to 2) on screens 600 px and wider.

### Behind the menu

The start and pause screen is opaque, so the city is not drawn behind it (`js/frame-governor.js`). Four
frames still go through, and four more after a resize, a new preset, a restored context or when the
signs and trees arrive: they upload textures and compile shaders before PLAY. The updates keep running,
at 30 frames a second. Frames behind the menu do not count for dynamic resolution. If Auto
wants another preset during play, the change waits for the next pause, unless frames take over 60 ms.
The device test below is the one thing that draws there for longer.
`#start` must stay opaque. `tests/graphics-budget-browser.cjs` watches the draw counter.

### One draw call per car

The car models have six to eleven materials without textures. `js/car-body.js` joins them into one mesh
the first time a car is seen: colour, roughness, metal and the lamps move to the vertices, and cars of
one model share the geometry. The triangles are the same, plus the inside of the glass. A new car model
needs nothing, as long as its parts have no texture; parts with one stay separate meshes.

The highest of five samples at the spawn, Medium, 1280x720, with `Math.random` seeded:

| Seed | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| Before | 326 | 331 | 333 | 322 | 331 |
| After | 243 | 251 | 259 | 238 | 249 |

The scene and its tiles never move, so three.js no longer recomputes their matrices each frame, nor
those of people beyond the hide distance.

### What the city look costs

`js/city-look.js` finds new things in the scene by itself, `js/city-shaders.js` extends the stock
materials, `js/post.js` is the glow pass. Neon light on streets and walls comes from one 256 x 256
map baked from `assets/city/city-lights.json`, so no light is added per sign. Glows, hanging signs
and rain are one draw call each. If the browser cannot render to float targets, or the glow pass
fails, the city draws straight to the screen.

| Per frame at w x h drawing-buffer pixels | Low | Medium | High |
| --- | --- | --- | --- |
| Passes (with the scene itself) | 1 | 9 | 14 when wet, 13 when dry, and the shadow map |
| Scene target | the screen | R11G11B10F, 4x MSAA | RGBA16F, 4x MSAA, depth texture |
| Pixels shaded by the extra passes | 0 | about 1.2 screens | about 1.9 screens |

Draw calls and triangles with people and traffic hidden, so the numbers repeat exactly. Every pass
is counted. Before is the same view with the look removed (identical on all presets).

| View | Before | Low | Medium | High |
| --- | --- | --- | --- | --- |
| Market Street | 280 / 306k | 264 / 222k | 281 / 274k | 352 / 321k |
| Spawn | 222 / 233k | 222 / 202k | 234 / 215k | 295 / 248k |
| Second Avenue | 309 / 330k | 306 / 268k | 319 / 310k | 383 / 342k |
| Second Avenue, from a car | 255 / 298k | 251 / 252k | 264 / 279k | 327 / 311k |
| West blocks | 184 / 157k | 179 / 137k | 188 / 143k | 250 / 172k |
| South | 236 / 218k | 220 / 188k | 240 / 208k | 306 / 233k |

Frame times of the look on real GPUs have not been measured yet. Run `/?bench` on Medium and High
and add a row above. The first things to turn down in `look` are `bloom` and `mirror`.

Run `node tools/gen_city_lights.mjs` after changing neon in the city models.

### Auto

1. **The name** (`js/gpu-profile.js`). The graphics chip's name gives the first preset, so the game can
   start at once. Hidden or grouped names start on Medium, on a phone on Low. Without a graphics chip it is Very low. A software renderer, a phone
   and a phone with little memory have a highest preset that nothing below may pass.
2. **The test** (`js/auto-quality.js`). While the start or pause screen is open, about 16 frames of the
   real city are drawn behind it, at full and at 0.6 size, and `readPixels` waits for the GPU after each.
   Two sizes tell the work per frame from the work per pixel; `COST` turns that into a time for every
   other preset. The best one within 70% of a 60 fps frame wins (55% on a phone, which slows down once
   warm). If none fits, it is Very low at 30. The test takes at most two seconds, PLAY ends it at once, and
   a cut-off test may move only one preset from the name's.
3. **Play** (`createGovernor` in `js/frame-governor.js`). When frames come late, the resolution goes down
   first. Then the wet mirror, half the rain, two of three shadow updates and the billboards go, then part
   of the crowd. If the processor is the slow part, the crowd goes first and the resolution stays. A phone
   that still cannot hold 60 is held at a steady 30, any other device gets a lower preset: at the next pause, or at once
   when a computer shows 30 fps or less (a phone: under 17).
   What was taken comes back after ten good seconds, or later each time that proves too early.

The result is kept per chip and per `RENDER_VERSION`, in `neon-city-graphics-auto-v1`. Raise the first number
of `RENDER_VERSION` when a frame gets clearly cheaper or dearer, and everyone is measured again.
"Test my device again" does the same by hand. `COST` is an estimate until a phone and a laptop have run
`/?bench` on two presets each: replace it with the ratios of their frame times.

**Windows laptops with two graphics chips.** Browsers there ignore WebGL's `powerPreference` and may use the
slow chip. The desktop app forces the fast one (`force_high_performance_gpu` in `desktop/main.cjs`;
`NEON_LOW_POWER_GPU=1` turns that off). In a browser the Graphics box says which Windows setting to change
when a built-in chip struggles (`maybeWrongGpu` in `js/gpu-profile.js`).

A chosen preset is never changed by itself; only dynamic resolution works there, if it is on.

**Dynamic resolution** keeps an exponential moving average of frame time. Above 18 ms it lowers the
render scale by 0.1 (down to 0.6), below 12 ms it raises it again, at most once a second. The limits
follow when the target is 30.

**Shaders** are compiled behind the menu (`prewarm` in `js/city-look.js`), for everything around the
player and not only what is in view.

### When the graphics are taken away

A phone short of memory takes the WebGL context, or closes the page. `js/context-guard.js` pauses and saves
the game, and on Auto brings it back one preset lower if the city had been in view for five seconds. A
phone page that ended in the middle of play without a goodbye also starts one preset lower. That happens
twice at most, until the next device test. After six seconds without graphics the start screen offers a reload.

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
  asset must get a new file name when its content changes. The service worker (`sw.js`) serves a
  cached binary asset without any request and revalidates everything else, so replacing a binary
  asset under the same name needs a `CACHE_VERSION` bump in `sw.js` (and `ASSET_VERSION` in
  `js/asset-version.js` for models).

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

The remaining draw calls were mostly the city tiles themselves. The asset pipeline below addresses that.

## Asset pipeline (lane asset-pipeline)

`node tools/optimize-assets.mjs` rewrites `assets/city`, `assets/models/characters|vehicles|interiors|environment`
in place (idempotent: optimized files carry `asset.extras.ncOptimized` and are skipped; pass
`--from-git <rev>` to rebuild from the originals in history, `--dry` to preview, `--no-bake` to
skip the vertex-colour merge). Per tile: remove baked signal meshes the game hides anyway, dedup,
merge equivalent materials, bake flat base colours into `COLOR_0` so one shared material can be
joined, flatten + join by material (BLEND meshes are left alone), weld, meshopt (16-bit
positions, about 1 mm), textures to WebP with content-hash names (`assets/city/tex/<hash>.webp`, 91 references
collapse to 16 files). Materials whose triangles lie within 7.5 mm of another material's surface are
never merged: those coplanar decals depend on three's draw order. Characters keep only the Idle, Walk
and Run clips (the game plays nothing else; Run adds about 8.5 KB a model), constant animation tracks
are baked into the nodes and all skinned parts are merged into body + hair cards.

**Street trees.** `node tools/extract-trees.mjs <city.glb>` cuts the 36 trees the tile export lost out
of the full city model into `assets/models/Environment/Street_Trees.glb` (365 KB: six shapes, four
512 px WebP textures, placements in the scene extras; leaves are alpha tested, never blended).
`js/street-trees.js` loads it after the spawn streets and draws at most 11 instanced meshes, only for
trees within 50 / 70 / 150 / 220 / 260 m (Very low to Ultra) whose tile is loaded; Low and Very low draw every other leaf
card. At the Medium spawn view this is +11 draw calls and about +62,000 triangles (Low +11 and +26,000).

The game reads meshopt through the MeshoptDecoder registered in `js/GLTFLoader.js`.
This needs `'wasm-unsafe-eval'` in the CSP `script-src` (`vercel.json`); it allows WebAssembly
only, not `eval`.

`World.ready()` resolves when the spawn ring of tiles is loaded; the loading screen awaits it with a
byte counter, so Start is only enabled when no tile is missing.

### Measured before and after

Measured in headless Chromium with software WebGL (SwiftShader), Medium, 1280x720, cache disabled
(`node tools/measure-draws.mjs`). Draw calls, triangles and transferred bytes are
GPU-independent; fps was not measured. CI check: `tests/draw-calls.cjs` (`npm run test:e2e -- draw-calls`)
asserts `renderer.info.render.calls < 350` at the spawn.

| | Before (base `7ec3c8b`) | After |
| --- | --- | --- |
| Draw calls at spawn, Medium | 720 | 321 in the measured run; 307 to 369 across 9 runs, because live pedestrians and cars vary. Tile-only: 407 before, 179 after (deterministic) |
| Meshes in scene | 1,802 | 879 |
| Triangles at spawn | 255,992 | 285,944 (joined meshes cull coarser) |
| Bytes fetched before Start enabled | 28.6 MB (tiles still streaming in) | 8.4 MB (spawn ring complete) |
| Bytes after all 9 spawn tiles loaded | 35.7 to 37.4 MB | 8.8 MB |
| `assets/city` | 42.2 MB | 7.5 MB (+ 16 shared textures, 1.2 MB) |
| `assets/models` | 16 MB | 2.6 MB (characters 11.1 to 1.2 MB, vehicles 1.27 to 0.32, interiors 2.1 to 0.46) |

Visual check (fixed cameras at the spawn, a west street and an aerial, tile geometry only,
deviceScaleFactor 1): 0.3 to 0.6% of pixels differ by more than 2/255 and about 0.1 to 0.3% by more than 24/255,
all at sub-pixel edges.

Colliders: `tools/gen_colliders.py` and `city_geom.py` read float32 accessors, so regenerating
colliders needs the original tiles: `git archive 7ec3c8b assets/city | tar -x -C /tmp/orig` and pass
`/tmp/orig/assets/city` as the city directory. `colliders.json` and `footprints-truth.json` are unchanged.

Not done: mesh simplification (nothing was visually safe to drop), sharing one rig across the
23 characters (about 50 KB each), the remaining non-tile draw calls (peds, props).
