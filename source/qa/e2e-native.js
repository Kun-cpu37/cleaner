'use strict';
/* 净盘卫士 · 原生窗口端到端验收（CDP 驱动真实 Electron 窗口）
 * 流程：真实扫描 → 勾选校验 → 二次确认对话框 → 强力清理 → 报告核对 → 内存释放 → 各视图截图 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const QA = path.join(__dirname, '..', '..', 'jingpan-guardian', 'qa');
const PORT = parseInt(process.env.JP_CDP_PORT || '9223', 10);

const PS_FRONT = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win32Front {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
"@
$p = Get-Process | Where-Object { $_.MainWindowTitle -like '*净盘卫士*' } | Select-Object -First 1
if ($p) { [Win32Front]::ShowWindow($p.MainWindowHandle, 9) | Out-Null; [Win32Front]::SetForegroundWindow($p.MainWindowHandle) | Out-Null; 'front' } else { 'nowin' }
`;
function bringToFront() {
  return new Promise(res => {
    const enc = Buffer.from(PS_FRONT, 'utf16le').toString('base64');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc],
      { encoding: 'utf8', windowsHide: true, timeout: 15000 }, () => res());
  });
}

function getJSON(url) {
  return new Promise((res, rej) => {
    http.get(url, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.events = [];
    ws.addEventListener('message', ev => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) { const p = this.pending.get(m.id); this.pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
      else if (m.method) this.events.push(m);
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    const tmo = method === 'Page.captureScreenshot' ? 30000 : 120000;
    return new Promise((res, rej) => { this.pending.set(id, { res, rej }); this.ws.send(JSON.stringify({ id, method, params })); setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); rej(new Error('timeout ' + method)); } }, tmo); });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('page eval error: ' + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
    return r.result.value;
  }
  async shot(name) {
    await bringToFront();
    await sleep(700);
    try { await this.send('Page.bringToFront'); } catch (_) {}
    let r;
    try {
      r = await this.send('Page.captureScreenshot', { format: 'png' });
    } catch (_) {
      await bringToFront();
      await sleep(500);
      r = await this.send('Page.captureScreenshot', { format: 'png', fromSurface: false });
    }
    const p = path.join(QA, name);
    fs.writeFileSync(p, Buffer.from(r.data, 'base64'));
    console.log('  📸 ' + name);
    return p;
  }
}

let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('  PASS ' + name + (extra ? ' | ' + extra : ''));
  else { failures++; console.log('  FAIL ' + name + (extra ? ' | ' + extra : '')); }
}

async function main() {
  fs.mkdirSync(QA, { recursive: true });
  let targets;
  for (let i = 0; i < 30; i++) {
    try { targets = await getJSON(`http://127.0.0.1:${PORT}/json/list`); break; } catch (_) { await sleep(1000); }
  }
  if (!targets) throw new Error('CDP 未就绪');
  const page = targets.find(t => t.type === 'page' && t.url.includes('index.html'));
  if (!page) throw new Error('未找到应用页面: ' + JSON.stringify(targets.map(t => t.url)));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const cdp = new CDP(ws);
  await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
  await sleep(2500);

  console.log('[A] 原生窗口与初始仪表');
  const masks = await cdp.eval(`Array.from(document.querySelectorAll('.modal-mask')).map(m => ({id: m.id, hidden: m.hidden, shown: getComputedStyle(m).display !== 'none'}))`);
  check('启动时无任何弹窗（关于/确认/进度均隐藏）', masks.every(m => m.hidden && !m.shown), JSON.stringify(masks));
  const info = await cdp.eval('window.jp.info()');
  check('原生桥可用（Electron）', info && info.electron && info.platform === 'win32', 'electron ' + info.electron);
  const disk = await cdp.eval('window.jp.disk()');
  check('C 盘真实占用读取', disk.total > 0 && disk.percent > 0, `${(disk.used/2**30).toFixed(1)}GB / ${(disk.total/2**30).toFixed(1)}GB = ${disk.percent}%`);
  const mem0 = await cdp.eval('window.jp.memStatus()');
  check('内存实时读取', mem0.total > 0 && mem0.percent > 0, mem0.percent + '%');
  const dom = await cdp.eval(`({
    title: document.title, views: document.querySelectorAll('.view').length,
    sidebar: !!document.querySelector('#sidebar'), statusbar: !!document.querySelector('#statusbar'),
    menubar: document.querySelectorAll('#menubar .menu').length,
    diskPct: document.querySelector('#diskPct').textContent,
    protectChips: document.querySelectorAll('#dashProtectChips .pchip').length
  })`);
  check('四视图 + 左导航 + 状态栏 + 菜单栏', dom.views === 4 && dom.sidebar && dom.statusbar && dom.menubar === 4, JSON.stringify(dom));
  check('保护分区 chips 渲染', dom.protectChips >= 6, dom.protectChips + ' 个');
  await cdp.shot('native-01-dashboard.png');

  console.log('[B] 真实智能扫描');
  await cdp.eval(`document.querySelector('#btnScanDash').click()`);
  await sleep(1200);
  await cdp.shot('native-02-scanning.png');
  let scan = null;
  for (let i = 0; i < 180; i++) {
    await sleep(2000);
    const st = await cdp.eval(`({done: !document.querySelector('#scanResult').hidden, phase: document.querySelector('#scanPhase') && document.querySelector('#scanPhase').textContent})`);
    if (st.done) break;
    if (i % 10 === 9) console.log('  …扫描中: ' + st.phase);
  }
  scan = await cdp.eval(`({
    cats: Array.from(document.querySelectorAll('#catList .cat-card')).map(c => ({
      name: c.querySelector('.cat-meta b').textContent,
      items: c.querySelectorAll('.item-row').length,
      size: c.querySelector('.cat-size b').textContent
    })),
    selCount: document.querySelector('#selCount').textContent,
    selSize: document.querySelector('#selSize').textContent,
    excluded: Array.from(document.querySelectorAll('.ex-row')).map(r => ({
      path: r.querySelector('.ex-path').textContent, reason: r.querySelector('.ex-reason').textContent
    }))
  })`);
  check('扫描完成且六类别分组', scan.cats.length === 6, JSON.stringify(scan.cats));
  check('默认全选且显示总大小', parseInt(scan.selCount) > 0 && scan.selSize !== '0 B', scan.selCount + ' 项 / ' + scan.selSize);
  const personalEx = scan.excluded.filter(e => /受保护的个人目录/.test(e.reason));
  check('个人目录独立排除分区（文档/图片/视频/桌面/下载/音乐）', personalEx.length >= 6, personalEx.length + ' 项');
  check('排除原因标注', scan.excluded.every(e => e.reason.length > 0));
  await cdp.shot('native-03-scan-result.png');
  await cdp.eval(`document.querySelector('.excluded-card').scrollIntoView({block:'center'})`);
  await sleep(400);
  await cdp.shot('native-04-excluded.png');

  console.log('[C] 勾选交互');
  const toggle = await cdp.eval(`(() => {
    const before = document.querySelector('#selCount').textContent;
    const first = document.querySelector('#catList input[data-id]');
    first.click();
    const after = document.querySelector('#selCount').textContent;
    first.click();
    const restored = document.querySelector('#selCount').textContent;
    return {before, after, restored};
  })()`);
  check('单项勾选/取消联动计数', parseInt(toggle.after) === parseInt(toggle.before) - 1 && toggle.restored === toggle.before, JSON.stringify(toggle));

  console.log('[D] 二次确认 + 强力清理');
  const diskBefore = await cdp.eval('window.jp.disk()');
  await cdp.eval(`document.querySelector('#btnClean').click()`);
  await sleep(1200);
  const cf = await cdp.eval(`({
    visible: !document.querySelector('#confirmMask').hidden,
    count: document.querySelector('#cfCount').textContent,
    size: document.querySelector('#cfSize').textContent,
    safe: document.querySelector('.safe-note').textContent.includes('个人目录')
  })`);
  check('二次确认对话框显示待清理总量', cf.visible && parseInt(cf.count) > 0 && cf.size !== '0 B' && cf.safe, cf.count + ' 项 / ' + cf.size);
  await cdp.shot('native-05-confirm.png');
  await cdp.eval(`document.querySelector('#cfOk').click()`);
  let report = null;
  for (let i = 0; i < 240; i++) {
    await sleep(2000);
    const done = await cdp.eval(`!document.querySelector('#reportBody').hidden`);
    if (done) break;
    if (i % 15 === 14) { const p = await cdp.eval(`document.querySelector('#clCount').textContent`); console.log('  …清理中 ' + p); }
  }
  await sleep(800);
  report = await cdp.eval(`({
    freed: document.querySelector('#rpFreed').textContent,
    meta: document.querySelector('#rpMeta').textContent,
    before: document.querySelector('#rpBeforeTxt').textContent,
    after: document.querySelector('#rpAfterTxt').textContent,
    delta: document.querySelector('#rpDelta').textContent,
    rows: Array.from(document.querySelectorAll('#rpCatBody tr')).map(r => r.textContent)
  })`);
  check('清理报告生成（释放总量）', report.freed && report.freed !== '—', report.freed + ' | ' + report.meta);
  check('C 盘前后对比与百分比变化', report.before.includes('%') && report.after.includes('%') && report.delta.includes('百分点'), report.delta);
  check('分类明细表', report.rows.length >= 3, report.rows.length + ' 行');
  const diskAfter = await cdp.eval('window.jp.disk()');
  check('磁盘占用真实下降', diskAfter.used <= diskBefore.used, `used ${(diskBefore.used/2**30).toFixed(2)}GB → ${(diskAfter.used/2**30).toFixed(2)}GB`);
  await cdp.shot('native-06-report.png');
  fs.writeFileSync(path.join(QA, 'native-report.json'), JSON.stringify({ diskBefore, diskAfter, report, scan: { cats: scan.cats, selCount: scan.selCount, selSize: scan.selSize, excludedCount: scan.excluded.length } }, null, 2));

  console.log('[E] 内存监控与一键释放');
  await cdp.eval(`document.querySelector('.nav-item[data-view="memory"]').click()`);
  await sleep(1500);
  await cdp.shot('native-07-memory.png');
  await cdp.eval(`document.querySelector('#btnMemClean').click()`);
  await sleep(25000);
  const memCmp = await cdp.eval(`({
    html: document.querySelector('#memCompare').textContent,
    hist: document.querySelectorAll('#memHistory .mh-row').length
  })`);
  check('内存前后对比渲染', memCmp.html.includes('释放前') && memCmp.html.includes('释放后') && memCmp.html.includes('本次释放'), memCmp.html.replace(/\s+/g, ' ').slice(0, 120));
  check('释放历史记录', memCmp.hist >= 1, memCmp.hist + ' 条');
  await cdp.shot('native-08-memory-after.png');

  console.log('[F] 菜单 / 保护管理 / 关于');
  await cdp.eval(`document.querySelector('.nav-item[data-view="dashboard"]').click()`);
  await sleep(600);
  await cdp.eval(`document.querySelector('.menu[data-menu="tools"] .menu-btn').click()`);
  await sleep(300);
  await cdp.shot('native-09-menu.png');
  await cdp.eval(`document.querySelector('.menu[data-menu="tools"] .dropdown button[data-act="protect"]').click()`);
  await sleep(600);
  const pt = await cdp.eval(`({visible: !document.querySelector('#protectMask').hidden, rows: document.querySelectorAll('#protectList .pt-row').length})`);
  check('受保护目录管理面板', pt.visible && pt.rows >= 10, pt.rows + ' 个受保护根');
  await cdp.shot('native-10-protect.png');
  await cdp.eval(`document.querySelector('#ptClose').click()`);
  await cdp.eval(`document.querySelector('.menu[data-menu="help"] .menu-btn').click()`);
  await sleep(200);
  await cdp.eval(`document.querySelector('.dropdown button[data-act="about"]').click()`);
  await sleep(400);
  await cdp.shot('native-11-about.png');
  await cdp.eval(`document.querySelector('#aboutClose').click()`);

  console.log('[G] 跟随光效');
  const glow = await cdp.eval(`(() => {
    const card = document.querySelector('.disk-card');
    const r = card.getBoundingClientRect();
    const ev = new PointerEvent('pointermove', {clientX: r.left + r.width*0.3, clientY: r.top + r.height*0.3, bubbles: true});
    document.elementFromPoint(r.left + r.width*0.3, r.top + r.height*0.3).dispatchEvent(ev);
    return new Promise(res => setTimeout(() => res({
      gx: card.style.getPropertyValue('--gx'), gy: card.style.getPropertyValue('--gy'),
      mx: document.documentElement.style.getPropertyValue('--mx')
    }), 200));
  })()`);
  check('鼠标跟随光效变量已写入', glow.gx !== '' && glow.mx !== '', JSON.stringify(glow));

  ws.close();
  console.log(failures === 0 ? '\n原生窗口验收全部通过 ✔' : `\n存在 ${failures} 项失败 ✘`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch(e => { console.error('E2E ERROR:', e); process.exit(2); });