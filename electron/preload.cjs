const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
});
