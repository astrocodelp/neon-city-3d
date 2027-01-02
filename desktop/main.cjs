// Optional Electron shell for Steam. The game itself stays a static, no-build web app.
// Run from the repository root after `npm --prefix desktop install`:
//   npm run desktop
// Steamworks is optional: without the SDK (or without the Steam client) the game still runs.
const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, screen, session, shell, utilityProcess } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { resolveLocalAIConfig } = require('./local-ai-core.cjs');
const { MODELS, MODEL_ORDER } = require('./model-catalog.cjs');
const { SAVE_IDS, savePath, pathFor, readSave, writeSave, removeSave } = require('./save-file.cjs');
const {
  MIN_WIDTH, MIN_HEIGHT, wantSteamOverlay, wantFastGpu, steamAppId, isGamePage, restoreWindowState, crashLoop,
} = require('./shell-rules.cjs');
const { createModelDownload } = require('./ai-download.cjs');
const { createSteamCrew, lobbyFrom } = require('./steam-crew.cjs');
const { dlcAppId, dlcIndex, dlcState } = require('./dlc.cjs');

const packaged = () => app.isPackaged;
const gameRoot = () => (packaged() ? path.join(__dirname, 'game') : path.join(__dirname, '..'));
const indexFile = () => path.join(gameRoot(), 'index.html');

// A second copy would get empty in-memory storage and silently lose everything played in it.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

// A laptop with two graphics chips gives a page the slow one, whatever WebGL's powerPreference asks for.
if (gotLock && wantFastGpu(process.env, process.platform)) app.commandLine.appendSwitch('force_high_performance_gpu');

// Steam overlay hooks are optional and must be installed before the app is ready.
if (gotLock && wantSteamOverlay(process.env, process.platform)) {
  try { require('steamworks.js').electronEnableSteamOverlay?.(); } catch { /* optional */ }
}

let steam = null;
let steamCrew = null;
function initSteam() {
  // Steamworks is only meaningful when Steam launched the game. Outside Steam the native
  // SteamAPI can quit the process while trying to relaunch it, so make desktop dev safe.
  // Set NEON_STEAM=1 to force initialization while testing with the Steam client open.
  const launchedBySteam = Boolean(process.env.SteamAppId || process.env.SteamGameId);
  if (process.env.NEON_NO_STEAM === '1' || (!launchedBySteam && process.env.NEON_STEAM !== '1')) return;
  try {
    let fileText = '';
    try { fileText = fs.readFileSync(path.join(gameRoot(), 'steam_appid.txt'), 'utf8'); } catch { /* optional */ }
    const appId = steamAppId({ env: process.env, fileText, packaged: packaged() });
    if (!appId) { console.warn('Steam skipped: this package has no valid AppID.'); return; }
    // steamworks.js is an optional native dependency; a normal desktop build can omit it.
    const steamworks = require('steamworks.js');
    steam = steamworks.init(appId);
    steamCrew = createSteamCrew({ steam, open: openRoom, warn: console.warn,
      overlay: wantSteamOverlay(process.env, process.platform),
      byHand: async code => {
        clipboard.writeText(`Join my crew in Neon City. Room code: ${code} https://neon-city-3d-khaki.vercel.app/?room=${code}`);
        await shell.openExternal('steam://open/friends');
      } });
    steamCrew.listen();
  } catch (error) {
    steam = null; steamCrew = null;
    console.warn('Steam unavailable; continuing without Steamworks:', error?.message || error);
  }
}

const windowStateFile = () => path.join(app.getPath('userData'), 'window.json');

function loadWindowState() {
  let stored = null;
  try { stored = JSON.parse(fs.readFileSync(windowStateFile(), 'utf8')); } catch { /* first launch */ }
  const workAreas = screen.getAllDisplays().map(display => display.workArea);
  return restoreWindowState(stored, workAreas, { packaged: packaged() });
}

// Kept beside, not inside, the saves folder so Steam Cloud does not carry it to another screen.
function saveWindowState(win) {
  try {
    fs.writeFileSync(windowStateFile(), JSON.stringify({
      bounds: win.getNormalBounds(), fullscreen: win.isFullScreen(), maximized: win.isMaximized(),
    }));
  } catch (error) { console.warn('Window size not saved:', error?.message || error); }
}

