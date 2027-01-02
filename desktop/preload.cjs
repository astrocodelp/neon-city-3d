// The renderer is the normal browser game. It gets one narrow, explicit bridge and no Node
// access; every method is safe to call when Steam or the desktop shell is absent.
const { contextBridge, ipcRenderer } = require('electron');

const active = process.env.NEON_LOCAL_AI_ACTIVE === '1';
let packs = [];
try {
  const parsed = JSON.parse(process.env.NEON_AI_DLC_PACKS || '[]');
  if (Array.isArray(parsed)) {
    packs = parsed
      .filter(pack => pack && typeof pack.id === 'string' && (pack.download === true || /^\d+$/.test(String(pack.dlcAppId || ''))))
      .map(pack => ({
        id: pack.id.slice(0, 32),
        name: String(pack.name || 'AI Pack').slice(0, 64),
        size: String(pack.size || '').slice(0, 16),
        dlcAppId: String(pack.dlcAppId),
        download: pack.download === true,
      }));
  }
} catch { packs = []; }
const dlcAppIds = Object.fromEntries(packs.filter(pack => pack.dlcAppId).map(pack => [pack.id, pack.dlcAppId]));
const legacyDlcAppId = String(process.env.NEON_AI_DLC_APP_ID || '');
const localAI = {
  local: active,
  name: String(process.env.NEON_LOCAL_AI_NAME || 'On-device AI'),
  packs,
  dlcAppIds,
  dlcAppId: packs[0]?.dlcAppId || (/^\d+$/.test(legacyDlcAppId) ? legacyDlcAppId : ''),
  // Test builds download the model themselves; both calls belong to that.
  onProgress: handler => ipcRenderer.on('ai:progress', (_event, state) => handler(state)),
  restart: () => ipcRenderer.send('app:restart'),
  install: id => ipcRenderer.invoke('ai:install-dlc', typeof id === 'string' ? id : ''),
};

contextBridge.exposeInMainWorld('neonDesktop', {
  platform: process.platform,
  ai: localAI,
  app: {
    quit: () => ipcRenderer.send('app:quit'),
    toggleFullscreen: () => ipcRenderer.send('app:toggle-fullscreen'),
  },
  save: {
    // Synchronous so the game can read it before it loads; call it once at boot.
    read: () => ipcRenderer.sendSync('save:read'),
    // Fire and forget, so it also works from beforeunload.
    write: json => ipcRenderer.send('save:write', String(json)),
    // Slots and older autosaves, all confirmed.
    readAll: () => ipcRenderer.sendSync('save:read-all'),
    load: id => ipcRenderer.sendSync('save:load', String(id)),
    store: (id, json) => ipcRenderer.sendSync('save:store', String(id), String(json)),
    remove: id => ipcRenderer.sendSync('save:remove', String(id)),
  },
  // The Keratsini DLC: 'ready', 'store' or 'none'. open() starts it or opens its Steam page.
  dlc: {
    state: () => ipcRenderer.invoke('dlc:state'),
    open: () => ipcRenderer.invoke('dlc:open'),
    home: () => ipcRenderer.send('dlc:home'),
  },
  steam: {
    available: () => ipcRenderer.invoke('steam:available'),
    unlock: id => ipcRenderer.invoke('steam:unlock', String(id)),
    name: () => ipcRenderer.invoke('steam:name'),
    // Invites Steam friends to a crew room, or stops offering it.
    inviteCrew: code => ipcRenderer.invoke('steam:crew-invite', String(code)),
    leaveCrew: () => ipcRenderer.send('steam:crew-leave'),
    setRichPresence: text => ipcRenderer.invoke('steam:rich-presence', String(text)),
  },
});