// The renderer is the normal browser game. It gets one narrow, explicit bridge and no Node
// access; every method is safe to call when Steam or the desktop shell is absent.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('neonDesktop', {
  platform: process.platform,
  steam: {
    available: () => ipcRenderer.invoke('steam:available'),
    unlock: id => ipcRenderer.invoke('steam:unlock', String(id)),
    setRichPresence: text => ipcRenderer.invoke('steam:rich-presence', String(text)),
  },
});