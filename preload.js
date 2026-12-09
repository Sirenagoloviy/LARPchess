/* LARPchess preload — exposes the update checker to the renderer */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('larpUpdates', {
  check: () => ipcRenderer.invoke('updates:check'),
  onStatus: (cb) => ipcRenderer.on('updates:status', (_e, data) => cb(data))
});
