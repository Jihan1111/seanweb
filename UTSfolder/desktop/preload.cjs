const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('utsDesktop', Object.freeze({
  ollamaChat: request => ipcRenderer.invoke('uts:ollama-chat', request),
  ollamaModels: () => ipcRenderer.invoke('uts:ollama-models'),
  ollamaPull: model => ipcRenderer.invoke('uts:ollama-pull', model),
  agentStatus: () => ipcRenderer.invoke('uts:agent-status'),
  agentExecute: actions => ipcRenderer.invoke('uts:agent-execute', actions)
}));
