'use strict';
/*
 * 净盘卫士 · 强力清理版 —— Electron 主进程
 * 原生窗口 + 菜单栏 + 状态栏数据通道；扫描/清理在 worker 线程执行。
 */
const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { Worker } = require('worker_threads');
const { execFile } = require('child_process');
const memory = require('./engine/memory');
const P = require('./engine/paths');

const APP_NAME = '净盘卫士 · 强力清理版';
let win = null;
let uiServer = null;
let scanWorker = null, cleanWorker = null;
let lastScan = null;
const memHistory = [];

/* ---------- 用户数据与设置 ---------- */
function dataDir() {
  const d = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(d, { recursive: true });
  return d;
}
function readJSON(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (_) { return fallback; }
}
function writeJSON(p, obj) {
  try { fs.writeFileSync(p, JSON.stringify(obj, null, 2), 'utf8'); } catch (_) {}
}
function settings() {
  return readJSON(path.join(dataDir(), 'settings.json'), { customProtected: [] });
}
function saveSettings(s) { writeJSON(path.join(dataDir(), 'settings.json'), s); }
function reportsFile() { return path.join(dataDir(), 'reports.json'); }

function selfDirs() {
  const dirs = [app.getAppPath(), path.dirname(process.execPath), app.getPath('userData')];
  return dirs.filter(Boolean);
}

/* ---------- 磁盘占用（真实测量） ---------- */
function diskUsage(drive) {
  return new Promise((resolve) => {
    const d = drive || process.env.SystemDrive || 'C:';
    const ps = `$d=Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='${d}'"; @{size=[double]$d.Size;free=[double]$d.FreeSpace} | ConvertTo-Json -Compress`;
    const enc = Buffer.from(ps, 'utf16le').toString('base64');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc],
      { encoding: 'utf8', windowsHide: true, timeout: 12000 }, (err, stdout) => {
        if (err) return resolve({ drive: d, total: 0, free: 0, used: 0, percent: 0, error: String(err.message || err) });
        try {
          const r = JSON.parse(String(stdout).trim());
          const total = r.size, free = r.free, used = total - free;
          resolve({ drive: d, total, free, used, percent: total ? Math.round(used / total * 1000) / 10 : 0 });
        } catch (e) { resolve({ drive: d, total: 0, free: 0, used: 0, percent: 0, error: String(e) }); }
      });
  });
}

/* ---------- worker 管理 ---------- */
function runWorker(type, payload, onProgress) {
  return new Promise((resolve, reject) => {
    const w = new Worker(path.join(__dirname, 'engine', 'worker.js'), {
      workerData: { type, payload }
    });
    if (type === 'scan') scanWorker = w; else cleanWorker = w;
    let settled = false;
    w.on('message', (m) => {
      if (m.type === 'progress') { if (onProgress) onProgress(m.data); }
      else if (m.type === 'done') { settled = true; resolve(m.data); w.terminate(); }
      else if (m.type === 'error') { settled = true; reject(new Error(m.data.message)); w.terminate(); }
    });
    w.on('error', (e) => { if (!settled) reject(e); });
    w.on('exit', () => {
      if (type === 'scan') scanWorker = null; else cleanWorker = null;
      if (!settled) reject(new Error('worker exited unexpectedly'));
    });
  });
}

/* ---------- 清理报告 ---------- */
function buildReport(scanResult, selectedIds, cleanResult, diskBefore, diskAfter) {
  const selected = [];
  for (const c of scanResult.categories) for (const it of c.items) if (selectedIds.includes(it.id)) selected.push(it);
  const byCat = {};
  for (const r of cleanResult.results) {
    if (!r.ok) continue;
    const cat = r.category || (selected.find(s => s.id === r.id) || {}).category || 'other';
    if (!byCat[cat]) byCat[cat] = { bytes: 0, items: 0, files: 0 };
    byCat[cat].bytes += r.bytes; byCat[cat].items++; byCat[cat].files += r.files || 0;
  }
  // 跨类别重叠路径只计一次释放量
  const uniq = new Map();
  for (const r of cleanResult.results) if (r.ok) uniq.set(String(r.path).toLowerCase(), r.bytes);
  let freedBytes = 0; for (const v of uniq.values()) freedBytes += v;
  const deltaPct = diskBefore.total ? Math.round((diskBefore.percent - diskAfter.percent) * 10) / 10 : 0;
  return {
    at: new Date().toISOString(),
    freedBytes,
    deletedFiles: cleanResult.deletedFiles,
    deletedItems: cleanResult.deletedItems,
    selectedCount: selected.length,
    failed: cleanResult.failed,
    byCategory: byCat,
    diskBefore, diskAfter,
    usedDeltaBytes: diskBefore.used - diskAfter.used,
    percentDelta: deltaPct
  };
}

