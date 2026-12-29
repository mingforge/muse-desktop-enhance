'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shell', {
  getState: () => ipcRenderer.invoke('shell:get-state'),
  toggleAutoApprove: () => ipcRenderer.invoke('shell:toggle-auto-approve'),
  openTheme: () => ipcRenderer.invoke('shell:open-theme'),
  reload: () => ipcRenderer.invoke('shell:reload'),
  minimize: () => ipcRenderer.invoke('shell:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('shell:toggle-maximize'),
  close: () => ipcRenderer.invoke('shell:close'),
  onState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('shell:state', listener);
    return () => ipcRenderer.removeListener('shell:state', listener);
  },
  onTheme: (callback) => {
    const listener = (_event, theme) => callback(theme);
    ipcRenderer.on('shell:theme', listener);
    return () => ipcRenderer.removeListener('shell:theme', listener);
  },
  onStatus: (callback) => {
    const listener = (_event, text) => callback(text);
    ipcRenderer.on('shell:status', listener);
    return () => ipcRenderer.removeListener('shell:status', listener);
  },
});