let mainWindow = null;
let quitting = false;
let crashDialogOpen = false;
const crashTimes = [];

async function onRendererGone(win, details) {
  if (details?.reason === 'clean-exit' || quitting || crashDialogOpen || win.isDestroyed()) return;
  console.warn('Renderer stopped:', details?.reason, details?.exitCode);
  const buttons = crashLoop(crashTimes, Date.now()) ? ['Quit'] : ['Restart', 'Quit'];
  crashDialogOpen = true;
  let choice = 'Quit';
  try {
    const { response } = await dialog.showMessageBox(win, {
      type: 'error',
      title: 'Neon City',
      message: 'The game stopped unexpectedly.',
      detail: 'Progress up to the last save is kept.',
      buttons,
      defaultId: 0,
      cancelId: buttons.length - 1,
    });
    choice = buttons[response] || 'Quit';
  } catch { /* the window went away */ }
  crashDialogOpen = false;
  if (win.isDestroyed()) return;
  if (choice === 'Restart') { win.reload(); return; }
  saveWindowState(win);
  win.destroy();
  app.quit();
}

function loadGame(win, room = null) {
  const search = [process.env.NEON_DEBUG === '1' && 'debug', room && 'room=' + room].filter(Boolean).join('&');
  win.loadFile(indexFile(), search ? { search: '?' + search } : {});
}

// A Steam friend's invitation was accepted: their room, in the window that is open.
function openRoom(code) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  loadGame(mainWindow, code);
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow(aiHandler) {
  const webPreferences = {
    preload: path.join(__dirname, 'preload.cjs'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    spellcheck: false,
  };
  // Electron 45 can route the standard LanguageModel API to our local model. Keep the
  // experimental Blink surface off unless an actual model was found.
  if (aiHandler) webPreferences.enableBlinkFeatures = 'AIPromptAPI';
  const state = loadWindowState();
  const options = {
    ...state.bounds,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    backgroundColor: '#07071a',
    autoHideMenuBar: true,
    show: false,
    webPreferences,
  };
  // An explicit `fullscreen: false` would disable the macOS fullscreen button, so set it only when on.
  if (state.fullscreen || process.env.NEON_FULLSCREEN === '1') options.fullscreen = true;
  if (process.platform === 'linux') options.icon = path.join(gameRoot(), 'icons', 'icon-512.png');
  const win = new BrowserWindow(options);
  mainWindow = win;
  if (aiHandler) win.webContents.session.registerLocalAIHandler(aiHandler);
  win.once('ready-to-show', () => {
    if (state.maximized) win.maximize();
    win.show();
  });
  win.on('close', () => saveWindowState(win));
  win.on('closed', () => { if (mainWindow === win) mainWindow = null; });
  win.webContents.on('render-process-gone', (_event, details) => { onRendererGone(win, details); });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!isGamePage(url, indexFile()) && !(keratsini() === 'ready' && isGamePage(url, dlcIndex(installRoot())))) event.preventDefault();
  });
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && (input.key === 'F11' || (input.alt && input.key === 'Enter'))) {
      // A held key repeats; toggle once per press.
      if (!input.isAutoRepeat) win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });
  loadGame(win);
  return win;
}

// The default menu binds Ctrl+W (close) and Ctrl+R (reload), both easy to hit while playing.
function installMenu() {
  if (process.env.NEON_DEBUG === '1') return;
  Menu.setApplicationMenu(process.platform === 'darwin'
    ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }])
    : null);
}

const windowOf = event => BrowserWindow.fromWebContents(event.sender);

ipcMain.on('app:quit', event => {
  const win = windowOf(event);
  if (!win) return;
  // close(), not exit(), so the page's beforeunload save still runs. macOS would otherwise stay open.
  win.once('closed', () => app.quit());
  win.close();
});
ipcMain.on('app:toggle-fullscreen', event => {
  const win = windowOf(event);
  win?.setFullScreen(!win.isFullScreen());
});

