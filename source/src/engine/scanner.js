'use strict';
/*
 * 净盘卫士 · 智能扫描引擎（并发提速版）
 * 白名单目录 → 并发递归枚举（48 路并行 I/O）→ 生成可清理项（顶层子项粒度，含完整路径与真实占用）。
 * 所有候选在生成时即做安全断言；个人目录独立分区展示（限时统计，不阻塞扫描）。
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const P = require('./paths');

const CATEGORIES = [
  { id: 'temp', name: '系统临时文件', icon: 'temp', desc: '%TEMP%、Windows\\Temp 等临时目录' },
  { id: 'browser', name: '浏览器缓存', icon: 'browser', desc: 'Chrome / Edge / Firefox / Brave 缓存（不含密码与书签）' },
  { id: 'logs', name: '系统日志与转储', icon: 'logs', desc: '事件日志、CBS/DISM/更新日志、崩溃转储、错误报告' },
  { id: 'update', name: 'Windows 更新残留', icon: 'update', desc: 'SoftwareDistribution\\Download 更新缓存' },
  { id: 'installer', name: '安装包残留', icon: 'installer', desc: '临时目录中超过 24 小时的 .msi/.exe 安装包（不动 Windows\\Installer）' },
  { id: 'cache', name: '缓存目录', icon: 'cache', desc: '缩略图/图标/IE  legacy 缓存、着色器缓存、字体缓存、传递优化缓存' }
];

/* 并发池：限制同时在途的 I/O 操作数 */
function createPool(n) {
  let active = 0; const q = [];
  return (fn) => new Promise((res, rej) => {
    const run = () => {
      active++;
      Promise.resolve().then(fn).then(res, rej).finally(() => {
        active--;
        const nx = q.shift();
        if (nx) nx();
      });
    };
    if (active < n) run(); else q.push(run);
  });
}

async function listDirSafe(p, pool) {
  try { return await pool(() => fsp.readdir(p, { withFileTypes: true })); } catch (_) { return null; }
}
async function isLink(p, pool, isDir) {
  if (!isDir) return false; // 文件符号链接由 lstat.isSymbolicLink 判定
  try { await pool(() => fsp.readlink(p)); return true; }
  catch (e) { return e.code !== 'EINVAL' && e.code !== 'ENOENT'; }
}

/* 并发递归统计（跳过符号链接/联接点，防环）。budget 支持 cancelled 与 deadline。 */
async function measure(p, budget, pool) {
  let bytes = 0, files = 0, partial = false;
  const over = () => (budget && budget.cancelled) || (budget && budget.deadline && Date.now() > budget.deadline);
  async function walk(cur) {
    if (over()) { partial = true; return; }
    let st;
    try { st = await pool(() => fsp.lstat(cur)); } catch (_) { return; }
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) {
      if (await isLink(cur, pool, true)) return;
      const entries = await listDirSafe(cur, pool);
      if (!entries) return;
      await Promise.all(entries.map(en => walk(path.join(cur, en.name))));
    } else if (st.isFile()) {
      bytes += st.size; files++;
      if (budget) budget.scannedFiles++;
    }
  }
  await walk(p);
  return { bytes, files, partial };
}

