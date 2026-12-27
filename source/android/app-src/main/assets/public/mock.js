'use strict';
/*
 * 净盘卫士 · 演示数据桥（MockJP）
 * 仅在非 Electron 环境（浏览器验收 / 安卓 WebView）生效。
 * 所有数据为明确标注的演示数据；Windows 原生版使用真实引擎，不走此桥。
 */
(function () {
  if (window.jp && window.jp.native) return;

  const GB = 1073741824, MB = 1048576;
  const delay = (ms) => new Promise(r => setTimeout(r, ms));
  const rnd = (a, b) => a + Math.random() * (b - a);

  const state = {
    disk: { drive: 'C:', total: 237 * GB, free: 41.2 * GB },
    mem: { total: 32 * GB, avail: 6.8 * GB },
    reports: [],
    memHist: [],
    custom: [],
    scanSeq: 0
  };
  state.disk.used = state.disk.total - state.disk.free;
  state.disk.percent = Math.round(state.disk.used / state.disk.total * 1000) / 10;

  function memNow() {
    const used = state.mem.total - state.mem.avail;
    return {
      total: state.mem.total, avail: state.mem.avail, used,
      percent: Math.round(used / state.mem.total * 1000) / 10,
      source: '演示数据'
    };
  }

  const CATS = [
    { id: 'temp', name: '系统临时文件', icon: 'temp', desc: '%TEMP%、Windows\\Temp 等临时目录', base: 1.6 * GB, n: 14 },
    { id: 'browser', name: '浏览器缓存', icon: 'browser', desc: 'Chrome / Edge / Firefox 缓存（不含密码与书签）', base: 2.3 * GB, n: 9 },
    { id: 'logs', name: '系统日志与转储', icon: 'logs', desc: '事件日志、CBS/DISM 日志、崩溃转储、错误报告', base: 0.9 * GB, n: 8 },
    { id: 'update', name: 'Windows 更新残留', icon: 'update', desc: 'SoftwareDistribution\\Download 更新缓存', base: 3.1 * GB, n: 6 },
    { id: 'installer', name: '安装包残留', icon: 'installer', desc: '临时目录中超过 24 小时的 .msi/.exe 安装包', base: 1.2 * GB, n: 5 },
    { id: 'cache', name: '缓存目录', icon: 'cache', desc: '缩略图/图标缓存、着色器缓存、传递优化缓存', base: 0.7 * GB, n: 7 }
  ];
  const SAMPLE_PATHS = {
    temp: ['C:\\Users\\用户\\AppData\\Local\\Temp\\~DF3A21.tmp', 'C:\\Users\\用户\\AppData\\Local\\Temp\\chrome_installer.log', 'C:\\Windows\\Temp\\mbam-setup.tmp', 'C:\\Users\\用户\\AppData\\Local\\Temp\\{8F2C-41D9}\\cache.bin'],
    browser: ['C:\\Users\\用户\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cache\\data_2', 'C:\\Users\\用户\\AppData\\Local\\Microsoft\\Edge\\User Data\\Default\\Code Cache\\js\\index', 'C:\\Users\\用户\\AppData\\Local\\Mozilla\\Firefox\\Profiles\\x1.default\\cache2\\entries\\9E21'],
    logs: ['C:\\Windows\\System32\\winevt\\Logs\\Application.evtx', 'C:\\Windows\\Logs\\CBS\\CBS.log', 'C:\\Users\\用户\\AppData\\Local\\CrashDumps\\app.exe.1234.dmp', 'C:\\ProgramData\\Microsoft\\Windows\\WER\\ReportQueue\\Report.wer'],
    update: ['C:\\Windows\\SoftwareDistribution\\Download\\a3f9c2\\windows10.0-kb5034.cab', 'C:\\Windows\\SoftwareDistribution\\Download\\8b21e0\\update.esd'],
    installer: ['C:\\Users\\用户\\AppData\\Local\\Temp\\vs_setup_bootstrapper.exe', 'C:\\Users\\用户\\AppData\\Local\\Temp\\python-3.12.2-amd64.msi'],
    cache: ['C:\\Users\\用户\\AppData\\Local\\Microsoft\\Windows\\Explorer\\thumbcache_256.db', 'C:\\Users\\用户\\AppData\\Local\\D3DSCache\\f1e2d3.bin', 'C:\\Windows\\Prefetch\\CHROME.EXE-3A2B.pf']
  };

  function makeScan() {
    state.scanSeq++;
    const cats = CATS.map(c => {
      const items = [];
      let total = 0;
      for (let i = 0; i < c.n; i++) {
        const size = Math.round(c.base / c.n * rnd(0.4, 1.7));
        const pool = SAMPLE_PATHS[c.id];
        const p = pool[i % pool.length] + (i >= pool.length ? '.' + i : '');
        total += size;
        items.push({ id: 's' + state.scanSeq + '-' + c.id + '-' + i, category: c.id, path: p, name: p.split('\\').pop(), size, files: Math.round(rnd(1, 40)), isDir: i % 3 === 0, note: c.id === 'logs' && i === 0 ? '被占用的文件将自动跳过' : '' });
      }
      items.sort((a, b) => b.size - a.size);
      return Object.assign({}, c, { items, totalBytes: total });
    });
    const totalBytes = cats.reduce((s, c) => s + c.totalBytes, 0);
    const excluded = [
      { path: 'C:\\Users\\用户\\Documents', label: '文档', kind: 'documents', source: 'default', exists: true, bytes: 8.4 * GB, reason: '受保护的个人目录' },
      { path: 'C:\\Users\\用户\\Pictures', label: '图片', kind: 'pictures', source: 'default', exists: true, bytes: 12.7 * GB, reason: '受保护的个人目录' },
      { path: 'C:\\Users\\用户\\Videos', label: '视频', kind: 'videos', source: 'default', exists: true, bytes: 23.1 * GB, reason: '受保护的个人目录' },
      { path: 'C:\\Users\\用户\\Desktop', label: '桌面', kind: 'desktop', source: 'default', exists: true, bytes: 2.2 * GB, reason: '受保护的个人目录' },
      { path: 'C:\\Users\\用户\\Downloads', label: '下载', kind: 'downloads', source: 'default', exists: true, bytes: 15.6 * GB, reason: '受保护的个人目录' },
      { path: 'C:\\Users\\用户\\Music', label: '音乐', kind: 'music', source: 'default', exists: true, bytes: 4.3 * GB, reason: '受保护的个人目录' },
      { path: 'D:\\个人素材库', label: '自定义', kind: 'custom', source: 'custom', exists: true, bytes: 31.5 * GB, reason: '用户自定义保护目录' },
      { path: 'C:\\Windows\\System32', label: '系统核心', kind: 'system', source: 'system', exists: true, bytes: null, reason: '系统关键目录，禁止删除' }
    ];
    return {
      categories: cats, excluded,
      stats: { totalBytes, totalItems: cats.reduce((s, c) => s + c.items.length, 0), scannedFiles: 18234, elapsedMs: 2400, scannedAt: new Date().toISOString() }
    };
  }

  window.MockJP = {
    native: false,
    async info() { return { name: '净盘卫士 · 强力清理版', version: '1.0.0', portable: false, platform: 'web', dataDir: '（移动版）', electron: '' }; },
    async disk() { return Object.assign({}, state.disk); },
    async protectList() {
      const roots = [
        { path: 'C:\\Users\\用户\\Documents', label: '文档', kind: 'documents', source: 'default' },
        { path: 'C:\\Users\\用户\\Pictures', label: '图片', kind: 'pictures', source: 'default' },
        { path: 'C:\\Users\\用户\\Videos', label: '视频', kind: 'videos', source: 'default' },
        { path: 'C:\\Users\\用户\\Desktop', label: '桌面', kind: 'desktop', source: 'default' },
        { path: 'C:\\Users\\用户\\Downloads', label: '下载', kind: 'downloads', source: 'default' },
        { path: 'C:\\Users\\用户\\Music', label: '音乐', kind: 'music', source: 'default' },
        { path: 'C:\\Windows\\System32', label: '系统核心 System32', kind: 'system', source: 'system' }
      ].concat(state.custom.map(p => ({ path: p, label: '用户自定义保护目录', kind: 'custom', source: 'custom' })));
      return { custom: state.custom.slice(), roots };
    },
    async protectAdd(p) { if (p && !state.custom.includes(p)) state.custom.push(p); return state.custom.slice(); },
    async protectRemove(p) { state.custom = state.custom.filter(x => x !== p); return state.custom.slice(); },
    async scan() { await delay(1600); return makeScan(); },
    async clean(ids) {
      await delay(1800);
      const scan = makeScan();
      const selected = scan.categories.flatMap(c => c.items).filter(i => ids.includes(i.id));
      const uniq = new Map(); selected.forEach(i => uniq.set(i.path, i));
      let freed = 0; const byCat = {};
      for (const i of uniq.values()) {
        freed += i.size;
        if (!byCat[i.category]) byCat[i.category] = { bytes: 0, items: 0, files: 0 };
        byCat[i.category].bytes += i.size; byCat[i.category].items++; byCat[i.category].files += i.files;
      }
      const before = Object.assign({}, state.disk);
      state.disk.free = Math.min(state.disk.total, state.disk.free + freed);
      state.disk.used = state.disk.total - state.disk.free;
      state.disk.percent = Math.round(state.disk.used / state.disk.total * 1000) / 10;
      const after = Object.assign({}, state.disk);
      const report = {
        at: new Date().toISOString(), freedBytes: freed, deletedFiles: selected.reduce((s, i) => s + i.files, 0),
        deletedItems: selected.length, selectedCount: selected.length, failed: [],
        byCategory: byCat, diskBefore: before, diskAfter: after,
        usedDeltaBytes: before.used - after.used,
        percentDelta: Math.round((before.percent - after.percent) * 10) / 10
      };
      state.reports.unshift(report);
      return { result: { freedBytes: freed, failed: [] }, report };
    },
    async memStatus() {
      state.mem.avail = Math.max(1.2 * GB, Math.min(state.mem.total * 0.6, state.mem.avail + rnd(-0.25, 0.25) * GB));
      return memNow();
    },
    async memClean() {
      const before = memNow();
      await delay(1400);
      const freed = rnd(1.8, 3.6) * GB;
      state.mem.avail = Math.min(state.mem.total * 0.85, state.mem.avail + freed);
      const after = memNow();
      const r = { before, after, trimmed: Math.round(rnd(120, 320)), freed: before.used - after.used, percentBefore: before.percent, percentAfter: after.percent, at: new Date().toISOString() };
      state.memHist.unshift(r);
      return r;
    },
    async memHistory() { return state.memHist.slice(); },
    async reports() { return state.reports.slice(); },
    async exportReport(r) {
      const html = '<!doctype html><meta charset="utf-8"><title>净盘卫士清理报告（演示）</title><body style="font-family:sans-serif"><h1>净盘卫士清理报告（演示数据）</h1><pre>' + JSON.stringify(r, null, 2) + '</pre></body>';
      const blob = new Blob([html], { type: 'text/html' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = '净盘卫士清理报告-演示.html';
      document.body.appendChild(a); a.click(); a.remove();
      return { download: true };
    },
    async pickDir() { return null; },
    async openPath() { return ''; },
    win: { minimize() {}, toggleMaximize() {}, close() {} }
  };
})();