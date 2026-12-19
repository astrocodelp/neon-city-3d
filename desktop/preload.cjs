// The renderer is the normal browser game. It gets one narrow, explicit bridge and no Node
// access; every method is safe to call when Steam or the desktop shell is absent.
const { contextBridge, ipcRenderer } = require('electron');

const active = process.env.NEON_LOCAL_AI_ACTIVE === '1';
const dlcAppId = String(process.env.NEON_AI_DLC_APP_ID || '');
const localAI = {
  local: active,
  name: String(process.env.NEON_LOCAL_AI_NAME || 'Gemma 4 E2B'),
  dlcAppId: /^\d+$/.test(dlcAppId) ? dlcAppId : '',
  install: () => ipcRenderer.invoke('ai:install-dlc'),
};

contextBridge.exposeInMainWorld('neonDesktop', {
  platform: process.platform,
  ai: localAI,
  steam: {
    available: () => ipcRenderer.invoke('steam:available'),
    unlock: id => ipcRenderer.invoke('steam:unlock', String(id)),
    setRichPresence: text => ipcRenderer.invoke('steam:rich-presence', String(text)),
  },
});