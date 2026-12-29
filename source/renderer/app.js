'use strict';
/* 净盘卫士 4.0 渲染层：对接 preload 暴露的 window.jp */
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  window.addEventListener('error', (e) => {
    console.error('APP_ERROR', e.message, '@', e.filename, e.lineno + ':' + e.colno);
  });

  const CAT_ICON = { temp: '🗂️', browser: '🌐', logs: '📄', update: '⬇️', installer: '📦', cache: '🧩', other: '🗂️' };
  const CAT_NAME = {
    temp: '系统临时文件', browser: '浏览器缓存', logs: '系统日志与转储',
    update: 'Windows 更新残留', installer: '安装包残留', cache: '缓存目录', other: '其他'
  };
  const KIND_LABEL = {
    documents: '文档', pictures: '图片', videos: '视频', desktop: '桌面', downloads: '下载',
    music: '音乐', favorites: '收藏夹', contacts: '联系人', savedgames: '保存的游戏',
    searches: '搜索', links: '链接', profile: '用户配置', custom: '自定义保护',
    system: '系统关键目录', self: '程序目录'
  };

  /* ---------------- 工具 ---------------- */
  function fmtBytes(n) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0, v = Number(n);
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return v.toFixed(v >= 100 || i === 0 ? 0 : v >= 10 ? 1 : 2) + ' ' + u[i];
  }
  function fmtTime(iso) {
    try { return new Date(iso).toLocaleString('zh-CN', { hour12: false }); }
    catch (_) { return String(iso || ''); }
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function toast(msg, type) {
    const wrap = $('#toastWrap');
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(16px)'; el.style.transition = 'all .3s'; setTimeout(() => el.remove(), 320); }, 3200);
  }
  function setRing(circle, pct) {
    if (!circle) return;
    const C = 2 * Math.PI * 66;
    circle.style.strokeDasharray = C;
    circle.style.strokeDashoffset = C * (1 - Math.max(0, Math.min(100, pct)) / 100);
  }
  function setText(el, t) { if (el) el.textContent = t; }

  /* ---------------- 跟随光 ---------------- */
  document.addEventListener('pointermove', (e) => {
    document.documentElement.style.setProperty('--mx', e.clientX + 'px');
    document.documentElement.style.setProperty('--my', e.clientY + 'px');
    const t = e.target.closest && e.target.closest('.glass-card,.btn,.nav-item,.quick-btn,.cat-head,.check-row');
    if (t) {
      const r = t.getBoundingClientRect();
      t.style.setProperty('--lx', (e.clientX - r.left) + 'px');
      t.style.setProperty('--ly', (e.clientY - r.top) + 'px');
    }
  }, { passive: true });

  /* ---------------- 导航 ---------------- */
  const TITLES = { dashboard: '存储仪表', clean: '强力清理', memory: '内存监控', report: '清理报告', safety: '安全保护' };
  function switchView(view) {
    $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
    $('#pageTitle').textContent = TITLES[view] || '';
    if (view === 'report') loadReports();
    if (view === 'safety') loadProtect();
    if (view === 'memory') loadMemHistory();
  }
  $('#nav').addEventListener('click', e => {
    const b = e.target.closest('.nav-item');
    if (b) switchView(b.dataset.view);
  });
  document.addEventListener('click', e => {
    const q = e.target.closest('[data-quick]');
    if (q) {
      const v = q.dataset.quick;
      if (v === 'scan') { switchView('clean'); startScan(); }
      else if (v === 'clean') { switchView('clean'); }
      else if (v === 'mem') { switchView('memory'); releaseMem(); }
      else if (v === 'report') { switchView('report'); }
    }
  });

  /* ---------------- 磁盘 / 顶部状态 ---------------- */
  async function refreshDisk() {
    try {
      const d = await jp.disk();
      if (!d || d.error) return;
      setText($('#diskPct'), d.percent + '%');
      setText($('#diskUsed'), fmtBytes(d.used));
      setText($('#diskFree'), fmtBytes(d.free));
      setText($('#diskTotal'), fmtBytes(d.total));
      setRing($('#diskRing'), d.percent);
      setText($('#chipDisk'), 'C盘 ' + d.percent + '% · 可用 ' + fmtBytes(d.free));
      setText($('#sbDisk'), 'C盘 已用 ' + d.percent + '% · 可用 ' + fmtBytes(d.free));
      return d;
    } catch (_) {}
  }

  /* ---------------- 内存 ---------------- */
  async function refreshMem() {
    try {
      const m = await jp.memStatus();
      if (!m || m.error) return;
      setText($('#memPct'), m.percent + '%');
      setText($('#memUsed'), fmtBytes(m.used));
      setText($('#memTotal'), fmtBytes(m.total));
      setText($('#memAvail'), fmtBytes(m.avail));
      setRing($('#memRing'), m.percent);
      setText($('#chipMem'), '内存 ' + m.percent + '%');
      setText($('#sbMem'), '内存 ' + m.percent + '% · 可用 ' + fmtBytes(m.avail));
      setText($('#dashMemPct'), m.percent + '%');
      setText($('#dashMemSub'), '已用 ' + fmtBytes(m.used) + ' / ' + fmtBytes(m.total));
      return m;
    } catch (_) {}
  }
  async function releaseMem() {
    const btn = $('#memReleaseBtn');
    btn.disabled = true; btn.textContent = '正在整理工作集…';
    try {
      const r = await jp.memClean();
      if (r && r.error) { toast(r.error, 'err'); return; }
      $('#memCompareCard').hidden = false;
      setText($('#beforePct'), r.percentBefore + '%');
      setText($('#afterPct'), r.percentAfter + '%');
      setText($('#beforeUsed'), fmtBytes(r.before.used));
      setText($('#afterUsed'), fmtBytes(r.after.used));
      setText($('#freedMem'), fmtBytes(r.freed));
      setText($('#trimmedCount'), '收缩 ' + (r.trimmed || 0) + ' 个进程');
      toast('内存整理完成，占用由 ' + r.percentBefore + '% 变为 ' + r.percentAfter + '%', 'ok');
      loadMemHistory();
    } catch (e) { toast('内存释放失败：' + (e.message || e), 'err'); }
    finally { btn.disabled = false; btn.textContent = '一键释放内存'; refreshMem(); }
  }
  async function loadMemHistory() {
    const body = $('#memHistoryBody');
    try {
      const list = await jp.memHistory();
      if (!list || !list.length) { body.innerHTML = '<tr><td colspan="5" class="muted">暂无记录</td></tr>'; return; }
      body.innerHTML = list.slice(0, 20).map(r => `
        <tr>
          <td>${fmtTime(r.at)}</td>
          <td>${r.percentBefore}%（${fmtBytes(r.before.used)}）</td>
          <td>${r.percentAfter}%（${fmtBytes(r.after.used)}）</td>
          <td><b class="warm">${fmtBytes(r.freed)}</b></td>
          <td>${r.trimmed || 0} 个</td>
        </tr>`).join('');
    } catch (_) {}
  }
  $('#memReleaseBtn').addEventListener('click', releaseMem);
  $('#memRefreshBtn').addEventListener('click', refreshMem);

  /* ---------------- 扫描与清理 ---------------- */
  let scanResult = null;
  const selected = new Set();
  let scanning = false;

  function setScanProgress(show, pct, text) {
    $('#scanProgress').hidden = !show;
    if (pct != null) $('#scanFill').style.width = pct + '%';
    if (text) $('#scanText').textContent = text;
  }

  async function startScan() {
    if (scanning) return;
    scanning = true;
    selected.clear();
    $('#scanBtn').disabled = true;
    $('#cancelScanBtn').hidden = false;
    $('#cleanBar').hidden = true;
    $('#cleanEmpty').hidden = true;
    $('#catList').innerHTML = '';
    setScanProgress(true, 6, '正在准备扫描…');
    try {
      const opts = { includeInstaller: $('#includeInstaller').checked };
      let targetN = 0;
      const p = jp.onScanProgress((msg) => {
        if (!msg) return;
        if (msg.phase === 'protected') {
          setScanProgress(true, 88, '正在统计受保护目录：' + msg.label);
        } else if (msg.phase === 'target' && msg.label) {
          targetN++;
          setScanProgress(true, Math.min(80, 10 + targetN * 2), '正在扫描：' + msg.label);
        }
      });
      const result = await jp.scan(opts);
      p && p();
      if (result && result.error) { toast('扫描失败：' + result.error, 'err'); return; }
      scanResult = result;
      renderScan(result);
      setScanProgress(true, 100, '扫描完成：' + result.stats.totalItems + ' 项，共 ' + fmtBytes(result.stats.totalBytes));
      setTimeout(() => setScanProgress(false), 900);
      toast('扫描完成，发现 ' + fmtBytes(result.stats.totalBytes) + ' 可清理', 'ok');
    } catch (e) {
      toast('扫描异常：' + (e.message || e), 'err');
      setScanProgress(false);
    } finally {
      scanning = false;
      $('#scanBtn').disabled = false;
      $('#cancelScanBtn').hidden = true;
    }
  }
  $('#scanBtn').addEventListener('click', startScan);
  $('#dashScanBtn').addEventListener('click', () => { switchView('clean'); startScan(); });
  $('#cancelScanBtn').addEventListener('click', async () => {
    await jp.scanCancel();
    setScanProgress(false);
    toast('已请求取消扫描');
  });

  function renderScan(r) {
    const list = $('#catList');
    list.innerHTML = '';
    const total = r.categories.reduce((s, c) => s + c.items.length, 0);
    if (!total) {
      list.innerHTML = '<div class="empty-state"><div class="empty-ic">✅</div><div>没有发现可清理项</div><p>系统缓存已经很干净，或相关目录正在被占用。</p></div>';
    }
    r.categories.forEach(cat => {
      if (!cat.items.length) return;
      const allChecked = cat.items.every(it => selected.has(it.id));
      const card = document.createElement('div');
      card.className = 'glass-card cat-card';
      card.dataset.cat = cat.id;
      card.innerHTML = `
        <div class="cat-head">
          <input type="checkbox" class="cat-check" ${allChecked ? 'checked' : ''} aria-label="全选本类">
          <div class="cat-ic">${CAT_ICON[cat.id] || '🗂️'}</div>
          <div class="cat-main">
            <div class="cat-name">${esc(cat.name)}</div>
            <div class="cat-desc">${esc(cat.desc || '')}</div>
          </div>
          <div class="cat-size"><b>${fmtBytes(cat.totalBytes)}</b><span>${cat.items.length} 项</span></div>
          <svg class="cat-caret" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
        </div>
        <div class="cat-items"></div>`;
      const itemsBox = $('.cat-items', card);
      cat.items.slice(0, 120).forEach(it => {
        const row = document.createElement('label');
        row.className = 'check-row';
        row.innerHTML = `
          <input type="checkbox" class="item-check" data-id="${esc(it.id)}" ${selected.has(it.id) ? 'checked' : ''}>
          <div class="item-path">${esc(it.path)}${it.note ? `<span class="item-note">${esc(it.note)}</span>` : ''}</div>
          <div class="item-size">${fmtBytes(it.size)}</div>`;
        itemsBox.appendChild(row);
      });
      list.appendChild(card);
    });

    // 排除分区
    const ex = $('#excludedList');
    ex.innerHTML = '';
    $('#excludedCount').textContent = (r.excluded || []).length;
    (r.excluded || []).forEach(x => {
      const div = document.createElement('div');
      div.className = 'ex-item';
      div.innerHTML = `
        <div class="ex-path">${esc(x.path)}</div>
        <div class="ex-meta">
          <span class="ex-reason">${esc(x.reason || '受保护目录')}</span>
          <span class="ex-tag">${esc(KIND_LABEL[x.kind] || x.label || '保护')}${x.bytes != null ? ' · ' + fmtBytes(x.bytes) : ''}</span>
        </div>`;
      ex.appendChild(div);
    });

    updateSelectionBar();
    $('#navCleanBadge').hidden = false;
    $('#navCleanBadge').textContent = r.stats.totalItems;
    setText($('#dashCleanBytes'), fmtBytes(r.stats.totalBytes));
    setText($('#dashCleanSub'), r.stats.totalItems + ' 个可清理项（未勾选）');
    $('#dashCleanBtn').onclick = () => switchView('clean');
  }

  // 分类折叠 / 勾选（事件委托）
  $('#catList').addEventListener('click', (e) => {
    const head = e.target.closest('.cat-head');
    if (head && !e.target.classList.contains('cat-check')) {
      head.parentElement.classList.toggle('collapsed');
    }
  });
  $('#catList').addEventListener('change', (e) => {
    if (e.target.classList.contains('item-check')) {
      const id = e.target.dataset.id;
      if (e.target.checked) selected.add(id); else selected.delete(id);
      syncCatCheck(e.target.closest('.cat-card'));
      updateSelectionBar();
    } else if (e.target.classList.contains('cat-check')) {
      const card = e.target.closest('.cat-card');
      const cat = scanResult.categories.find(c => c.id === card.dataset.cat);
      if (!cat) return;
      cat.items.forEach(it => {
        if (e.target.checked) selected.add(it.id); else selected.delete(it.id);
      });
      $$('.item-check', card).forEach(cb => { cb.checked = e.target.checked; });
      updateSelectionBar();
    }
  });
  function syncCatCheck(card) {
    if (!card) return;
    const cat = scanResult.categories.find(c => c.id === card.dataset.cat);
    const check = $('.cat-check', card);
    if (!cat || !check) return;
    const n = cat.items.filter(it => selected.has(it.id)).length;
    check.checked = n === cat.items.length;
    check.indeterminate = n > 0 && n < cat.items.length;
  }
  $('#selectAll').addEventListener('change', (e) => {
    if (!scanResult) return;
    scanResult.categories.forEach(c => c.items.forEach(it => e.target.checked ? selected.add(it.id) : selected.delete(it.id)));
    $$('.item-check').forEach(cb => { cb.checked = e.target.checked; });
    $$('.cat-check').forEach(cb => { cb.checked = e.target.checked; cb.indeterminate = false; });
    updateSelectionBar();
  });
  $('#resetSelBtn').addEventListener('click', () => {
    selected.clear();
    $$('.item-check').forEach(cb => { cb.checked = false; });
    $$('.cat-check').forEach(cb => { cb.checked = false; cb.indeterminate = false; });
    updateSelectionBar();
  });

  function selectedItems() {
    const out = [];
    if (!scanResult) return out;
    scanResult.categories.forEach(c => c.items.forEach(it => { if (selected.has(it.id)) out.push(it); }));
    return out;
  }
  function updateSelectionBar() {
    const items = selectedItems();
    const bytes = items.reduce((s, it) => s + (it.size || 0), 0);
    $('#cleanBar').hidden = items.length === 0;
    setText($('#selCount'), items.length);
    setText($('#selBytes'), fmtBytes(bytes));
    $('#selectAll').checked = scanResult && selected.size === scanResult.stats.totalItems;
    return { count: items.length, bytes };
  }

  /* 二次确认 + 执行 */
  $('#cleanBtn').addEventListener('click', () => {
    const { count, bytes } = updateSelectionBar();
    if (!count) { toast('请先勾选要清理的项目', 'err'); return; }
    $('#confirmCount').textContent = count;
    $('#confirmBytes').textContent = fmtBytes(bytes);
    $('#confirmMask').classList.remove('hidden');
  });
  $('#confirmCancel').addEventListener('click', () => $('#confirmMask').classList.add('hidden'));
  $('#confirmOk').addEventListener('click', async () => {
    $('#confirmMask').classList.add('hidden');
    const ids = Array.from(selected);
    $('#progressMask').classList.remove('hidden');
    $('#cleanFill').style.width = '4%';
    $('#cleanText').textContent = '正在准备删除…';
    try {
      const off = jp.onCleanProgress((p) => {
        if (!p) return;
        if (p.phase === 'cleaning') {
          const pct = p.total ? Math.round((p.index / p.total) * 100) : 0;
          $('#cleanFill').style.width = Math.max(4, pct) + '%';
          $('#cleanText').textContent = '正在清理：' + (p.name || p.path || '');
        } else if (p.phase === 'cleaned') {
          $('#cleanFill').style.width = Math.min(99, ($('#cleanFill').style.width ? parseFloat($('#cleanFill').style.width) : 0) + 1) + '%';
        }
      });
      const r = await jp.clean(ids);
      off && off();
      $('#cleanFill').style.width = '100%';
      if (r && r.error) { toast('清理失败：' + r.error, 'err'); }
      else if (r && r.report) {
        const rep = r.report;
        toast('清理完成，释放 ' + fmtBytes(rep.freedBytes) + '，删除 ' + rep.deletedItems + ' 项', 'ok');
        selected.clear(); scanResult = null;
        $('#catList').innerHTML = '<div class="empty-state"><div class="empty-ic">✅</div><div>清理完成</div><p>报告已生成，可在「清理报告」中查看；被占用的文件已自动跳过。</p></div>';
        $('#cleanBar').hidden = true;
        $('#navCleanBadge').hidden = true;
        setText($('#dashCleanBytes'), '—');
        setText($('#dashCleanSub'), '已完成一次清理');
        setText($('#dashLastFreed'), fmtBytes(rep.freedBytes));
        setText($('#dashLastAt'), fmtTime(rep.at));
        refreshDisk();
        await loadReports();
        setTimeout(() => {
          $('#progressMask').classList.add('hidden');
          switchView('report');
        }, 700);
      }
    } catch (e) {
      toast('清理异常：' + (e.message || e), 'err');
    } finally {
      $('#progressMask').classList.add('hidden');
    }
  });

  /* ---------------- 报告 ---------------- */
  async function loadReports() {
    const wrap = $('#reportList');
    let list = [];
    try { list = await jp.reports(); } catch (_) {}
    if (!list || !list.length) {
      wrap.innerHTML = '<div class="empty-state"><div class="empty-ic">📄</div><div>还没有清理报告</div><p>完成一次清理后，这里会显示释放空间、分类明细和 C 盘前后对比。</p></div>';
      $('#exportLatestBtn').disabled = true;
      return;
    }
    $('#exportLatestBtn').disabled = false;
    wrap.innerHTML = list.map((r, idx) => {
      const cats = Object.entries(r.byCategory || {}).map(([k, v]) => `
        <div class="report-cat-row"><span>${esc(CAT_NAME[k] || k)}</span><b>${fmtBytes(v.bytes)} · ${v.items}项</b></div>`).join('');
      const before = r.diskBefore || {}, after = r.diskAfter || {};
      const maxPct = 100;
      return `
      <div class="glass-card report-card">
        <div class="report-top">
          <div class="report-freed">${fmtBytes(r.freedBytes)}</div>
          <div>
            <div style="font-weight:800">释放空间</div>
            <div class="report-time">${fmtTime(r.at)} · 删除 ${r.deletedItems} 项 / ${r.deletedFiles} 个文件 · 跳过 ${(r.failed || []).length} 项</div>
          </div>
          <div style="margin-left:auto"><button class="btn btn-ghost" data-export="${idx}">导出 HTML</button></div>
        </div>
        <div class="report-grid">
          <div class="report-block">
            <h4>分类明细</h4>
            ${cats || '<div class="muted">无分类数据</div>'}
          </div>
          <div class="report-block">
            <h4>C 盘占用对比</h4>
            <div class="mini-disk"><span style="width:42px">清理前</span>
              <div class="mini-bar"><div class="mini-fill" style="width:${before.percent || 0}%"></div></div>
              <b>${before.percent || 0}%</b></div>
            <div class="mini-disk"><span style="width:42px">清理后</span>
              <div class="mini-bar"><div class="mini-fill after" style="width:${after.percent || 0}%"></div></div>
              <b>${after.percent || 0}%</b></div>
            <div class="disk-line" style="margin-top:8px"><span>已用变化</span><b class="green">${fmtBytes(r.usedDeltaBytes)}（-${r.percentDelta || 0} 个百分点）</b></div>
          </div>
        </div>
      </div>`;
    }).join('');
    wrap.querySelectorAll('[data-export]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const r = list[Number(btn.dataset.export)];
        const res = await jp.exportReport(r);
        if (res && res.path) toast('报告已导出：' + res.path, 'ok');
        else if (res && res.canceled) {}
        else toast('导出失败', 'err');
      });
    });
    $('#exportLatestBtn').onclick = async () => {
      const res = await jp.exportReport(list[0]);
      if (res && res.path) toast('报告已导出：' + res.path, 'ok');
    };
  }
  $('#refreshReportsBtn').addEventListener('click', loadReports);

  /* ---------------- 安全保护 ---------------- */
  async function loadProtect() {
    let data = { custom: [], roots: [] };
    try { data = await jp.protectList(); } catch (_) {}
    const auto = (data.roots || []).filter(r => r.kind !== 'custom');
    $('#autoProtectBody').innerHTML = auto.map(r => `
      <tr>
        <td><b>${esc(r.path)}</b></td>
        <td><span class="tag blue">${esc(KIND_LABEL[r.kind] || r.kind)}</span></td>
        <td>${esc(r.source === 'registry-redirect' ? '注册表重定向' : r.source === 'onedrive' ? 'OneDrive' : r.source === 'default' ? '系统默认' : r.source || '识别')}</td>
        <td><span class="tag green">已保护</span></td>
      </tr>`).join('');
    renderCustom(data.custom || []);
    const protectedCount = (auto.length || 0) + (data.custom || []).length;
    setText($('#dashProtected'), protectedCount + ' 个位置');
  }
  function renderCustom(list) {
    const body = $('#customProtectBody');
    if (!list.length) { body.innerHTML = '<tr><td colspan="2" class="muted">暂无自定义目录</td></tr>'; return; }
    body.innerHTML = list.map(p => `
      <tr>
        <td><b>${esc(p)}</b></td>
        <td><button class="link-btn" data-remove="${esc(p)}">移除保护</button></td>
      </tr>`).join('');
    body.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', async () => {
      const p = b.dataset.remove;
      const list = await jp.protectRemove(p);
      renderCustom(list); toast('已移除自定义保护');
    }));
  }
  $('#pickDirBtn').addEventListener('click', async () => {
    const p = await jp.pickDir();
    if (p) {
      const list = await jp.protectAdd(p);
      renderCustom(list); toast('已加入保护：' + p, 'ok');
    }
  });
  $('#addManualDirBtn').addEventListener('click', addManual);
  $('#manualDirInput').addEventListener('keydown', e => { if (e.key === 'Enter') addManual(); });
  async function addManual() {
    const input = $('#manualDirInput');
    const p = input.value.trim();
    if (!p) return;
    if (!/^[a-zA-Z]:[\\/]/.test(p)) { toast('请输入完整的 Windows 路径，例如 F:\\学习资料', 'err'); return; }
    const list = await jp.protectAdd(p);
    renderCustom(list); input.value = ''; toast('已加入保护', 'ok');
  }

  /* ---------------- 菜单事件 ---------------- */
  jp.onMenu && jp.onMenu((m) => {
    if (!m) return;
    if (m.action === 'scan') { switchView('clean'); startScan(); }
    else if (m.action === 'clean') { switchView('clean'); if (selected.size) $('#cleanBtn').click(); else toast('请先扫描并勾选清理项'); }
    else if (m.action === 'nav') switchView(m.view);
    else if (m.action === 'memClean') releaseMem();
    else if (m.action === 'refreshMem') refreshMem();
    else if (m.action === 'protect') switchView('safety');
    else if (m.action === 'exportReport') switchView('report');
    else if (m.action === 'safety') switchView('safety');
    else if (m.action === 'about') toast('净盘卫士 · 强力清理版 v4.0.0', 'ok');
  });

  /* ---------------- 定时刷新 ---------------- */
  refreshDisk(); refreshMem(); loadProtect();
  setInterval(() => { if (!document.hidden) { refreshDisk(); refreshMem(); } }, 8000);

  /* ---------------- 浏览器预览降级（无 Electron 时） ---------------- */
  if (!window.jp) {
    window.jp = {
      info: async () => ({ version: '4.0.0-demo' }),
      disk: async () => ({ drive: 'C:', total: 256 * 1024 ** 3, free: 42 * 1024 ** 3, used: 214 * 1024 ** 3, percent: 83.6 }),
      memStatus: async () => ({ total: 16 * 1024 ** 3, avail: 5.2 * 1024 ** 3, used: 10.8 * 1024 ** 3, percent: 67.5 }),
      memClean: async () => ({ before: { used: 10.8 * 1024 ** 3, percent: 67.5 }, after: { used: 9.6 * 1024 ** 3, percent: 60 }, freed: 1.2 * 1024 ** 3, trimmed: 41, percentBefore: 67.5, percentAfter: 60 }),
      scan: async () => ({ categories: [], excluded: [], stats: { totalBytes: 0, totalItems: 0 }, allowRoots: [] }),
      clean: async () => ({ report: { freedBytes: 0, deletedItems: 0, deletedFiles: 0, byCategory: {}, diskBefore: {}, diskAfter: {}, percentDelta: 0, usedDeltaBytes: 0, failed: [] } }),
      reports: async () => [], protectList: async () => ({ custom: [], roots: [] }),
      protectAdd: async () => [], protectRemove: async () => [], pickDir: async () => null,
      exportReport: async () => ({ canceled: true }),
      memHistory: async () => [], onScanProgress: () => () => {}, onCleanProgress: () => () => {}, onMenu: () => () => {},
      win: { minimize() {}, toggleMaximize() {}, close() {} }
    };
    toast('当前为浏览器预览，数据为演示；安装桌面版后可真实扫描清理');
  }
})();