/* ---------- 原生菜单 ---------- */
function sendMenu(msg) { if (win && !win.isDestroyed()) win.webContents.send('menu', msg); }
function buildMenu() {
  const template = [
    {
      label: '文件(&F)', submenu: [
        { label: '开始智能扫描', accelerator: 'F5', click: () => sendMenu({ action: 'scan' }) },
        { label: '一键强力清理', accelerator: 'Ctrl+Shift+C', click: () => sendMenu({ action: 'clean' }) },
        { type: 'separator' },
        { label: '导出清理报告…', click: () => sendMenu({ action: 'exportReport' }) },
        { type: 'separator' },
        { label: '退出', accelerator: 'Alt+F4', role: 'quit' }
      ]
    },
    {
      label: '视图(&V)', submenu: [
        { label: '存储仪表', accelerator: 'Ctrl+1', click: () => sendMenu({ action: 'nav', view: 'dashboard' }) },
        { label: '强力清理', accelerator: 'Ctrl+2', click: () => sendMenu({ action: 'nav', view: 'clean' }) },
        { label: '内存监控', accelerator: 'Ctrl+3', click: () => sendMenu({ action: 'nav', view: 'memory' }) },
        { label: '清理报告', accelerator: 'Ctrl+4', click: () => sendMenu({ action: 'nav', view: 'report' }) },
        { type: 'separator' },
        { label: '刷新内存状态', accelerator: 'Ctrl+R', click: () => sendMenu({ action: 'refreshMem' }) },
        { label: '开发者工具', accelerator: 'F12', role: 'toggleDevTools' }
      ]
    },
    {
      label: '工具(&T)', submenu: [
        { label: '一键释放内存', accelerator: 'Ctrl+M', click: () => sendMenu({ action: 'memClean' }) },
        { label: '管理受保护目录…', click: () => sendMenu({ action: 'protect' }) },
        { type: 'separator' },
        { label: '打开数据目录', click: () => shell.openPath(dataDir()) }
      ]
    },
    {
      label: '帮助(&H)', submenu: [
        { label: '安全清理说明', click: () => sendMenu({ action: 'safety' }) },
        { label: '关于 净盘卫士', click: () => sendMenu({ action: 'about' }) }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ---------- 窗口 ---------- */
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 980, minHeight: 640,
    title: APP_NAME,
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    backgroundColor: '#eef3fb',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });
  win.webContents.on('console-message', (_e, level, message) => {
    const tag = ['log', 'warn', 'error'][level] || 'log';
    console.log('[renderer:' + tag + ']', message);
  });
  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error('[did-fail-load]', code, desc, url);
  });
  win.once('ready-to-show', () => win.show());
  win.on('maximize', () => win.webContents.send('win:state', { maximized: true }));
  win.on('unmaximize', () => win.webContents.send('win:state', { maximized: false }));
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

/* ---------- UI 静态服务（--ui-port，供自动化验收；正常双击不启用） ---------- */
function startUiServer(port) {
  const http = require('http');
  const root = path.join(__dirname, '..', 'renderer');
  const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
  uiServer = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/') p = '/index.html';
    const file = path.join(root, path.normalize(p).replace(/^([.][.][/\\])+/, ''));
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
      res.end(buf);
    });
  });
  uiServer.on('error', (e) => { console.error('[ui-server] 启动失败（不影响主程序）:', e.message); uiServer = null; });
  uiServer.listen(port, '127.0.0.1');
}