// ---------- the Keratsini DLC ----------
const keratsiniId = () => dlcAppId({ env: process.env, file: path.join(__dirname, 'dlc-config.json') });
const keratsini = () => dlcState({ root: installRoot(), steam, appId: keratsiniId() });
ipcMain.handle('dlc:state', () => keratsini());
ipcMain.handle('dlc:open', async event => {
  const win = windowOf(event);
  if (!win) return false;
  const state = keratsini();
  if (state === 'ready') {
    steamCrew?.leave();
    try { steam?.localplayer.setRichPresence('status', 'In Keratsini'); } catch { /* optional */ }
    win.loadFile(dlcIndex(installRoot()));
    return true;
  }
  if (state !== 'store') return false;
  try { await shell.openExternal(`steam://store/${keratsiniId()}`); return true; } catch { return false; }
});
ipcMain.on('dlc:home', event => {
  const win = windowOf(event);
  if (win) loadGame(win);
});

const saveFile = () => savePath(app.getPath('userData'));
ipcMain.on('save:read', event => {
  let text = null;
  try { text = readSave(saveFile()); } catch { /* no save file */ }
  event.returnValue = text;
});
ipcMain.on('save:write', (_event, text) => {
  if (!writeSave(saveFile(), text)) console.warn('Save file not written.');
});
// Slots and older autosaves. Synchronous, so the page knows at once whether a save was kept.
const fileFor = id => pathFor(app.getPath('userData'), id);
ipcMain.on('save:read-all', event => {
  const saves = {};
  for (const id of SAVE_IDS) if (id !== 'live' && id !== 'keratsini') saves[id] = readSave(fileFor(id));
  event.returnValue = saves;
});
ipcMain.on('save:load', (event, id) => {
  const file = fileFor(id);
  event.returnValue = file ? readSave(file) : null;
});
ipcMain.on('save:store', (event, id, text) => {
  const file = fileFor(id);
  event.returnValue = !!file && writeSave(file, text);
});
ipcMain.on('save:remove', (event, id) => {
  const file = id === 'live' ? null : fileFor(id);
  event.returnValue = !!file && removeSave(file);
});

ipcMain.handle('steam:available', () => Boolean(steam));
ipcMain.handle('steam:unlock', (_event, id) => {
  if (!steam || typeof id !== 'string' || !/^[A-Z0-9_]{1,64}$/.test(id)) return false;
  try { return steam.achievement.activate(id) !== false; } catch { return false; }
});
ipcMain.handle('steam:name', () => { try { return steam ? String(steam.localplayer.getName()) : ''; } catch { return ''; } });
ipcMain.handle('steam:crew-invite', (_event, code) => (steamCrew ? steamCrew.invite(code) : false));
ipcMain.on('steam:crew-leave', () => { steamCrew?.leave(); });
ipcMain.handle('steam:rich-presence', (_event, text) => {
  if (!steam || typeof text !== 'string') return false;
  try { steam.localplayer.setRichPresence('status', text.slice(0, 128)); return true; } catch { return false; }
});

let aiHandler = null;
let aiConfig = { dlcAppIds: {}, preferredModel: '' };

function readAiConfig() {
  let file = {};
  try { file = JSON.parse(fs.readFileSync(path.join(__dirname, 'ai-config.json'), 'utf8')); } catch { /* optional */ }
  const fileIds = file && typeof file.dlcAppIds === 'object' && file.dlcAppIds ? file.dlcAppIds : {};
  const legacyFileId = typeof file?.dlcAppId === 'string' ? file.dlcAppId : '';
  const firstNumeric = (...values) => {
    for (const value of values) {
      const text = String(value || '').trim();
      if (/^\d+$/.test(text)) return text;
    }
    return '';
  };
  const dlcAppIds = {};
  for (const id of MODEL_ORDER) {
    const upper = id.toUpperCase();
    // STEAM_DLC_APP_ID / STEAM_DEPOT_MODEL / NEON_AI_DLC_APP_ID and the old single
    // dlcAppId field belonged to the original Gemma DLC; keep them as a legacy alias.
    const legacy = id === 'gemma'
      ? [process.env.NEON_AI_DLC_APP_ID, process.env.STEAM_DLC_APP_ID, process.env.STEAM_DEPOT_MODEL, legacyFileId]
      : [];
    dlcAppIds[id] = firstNumeric(process.env[`NEON_AI_DLC_APP_ID_${upper}`], fileIds[id], ...legacy);
  }
  const preferredModel = String(file?.preferredModel || '').trim().toLowerCase();
  return { dlcAppIds, preferredModel };
}

