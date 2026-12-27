'use strict';
/*
 * 净盘卫士 · 引擎单元测试（沙箱夹具，不触碰真实系统文件）
 * 覆盖：扫描分类/个人目录保护/自定义保护/安装包年龄过滤/符号链接跳过/
 *       清理执行与真实释放量/伪造路径安全拦截/内存状态。
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('../src/engine/paths');
const scanner = require('../src/engine/scanner');
const cleaner = require('../src/engine/cleaner');
const memory = require('../src/engine/memory');

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log('  PASS ' + name); }

function mkfile(p, size) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.alloc(size, 0x41));
}

async function main() {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'jp-test-'));
  const W = path.join(sandbox, 'Windows');
  const UP = path.join(sandbox, 'Users', 'tester');
  const LA = path.join(UP, 'AppData', 'Local');
  const RA = path.join(UP, 'AppData', 'Roaming');
  const PD = path.join(sandbox, 'ProgramData');
  const PUB = path.join(sandbox, 'Users', 'Public');
  const TEMP = path.join(LA, 'Temp');
  const VAULT = path.join(sandbox, 'MyVault');
  const env = {
    SystemDrive: 'C:', WINDIR: W, SystemRoot: W, USERPROFILE: UP, USERNAME: 'tester',
    LOCALAPPDATA: LA, APPDATA: RA, ProgramData: PD, PUBLIC: PUB, TEMP, TMP: TEMP,
    'ProgramFiles': path.join(sandbox, 'Program Files'),
    'ProgramFiles(x86)': path.join(sandbox, 'Program Files (x86)')
  };

  // ---- 夹具：个人文件（绝不能被扫描/删除） ----
  const personal = {
    doc: path.join(UP, 'Documents', '日记.docx'),
    pic: path.join(UP, 'Pictures', 'photo.jpg'),
    vid: path.join(UP, 'Videos', 'movie.mp4'),
    desk: path.join(UP, 'Desktop', '工作表.xlsx'),
    down: path.join(UP, 'Downloads', '重要资料.zip'),
    music: path.join(UP, 'Music', 'song.mp3'),
    vault: path.join(VAULT, 'secret.txt'),
    pubdoc: path.join(PUB, 'Documents', '公共文档.txt')
  };
  for (const p of Object.values(personal)) mkfile(p, 2048);
  // 浏览器敏感数据（不属于缓存，绝不能被清理）
  const chromeProfile = path.join(LA, 'Google', 'Chrome', 'User Data', 'Default');
  mkfile(path.join(chromeProfile, 'Login Data'), 4096);
  mkfile(path.join(chromeProfile, 'Bookmarks'), 1024);
  mkfile(path.join(chromeProfile, 'Cache', 'data_0'), 8192);
  mkfile(path.join(chromeProfile, 'Code Cache', 'js', 'idx'), 4096);
  mkfile(path.join(LA, 'Microsoft', 'Edge', 'User Data', 'Default', 'Cache', 'data_1'), 6144);
  mkfile(path.join(LA, 'Mozilla', 'Firefox', 'Profiles', 'abc.default', 'cache2', 'entries', 'E1'), 3072);
  // 系统缓存/日志/更新
  mkfile(path.join(TEMP, 'a.tmp'), 1024);
  mkfile(path.join(TEMP, 'sub', 'b.log'), 2048);
  mkfile(path.join(W, 'Temp', 's.tmp'), 512);
  mkfile(path.join(W, 'System32', 'winevt', 'Logs', 'Application.evtx'), 4096);
  mkfile(path.join(W, 'Logs', 'CBS', 'cbs.log'), 1536);
  mkfile(path.join(LA, 'CrashDumps', 'app.dmp'), 7168);
  mkfile(path.join(PD, 'Microsoft', 'Windows', 'WER', 'ReportQueue', 'r1.wer'), 900);
  mkfile(path.join(W, 'SoftwareDistribution', 'Download', 'pkg.cab'), 10240);
  mkfile(path.join(LA, 'Microsoft', 'Windows', 'Explorer', 'thumbcache_256.db'), 2048);
  mkfile(path.join(LA, 'D3DSCache', 'f.bin'), 1024);
  mkfile(path.join(W, 'Prefetch', 'APP.pf'), 768);
  // 安装包残留：旧包应被识别，新包（<24h）应被排除
  const oldSetup = path.join(TEMP, 'old-setup.exe');
  const newSetup = path.join(TEMP, 'new-setup.exe');
  mkfile(oldSetup, 5120); mkfile(newSetup, 5120);
  const past = new Date(Date.now() - 48 * 3600e3);
  fs.utimesSync(oldSetup, past, past);
  // 联接点陷阱：Temp 内指向 Documents 的 junction，必须跳过
  const junction = path.join(TEMP, 'evil-link');
  try { fs.symlinkSync(path.join(UP, 'Documents'), junction, 'junction'); } catch (e) { console.log('  (junction 创建失败，跳过该用例: ' + e.code + ')'); }

  const roots = P.buildProtectedRoots({ env, skipRegistry: true, custom: [VAULT], selfDirs: [path.join(sandbox, 'app')] });
  const t0 = Date.now();
  const result = await scanner.scan({ env, roots, customProtected: [VAULT] });
  console.log('  扫描耗时 ' + (Date.now() - t0) + ' ms（并发引擎）');
  const allItems = result.categories.flatMap(c => c.items);
  const byCat = {}; for (const c of result.categories) byCat[c.id] = c;

  console.log('[1] 扫描与分类');
  ok('六大类别均有扫描结果', () => {
    for (const id of ['temp', 'browser', 'logs', 'update', 'installer', 'cache']) assert(byCat[id].items.length > 0, id + ' 为空');
  });
  ok('临时文件按真实大小统计', () => {
    const t = byCat.temp.items.find(i => i.path === path.join(TEMP, 'a.tmp'));
    assert(t && t.size === 1024);
    const sub = byCat.temp.items.find(i => i.path === path.join(TEMP, 'sub'));
    assert(sub && sub.size === 2048 && sub.isDir);
  });
  ok('浏览器缓存命中且不含 Login Data/Bookmarks', () => {
    assert(allItems.some(i => i.path.includes('Chrome') && i.path.includes('Cache')));
    assert(!allItems.some(i => /Login Data|Bookmarks/.test(i.path)));
  });
  ok('更新残留/日志/转储/缩略图缓存命中', () => {
    assert(byCat.update.items.some(i => i.path.endsWith('pkg.cab')));
    assert(byCat.logs.items.some(i => i.path.endsWith('Application.evtx')));
    assert(byCat.logs.items.some(i => i.path.endsWith('app.dmp')));
    assert(byCat.cache.items.some(i => i.path.endsWith('thumbcache_256.db')));
  });
  ok('安装包年龄过滤：旧包入选、新包排除', () => {
    assert(byCat.installer.items.some(i => i.path === oldSetup));
    assert(!byCat.installer.items.some(i => i.path === newSetup));
  });
  ok('同一文件可归属多类别且按类别去重（temp 与 installer 重叠）', () => {
    assert(byCat.temp.items.some(i => i.path === oldSetup));
    assert(byCat.installer.items.some(i => i.path === oldSetup));
    const keys = allItems.map(i => i.category + '|' + i.path.toLowerCase());
    assert.strictEqual(new Set(keys).size, keys.length);
  });

  console.log('[2] 个人目录保护');
  ok('任何个人文件都不在清理候选中', () => {
    for (const p of Object.values(personal)) assert(!allItems.some(i => P.isWithin(i.path, path.dirname(p)) && i.path === p), p);
    assert(!allItems.some(i => P.isWithin(i.path, UP) && !P.isWithin(i.path, LA) && !P.isWithin(i.path, RA)));
  });
  ok('联接点被跳过，未成为候选', () => {
    if (fs.existsSync(junction)) assert(!allItems.some(i => i.path === junction));
  });
  ok('排除分区完整标注个人目录与原因', () => {
    const ex = result.excluded;
    for (const kind of ['documents', 'pictures', 'videos', 'desktop', 'downloads', 'music']) {
      const e = ex.find(x => x.kind === kind && x.source !== 'public');
      assert(e && /受保护的个人目录/.test(e.reason), kind);
      assert(e.bytes >= 2048, kind + ' 占用未统计');
    }
    assert(ex.some(x => x.path === VAULT && x.reason === '用户自定义保护目录'));
  });
  ok('安全断言：个人/自定义/系统根/盘根全部拒绝', () => {
    assert(!P.assertSafe(personal.doc, result.allowRoots, roots).ok);
    assert(!P.assertSafe(personal.vault, result.allowRoots, roots).ok);
    assert(!P.assertSafe(path.join(W, 'System32'), result.allowRoots, roots).ok);
    assert(!P.assertSafe('C:\\', result.allowRoots, roots).ok);
    assert(!P.assertSafe(UP, result.allowRoots, roots).ok);
    assert(P.assertSafe(path.join(TEMP, 'a.tmp'), result.allowRoots, roots).ok);
    assert(P.assertSafe(path.join(W, 'System32', 'winevt', 'Logs', 'Application.evtx'), result.allowRoots, roots).ok);
  });

  console.log('[3] 清理执行');
  const selected = allItems.filter(i => !i.path.includes('Prefetch')); // 留一类不选，验证勾选语义
  const selBytes = selected.reduce((s, i) => s + i.size, 0);
  const cleanRes = cleaner.clean(selected, { allowRoots: result.allowRoots, roots });
  // 跨类别重叠文件只应计一次释放量（按唯一路径计算期望值）
  const uniqBytes = (() => { const m = new Map(); for (const i of selected) m.set(i.path.toLowerCase(), i.size); let s = 0; for (const v of m.values()) s += v; return s; })();
  ok('释放量等于所选唯一路径真实大小，无失败', () => {
    assert.strictEqual(cleanRes.freedBytes, uniqBytes);
    assert(selBytes >= uniqBytes);
    assert.strictEqual(cleanRes.failed.length, 0, JSON.stringify(cleanRes.failed.slice(0, 3)));
  });
  ok('个人文件/浏览器敏感数据完好；新安装包仅受 installer 年龄过滤保护（temp 类别仍按临时文件清理）', () => {
    for (const p of Object.values(personal)) assert(fs.existsSync(p), p + ' 被误删！');
    assert(fs.existsSync(path.join(chromeProfile, 'Login Data')));
    assert(fs.existsSync(path.join(chromeProfile, 'Bookmarks')));
    assert(!byCat.installer.items.some(i => i.path === newSetup)); // 年龄过滤生效
    assert(!fs.existsSync(newSetup)); // 作为普通临时文件被 temp 类别清理
    assert(fs.existsSync(path.join(W, 'Prefetch', 'APP.pf'))); // 未勾选类别保留
  });
  ok('伪造路径指向个人文件被安全拦截', () => {
    const forged = [{ id: 'x', category: 'temp', path: personal.doc, name: '日记.docx', size: 2048, isDir: false }];
    const r = cleaner.clean(forged, { allowRoots: result.allowRoots, roots });
    assert.strictEqual(r.freedBytes, 0);
    assert(r.failed.length === 1 && /安全拦截/.test(r.failed[0].reason));
    assert(fs.existsSync(personal.doc));
  });
  ok('清理后目录本体保留（Temp 目录仍在）', () => assert(fs.existsSync(TEMP)));

  console.log('[4] 内存模块（真实系统测量）');
  const st = await memory.status();
  ok('内存状态字段完整且数值合理', () => {
    assert(st.total > 0 && st.used > 0 && st.avail > 0);
    assert(st.percent > 0 && st.percent < 100);
    assert(Math.abs(st.used + st.avail - st.total) < 1024);
  });
  const rel = await memory.release();
  ok('一键释放返回前后真实对比', () => {
    assert(rel.before.total === rel.after.total);
    assert(typeof rel.freed === 'number' && rel.freed >= 0);
    assert(rel.trimmed >= 0);
    console.log('    实测：释放 ' + (rel.freed / 1048576).toFixed(1) + ' MB，收缩进程 ' + rel.trimmed + ' 个，占用 ' + rel.percentBefore + '% → ' + rel.percentAfter + '%');
  });

  console.log('\n全部通过：' + passed + ' 项断言组 ✔（沙箱夹具留待系统临时目录回收）');
}

main().catch(e => { console.error('TEST FAILED:', e); process.exit(1); });