/* ---------- IPC ---------- */
function registerIpc() {
  ipcMain.handle('app:info', () => ({
    name: APP_NAME, version: app.getVersion(), electron: process.versions.electron,
    platform: process.platform, admin: true, dataDir: dataDir(),
    portable: !fs.existsSync(path.join(path.dirname(process.execPath), 'installed.marker'))
  }));
  ipcMain.handle('disk:usage', () => diskUsage());
  ipcMain.handle('protect:list', () => {
    const s = settings();
    const roots = P.buildProtectedRoots({ env: process.env, custom: s.customProtected, selfDirs: selfDirs() });
    return { custom: s.customProtected, roots: roots.map(r => ({ path: r.path, label: r.label, kind: r.kind, source: r.source })) };
  });
  ipcMain.handle('protect:add', (_e, p) => {
    const s = settings();
    if (p && /^[a-zA-Z]:\\/.test(p) && !s.customProtected.includes(p)) { s.customProtected.push(p); saveSettings(s); }
    return s.customProtected;
  });
  ipcMain.handle('protect:remove', (_e, p) => {
    const s = settings();
    s.customProtected = s.customProtected.filter(x => x !== p);
    saveSettings(s);
    return s.customProtected;
  });
  ipcMain.handle('dialog:pickDir', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: '选择要保护的目录' });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('shell:openPath', (_e, p) => shell.openPath(String(p)));

  ipcMain.handle('scan:start', async (_e, opts) => {
    if (scanWorker) return { busy: true };
    const s = settings();
    try {
      const result = await runWorker('scan', {
        customProtected: s.customProtected, selfDirs: selfDirs(),
        includeInstaller: opts && opts.includeInstaller !== false
      }, (p) => { if (win && !win.isDestroyed()) win.webContents.send('scan:progress', p); });
      lastScan = result;
      return result;
    } catch (e) { return { error: String(e.message || e) }; }
  });
  ipcMain.handle('scan:cancel', () => { if (scanWorker) scanWorker.postMessage({ type: 'cancel' }); return true; });

  ipcMain.handle('clean:start', async (_e, ids) => {
    if (cleanWorker) return { busy: true };
    if (!lastScan) return { error: '请先执行扫描' };
    if (!Array.isArray(ids) || ids.length === 0) return { error: '未选择任何清理项' };
    const s = settings();
    const items = [];
    for (const c of lastScan.categories) for (const it of c.items) if (ids.includes(it.id)) items.push(it);
    if (items.length === 0) return { error: '所选项目已失效，请重新扫描' };
    const diskBefore = await diskUsage();
    let result;
    try {
      result = await runWorker('clean', {
        items, allowRoots: lastScan.allowRoots,
        customProtected: s.customProtected, selfDirs: selfDirs()
      }, (p) => { if (win && !win.isDestroyed()) win.webContents.send('clean:progress', p); });
    } catch (e) { return { error: String(e.message || e) }; }
    const diskAfter = await diskUsage();
    const report = buildReport(lastScan, ids, result, diskBefore, diskAfter);
    const reports = readJSON(reportsFile(), []);
    reports.unshift(report);
    writeJSON(reportsFile(), reports.slice(0, 100));
    lastScan = null; // 清理后必须重新扫描
    return { result, report };
  });

  ipcMain.handle('mem:status', () => memory.status());
  ipcMain.handle('mem:clean', async () => {
    const r = await memory.release();
    memHistory.unshift(r);
    if (memHistory.length > 50) memHistory.length = 50;
    return r;
  });
  ipcMain.handle('mem:history', () => memHistory);
  ipcMain.handle('report:list', () => readJSON(reportsFile(), []));
  ipcMain.handle('report:export', async (_e, report) => {
    const r = await dialog.showSaveDialog(win, {
      title: '导出清理报告', defaultPath: '净盘卫士清理报告.html',
      filters: [{ name: 'HTML 报告', extensions: ['html'] }]
    });
    if (r.canceled || !r.filePath) return { canceled: true };
    const html = renderReportHtml(report);
    fs.writeFileSync(r.filePath, html, 'utf8');
    return { path: r.filePath };
  });

  ipcMain.on('win:minimize', () => win && win.minimize());
  ipcMain.on('win:toggleMaximize', () => { if (!win) return; win.isMaximized() ? win.unmaximize() : win.maximize(); });
  ipcMain.on('win:close', () => win && win.close());
}

