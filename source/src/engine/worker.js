'use strict';
/* 扫描/清理工作线程：保持主进程与 UI 响应 */
const { parentPort, workerData } = require('worker_threads');
const scanner = require('./scanner');
const cleaner = require('./cleaner');
const P = require('./paths');

const state = { cancelled: false };
parentPort.on('message', (m) => { if (m && m.type === 'cancel') state.cancelled = true; });

function post(type, data) { parentPort.postMessage({ type, data }); }

try {
  if (workerData.type === 'scan') {
    (async () => {
      const payload = workerData.payload || {};
      const roots = P.buildProtectedRoots({
        env: process.env,
        custom: payload.customProtected || [],
        selfDirs: payload.selfDirs || []
      });
      const result = await scanner.scan({
        roots,
        customProtected: payload.customProtected || [],
        includeInstaller: payload.includeInstaller !== false,
        budget: state,
        onProgress: (p) => post('progress', p)
      });
      post('done', result);
    })().catch(e => post('error', { message: String(e && e.stack || e) }));
  } else if (workerData.type === 'clean') {
    const payload = workerData.payload || {};
    const roots = P.buildProtectedRoots({
      env: process.env,
      custom: payload.customProtected || [],
      selfDirs: payload.selfDirs || []
    });
    const result = cleaner.clean(payload.items || [], {
      allowRoots: payload.allowRoots || [],
      roots,
      state,
      onProgress: (p) => post('progress', p)
    });
    post('done', result);
  } else {
    post('error', { message: 'unknown task' });
  }
} catch (e) {
  post('error', { message: String(e && e.stack || e) });
}