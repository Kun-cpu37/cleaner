'use strict';
/* 净盘卫士 · 渲染层逻辑（Electron 与安卓 WebView 共用） */
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const bridge = window.jp || window.MockJP;
  const isNative = !!(window.jp && window.jp.native);

  /* ---------- 图标 ---------- */
  const ICONS = {
    gauge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 14a8 8 0 1 1 16 0"/><path d="M12 14l3.5-3.5"/><path d="M4 18h16"/></svg>',
    broom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 3l-7.5 7.5"/><path d="M11.5 10.5L4 18c-1 1-1 2.5 0 3s2 .5 3 0l7.5-7.5"/><path d="M11.5 10.5l3 3"/><path d="M6 17l1.5 1.5M9 14l1.5 1.5"/></svg>',
    chip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="6" y="6" width="12" height="12" rx="2.5"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/></svg>',
    report: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 12h7M9 16h7M9 8h3"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4.5"/></svg>',
    scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="12" r="3.5"/><path d="M12 12l2.4-2.4"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4.5 13.5H11L9.5 22 19 10h-6.5z"/></svg>',
    export: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M8 8l4-4 4 4"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18.2v.3"/></svg>',
    temp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M10 4a2 2 0 0 1 4 0v9a4.5 4.5 0 1 1-4 0z"/><path d="M12 9v7"/></svg>',
    browser: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14 0 18-3-4-3-14.5 0-18z"/></svg>',
    logs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    update: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 3v4h-4"/><path d="M12 8v4l3 2"/></svg>',
    installer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>',
    cache: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg>',
    logo: '<svg viewBox="0 0 24 24" fill="none"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a84ff"/><stop offset="1" stop-color="#00c2b8"/></linearGradient></defs><path d="M12 2l8.5 3.2v6.3c0 5.4-3.7 8.7-8.5 10-4.8-1.3-8.5-4.6-8.5-10V5.2z" fill="url(#lg)"/><path d="M8.5 12.2l2.4 2.4 4.8-5" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  function fillIcons(root) {
    $$('[data-ico]', root).forEach(el => {
      const k = el.getAttribute('data-ico');
      if (ICONS[k] && !el.querySelector('svg')) el.innerHTML = ICONS[k];
    });
  }
  $('#tbLogo').innerHTML = ICONS.logo;
  fillIcons(document);

  /* ---------- 工具 ---------- */
  function fmtBytes(n) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0, v = Number(n);
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (v >= 100 || i === 0 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + ' ' + u[i];
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
  function setRing(el, pct) {
    const C = 540.35;
    el.style.strokeDashoffset = String(C * (1 - Math.min(100, Math.max(0, pct)) / 100));
  }

  /* ---------- 跟随光效 ---------- */
  let glowRaf = null;
  document.addEventListener('pointermove', (e) => {
    if (glowRaf) return;
    glowRaf = requestAnimationFrame(() => {
      glowRaf = null;
      document.documentElement.style.setProperty('--mx', e.clientX + 'px');
      document.documentElement.style.setProperty('--my', e.clientY + 'px');
      const g = e.target.closest && e.target.closest('.glowable');
      if (g) {
        const r = g.getBoundingClientRect();
        g.style.setProperty('--gx', (e.clientX - r.left) + 'px');
        g.style.setProperty('--gy', (e.clientY - r.top) + 'px');
      }
    });
  }, { passive: true });

  /* ---------- 视图切换 ---------- */
  let currentView = 'dashboard';
  function nav(view) {
    currentView = view;
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
    $$('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.view === view));
    $$('#tabbar .tab').forEach(n => n.classList.toggle('active', n.dataset.view === view));
    $('#content').scrollTop = 0;
    if (view === 'memory') refreshMem();
    if (view === 'report') loadReports();
  }
  $$('.nav-item').forEach(n => n.addEventListener('click', () => nav(n.dataset.view)));
  $$('#tabbar .tab').forEach(n => n.addEventListener('click', () => nav(n.dataset.view)));
  $('#btnGoClean').addEventListener('click', () => nav('clean'));
  $('#btnGoScan2').addEventListener('click', () => nav('clean'));

  /* ---------- 标题栏菜单 ---------- */
  $$('.menu').forEach(m => {
    m.querySelector('.menu-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const was = m.classList.contains('open');
      $$('.menu').forEach(x => x.classList.remove('open'));
      if (!was) m.classList.add('open');
    });
  });
  document.addEventListener('click', () => $$('.menu').forEach(x => x.classList.remove('open')));
  $$('.dropdown button').forEach(b => b.addEventListener('click', () => {
    $$('.menu').forEach(x => x.classList.remove('open'));
    handleAction(b.dataset.act, b.dataset);
  }));
  $('#btnMin').addEventListener('click', () => isNative && bridge.win.minimize());
  $('#btnMax').addEventListener('click', () => isNative && bridge.win.toggleMaximize());
  $('#btnClose').addEventListener('click', () => isNative && bridge.win.close());
  if (isNative && bridge.onWinState) bridge.onWinState(() => {});

  function handleAction(act, data) {
    switch (act) {
      case 'scan': nav('clean'); startScan(); break;
      case 'clean': nav('clean'); openConfirm(); break;
      case 'nav': nav(data.view); break;
      case 'refreshMem': refreshMem(); toast('内存状态已刷新'); break;
      case 'memClean': nav('memory'); memClean(); break;
      case 'protect': openProtect(); break;
      case 'exportReport': exportReport(); break;
      case 'openData': bridge.info().then(i => bridge.openPath(i.dataDir)); break;
      case 'safety': showAbout('safety'); break;
      case 'about': showAbout('about'); break;
      case 'quit': isNative && bridge.win.close(); break;
    }
  }
  if (isNative && bridge.onMenu) bridge.onMenu(msg => handleAction(msg.action, msg));

  /* ---------- 全局状态 ---------- */
  const S = { scan: null, selected: new Set(), reports: [], reportIdx: 0, protect: null, memTimer: null, appInfo: null };

  /* ---------- 初始化 ---------- */
  async function init() {
    try { S.appInfo = await bridge.info(); } catch (_) { S.appInfo = { version: '1.0.0', portable: false }; }
    $('#sideVersion').textContent = 'v' + (S.appInfo.version || '1.0.0');
    $('#sideMode').textContent = S.appInfo.portable ? '绿色免安装版' : '安装版';
    $('#sbMode').textContent = isNative ? (S.appInfo.portable ? '绿色版 · 原生' : '安装版 · 原生') : '移动版';
    if (!isNative) {
      $('#adminBadge').textContent = '演示数据';
      $('#adminBadge').style.cssText = 'color:#a05a00;background:rgba(255,159,10,.16);border-color:rgba(255,159,10,.4)';
      $('#sbDemo').hidden = false;
    }
    refreshDisk(); refreshMem(); loadProtect();
    setInterval(refreshMem, 3000);
    setInterval(refreshDisk, 15000);
  }

  async function refreshDisk() {
    const d = await bridge.disk();
    if (!d || !d.total) return;
    $('#diskPct').textContent = d.percent + '%';
    $('#diskUsed').textContent = fmtBytes(d.used);
    $('#diskFree').textContent = fmtBytes(d.free);
    $('#diskTotal').textContent = fmtBytes(d.total);
    setRing($('#diskRing'), d.percent);
    $('#diskBarFill').style.width = d.percent + '%';
    $('#diskHint').textContent = d.percent >= 90 ? 'C 盘空间紧张，建议立即执行强力清理' : d.percent >= 75 ? 'C 盘空间偏紧，可清理系统缓存释放空间' : 'C 盘空间状态良好';
    $('#sbDisk').textContent = 'C 盘 ' + d.percent + '%';
  }

  async function refreshMem() {
    const m = await bridge.memStatus();
    if (!m || !m.total) return;
    $('#memPct').textContent = m.percent + '%';
    $('#memUsed').textContent = fmtBytes(m.used);
    $('#memTotal').textContent = fmtBytes(m.total);
    $('#memAvail').textContent = fmtBytes(m.avail);
    setRing($('#memRing'), m.percent);
    $('#memBarFill').style.width = m.percent + '%';
    $('#memPctMini').textContent = m.percent + '%';
    $('#memUsedMini').textContent = fmtBytes(m.used);
    $('#memTotalMini').textContent = fmtBytes(m.total);
    $('#memAvailMini').textContent = fmtBytes(m.avail);
    setRing($('#memRingMini'), m.percent);
    $('#sbMem').textContent = '内存 ' + m.percent + '%';
    $('#memSource').textContent = '数据来源：' + (m.source === 'os' ? '系统接口' : m.source) + ' · 每 3 秒刷新';
  }

  async function loadProtect() {
    S.protect = await bridge.protectList();
    const n = S.protect.roots.length;
    $('#sideProtectCount').textContent = n + ' 个受保护目录';
    $('#sbProtect').textContent = '保护目录 ' + n;
    const kinds = { documents: '文档', pictures: '图片', videos: '视频', desktop: '桌面', downloads: '下载', music: '音乐' };
    const chips = $('#dashProtectChips'); chips.innerHTML = '';
    const seen = new Set();
    for (const r of S.protect.roots) {
      const label = kinds[r.kind];
      if (!label || seen.has(label)) continue;
      seen.add(label);
      const c = document.createElement('span');
      c.className = 'pchip'; c.innerHTML = ICONS.shield + esc(label) + '目录';
      chips.appendChild(c);
    }
    const custom = S.protect.custom.length;
    if (custom) { const c = document.createElement('span'); c.className = 'pchip'; c.innerHTML = ICONS.shield + '自定义保护 ×' + custom; chips.appendChild(c); }
  }

  /* ---------- 扫描 ---------- */
  let scanning = false;
  async function startScan() {
    if (scanning) return;
    scanning = true;
    nav('clean');
    $('#scanIdle').hidden = true; $('#scanResult').hidden = true; $('#scanProgress').hidden = false;
    $('#sbState').textContent = '扫描中'; $('#sbDot').className = 'dot busy';
    $('#btnScanDash').disabled = true;
    let fileCount = 0;
    const off = isNative && bridge.onScanProgress ? bridge.onScanProgress(p => {
      if (p.phase === 'target') $('#scanPhase').textContent = '正在扫描：' + p.label;
      else if (p.phase === 'protected') $('#scanPhase').textContent = '正在核验受保护目录：' + p.label;
      $('#scanPbar').style.width = Math.min(96, 8 + fileCount / 400) + '%';
    }) : null;
    const mockTick = !isNative ? setInterval(() => { fileCount += 300; $('#scanCount').textContent = '已枚举 ' + fileCount + ' 个文件'; }, 200) : null;
    const result = await bridge.scan({ includeInstaller: $('#optInstaller').checked });
    if (mockTick) clearInterval(mockTick);
    if (off) off();
    scanning = false;
    $('#btnScanDash').disabled = false;
    $('#scanProgress').hidden = true;
    $('#sbDot').className = 'dot ok';
    if (!result || result.error || result.busy) {
      $('#scanIdle').hidden = false;
      $('#sbState').textContent = '就绪';
      toast(result && result.error ? '扫描失败：' + result.error : '扫描忙，请稍后');
      return;
    }
    S.scan = result;
    S.selected = new Set(result.categories.flatMap(c => c.items.map(i => i.id)));
    renderScan();
    $('#sbState').textContent = '就绪';
    $('#sbScan').textContent = '上次扫描 ' + new Date(result.stats.scannedAt).toLocaleTimeString('zh-CN') + ' · ' + result.stats.totalItems + ' 项';
    $('#navCleanDot').hidden = false;
    toast('扫描完成：发现 ' + result.stats.totalItems + ' 个可清理项，共 ' + fmtBytes(result.stats.totalBytes));
  }
  $('#btnScan').addEventListener('click', startScan);
  $('#btnScanDash').addEventListener('click', startScan);
  $('#btnRescan').addEventListener('click', startScan);

  function renderScan() {
    const r = S.scan;
    $('#scanResult').hidden = false;
    const list = $('#catList'); list.innerHTML = '';
    for (const c of r.categories) {
      const card = document.createElement('div');
      card.className = 'glass card cat-card glowable';
      const selInCat = c.items.filter(i => S.selected.has(i.id));
      card.innerHTML =
        '<div class="cat-head">' +
        '<label class="row-check cat-check glowable"><input type="checkbox" ' + (selInCat.length === c.items.length && c.items.length ? 'checked' : '') + '><i></i></label>' +
        '<span class="cat-ico ' + c.id + '">' + (ICONS[c.icon] || ICONS.cache) + '</span>' +
        '<div class="cat-meta"><b>' + esc(c.name) + '</b><span>' + esc(c.desc) + '</span></div>' +
        '<div class="cat-size"><b>' + fmtBytes(c.totalBytes) + '</b><span>' + c.items.length + ' 项</span></div>' +
        '<svg class="cat-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>' +
        '</div><div class="cat-items"></div>';
      const box = card.querySelector('.cat-items');
      for (const it of c.items) {
        const row = document.createElement('div');
        row.className = 'item-row';
        row.innerHTML =
          '<label class="row-check glowable"><input type="checkbox" data-id="' + it.id + '" ' + (S.selected.has(it.id) ? 'checked' : '') + '><i></i></label>' +
          '<span class="item-path" title="' + esc(it.path) + '">' + esc(it.path) + '</span>' +
          (it.note ? '<span class="item-note" title="' + esc(it.note) + '">' + esc(it.note) + '</span>' : '') +
          '<span class="item-size">' + fmtBytes(it.size) + '</span>';
        row.querySelector('input').addEventListener('change', (e) => {
          e.target.checked ? S.selected.add(it.id) : S.selected.delete(it.id);
          syncSelection();
        });
        box.appendChild(row);
      }
      card.querySelector('.cat-head').addEventListener('click', (e) => {
        if (e.target.closest('.row-check')) return;
        card.classList.toggle('closed');
      });
      card.querySelector('.cat-check input').addEventListener('change', (e) => {
        for (const it of c.items) e.target.checked ? S.selected.add(it.id) : S.selected.delete(it.id);
        $$('.cat-items input', card).forEach(i => i.checked = e.target.checked);
        syncSelection();
      });
      list.appendChild(card);
    }
    // 受保护分区
    const ex = $('#excludedList'); ex.innerHTML = '';
    for (const e of r.excluded) {
      const row = document.createElement('div');
      row.className = 'ex-row';
      row.innerHTML = ICONS.shield +
        '<span class="ex-path" title="' + esc(e.path) + '">' + esc(e.path) + '</span>' +
        '<span class="ex-reason">' + esc(e.reason) + (e.source === 'registry-redirect' ? ' · 已识别自定义路径' : '') + '</span>' +
        '<span class="ex-size">' + (e.partial ? '未完整统计' : e.bytes !== null ? fmtBytes(e.bytes) : '系统目录') + '</span>';
      ex.appendChild(row);
    }
    syncSelection();
    updateDashScan();
  }

  function syncSelection() {
    if (!S.scan) return;
    let n = 0, bytes = 0;
    const seenPath = new Set();
    for (const c of S.scan.categories) for (const it of c.items) {
      if (S.selected.has(it.id)) {
        n++;
        const k = it.path.toLowerCase();
        if (!seenPath.has(k)) { seenPath.add(k); bytes += it.size; }
      }
    }
    $('#selCount').textContent = n;
    $('#selSize').textContent = fmtBytes(bytes);
    const total = S.scan.categories.reduce((s, c) => s + c.items.length, 0);
    $('#checkAll').checked = n === total && total > 0;
    $('#btnClean').disabled = n === 0;
    // 类别勾选态
    $$('#catList .cat-card').forEach((card, ci) => {
      const c = S.scan.categories[ci];
      const sel = c.items.filter(i => S.selected.has(i.id)).length;
      card.querySelector('.cat-check input').checked = sel === c.items.length && c.items.length > 0;
    });
  }
  $('#checkAll').addEventListener('change', (e) => {
    if (!S.scan) return;
    S.selected = new Set(e.target.checked ? S.scan.categories.flatMap(c => c.items.map(i => i.id)) : []);
    $$('#catList input[data-id]').forEach(i => i.checked = e.target.checked);
    syncSelection();
  });

  function updateDashScan() {
    if (!S.scan) return;
    $('#dashCleanable').textContent = fmtBytes(S.scan.stats.totalBytes);
    $('#dashCleanItems').textContent = S.scan.stats.totalItems + ' 个可清理项 · 扫描耗时 ' + (S.scan.stats.elapsedMs / 1000).toFixed(1) + ' 秒';
    const chips = $('#dashCatChips'); chips.innerHTML = '';
    for (const c of S.scan.categories) {
      if (!c.items.length) continue;
      const s = document.createElement('span');
      s.className = 'chip'; s.innerHTML = esc(c.name) + ' <b>' + fmtBytes(c.totalBytes) + '</b>';
      chips.appendChild(s);
    }
  }

  /* ---------- 清理（二次确认） ---------- */
  function openConfirm() {
    if (!S.scan || S.selected.size === 0) { toast('请先扫描并勾选清理项'); return; }
    let bytes = 0; const seen = new Set(); const catSum = {};
    for (const c of S.scan.categories) for (const it of c.items) {
      if (!S.selected.has(it.id)) continue;
      const k = it.path.toLowerCase();
      if (!seen.has(k)) { seen.add(k); bytes += it.size; }
      catSum[c.name] = (catSum[c.name] || 0) + it.size;
    }
    $('#cfCount').textContent = S.selected.size;
    $('#cfSize').textContent = fmtBytes(bytes);
    const cc = $('#cfCats'); cc.innerHTML = '';
    for (const [name, b] of Object.entries(catSum)) {
      const s = document.createElement('span'); s.className = 'chip'; s.innerHTML = esc(name) + ' <b>' + fmtBytes(b) + '</b>'; cc.appendChild(s);
    }
    $('#confirmMask').hidden = false;
  }
  $('#btnClean').addEventListener('click', openConfirm);
  $('#cfCancel').addEventListener('click', () => $('#confirmMask').hidden = true);
  $('#cfOk').addEventListener('click', async () => {
    $('#confirmMask').hidden = true;
    $('#cleanMask').hidden = false;
    $('#sbState').textContent = '清理中'; $('#sbDot').className = 'dot busy';
    const ids = Array.from(S.selected);
    const off = isNative && bridge.onCleanProgress ? bridge.onCleanProgress(p => {
      $('#clPath').textContent = p.path || '';
      $('#clCount').textContent = (p.index + 1) + ' / ' + p.total;
      $('#clPbar').style.width = ((p.index + 1) / p.total * 100) + '%';
    }) : null;
    const res = await bridge.clean(ids);
    if (off) off();
    $('#cleanMask').hidden = true;
    $('#sbDot').className = 'dot ok'; $('#sbState').textContent = '就绪';
    if (!res || res.error) { toast(res && res.error ? '清理失败：' + res.error : '清理失败'); return; }
    S.scan = null; S.selected = new Set();
    $('#scanResult').hidden = true; $('#scanIdle').hidden = false;
    $('#navCleanDot').hidden = true;
    $('#dashCleanable').textContent = '未扫描'; $('#dashCleanItems').textContent = '清理完成，可重新扫描';
    $('#dashCatChips').innerHTML = '';
    await refreshDisk();
    S.reports = await bridge.reports();
    nav('report');
    toast('强力清理完成：释放 ' + fmtBytes(res.report.freedBytes));
  });

  /* ---------- 内存释放 ---------- */
  let memCleaning = false;
  async function memClean() {
    if (memCleaning) return;
    memCleaning = true;
    $('#btnMemClean').disabled = true; $('#btnMemMini').disabled = true;
    $('#btnMemClean').innerHTML = '正在释放…';
    const r = await bridge.memClean();
    memCleaning = false;
    $('#btnMemClean').disabled = false; $('#btnMemMini').disabled = false;
    $('#btnMemClean').innerHTML = ICONS.bolt + '一键释放内存';
    renderMemCompare(r);
    const hist = await bridge.memHistory();
    renderMemHistory(hist);
    refreshMem();
    toast('内存释放完成：' + fmtBytes(r.freed) + '（' + r.percentBefore + '% → ' + r.percentAfter + '%）');
  }
  $('#btnMemClean').addEventListener('click', memClean);
  $('#btnMemMini').addEventListener('click', () => { nav('memory'); memClean(); });

  function renderMemCompare(r) {
    const box = $('#memCompare');
    box.className = '';
    box.innerHTML =
      '<div class="compare-grid">' +
      '<div class="cmp-col"><span>释放前占用</span><b>' + r.percentBefore + '%</b><span>' + fmtBytes(r.before.used) + '</span></div>' +
      '<div class="cmp-arrow">→</div>' +
      '<div class="cmp-col after"><span>释放后占用</span><b>' + r.percentAfter + '%</b><span>' + fmtBytes(r.after.used) + '</span></div>' +
      '</div>' +
      '<div class="cmp-freed">本次释放 <b>' + fmtBytes(r.freed) + '</b> · 收缩进程 ' + r.trimmed + ' 个</div>';
  }
  function renderMemHistory(hist) {
    const box = $('#memHistory');
    if (!hist || !hist.length) { box.innerHTML = '<span class="muted">暂无记录</span>'; return; }
    box.innerHTML = '';
    for (const h of hist.slice(0, 12)) {
      const row = document.createElement('div');
      row.className = 'mh-row';
      row.innerHTML = '<b>+' + fmtBytes(h.freed) + '</b><span>' + h.percentBefore + '% → ' + h.percentAfter + '%</span><span class="muted">' + new Date(h.at).toLocaleTimeString('zh-CN') + '</span>';
      box.appendChild(row);
    }
  }

  /* ---------- 报告 ---------- */
  async function loadReports() {
    S.reports = await bridge.reports();
    const empty = !S.reports || !S.reports.length;
    $('#reportEmpty').hidden = !empty;
    $('#reportBody').hidden = empty;
    if (empty) return;
    const tabs = $('#reportTabs'); tabs.innerHTML = '';
    S.reports.slice(0, 10).forEach((r, i) => {
      const b = document.createElement('button');
      b.className = 'rtab glowable' + (i === S.reportIdx ? ' active' : '');
      b.textContent = new Date(r.at).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
      b.addEventListener('click', () => { S.reportIdx = i; loadReports(); });
      tabs.appendChild(b);
    });
    renderReport(S.reports[S.reportIdx] || S.reports[0]);
  }
  const CAT_NAMES = { temp: '系统临时文件', browser: '浏览器缓存', logs: '系统日志与转储', update: 'Windows 更新残留', installer: '安装包残留', cache: '缓存目录', other: '其他' };
  function renderReport(r) {
    $('#rpFreed').textContent = fmtBytes(r.freedBytes);
    $('#rpMeta').textContent = new Date(r.at).toLocaleString('zh-CN') + ' · 删除 ' + r.deletedItems + ' 项 / ' + r.deletedFiles + ' 个文件';
    const b = r.diskBefore, a = r.diskAfter;
    $('#rpBarBefore').style.width = (b.percent || 0) + '%';
    $('#rpBarAfter').style.width = (a.percent || 0) + '%';
    $('#rpBeforeTxt').textContent = fmtBytes(b.used) + ' / ' + fmtBytes(b.total) + '（' + b.percent + '%）';
    $('#rpAfterTxt').textContent = fmtBytes(a.used) + ' / ' + fmtBytes(a.total) + '（' + a.percent + '%）';
    $('#rpDelta').textContent = '占用下降 ' + r.percentDelta + ' 个百分点 · 已用空间减少 ' + fmtBytes(Math.max(0, r.usedDeltaBytes));
    const body = $('#rpCatBody'); body.innerHTML = '';
    const entries = Object.entries(r.byCategory || {});
    const totalCat = entries.reduce((s, [, v]) => s + v.bytes, 0) || 1;
    for (const [k, v] of entries) {
      const pct = Math.round(v.bytes / totalCat * 100);
      const tr = document.createElement('tr');
      tr.innerHTML = '<td>' + esc(CAT_NAMES[k] || k) + '</td><td class="num">' + v.items + '</td><td class="num">' + v.files + '</td><td class="num">' + fmtBytes(v.bytes) + '</td><td>' + pct + '%<span class="rp-bar"><i style="width:' + pct + '%"></i></span></td>';
      body.appendChild(tr);
    }
    const failed = r.failed || [];
    $('#rpFailedCard').hidden = failed.length === 0;
    const fl = $('#rpFailedList'); fl.innerHTML = '';
    for (const f of failed.slice(0, 100)) {
      const row = document.createElement('div');
      row.className = 'fail-row';
      row.innerHTML = '<span class="mono">' + esc(f.path) + '</span><span>' + esc(f.reason) + '</span>';
      fl.appendChild(row);
    }
  }
  async function exportReport() {
    if (!S.reports.length) { toast('暂无可导出的报告'); return; }
    const r = S.reports[S.reportIdx] || S.reports[0];
    const res = await bridge.exportReport(r);
    if (res && res.path) toast('报告已导出：' + res.path);
    else if (res && res.download) toast('报告已开始下载');
  }
  $('#btnExport').addEventListener('click', exportReport);

  /* ---------- 受保护目录管理 ---------- */
  async function openProtect() {
    await loadProtect();
    const list = $('#protectList'); list.innerHTML = '';
    for (const r of S.protect.roots) {
      const row = document.createElement('div');
      row.className = 'pt-row';
      const isCustom = r.source === 'custom';
      row.innerHTML = '<span class="pt-path" title="' + esc(r.path) + '">' + esc(r.path) + '</span><span class="pt-kind">' + esc(r.label) + '</span>' +
        (isCustom ? '<button class="pt-del glowable">移除</button>' : '');
      if (isCustom) row.querySelector('.pt-del').addEventListener('click', async () => {
        await bridge.protectRemove(r.path);
        openProtect(); loadProtect();
      });
      list.appendChild(row);
    }
    $('#protectMask').hidden = false;
  }
  $('#btnProtect').addEventListener('click', openProtect);
  $('#ptClose').addEventListener('click', () => { $('#protectMask').hidden = true; loadProtect(); });
  $('#ptAdd').addEventListener('click', async () => {
    let p = null;
    if (isNative) p = await bridge.pickDir();
    else p = prompt('输入要保护的目录完整路径（如 D:\\我的素材）：');
    if (!p) return;
    await bridge.protectAdd(p);
    toast('已添加保护目录：' + p);
    openProtect(); loadProtect();
  });
  $('#sideProtect').addEventListener('dblclick', openProtect);

  /* ---------- 关于 / 安全说明 ---------- */
  function showAbout(kind) {
    const t = $('#aboutTitle'), b = $('#aboutBody');
    if (kind === 'safety') {
      t.textContent = '安全清理说明';
      b.innerHTML =
        '<b>白名单机制：</b>仅清理系统临时目录、浏览器缓存目录、日志/转储、更新缓存等明确安全的系统位置。<br>' +
        '<b>个人目录严格排除：</b>文档、图片、视频、桌面、下载、音乐（含注册表重定向的自定义路径与 OneDrive 路径）、用户自定义保护目录全程排除，并在扫描结果中独立分区展示。<br>' +
        '<b>删除前实时复检：</b>每个路径在执行前重新校验白名单与保护名单，拒绝符号链接/联接点，防止误删。<br>' +
        '<b>占用文件自动跳过：</b>正在被系统使用的文件（如事件日志）会跳过并如实记录，不会强制破坏系统。<br>' +
        '<b>内存释放原理：</b>收缩各进程工作集，将不活跃页面交还系统，安全可逆，不会关闭任何程序。';
    } else {
      t.textContent = '关于 净盘卫士';
      b.innerHTML =
        '<b>净盘卫士 · 强力清理版</b> v' + (S.appInfo.version || '1.0.0') + '<br>' +
        'C 盘强力清理 + 内存加速工具，ColorOS 风格浅色玻璃界面。<br>' +
        '运行形态：' + (isNative ? 'Windows 原生桌面应用（Electron ' + (S.appInfo.electron || '') + '）' : '安卓移动版') + '<br>' +
        '个人文件保护 · 白名单清理 · 真实测量数据。';
    }
    $('#aboutMask').hidden = false;
  }
  $('#aboutClose').addEventListener('click', () => $('#aboutMask').hidden = true);
  $$('.modal-mask').forEach(m => m.addEventListener('click', (e) => { if (e.target === m && m.id !== 'cleanMask') m.hidden = true; }));

  init();
})();