// A build with Valve's test AppID can have no DLC, so there the game downloads the same files itself.
function isTestBuild() {
  try { return ['', '480'].includes(fs.readFileSync(path.join(gameRoot(), 'steam_appid.txt'), 'utf8').trim()); } catch { return false; }
}
const downloadDir = () => path.join(app.getPath('userData'), 'models');

function aiPacksFor(dlcAppIds = {}, test = isTestBuild()) {
  const packs = [];
  for (const id of MODEL_ORDER) {
    const model = MODELS[id];
    const dlcAppId = String(dlcAppIds[id] || '');
    if (!model) continue;
    if (/^\d+$/.test(dlcAppId)) packs.push({ id, name: model.name, size: model.size, dlcAppId });
    else if (test) packs.push({ id, name: model.name, size: model.size, dlcAppId: '', download: true });
  }
  return packs;
}

function applyAiEnv() {
  const packs = aiPacksFor(aiConfig.dlcAppIds);
  process.env.NEON_AI_DLC_PACKS = JSON.stringify(packs);
  process.env.NEON_AI_DLC_APP_ID = packs[0]?.dlcAppId || '';
  if (aiConfig.preferredModel && !process.env.NEON_LOCAL_AI_PREFER) {
    process.env.NEON_LOCAL_AI_PREFER = aiConfig.preferredModel;
  }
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
    userPath: downloadDir(),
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

let aiDownload = null;
// The model is found when the game starts.
ipcMain.on('app:restart', event => {
  const win = windowOf(event);
  if (!win) return;
  win.once('closed', () => { app.relaunch(); app.quit(); });
  win.close();
});
ipcMain.handle('ai:install-dlc', async (_event, requestedId) => {
  const packs = aiPacksFor(aiConfig.dlcAppIds);
  const pack = typeof requestedId === 'string' && requestedId
    ? (packs.find(entry => entry.id === requestedId)
      || (/^\d+$/.test(requestedId) ? packs.find(entry => entry.dlcAppId === requestedId) : null)
      || null)
    : (packs[0] || null);
  if (!pack) return false;
  if (pack.download) {
    aiDownload ||= createModelDownload({ dir: downloadDir(), licenses: packaged() ? path.join(process.resourcesPath, 'licenses') : gameRoot(), tell: state => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('ai:progress', state);
    } });
    return aiDownload.start(MODELS[pack.id]);
  }
  try { await shell.openExternal(`steam://install/${pack.dlcAppId}`); return true; } catch { return false; }
});

app.on('second-instance', (_event, argv) => {
  const lobby = lobbyFrom(argv);
  if (lobby && steamCrew) steamCrew.join(lobby);
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

app.whenReady().then(() => {
  // app.quit() before ready does not stop this callback; the second copy must start nothing.
  if (!gotLock) return;
  // The game has no text to spell-check, and the checker downloads a dictionary from Google.
  if (process.platform !== 'darwin') session.defaultSession.setSpellCheckerLanguages([]);
  installMenu();
  initSteam();
  aiConfig = readAiConfig();
  applyAiEnv();
  aiHandler = startLocalAI();
  createWindow(aiHandler);
  const lobby = lobbyFrom(process.argv);
  if (lobby && steamCrew) steamCrew.join(lobby);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(aiHandler);
  });
});

app.on('before-quit', () => {
  quitting = true;
  steamCrew?.stop();
  aiDownload?.stop();
  try { aiHandler?.kill(); } catch { /* already stopped */ }
  aiHandler = null;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