function fmtBytes(n) {
  if (n === null || n === undefined || isNaN(n)) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = Number(n);
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return v.toFixed(v >= 100 || i === 0 ? 0 : v >= 10 ? 1 : 2) + ' ' + u[i];
}
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function renderReportHtml(r) {
  const catNames = { temp: '系统临时文件', browser: '浏览器缓存', logs: '系统日志与转储', update: 'Windows 更新残留', installer: '安装包残留', cache: '缓存目录', other: '其他' };
  const rows = Object.entries(r.byCategory || {}).map(([k, v]) =>
    `<tr><td>${esc(catNames[k] || k)}</td><td>${v.items}</td><td>${v.files}</td><td>${fmtBytes(v.bytes)}</td></tr>`).join('');
  const failed = (r.failed || []).slice(0, 200).map(f => `<tr><td>${esc(f.path)}</td><td>${esc(f.reason)}</td></tr>`).join('');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>净盘卫士清理报告</title>
<style>body{font-family:"Microsoft YaHei",sans-serif;background:#f4f7fc;color:#1c2333;margin:40px;}
.card{background:#fff;border-radius:16px;padding:28px 32px;max-width:860px;margin:0 auto;box-shadow:0 8px 30px rgba(30,60,120,.08)}
h1{font-size:22px}h2{font-size:16px;margin-top:28px}table{border-collapse:collapse;width:100%;margin-top:10px}
td,th{border-bottom:1px solid #e6ecf5;padding:8px 10px;text-align:left;font-size:13px}
.big{font-size:34px;font-weight:700;color:#0a84ff}.muted{color:#7a8699;font-size:12px}</style></head><body><div class="card">
<h1>净盘卫士 · 强力清理版 — 清理报告</h1>
<p class="muted">时间：${esc(new Date(r.at).toLocaleString('zh-CN'))}</p>
<div class="big">释放空间 ${fmtBytes(r.freedBytes)}</div>
<p>删除项目 ${r.deletedItems} 个 · 文件 ${r.deletedFiles} 个 · 跳过/失败 ${(r.failed || []).length} 个</p>
<h2>分类明细</h2><table><tr><th>类别</th><th>项目数</th><th>文件数</th><th>释放大小</th></tr>${rows}</table>
<h2>C 盘占用对比</h2>
<table><tr><th></th><th>已用</th><th>占比</th></tr>
<tr><td>清理前</td><td>${fmtBytes(r.diskBefore.used)} / ${fmtBytes(r.diskBefore.total)}</td><td>${r.diskBefore.percent}%</td></tr>
<tr><td>清理后</td><td>${fmtBytes(r.diskAfter.used)} / ${fmtBytes(r.diskAfter.total)}</td><td>${r.diskAfter.percent}%</td></tr>
<tr><td>变化</td><td>${fmtBytes(r.usedDeltaBytes)}</td><td>-${r.percentDelta} 个百分点</td></tr></table>
${failed ? `<h2>跳过/失败明细（被占用或无权限，未删除）</h2><table><tr><th>路径</th><th>原因</th></tr>${failed}</table>` : ''}
<p class="muted">本报告由净盘卫士自动生成 · 个人目录（文档/图片/视频/桌面/下载等）全程受保护，未被触碰。</p>
</div></body></html>`;
}

/* ---------- 启动 ---------- */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); }
else {
  // GPU 子进程被安全软件/驱动拦截时回退软件渲染，保证应用可用
  app.on('child-process-gone', (e, details) => {
    if (details.type === 'GPU' && details.reason !== 'clean-exit') {
      app.disableHardwareAcceleration();
    }
  });
  app.commandLine.appendSwitch('disable-gpu-sandbox');
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    app.setAppUserModelId('com.jingpan.guardian');
    const portArg = process.argv.find(a => a.startsWith('--ui-port='));
    if (portArg) startUiServer(parseInt(portArg.split('=')[1], 10) || 8765);
    registerIpc();
    buildMenu();
    createWindow();
  });
  app.on('window-all-closed', () => { if (uiServer) uiServer.close(); app.quit(); });
}