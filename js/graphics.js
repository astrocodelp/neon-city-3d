// Applies the graphics presets from settings.js to the running game: renderer pixel ratio,
// draw distance, crowd and traffic size, dynamic resolution, the warm-up auto-pick and the
// small Graphics panel on the start/pause screen.
import {
  PRESETS, presetFor, readSettings, saveSettings, bootPreset, guessPreset, pickFromWarmup,
  pixelRatio, createDynamicResolution,
} from './settings.js';
import { percentile } from './perf-stats.js';
import { pixelRatioForWidth } from './render-budget.js';

const WARMUP_SKIP = 45;      // frames of shader compiles and first uploads, not representative
const WARMUP_MS = 2000;      // then about two seconds of frames decide the auto preset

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
  const listeners = new Set();
  const notify = () => listeners.forEach(fn => fn(api));

  function applyPixelRatio() {
    if (!renderer) return;
    renderer.setPixelRatio(pixelRatio(pixelRatioForWidth(innerWidth, devicePixelRatio), preset, dyn.scale, { mobile }));
    renderer.setSize(innerWidth, innerHeight);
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
    /** Draws the city or a room with the preset's effects, or directly without them. */
    render(target, cam, options) {
      if (look) look.render(target, cam, options ?? { playing });
      else renderer.render(target, cam);
    },
    // Per rendered frame, from the perf HUD's frame clock.
    onFrame(frameMs, now) {
      if (warm) {
        if (++warm.frames > WARMUP_SKIP) {
          if (!warm.start) warm.start = now;
          warm.ms.push(frameMs);
          if (now - warm.start >= WARMUP_MS) {
            const guess = guessPreset(gpu, { mobile });
            const picked = pickFromWarmup(preset.id, percentile(warm.ms, 50));
            warm = null;
            settings.autoPreset = picked;
            saveSettings(storage, settings);
            if (picked !== preset.id) { preset = presetFor(picked); applyLive(); }
            api.lastWarmup = { guess, picked };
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
