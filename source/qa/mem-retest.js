'use strict';
/* 内存模块单独复测（安装版） */
const http = require('http');
const PORT = parseInt(process.env.JP_CDP_PORT || '9246', 10);
function getJSON(url) { return new Promise((res, rej) => { http.get(url, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej); }); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function main() {
  const targets = await getJSON(`http://127.0.0.1:${PORT}/json/list`);
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJS = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
  await evalJS(`document.querySelector('.nav-item[data-view="memory"]').click()`);
  await sleep(1500);
  await evalJS(`document.querySelector('#btnMemClean').click()`);
  await sleep(30000);
  const cmp = await evalJS(`({html: document.querySelector('#memCompare').textContent, hist: document.querySelectorAll('#memHistory .mh-row').length})`);
  console.log('compare:', cmp.html.replace(/\s+/g, ' ').slice(0, 140));
  console.log('history rows:', cmp.hist);
  const ok = cmp.html.includes('释放前') && cmp.html.includes('本次释放') && cmp.hist >= 1;
  console.log(ok ? 'MEMORY SECTION PASS' : 'MEMORY SECTION FAIL');
  ws.close();
  process.exit(ok ? 0 : 1);
}
main().catch(e => { console.error(e); process.exit(2); });