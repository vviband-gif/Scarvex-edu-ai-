'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const apiBaseUrl =
  String(process.env.SCARVEX_API_BASE_URL || '').trim() ||
  'https://ais-pre-js26q3yckdzhok3zqhxizh-1044045998582.asia-southeast1.run.app';

contextBridge.exposeInMainWorld('__SCARVEX_API_BASE__', apiBaseUrl);

contextBridge.exposeInMainWorld('scarvexDesktop', {
  isDesktop: true,
  platform: process.platform,
  apiBaseUrl,
  getAppInfo: () => ipcRenderer.invoke('scarvex:get-app-info'),
  saveFile: (options) => ipcRenderer.invoke('scarvex:save-file', options),
  openFile: (options) => ipcRenderer.invoke('scarvex:open-file', options),
  notify: (payload) => ipcRenderer.invoke('scarvex:notify', payload),
  toggleFullscreen: () => ipcRenderer.invoke('scarvex:toggle-fullscreen'),
  checkForUpdates: () => ipcRenderer.invoke('scarvex:check-for-updates'),
  openExternal: (url) => ipcRenderer.invoke('scarvex:open-external', url),
});
