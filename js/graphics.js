// Applies the graphics presets from settings.js to the running game: renderer pixel ratio, draw
// distance, crowd and traffic size. Finds the right preset by itself (auto-quality.js), keeps play
// smooth (frame-governor.js) and feeds the Graphics box on the start and pause screen.
import {
  PRESETS, PRESET_ORDER, presetFor, stepPreset, readSettings, saveSettings, bootPreset, guessPreset, pickFromWarmup,
  pixelRatio, createDynamicResolution, readCustom, saveCustom, applyOverrides, isLowEnd, lowerPreset,
} from './settings.js';
import { percentile } from './perf-stats.js';
import { baseRatio } from './render-budget.js';
import { classifyGpu, friendlyGpu, maybeWrongGpu, readHints, maxTier } from './gpu-profile.js';
import { createProbe, chooseQuality, readAuto, writeAuto } from './auto-quality.js';
import { createPacer, createCoverGate, createGovernor, halvesTo60 } from './frame-governor.js';
import { createContextGuard, afterCrash } from './context-guard.js';
import { createGraphicsPanel } from './graphics-panel.js';

const WARMUP_SKIP = 45;      // frames of shader compiles and first uploads, not representative
const WARMUP_MS = 2000;      // then about two seconds of frames decide the auto preset
// Slower than this, a lower preset cannot wait for the next pause. A phone is held at 30 on purpose; on a
// computer 30 or less is slow enough that one short hitch is the better deal.
const UNPLAYABLE_MS = { mobile: 60, desktop: 30 };
const MENU_FPS = 30;         // the menu covers the city; the phone may cool down meanwhile
const SETTLE_MS = 2000;      // frames after a pause, a door or a hidden page do not count
const SLOW_SCREEN_MS = 30;   // a screen this slow is held back by the device, as in a phone's power saving mode
const MAX_PROBES = 2;        // per visit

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
  const hints = readHints(), { mobile } = hints;
  const unplayable = mobile ? UNPLAYABLE_MS.mobile : UNPLAYABLE_MS.desktop;
  const nogl = /[?&]nogl\b/.test(search);
  const mayProbe = !fixed && !nogl && (!webdriver || /[?&]probe=1\b/.test(search));
  const dyn = createDynamicResolution(mobile ? { min: 0.8, floor: 0.6 } : {});
  let own = fixed ? {} : readCustom(storage);                    // the player's choices under Advanced
  const dynamic = () => settings.dynamic && !fixed && !own.scale;
  dyn.enabled = dynamic();
  let renderer = null, camera = null, scene = null, look = null, playing = false, peds = null, gpu = 'unknown', chip = classifyGpu(gpu);
  let base = presetFor(settings.choice === 'auto' ? settings.autoPreset || 'medium' : settings.choice);   // as chosen
  let full = base, preset = base;                                // with the player's choices, and with trims
  let record = readAuto(null);                                   // what this device showed before
  let warm = settings.choice === 'auto' && !settings.autoPreset && !fixed ? { frames: 0, start: 0, ms: [] } : null;
  // Tests and the benchmark count frames, so they get every one.
  const pacer = webdriver || fixed || nogl ? null : createPacer();
  const gate = createCoverGate();
  const governor = createGovernor({ dyn, dynamic, onChange: governed });
  let covered = false, picked = null;      // picked: a preset waiting for the menu
  let probe = null, probes = 0, probeScale = null, probeFrom = null, menuOpen = false, warming = 0;
  let started = false, inRoom = false, lost = false, capped = false, frames = 0;
  let guard = null, playerChanged = false;
  const built = { cars: null, peds: null };                      // the crowd the scene was made with
  const listeners = new Set();
  const notify = () => listeners.forEach(fn => fn(api));
  const isAuto = () => settings.choice === 'auto' && !fixed;
  const hidden = () => typeof document === 'object' && document.hidden;

  function remember(change) {
    record = { ...record, ...change };
    writeAuto(storage, { gpu, ...record });
  }
  function applyPixelRatio() {
    if (!renderer) return;
    const cssPixels = innerWidth * innerHeight / 1e6;
    const scale = probeScale ?? (own.scale ? own.scale / 100 : dyn.scale);
    renderer.setPixelRatio(pixelRatio(baseRatio(innerWidth, devicePixelRatio, base.id), base, scale, { mobile, cssPixels }));
    renderer.setSize(innerWidth, innerHeight);
    gate.wake();
  }
  // What the governor takes away for a while. It leaves alone what the player asked for.
  function applyTrims() {
    const crowd = governor.trims.includes('crowd'), effects = governor.trims.includes('effects');
    preset = crowd ? Object.freeze({ ...full, pedHide: full.pedHide * 0.75, pedFullRate: full.pedFullRate * 0.6 }) : full;
    look?.setTrim({ mirror: effects && !own.glow, shadow: effects && !own.shadow, rain: effects, videos: effects, reach: crowd });
    if (peds) { peds.hideDistance = preset.pedHide; peds.fullRateDistance = preset.pedFullRate; }
  }
  // Everything that can change without rebuilding the scene.
  function applyLive() {
    full = applyOverrides(base, own);
    if (camera) { camera.far = full.far; camera.updateProjectionMatrix(); }
    if (scene?.fog) { scene.fog.near = full.fogNear; scene.fog.far = full.fogFar; }
    look?.applyPreset(full);
    applyTrims();
    applyPixelRatio();
    notify();
  }
  function aim() {
    const slowScreen = pacer?.gapMs >= SLOW_SCREEN_MS;
    return slowScreen ? 30 : own.fps ? Number(own.fps) : isAuto() ? record.fps : 60;
  }
  let aimed = 60;
  function startGovernor() {
    aimed = aim();
    governor.begin({ auto: isAuto(), lowEnd: isLowEnd(base.id), mayHalve: mobile && !own.fps, paced: own.fps === '60', fps: aimed });
    dyn.enabled = dynamic();
  }
  function use(id) {
    base = presetFor(id);
    picked = null;
    startGovernor();
    applyLive();
    if (covered && menuOpen) prewarm();
  }
  function governed(kind) {
    if (kind === 'tier') {
      const lower = stepPreset(base.id, -1);
      if (lower === base.id) return;
      remember({ preset: lower });
      picked = lower;                      // a new preset compiles everything again: better behind the menu, see hurry()
    } else applyTrims();
    notify();
  }

  // A lower preset is waiting for a pause, but play is too slow to wait for one.
  function hurry(now) {
    if (!picked || !(dyn.typical > unplayable) || PRESET_ORDER.indexOf(picked) >= PRESET_ORDER.indexOf(base.id)) return;
    use(picked);
    governor.hold(SETTLE_MS, now);                    // the new shaders compile now
  }

  // Shaders are made ready behind the menu, so that nothing hitches when it first comes into view.
  async function prewarm() {
    if (nogl || !look || lost) return;
    warming++;
    try { await look.prewarm(camera); }
    catch (err) { console.warn('Shader warm-up skipped', err); }
    finally { warming--; }
  }

  // ---- measuring the device -------------------------------------------------------------------
  const wantsProbe = () => mayProbe && isAuto() && !record.preset && !chip.software && probes < MAX_PROBES;
  function startProbe() {
    const gl = renderer.getContext(), pixel = new Uint8Array(4);
    probes++;
    probeFrom = base.id;
    probe = createProbe({
      capMs: webdriver ? 60000 : undefined,         // a test machine without a graphics chip is that slow
      setScale(s) { probeScale = s; applyPixelRatio(); },
      finish() { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); },
      pixels: () => renderer.domElement.width * renderer.domElement.height / 1e6,
    });
    notify();
  }
  function endProbe({ keep = true } = {}) {
    if (!probe) return;
    probe.cancel();
    const { result } = probe;
    probe = null;
    if (result && keep) {
      // A phone may stand upright on the menu and lie down in play: count with the long side.
      const css = innerWidth * innerHeight / 1e6, width = Math.max(innerWidth, innerHeight), sizes = {};
      for (const id of PRESET_ORDER) sizes[id] = css * pixelRatio(baseRatio(width, devicePixelRatio, id), id, 1, { mobile, cssPixels: css }) ** 2;
      const max = maxTier(chip, hints), guess = lowerPreset(guessPreset(gpu, hints), max);
      const choice = chooseQuality({ measure: result, from: probeFrom, guess, exact: chip.exact, max, mobile, sizes });
      api.lastProbe = { ...result, from: probeFrom, guess, ...choice };
      remember({ ...choice, at: Date.now() });
      settings.autoPreset = choice.preset;
      saveSettings(storage, settings);
      warm = null;
      if (choice.preset !== base.id) picked = choice.preset;     // pace() applies it while the menu is open
      else { picked = null; startGovernor(); }
    }
    notify();
  }

  const api = {
    settings, dyn, governor,
    /** Main-thread time of the last whole frame, from the perf HUD. */
    cpuMs: null,
    get preset() { return preset; },
    get gpu() { return gpu; },
    // Antialiasing is fixed when the context is made, so it follows the saved or chosen preset.
    // With the glow pass the scene is smoothed in its own target, so the screen buffer need not be.
    get antialias() { return base.antialias && !applyOverrides(base, own).look.bloom; },
    // Call once the renderer exists: the GPU string settles the boot preset.
    attach(r, cam, sc) {
      renderer = r; camera = cam; scene = sc; look = sc.userData.look ?? null;
      gpu = gpuName(r.getContext());
      chip = classifyGpu(gpu);
      if (!fixed) record = readAuto(storage, gpu);
      if (look) look.onArrive = gate.wake;
      r.domElement.addEventListener('webglcontextrestored', gate.wake);
      let id = isAuto() && record.preset || bootPreset(settings, gpu, { mobile, max: maxTier(chip, hints) });
      // The last visit ended in the middle of play without a goodbye: the phone closed the page.
      if (isAuto() && mobile && record.open) {
        const lighter = afterCrash(record, id);
        remember({ ...lighter, open: false });
        if (lighter) id = lighter.preset;
      }
      base = presetFor(id);
      if (record.preset) warm = null;
      startGovernor();
      applyLive();
      if (typeof document === 'object') document.addEventListener('visibilitychange', () => {
        if (hidden()) endProbe();
        governor.hold(SETTLE_MS, performance.now());
      });
      return preset;
    },
    attachPeds(p) { peds = p; applyLive(); },
    trafficOptions(seed) { built.cars = full.cars; return seed == null ? { count: full.cars } : { count: full.cars, seed }; },
    pedOptions(seed, cam) {
      built.peds = full.peds;
      const o = { count: full.peds, camera: cam, hideDistance: preset.pedHide, fullRateDistance: preset.pedFullRate, contactShadows: full.contactShadows };
      if (seed != null) o.seed = seed;
      return o;
    },
    resize: applyPixelRatio,
    get look() { return look; },
    /** The game tells it once per frame whether the world runs; video screens hold while it does not. */
    setPlaying(value) { playing = value; },
    /** The start screen is up. Gets shaders ready, then tests the device; PLAY never waits for either. */
    menuReady() { menuOpen = true; return prewarm(); },
    /** PLAY was pressed. */
    playStarted() { started = true; endProbe(); },
    /** Once per animation frame, before any work: false when this frame should be skipped. */
    pace(now = performance.now(), menuCovers = false) {
      if (covered && !menuCovers) {        // back in play
        endProbe();
        if (aim() !== aimed) startGovernor();
        governor.resume(now, pacer?.gapMs ?? undefined);
      }
      if (covered !== menuCovers) governor.hold(SETTLE_MS, now);
      covered = menuCovers;
      guard?.markPlaying(started && !covered);
      if (covered) {
        if (picked) use(picked);
        else if (menuOpen && !probe && !warming && !inRoom && !lost && wantsProbe() && !hidden()) startProbe();
      }
      if (!pacer) return true;
      const slow = covered && ++frames % 30 === 0 ? pacer.gapMs >= SLOW_SCREEN_MS : capped;
      if (slow !== capped) { capped = slow; notify(); }
      // On a 60 Hz screen there is nothing to hold back, and a 90 Hz one would stutter at 60.
      const gap = covered ? 0 : pacer.gapMs, sixty = own.fps === '60' ? gap && gap < 15 : mobile && isAuto() && halvesTo60(gap);
      pacer.setLimit(covered ? MENU_FPS : governor.target === 30 ? 30 : sixty ? 60 : 0);
      return pacer.ready(now, covered && !probe && !gate.pending);
    },
    /** False while the opaque menu hides the city, after a few frames. */
    shouldDraw(menuCovers) { return gate.draw(menuCovers) || Boolean(probe); },
    /** Draws the city or a room with the preset's effects, or directly without them. */
    render(target, cam, options) {
      const draw = () => { if (look) look.render(target, cam, options ?? { playing }); else renderer.render(target, cam); };
      if (inRoom !== (target !== scene)) {
        inRoom = target !== scene;
        governor.hold(SETTLE_MS, performance.now());
      }
      if (!probe) { draw(); return; }
      if (inRoom) { endProbe({ keep: false }); draw(); return; }   // a room says nothing about the city
      probe.frame(draw);
      if (probe.done) endProbe();
    },
    // Per rendered frame, from the perf HUD's frame clock.
    onFrame(frameMs, now) {
      if (covered) {                       // nothing is drawn, so the time says nothing about the graphics
        if (warm?.frames) warm = { frames: 0, start: 0, ms: [] };   // a pause cut the measurement short: take a whole one later
        return;
      }
      if (warm && aimed === 60) {          // a limit of 30 says nothing about the device
        if (++warm.frames > WARMUP_SKIP) {
          if (!warm.start) warm.start = now;
          warm.ms.push(frameMs);
          if (now - warm.start >= WARMUP_MS) {
            const guess = guessPreset(gpu, { mobile });
            const median = percentile(warm.ms, 50), onTime = median > 20 && median < pacer?.gapMs * 1.08;   // a 40 Hz screen, not a slow device
            const choice = lowerPreset(onTime ? base.id : pickFromWarmup(base.id, median), maxTier(chip, hints));
            warm = null;
            settings.autoPreset = choice;
            saveSettings(storage, settings);
            api.lastWarmup = { guess, picked: choice };
            // A new preset compiles every material again: that second is better spent behind the menu.
            if (choice !== base.id) { picked = choice; if (median > unplayable) use(choice); }
          }
        }
      }
      if (fixed || !governor.frame(frameMs, api.cpuMs, now)) return;
      if (dyn.update(frameMs, now) != null) { applyPixelRatio(); notify(); }
      hurry(now);
    },

    // ---- a lost context --------------------------------------------------------------------------
    /** onRestored gets { heavy, lighter }: whether the load was to blame, and whether a lower preset is on now. */
    guardContext({ canvas, onLost, onRestored, onGiveUp }) {
      guard = createContextGuard({
        canvas, onGiveUp,
        remember(open) { if (isAuto() && mobile) remember({ open }); },
        onLost(info) { lost = true; endProbe({ keep: false }); onLost?.(info); },
        onRestored({ heavy }) {
          lost = false;
          governor.hold(SETTLE_MS, performance.now());
          const next = heavy && isAuto() ? afterCrash(record, base.id) : null;
          if (next) { remember(next); use(next.preset); }
          onRestored?.({ heavy, lighter: Boolean(next) });
        },
      });
      return guard;
    },

    // ---- the player's choices --------------------------------------------------------------------
    get status() {
      const waiting = wantsProbe() && !probe ? (inRoom ? 'outside' : 'menu') : null;
      return {
        gpu, name: friendlyGpu(gpu), choice: settings.choice, preset, fps: capped ? 30 : governor.target,
        software: chip.software, wrongGpu: maybeWrongGpu(gpu), measured: Boolean(record.preset), probing: Boolean(probe), waiting,
        trims: governor.trims, lighter: governor.trims.length > 0 || governor.target < aimed, scale: dyn.scale, capped, started,
        dynamic: settings.dynamic, overrides: own,
        needsReload: playerChanged && built.cars != null && (built.cars !== full.cars || built.peds !== full.peds),
      };
    },
    setChoice(id) {
      endProbe({ keep: false });
      settings.choice = PRESETS[id] ? id : 'auto';
      saveSettings(storage, settings);
      warm = null;                         // the player decided
      playerChanged = true;
      use(settings.choice === 'auto' ? record.preset || bootPreset(settings, gpu, { mobile, max: maxTier(chip, hints) }) : settings.choice);
    },
    setOverride(key, value) {
      own = { ...own };
      if (value === 'auto') delete own[key]; else own[key] = value;
      saveCustom(storage, own);
      if (key === 'crowd') playerChanged = true;
      if (key === 'fps') { startGovernor(); applyTrims(); notify(); return; }
      endProbe({ keep: false });
      dyn.enabled = dynamic();
      applyLive();
      if (covered && menuOpen && (key === 'shadow' || key === 'glow')) prewarm();
    },
    setDynamic(on) {
      settings.dynamic = on;
      dyn.enabled = dynamic();
      if (!dyn.enabled) dyn.reset();
      saveSettings(storage, settings);
      applyPixelRatio();
      notify();
    },
    /** Everything under Advanced as it came. */
    resetOverrides() {
      own = own.fps ? { fps: own.fps } : {};
      saveCustom(storage, own);
      endProbe({ keep: false });
      api.setDynamic(true);
      applyLive();
      if (covered && menuOpen) prewarm();
    },
    /** "Test my device again". */
    retest() {
      endProbe({ keep: false });
      probes = 0;
      settings.autoPreset = null;
      remember({ preset: null, fps: 60, at: 0, drops: 0 });
      api.setChoice('auto');
    },
    /** The Graphics box. reload: how to load the page again without losing progress. */
    bindUI(root, options = {}) {
      if (!root) return;
      const panel = createGraphicsPanel({ root, gfx: api, ...options });
      listeners.add(() => panel.update());
    },
  };
  return api;
}

function safeStorage() {
  try { return window.localStorage; } catch { return null; }
}
export { PRESETS };
