// Optional Electron shell for Steam. The game itself stays a static, no-build web app.
// Run from the repository root after `npm --prefix desktop install`:
//   npm run desktop
// Steamworks is optional: without the SDK (or without the Steam client) the game still runs.
const { app, BrowserWindow, ipcMain, shell, utilityProcess } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { resolveLocalAIConfig } = require('./local-ai-core.cjs');

const packaged = () => app.isPackaged;
const gameRoot = () => (packaged() ? path.join(__dirname, 'game') : path.join(__dirname, '..'));
const indexFile = () => path.join(gameRoot(), 'index.html');

// Steam overlay hooks are optional and must be installed before the app is ready.
if (process.env.NEON_STEAM_OVERLAY === '1') {
  try { require('steamworks.js').electronEnableSteamOverlay?.(); } catch { /* optional */ }
}

let steam = null;
function initSteam() {
  // Steamworks is only meaningful when Steam launched the game. Outside Steam the native
  // SteamAPI can quit the process while trying to relaunch it, so make desktop dev safe.
  // Set NEON_STEAM=1 to force initialization while testing with the Steam client open.
  const launchedBySteam = Boolean(process.env.SteamAppId || process.env.SteamGameId);
  if (process.env.NEON_NO_STEAM === '1' || (!launchedBySteam && process.env.NEON_STEAM !== '1')) return;
  try {
    const appIdFile = path.join(gameRoot(), 'steam_appid.txt');
    const appId = Number(process.env.STEAM_APP_ID || fs.readFileSync(appIdFile, 'utf8').trim()) || 480;
    // steamworks.js is an optional native dependency; a normal desktop build can omit it.
    const steamworks = require('steamworks.js');
    steam = steamworks.init(appId);
  } catch (error) {
    steam = null;
    console.warn('Steam unavailable; continuing without Steamworks:', error?.message || error);
  }
}

function createWindow(aiHandler) {
  const webPreferences = {
    preload: path.join(__dirname, 'preload.cjs'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
  };
  // Electron 45 can route the standard LanguageModel API to our local model. Keep the
  // experimental Blink surface off unless an actual model was found.
  if (aiHandler) webPreferences.enableBlinkFeatures = 'AIPromptAPI';
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: '#07071a',
    autoHideMenuBar: true,
    fullscreen: process.env.NEON_FULLSCREEN === '1',
    show: false,
    webPreferences,
  });
  if (aiHandler) win.webContents.session.registerLocalAIHandler(aiHandler);
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && (input.key === 'F11' || (input.alt && input.key === 'Enter'))) {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });
  if (process.env.NEON_DEBUG === '1') win.loadFile(indexFile(), { search: '?debug' });
  else win.loadFile(indexFile());
  return win;
}

ipcMain.handle('steam:available', () => Boolean(steam));
ipcMain.handle('steam:unlock', (_event, id) => {
  if (!steam || typeof id !== 'string' || !/^[A-Z0-9_]{1,64}$/.test(id)) return false;
  try { return steam.achievement.activate(id) !== false; } catch { return false; }
});
ipcMain.handle('steam:rich-presence', (_event, text) => {
  if (!steam || typeof text !== 'string') return false;
  try { steam.localplayer.setRichPresence('status', text.slice(0, 128)); return true; } catch { return false; }
});

let aiHandler = null;
let aiConfig = { dlcAppId: '' };

function readAiConfig() {
  let file = {};
  try { file = JSON.parse(fs.readFileSync(path.join(__dirname, 'ai-config.json'), 'utf8')); } catch { /* optional */ }
  const value = String(
    process.env.NEON_AI_DLC_APP_ID || process.env.STEAM_DLC_APP_ID || process.env.STEAM_DEPOT_MODEL || file.dlcAppId || '',
  ).trim();
  return { dlcAppId: /^\d+$/.test(value) ? value : '' };
}

function installRoot() {
  if (!app.isPackaged) return path.join(__dirname, '..');
  const exeDir = path.dirname(process.execPath);
  return process.platform === 'darwin' ? path.resolve(exeDir, '..', '..', '..') : exeDir;
}

function clearLocalAIEnv() {
  delete process.env.NEON_LOCAL_AI_ACTIVE;
  delete process.env.NEON_LOCAL_AI_NAME;
}

function startLocalAI() {
  clearLocalAIEnv();
  const config = resolveLocalAIConfig({
    env: process.env,
    resourcesPath: process.resourcesPath,
    // Development: <repo>/models. Packaged: <resources>/models (app.asar's parent).
    appPath: path.join(__dirname, '..'),
    // Free DLC depots install under the game root, so the model lands in <install>/models.
    dlcPath: path.join(installRoot(), 'models'),
  });
  if (config.requested && !config.enabled) {
    console.warn('Local AI model not found or disabled:', config.requested);
  }
  if (!config.enabled) return null;
  try {
    require.resolve('node-llama-cpp');
  } catch {
    console.warn('Local AI model found but node-llama-cpp is not installed; using scripted dialogue.');
    clearLocalAIEnv();
    return null;
  }
  if (typeof utilityProcess?.fork !== 'function') {
    console.warn('Local AI requires Electron 45 or newer; continuing with scripted dialogue.');
    clearLocalAIEnv();
    return null;
  }
  try {
    const child = utilityProcess.fork(path.join(__dirname, 'local-ai.cjs'), [], {
      env: {
        ...process.env,
        NEON_LOCAL_AI_MODEL: config.modelPath,
        NEON_LOCAL_AI_MODEL_NAME: config.modelName,
        NEON_LOCAL_AI_CONTEXT: String(config.contextSize),
        NEON_LOCAL_AI_MAX_TOKENS: String(config.maxTokens),
        NEON_LOCAL_AI_TIMEOUT_MS: String(config.timeoutMs),
      },
    });
    child.on('exit', code => {
      console.warn('Local AI handler exited:', code);
      if (aiHandler === child) { aiHandler = null; clearLocalAIEnv(); }
    });
    // The preload uses these to label the model accurately. No model path is exposed.
    process.env.NEON_LOCAL_AI_ACTIVE = '1';
    process.env.NEON_LOCAL_AI_NAME = config.modelName;
    console.log('Local AI enabled:', config.modelName, '(' + config.source + ')');
    return child;
  } catch (error) {
    console.warn('Local AI could not start; continuing with scripted dialogue:', error?.message || error);
    clearLocalAIEnv();
    return null;
  }
}

ipcMain.handle('ai:install-dlc', async () => {
  const id = aiConfig.dlcAppId;
  if (!/^\d+$/.test(id)) return false;
  try { await shell.openExternal(`steam://install/${id}`); return true; } catch { return false; }
});

app.whenReady().then(() => {
  initSteam();
  aiConfig = readAiConfig();
  process.env.NEON_AI_DLC_APP_ID = aiConfig.dlcAppId;
  aiHandler = startLocalAI();
  createWindow(aiHandler);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(aiHandler);
  });
});

app.on('before-quit', () => {
  try { aiHandler?.kill(); } catch { /* already stopped */ }
  aiHandler = null;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});