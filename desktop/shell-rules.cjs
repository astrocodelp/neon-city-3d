// Decisions the desktop shell makes, kept free of Electron so node can test them.
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const MIN_WIDTH = 800;
const MIN_HEIGHT = 600;
const DEFAULT_BOUNDS = { width: 1280, height: 800 };

// electronEnableSteamOverlay() moves the GPU into the main process, so it is on by default only
// where it is needed: a Windows launch from Steam. NEON_STEAM_OVERLAY=1 forces it, =0 stops it.
function wantSteamOverlay(env, platform) {
  if (env.NEON_STEAM_OVERLAY === '0') return false;
  if (env.NEON_STEAM_OVERLAY === '1') return true;
  return platform === 'win32' && Boolean(env.SteamAppId) && env.NEON_NO_STEAM !== '1';
}

// The fast chip on Windows laptops that have two. NEON_LOW_POWER_GPU=1 leaves the choice to Windows.
function wantFastGpu(env, platform) {
  return platform === 'win32' && env.NEON_LOW_POWER_GPU !== '1';
}

const positiveId = value => {
  const text = String(value ?? '').trim();
  return /^\d+$/.test(text) && Number(text) > 0 ? Number(text) : 0;
};

// Returns 0 when a packaged game has no valid AppID: it then skips Steam instead of using 480.
function steamAppId({ env, fileText, packaged }) {
  // A "non-Steam game" shortcut gets a made-up id with the top bit set, which is no app.
  const launched = positiveId(env.SteamAppId);
  return positiveId(env.STEAM_APP_ID) || (launched < 2 ** 31 ? launched : 0) || positiveId(fileText)
    || (packaged ? 0 : 480);
}

// Only the game's own page may replace itself (with or without a query such as ?bench).
function isGamePage(url, indexFile) {
  try {
    const target = new URL(url);
    if (target.protocol !== 'file:' || target.host !== '') return false;
    target.search = '';
    target.hash = '';
    // Compare decoded paths: Chromium and Node percent-encode [ ] ~ ^ | differently.
    return fileURLToPath(target) === path.resolve(indexFile);
  } catch { return false; }
}

const overlaps = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

// Turns the stored window state (or nothing) into what the next window should look like.
// The position is used only if it still touches a connected display.
function restoreWindowState(stored, workAreas, { packaged }) {
  if (!stored || typeof stored !== 'object') {
    return { bounds: { ...DEFAULT_BOUNDS }, fullscreen: packaged, maximized: false };
  }
  const bounds = { ...DEFAULT_BOUNDS };
  const saved = stored.bounds;
  if (saved && [saved.x, saved.y, saved.width, saved.height].every(Number.isFinite)) {
    const rounded = {
      x: Math.round(saved.x), y: Math.round(saved.y),
      width: Math.max(MIN_WIDTH, Math.round(saved.width)),
      height: Math.max(MIN_HEIGHT, Math.round(saved.height)),
    };
    if (workAreas.some(area => overlaps(rounded, area))) Object.assign(bounds, rounded);
  }
  return { bounds, fullscreen: stored.fullscreen === true, maximized: stored.maximized === true };
}

// True when the renderer has crashed twice within a minute, so restarting is not offered again.
function crashLoop(times, now) {
  times.push(now);
  while (times.length && now - times[0] > 60000) times.shift();
  return times.length >= 2;
}

module.exports = {
  MIN_WIDTH, MIN_HEIGHT, DEFAULT_BOUNDS,
  wantSteamOverlay, wantFastGpu, steamAppId, isGamePage, restoreWindowState, crashLoop,
};