/* 白名单根定义 */
function buildTargets(env) {
  const sysDrive = env.SystemDrive || 'C:';
  const windir = env.WINDIR || env.SystemRoot || (sysDrive + '\\Windows');
  const userProfile = env.USERPROFILE || (sysDrive + '\\Users\\' + (env.USERNAME || 'Default'));
  const local = env.LOCALAPPDATA || path.join(userProfile, 'AppData', 'Local');
  const roaming = env.APPDATA || path.join(userProfile, 'AppData', 'Roaming');
  const programData = env.ProgramData || (sysDrive + '\\ProgramData');
  const temp = env.TEMP || env.TMP || path.join(local, 'Temp');
  const t = [];
  const add = (root, category, label, opts = {}) => t.push(Object.assign({ root, category, label }, opts));

  add(temp, 'temp', '用户临时目录 %TEMP%');
  add(path.join(windir, 'Temp'), 'temp', '系统临时目录 Windows\\Temp');
  add(path.join(local, 'Temp'), 'temp', '本地应用临时目录');
  add(path.join(windir, 'System32', 'config', 'systemprofile', 'AppData', 'Local', 'Temp'), 'temp', '服务进程临时目录');

  // 浏览器缓存：仅缓存子目录，不触碰 Login Data、Bookmarks 等
  const cacheSubs = ['Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'ShaderCache', 'GrShaderCache'];
  const browsers = [
    [path.join(local, 'Google', 'Chrome', 'User Data'), 'Chrome'],
    [path.join(local, 'Google', 'Chrome SxS', 'User Data'), 'Chrome Canary'],
    [path.join(local, 'Chromium', 'User Data'), 'Chromium'],
    [path.join(local, 'Microsoft', 'Edge', 'User Data'), 'Edge'],
    [path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data'), 'Brave']
  ];
  for (const [base, brand] of browsers) add(base, 'browser', brand + ' 缓存', { profileScan: true, cacheSubs });
  const ffBase = path.join(local, 'Mozilla', 'Firefox', 'Profiles');
  add(ffBase, 'browser', 'Firefox 缓存', { profileScan: true, cacheSubs: ['cache2', 'startupCache', 'shader-cache', 'thumbnails'] });
  add(path.join(roaming, 'Mozilla', 'Firefox', 'Crash Reports'), 'browser', 'Firefox 崩溃报告');

  add(path.join(windir, 'System32', 'winevt', 'Logs'), 'logs', 'Windows 事件日志', { mode: 'files', note: '被事件日志服务占用的文件将自动跳过' });
  add(path.join(windir, 'Logs', 'CBS'), 'logs', 'CBS 组件日志');
  add(path.join(windir, 'Logs', 'DISM'), 'logs', 'DISM 日志');
  add(path.join(windir, 'Logs', 'WindowsUpdate'), 'logs', 'Windows 更新日志');
  add(path.join(windir, 'Panther'), 'logs', '安装/升级日志 Panther');
  add(path.join(windir, 'Minidump'), 'logs', '系统小型转储');
  add(path.join(windir, 'MEMORY.DMP'), 'logs', '系统完整内存转储', { singleFile: true });
  add(path.join(local, 'CrashDumps'), 'logs', '应用崩溃转储');
  add(path.join(programData, 'Microsoft', 'Windows', 'WER', 'ReportQueue'), 'logs', 'Windows 错误报告队列');
  add(path.join(programData, 'Microsoft', 'Windows', 'WER', 'ReportArchive'), 'logs', 'Windows 错误报告归档');
  add(path.join(local, 'Microsoft', 'Windows', 'WER'), 'logs', '用户错误报告');

  add(path.join(windir, 'SoftwareDistribution', 'Download'), 'update', 'Windows 更新下载缓存');
  add(path.join(programData, 'Microsoft', 'Windows', 'DeliveryOptimization', 'Cache'), 'update', '传递优化缓存', { mode: 'files' });

  add(temp, 'installer', '临时目录安装包残留', { mode: 'files', pattern: /\.(msi|msp|exe)$/i, minAgeHours: 24 });
  add(path.join(windir, 'Temp'), 'installer', '系统临时安装包残留', { mode: 'files', pattern: /\.(msi|msp|exe)$/i, minAgeHours: 24 });

  add(path.join(local, 'Microsoft', 'Windows', 'Explorer'), 'cache', '资源管理器缩略图/图标缓存', { mode: 'files', pattern: /^(thumbcache_.*|iconcache_.*)\.db$/i });
  add(path.join(local, 'IconCache.db'), 'cache', '图标缓存 IconCache.db', { singleFile: true });
  add(path.join(local, 'Microsoft', 'Windows', 'INetCache'), 'cache', 'IE/系统组件网络缓存');
  add(path.join(local, 'Microsoft', 'Windows', 'Caches'), 'cache', '系统组件缓存');
  add(path.join(local, 'D3DSCache'), 'cache', 'DirectX 着色器缓存');
  add(path.join(local, 'NVIDIA', 'DXCache'), 'cache', 'NVIDIA DX 缓存');
  add(path.join(local, 'NVIDIA', 'GLCache'), 'cache', 'NVIDIA GL 缓存');
  add(path.join(local, 'AMD', 'DxCache'), 'cache', 'AMD DX 缓存');
  add(path.join(windir, 'ServiceProfiles', 'LocalService', 'AppData', 'Local', 'FontCache'), 'cache', '字体缓存', { mode: 'files', note: '被字体服务占用的文件将自动跳过' });
  add(path.join(windir, 'Prefetch'), 'cache', '预读取缓存 Prefetch', { mode: 'files', pattern: /\.pf$/i, note: '清理后首次启动应用稍慢，属正常现象' });
  return t;
}

/**
 * 执行扫描（异步并发）。opts: { env, roots, customProtected, selfDirs, includeInstaller,
 *                   budget:{cancelled}, onProgress, concurrency }
 */
async function scan(opts = {}) {
  const env = opts.env || process.env;
  const roots = opts.roots || P.buildProtectedRoots({ env, custom: opts.customProtected, selfDirs: opts.selfDirs });
  const targets = buildTargets(env);
  const budget = opts.budget || { cancelled: false, scannedFiles: 0 };
  budget.scannedFiles = 0;
  const onProgress = opts.onProgress || (() => {});
  const pool = createPool(opts.concurrency || 48);
  const startedAt = Date.now();

  const allowRoots = [];
  const cats = CATEGORIES.map(c => Object.assign({}, c, { items: [], totalBytes: 0 }));
  const catMap = {}; for (const c of cats) catMap[c.id] = c;
  const seen = new Set();
  let idSeq = 0;
  const skipped = [];

  const pushItem = (cat, p, size, files, extra = {}) => {
    const key = cat.id + '|' + P.norm(p);
    if (seen.has(key)) return;
    const chk = P.assertSafe(p, allowRoots, roots);
    if (!chk.ok) { skipped.push({ path: p, reason: chk.reason }); return; }
    seen.add(key);
    const item = Object.assign({
      id: 'it' + (++idSeq), category: cat.id, path: p,
      name: path.basename(p), size, files, isDir: extra.isDir !== false,
      note: extra.note || cat.note || ''
    }, extra.meta ? { meta: extra.meta } : {});
    cat.items.push(item);
    cat.totalBytes += size;
  };

  for (const tg of targets) {
    if (budget.cancelled) break;
    if (tg.category === 'installer' && opts.includeInstaller === false) continue;
    onProgress({ phase: 'target', label: tg.label, root: tg.root });
    if (!tg.profileScan && !allowRoots.some(a => P.norm(a) === P.norm(tg.root))) allowRoots.push(tg.root);

    if (tg.singleFile) {
      try {
        const st = await fsp.stat(tg.root);
        if (st.isFile()) pushItem(catMap[tg.category], tg.root, st.size, 1, { isDir: false });
      } catch (_) {}
      continue;
    }

    let baseDirs = [tg.root];
    if (tg.profileScan) {
      baseDirs = [];
      const entries = (await listDirSafe(tg.root, pool)) || [];
      for (const en of entries) {
        if (!en.isDirectory()) continue;
        if (en.name === 'Default' || /^Profile \d+$/.test(en.name) || en.name === 'Guest Profile' || (tg.root.includes('Firefox') && en.name.includes('.'))) {
          baseDirs.push(path.join(tg.root, en.name));
        }
      }
      if (tg.root.includes('Crash Reports')) baseDirs = [tg.root];
    }

    for (const base of baseDirs) {
      if (budget.cancelled) break;
      const subs = tg.profileScan ? (tg.cacheSubs || []).map(s => path.join(base, s)) : [base];
      for (const dir of subs) {
        if (budget.cancelled) break;
        if (!allowRoots.some(a => P.norm(a) === P.norm(dir))) allowRoots.push(dir);
        const entries = await listDirSafe(dir, pool);
        if (!entries) continue;
        // 并发测量顶层子项
        await Promise.all(entries.map(async (en) => {
          if (budget.cancelled) return;
          const full = path.join(dir, en.name);
          if (tg.mode === 'files' || tg.pattern) {
            if (!en.isFile()) return;
            if (tg.pattern && !tg.pattern.test(en.name)) return;
            let st; try { st = await pool(() => fsp.stat(full)); } catch (_) { return; }
            if (tg.minAgeHours && (Date.now() - st.mtimeMs) < tg.minAgeHours * 3600e3) return;
            if (st.size === 0) return;
            pushItem(catMap[tg.category], full, st.size, 1, { isDir: false });
          } else {
            let isDir = en.isDirectory();
            if (isDir && await isLink(full, pool, true)) { skipped.push({ path: full, reason: '符号链接/联接点，已跳过' }); return; }
            if (!isDir) {
              let st; try { st = await pool(() => fsp.lstat(full)); } catch (_) { return; }
              if (st.isSymbolicLink()) return;
              pushItem(catMap[tg.category], full, st.size, 1, { isDir: false });
              return;
            }
            const m = await measure(full, budget, pool);
            pushItem(catMap[tg.category], full, m.bytes, m.files);
          }
        }));
      }
    }
  }

  // 排除分区：个人目录 + 自定义保护 + 关键系统目录（限时并发统计）
  const excluded = [];
  const personalKinds = ['documents', 'pictures', 'videos', 'desktop', 'downloads', 'music'];
  for (const r of roots) {
    if (!personalKinds.includes(r.kind) && r.kind !== 'custom' && r.kind !== 'profile' && r.kind !== 'system') continue;
    if (r.kind === 'system' && !/System32|WinSxS|Program Files|回收站|还原点/.test(r.label)) continue;
    let bytes = null, exists = false, partial = false;
    if (personalKinds.includes(r.kind) || r.kind === 'custom') onProgress({ phase: 'protected', label: r.label, path: r.path });
    try {
      const st = await fsp.stat(r.path);
      exists = true;
      if (st.isDirectory() && (personalKinds.includes(r.kind) || r.kind === 'custom')) {
        const m = await measure(r.path, { cancelled: false, scannedFiles: 0, deadline: Date.now() + 2500 }, pool);
        bytes = m.bytes; partial = m.partial;
      }
    } catch (_) {}
    excluded.push({
      path: r.path, label: r.label, kind: r.kind, source: r.source, exists, bytes, partial,
      reason: r.kind === 'custom' ? '用户自定义保护目录' :
        r.kind === 'system' ? '系统关键目录，禁止删除' :
        r.kind === 'profile' ? '受保护的个人目录（用户配置根）' : '受保护的个人目录'
    });
  }
  excluded.sort((a, b) => (b.bytes || 0) - (a.bytes || 0));

  for (const c of cats) c.items.sort((a, b) => b.size - a.size);
  const totalBytes = cats.reduce((s, c) => s + c.totalBytes, 0);
  const totalItems = cats.reduce((s, c) => s + c.items.length, 0);
  return {
    categories: cats, excluded, allowRoots, skipped,
    stats: {
      totalBytes, totalItems, scannedFiles: budget.scannedFiles,
      elapsedMs: Date.now() - startedAt, cancelled: !!budget.cancelled,
      scannedAt: new Date().toISOString()
    }
  };
}

module.exports = { scan, CATEGORIES, buildTargets, measure };