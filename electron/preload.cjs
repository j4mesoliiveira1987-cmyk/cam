const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mvideoDesktop', {
  isDesktop: true,
  openFolder: (folderKey) => ipcRenderer.invoke('mvideo:open-folder', folderKey),
  selectUpdateFile: () => ipcRenderer.invoke('mvideo:select-update-file'),
  applyHtmlUpdate: (htmlContent) => ipcRenderer.invoke('mvideo:apply-html-update', htmlContent),
  applyZipUpdateDialog: () => ipcRenderer.invoke('mvideo:apply-zip-dialog'),
  applyZipBase64: (base64Data, filename) => ipcRenderer.invoke('mvideo:apply-zip-base64', { base64Data, filename }),
  rollbackUpdate: () => ipcRenderer.invoke('mvideo:rollback-update'),
  reloadApp: () => ipcRenderer.invoke('mvideo:reload-app'),
  getAppInfo: () => ipcRenderer.invoke('mvideo:get-app-info'),
  testDevice: (payload) => ipcRenderer.invoke('mvideo:test-device', payload),
  getGatewayStatus: () => ipcRenderer.invoke('mvideo:gateway-status'),
  startGateway: (devices) => ipcRenderer.invoke('mvideo:start-gateway', devices),
  installGateway: (devices) => ipcRenderer.invoke('mvideo:install-gateway', devices),
  syncGatewayStreams: (devices) => ipcRenderer.invoke('mvideo:sync-gateway-streams', devices),
  startPlaybackStream: (payload) => ipcRenderer.invoke('mvideo:start-playback-stream', payload),
  getPlaybackStats: (token) => ipcRenderer.invoke('mvideo:playback-stats', token),
  listRecordings: (payload) => ipcRenderer.invoke('mvideo:list-recordings', payload),
  listRecordedDays: (payload) => ipcRenderer.invoke('mvideo:list-recorded-days', payload),
  fetchSnapshot: (payload) => ipcRenderer.invoke('mvideo:fetch-snapshot', payload),
});
