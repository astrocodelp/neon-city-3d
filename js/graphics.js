// Applies the graphics presets from settings.js to the running game: renderer pixel ratio,
// draw distance, crowd and traffic size, dynamic resolution, the warm-up auto-pick and the
// small Graphics panel on the start/pause screen.
import {
  PRESETS, presetFor, readSettings, saveSettings, bootPreset, guessPreset, pickFromWarmup,
  pixelRatio, createDynamicResolution,
} from './settings.js';
import { percentile } from './perf-stats.js';
import { baseRatio } from './render-budget.js';
import { createPacer, createCoverGate } from './frame-governor.js';

const WARMUP_SKIP = 45;      // frames of shader compiles and first uploads, not representative
const WARMUP_MS = 2000;      // then about two seconds of frames decide the auto preset
const UNPLAYABLE_MS = 60;    // slower than this, a change of preset cannot wait for the next pause
const MENU_FPS = 30;         // the menu covers the city; the phone may cool down meanwhile

// The unmasked GPU name when the browser exposes it, else the masked one.
export function gpuName(gl) {
  if (!gl) return 'unknown';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || 'unknown');
  } catch { return 'unknown'; }
}

export function createGraphics({ search = location.search, storage = safeStorage(), webdriver = !!navigator.webdriver, fixed = false } = {}) {
  const settings = readSettings({ search, storage, webdriver: webdriver || fixed });
  const mobile = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const dyn = createDynamicResolution(mobile ? { min: 0.8, floor: 0.6 } : {});
  dyn.enabled = settings.dynamic && !fixed;
  let renderer = null, camera = null, scene = null, look = null, playing = false, peds = null, gpu = 'unknown';
  let preset = presetFor(settings.choice === 'auto' ? settings.autoPreset || 'medium' : settings.choice);
  let warm = settings.choice === 'auto' && !settings.autoPreset && !fixed ? { frames: 0, start: 0, ms: [] } : null;
  // Tests and the benchmark count frames, so they get every one.
  const pacer = webdriver || fixed || /[?&]nogl\b/.test(search) ? null : createPacer();
  const gate = createCoverGate();
  let covered = false, picked = null;      // picked: the warm-up's preset, waiting for the menu
  const listeners = new Set();
  const notify = () => listeners.forEach(fn => fn(api));

  function applyPixelRatio() {
    if (!renderer) return;
    const cssPixels = innerWidth * innerHeight / 1e6;
    renderer.setPixelRatio(pixelRatio(baseRatio(innerWidth, devicePixelRatio, preset.id), preset, dyn.scale, { mobile, cssPixels }));
    renderer.setSize(innerWidth, innerHeight);
    gate.wake();
  }
  function usePick() {
    preset = presetFor(picked);
    picked = null;
    applyLive();
  }
  // Everything that can change without rebuilding the scene.
  function applyLive() {
    if (camera) { camera.far = preset.far; camera.updateProjectionMatrix(); }
    if (scene?.fog) { scene.fog.near = preset.fogNear; scene.fog.far = preset.fogFar; }
    look?.applyPreset(preset);
    if (peds) { peds.hideDistance = preset.pedHide; peds.fullRateDistance = preset.pedFullRate; }
    applyPixelRatio();
    notify();
  }

  const api = {
    settings, dyn,
    get preset() { return preset; },
    get gpu() { return gpu; },
    // Antialiasing is fixed when the context is made, so it follows the saved or chosen preset.
    // With the glow pass the scene is smoothed in its own target, so the screen buffer need not be.
    get antialias() { return preset.antialias && !preset.look.bloom; },
    // Call once the renderer exists: the GPU string settles the boot preset.
    attach(r, cam, sc) {
      renderer = r; camera = cam; scene = sc; look = sc.userData.look ?? null;
      gpu = gpuName(r.getContext());
      if (look) look.onArrive = gate.wake;
      r.domElement.addEventListener('webglcontextrestored', gate.wake);
      preset = presetFor(bootPreset(settings, gpu, { mobile }));
      applyLive();
      return preset;
    },
    attachPeds(p) { peds = p; applyLive(); },
    trafficOptions(seed) { return seed == null ? { count: preset.cars } : { count: preset.cars, seed }; },
    pedOptions(seed, cam) { const o = { count: preset.peds, camera: cam, hideDistance: preset.pedHide, fullRateDistance: preset.pedFullRate, contactShadows: preset.contactShadows }; if (seed != null) o.seed = seed; return o; },
    resize: applyPixelRatio,
    get look() { return look; },
    /** The game tells it once per frame whether the world runs; video screens hold while it does not. */
    setPlaying(value) { playing = value; },
    /** Once per animation frame, before any work: false when this frame should be skipped. */
    pace(now = performance.now(), menuCovers = false) {
      covered = menuCovers;
      if (covered && picked) usePick();
      if (!pacer) return true;
      pacer.setLimit(covered ? MENU_FPS : 0);
      return pacer.ready(now);
    },
    /** False while the opaque menu hides the city, after a few frames. */
    shouldDraw(menuCovers) { return gate.draw(menuCovers); },
    /** Draws the city or a room with the preset's effects, or directly without them. */
    render(target, cam, options) {
      if (look) look.render(target, cam, options ?? { playing });
      else renderer.render(target, cam);
    },
    // Per rendered frame, from the perf HUD's frame clock.
    onFrame(frameMs, now) {
      if (covered) {                       // nothing is drawn, so the time says nothing about the graphics
        if (warm?.frames) warm = { frames: 0, start: 0, ms: [] };   // a pause cut the measurement short: take a whole one later
        return;
      }
      if (warm) {
        if (++warm.frames > WARMUP_SKIP) {
          if (!warm.start) warm.start = now;
          warm.ms.push(frameMs);
          if (now - warm.start >= WARMUP_MS) {
            const guess = guessPreset(gpu, { mobile });
            const median = percentile(warm.ms, 50), choice = pickFromWarmup(preset.id, median);
            warm = null;
            settings.autoPreset = choice;
            saveSettings(storage, settings);
            api.lastWarmup = { guess, picked: choice };
            // A new preset compiles every material again: that second is better spent behind the menu.
            if (choice !== preset.id) { picked = choice; if (median > UNPLAYABLE_MS) usePick(); }
          }
        }
      }
      if (dyn.update(frameMs, now) != null) { applyPixelRatio(); notify(); }
    },
    // The Graphics panel. Crowd, traffic and antialiasing need a reload; the rest is live.
    bindUI(root) {
      if (!root) return;
      const select = root.querySelector('#gfx-quality'), dynBox = root.querySelector('#gfx-dynres'), note = root.querySelector('#gfx-note');
      const describe = () => {
        if (!note) return;
        const auto = settings.choice === 'auto' ? `Auto picked ${preset.label}. ` : '';
        note.textContent = `${auto}${preset.peds} people, ${preset.cars} cars, ${preset.far} m view` +
          (dyn.enabled ? `, resolution ${Math.round(dyn.scale * 100)}%` : '') + '.';
      };
      if (select) {
        select.value = settings.choice;
        select.addEventListener('change', () => {
          settings.choice = select.value;
          warm = picked = null;            // the player decided
          const next = presetFor(settings.choice === 'auto' ? settings.autoPreset || guessPreset(gpu, { mobile }) : settings.choice);
          const reload = next.peds !== preset.peds || next.cars !== preset.cars || next.antialias !== preset.antialias || Boolean(next.look.bloom) !== Boolean(preset.look.bloom);
          preset = next;
          saveSettings(storage, settings);
          applyLive();
          if (note && reload) note.textContent += ' Crowd, traffic and smoothing change after a reload.';
        });
      }
      if (dynBox) {
        dynBox.checked = dyn.enabled;
        dynBox.addEventListener('change', () => {
          settings.dynamic = dyn.enabled = dynBox.checked;
          if (!dyn.enabled) dyn.reset();
          saveSettings(storage, settings);
          applyLive();
        });
      }
      listeners.add(describe);
      describe();
    },
  };
  return api;
}

function safeStorage() {
  try { return window.localStorage; } catch { return null; }
}
export { PRESETS };
