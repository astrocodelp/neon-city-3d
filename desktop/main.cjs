// Optional Electron shell for Steam. The game itself stays a static, no-build web app.
// Run from the repository root after `npm --prefix desktop install`:
//   npm run desktop
// Steamworks is optional: without the SDK (or without the Steam client) the game still runs.
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const packaged = () => app.isPackaged;
const gameRoot = () => (packaged() ? path.join(__dirname, 'game') : path.join(__dirname, '..'));
const indexFile = () => path.join(gameRoot(), 'index.html');

// Steam overlay hooks are optional and must be installed before the app is ready.
if (process.env.NEON_STEAM_OVERLAY === '1') {
  try { require('steamworks.js').electronEnableSteamOverlay?.(); } catch { /* optional */ }
}

let steam = null;
function initSteam() {
  if (process.env.NEON_NO_STEAM === '1') return;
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

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: '#07071a',
    autoHideMenuBar: true,
    fullscreen: process.env.NEON_FULLSCREEN === '1',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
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
  win.loadFile(indexFile());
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

app.whenReady().then(() => {
  initSteam();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});