const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('utsDesktop', Object.freeze({
  ollamaChat: request => ipcRenderer.invoke('uts:ollama-chat', request)
}));
