'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jp', {
  native: true,
  info: () => ipcRenderer.invoke('app:info'),
  disk: () => ipcRenderer.invoke('disk:usage'),
  protectList: () => ipcRenderer.invoke('protect:list'),
  scan: (opts) => ipcRenderer.invoke('scan:start', opts || {}),
  scanCancel: () => ipcRenderer.invoke('scan:cancel'),
  clean: (ids) => ipcRenderer.invoke('clean:start', ids),
  protectAdd: (p) => ipcRenderer.invoke('protect:add', p),
  protectRemove: (p) => ipcRenderer.invoke('protect:remove', p),
  memStatus: () => ipcRenderer.invoke('mem:status'),
  memClean: () => ipcRenderer.invoke('mem:clean'),
  memHistory: () => ipcRenderer.invoke('mem:history'),
  reports: () => ipcRenderer.invoke('report:list'),
  exportReport: (report) => ipcRenderer.invoke('report:export', report),
  pickDir: () => ipcRenderer.invoke('dialog:pickDir'),
  openPath: (p) => ipcRenderer.invoke('shell:openPath', p),
  win: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggleMaximize'),
    close: () => ipcRenderer.send('win:close')
  },
  onScanProgress: (cb) => {
    const h = (_e, p) => cb(p);
    ipcRenderer.on('scan:progress', h);
    return () => ipcRenderer.removeListener('scan:progress', h);
  },
  onCleanProgress: (cb) => {
    const h = (_e, p) => cb(p);
    ipcRenderer.on('clean:progress', h);
    return () => ipcRenderer.removeListener('clean:progress', h);
  },
  onMenu: (cb) => {
    const h = (_e, msg) => cb(msg);
    ipcRenderer.on('menu', h);
    return () => ipcRenderer.removeListener('menu', h);
  },
  onWinState: (cb) => {
    const h = (_e, s) => cb(s);
    ipcRenderer.on('win:state', h);
    return () => ipcRenderer.removeListener('win:state', h);
  }
});