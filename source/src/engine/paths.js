'use strict';
/*
 * 净盘卫士 · 路径安全模块
 * 设计原则：白名单 + 黑名单双重防线。
 *  1) 清理候选只能产生于系统缓存/临时/日志等白名单目录内部；
 *  2) 任何路径若命中个人数据目录（文档/图片/视频/桌面/下载/音乐，含自定义重定向路径）、
 *     用户自定义保护目录、应用自身目录、系统关键目录或其祖先，一律拒绝；
 *  3) 删除执行前对每个路径重新做实时校验（防扫描后环境变化），并拒绝符号链接/联接点。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const REG_VALUE_MAP = {
  'Personal': 'documents',
  '{F42EE2D3-909F-4907-8871-4C22FC0BF756}': 'documents',
  'My Pictures': 'pictures',
  '{0DDD015D-B06C-45D5-8C4C-F59713854639}': 'pictures',
  'My Video': 'videos',
  '{35286A68-3C57-41A1-BBB1-0EAE73D76C95}': 'videos',
  'Desktop': 'desktop',
  '{754AC886-DF64-4CBA-8FD5-7AC53A7B0F1D}': 'desktop',
  '{374DE290-123F-4565-9164-39C4925E467B}': 'downloads',
  'My Music': 'music',
  '{A0C69A99-21C8-4671-8703-7934162FCF1D}': 'music',
  'Favorites': 'favorites',
  'Contacts': 'contacts',
  'SavedGames': 'savedgames',
  'Searches': 'searches',
  'Links': 'links',
  '{BFB9D5E0-C6A9-404C-B2B2-AE6DB6AF4968}': 'links'
};

const PERSONAL_KIND_LABEL = {
  documents: '文档', pictures: '图片', videos: '视频', desktop: '桌面',
  downloads: '下载', music: '音乐', favorites: '收藏夹', contacts: '联系人',
  savedgames: '保存的游戏', searches: '搜索', links: '链接', custom: '自定义'
};

function norm(p) {
  if (!p) return '';
  let s = String(p).trim().replace(/\//g, '\\');
  s = s.replace(/\\{2,}/g, '\\');
  if (s.length > 3 && s.endsWith('\\')) s = s.slice(0, -1);
  return s.toLowerCase();
}

function driveRoot(p) {
  const m = String(p).match(/^[a-zA-Z]:/);
  return m ? m[0].toUpperCase() + '\\' : '';
}

function isWithin(child, parent) {
  const c = norm(child), a = norm(parent);
  if (!c || !a) return false;
  if (c === a) return true;
  const ap = a.endsWith('\\') ? a : a + '\\';
  return c.startsWith(ap);
}

function expandEnv(s, env) {
  return String(s).replace(/%([^%]+)%/g, (m, k) => (env[k] !== undefined ? env[k] : m));
}

/* ---------- 注册表读取（个人目录重定向 + 受保护根） ---------- */
function regQuery(keyPath, valueName) {
  try {
    const args = ['query', keyPath];
    if (valueName !== undefined) args.push('/v', valueName);
    const out = execFileSync('reg', args, {
      encoding: 'utf8', windowsHide: true, timeout: 8000,
      stdio: ['ignore', 'pipe', 'ignore']
    });
    if (valueName !== undefined) {
      const re = new RegExp('^\\s+' + valueName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+REG_\\w+\\s+(.+)$', 'im');
      const m = out.match(re);
      return m ? m[1].trim() : null;
    }
    const entries = [];
    const re = /^\s+(.+?)\s+REG_\w+\s+(.+)$/gim;
    let m;
    while ((m = re.exec(out))) {
      const name = m[1].trim();
      if (name && name !== '(默认)' && name !== '(Default)') entries.push({ name, data: m[2].trim() });
    }
    return entries;
  } catch (_) { return null; }
}

function readUserShellFolders(env) {
  const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders';
  const entries = regQuery(key);
  const found = {};
  if (Array.isArray(entries)) {
    for (const e of entries) {
      const kind = REG_VALUE_MAP[e.name];
      if (!kind || found[kind]) continue;
      const p = expandEnv(e.data, env);
      if (/^[a-zA-Z]:\\/.test(p)) found[kind] = path.resolve(p);
    }
  }
  return found;
}

/* ---------- 受保护根集合 ---------- */
function buildProtectedRoots(opts = {}) {
  const env = opts.env || process.env;
  const sysDrive = (env.SystemDrive || 'C:');
  const userProfile = env.USERPROFILE || path.join(sysDrive + '\\Users', env.USERNAME || 'Default');
  const appData = env.APPDATA || path.join(userProfile, 'AppData', 'Roaming');
  const localAppData = env.LOCALAPPDATA || path.join(userProfile, 'AppData', 'Local');
  const publicDir = env.PUBLIC || path.join(sysDrive + '\\Users\\Public');
  const windir = env.WINDIR || env.SystemRoot || (sysDrive + '\\Windows');
  const programData = env.ProgramData || (sysDrive + '\\ProgramData');

  const roots = [];
  const add = (p, label, kind, source) => {
    if (!p || !/^[a-zA-Z]:\\/.test(String(p))) return;
    const resolved = path.resolve(String(p));
    const n = norm(resolved);
    if (roots.some(r => norm(r.path) === n)) return;
    roots.push({ path: resolved, label, kind, source });
  };

  // 1. 注册表重定向的个人目录（含用户自定义路径）
  const redirected = opts.skipRegistry ? {} : readUserShellFolders(env);
  const personalDefaults = {
    documents: path.join(userProfile, 'Documents'),
    pictures: path.join(userProfile, 'Pictures'),
    videos: path.join(userProfile, 'Videos'),
    desktop: path.join(userProfile, 'Desktop'),
    downloads: path.join(userProfile, 'Downloads'),
    music: path.join(userProfile, 'Music'),
    favorites: path.join(userProfile, 'Favorites'),
    contacts: path.join(userProfile, 'Contacts'),
    savedgames: path.join(userProfile, 'Saved Games'),
    searches: path.join(userProfile, 'Searches'),
    links: path.join(userProfile, 'Links')
  };
  for (const kind of Object.keys(personalDefaults)) {
    const p = redirected[kind] || personalDefaults[kind];
    const isCustom = !!redirected[kind] && norm(redirected[kind]) !== norm(personalDefaults[kind]);
    add(p, PERSONAL_KIND_LABEL[kind] + (isCustom ? '（自定义路径）' : ''), kind, isCustom ? 'registry-redirect' : 'default');
  }
  // OneDrive 重定向的个人目录
  for (const od of [env.OneDrive, env.OneDriveCommercial, env.OneDriveConsumer]) {
    if (!od) continue;
    for (const kind of ['documents', 'pictures', 'desktop']) {
      add(path.join(od, kind === 'documents' ? 'Documents' : kind === 'pictures' ? 'Pictures' : 'Desktop'),
        PERSONAL_KIND_LABEL[kind] + '（OneDrive）', kind, 'onedrive');
    }
  }
  // 2. 公共个人目录
  add(path.join(publicDir, 'Documents'), '公共文档', 'documents', 'public');
  add(path.join(publicDir, 'Pictures'), '公共图片', 'pictures', 'public');
  add(path.join(publicDir, 'Videos'), '公共视频', 'videos', 'public');
  add(path.join(publicDir, 'Desktop'), '公共桌面', 'desktop', 'public');
  add(path.join(publicDir, 'Downloads'), '公共下载', 'downloads', 'public');
  add(path.join(publicDir, 'Music'), '公共音乐', 'music', 'public');
  // 3. 用户配置文件与凭据
  add(userProfile, '用户配置目录（含全部个人数据）', 'profile', 'profile');
  add(path.join(userProfile, '.ssh'), 'SSH 密钥', 'custom', 'credential');
  add(path.join(appData, 'Microsoft', 'Credentials'), 'Windows 凭据', 'custom', 'credential');
  add(path.join(localAppData, 'Microsoft', 'Credentials'), 'Windows 凭据', 'custom', 'credential');
  // 4. 应用自身与运行数据（绝不自我删除）
  const selfDirs = opts.selfDirs || [];
  for (const d of selfDirs) add(d, '净盘卫士程序目录', 'self', 'self');
  // 5. 用户自定义保护目录
  for (const d of (opts.custom || [])) add(d, '用户自定义保护目录', 'custom', 'custom');
  // 6. 系统关键结构（禁止整体删除；其白名单子目录内的缓存文件仍可清理）
  add(windir, 'Windows 系统目录（整体保护，仅清理其缓存子目录）', 'system', 'system');
  add(path.join(windir, 'System32'), '系统核心 System32', 'system', 'system');
  add(path.join(windir, 'SysWOW64'), '系统核心 SysWOW64', 'system', 'system');
  add(path.join(windir, 'WinSxS'), '组件存储 WinSxS', 'system', 'system');
  add(env['ProgramFiles'] || (sysDrive + '\\Program Files'), '程序安装目录', 'system', 'system');
  add(env['ProgramFiles(x86)'] || (sysDrive + '\\Program Files (x86)'), '程序安装目录 (x86)', 'system', 'system');
  add(programData, 'ProgramData（整体保护）', 'system', 'system');
  add(sysDrive + '\\Users', '用户目录根', 'system', 'system');
  add(sysDrive + '\\$Recycle.Bin', '回收站（不经本工具删除）', 'system', 'system');
  add(sysDrive + '\\Recovery', '系统恢复分区数据', 'system', 'system');
  add(sysDrive + '\\System Volume Information', '系统还原点', 'system', 'system');
  add(sysDrive + '\\Boot', '启动配置', 'system', 'system');
  add(localAppData + '\\Packages', '商店应用数据', 'system', 'system');

  return roots;
}

function protectedRootFor(p, roots) {
  const n = norm(p);
  for (const r of roots) {
    const rn = norm(r.path);
    if (n === rn || n.startsWith(rn.endsWith('\\') ? rn : rn + '\\')) return r;
  }
  return null;
}

function isAncestorOfProtected(p, roots) {
  const n = norm(p);
  for (const r of roots) {
    const rn = norm(r.path);
    if (rn.startsWith(n.endsWith('\\') ? n : n + '\\')) return r;
  }
  return null;
}

/**
 * 安全断言：路径必须位于白名单之内；若同时命中受保护根，
 * 仅当白名单根严格更深（系统缓存子目录 carve-out，如 %TEMP%、WER）时放行。
 * 白名单根若是任何受保护目录的祖先，一律拒绝。
 * 返回 { ok, reason, hit }
 */
function assertSafe(p, allowRoots, roots) {
  const n = norm(p);
  if (!n || !/^[a-z]:\\/.test(n)) return { ok: false, reason: '路径无效' };
  if (n === driveRoot(p).toLowerCase() || n.length <= 3) return { ok: false, reason: '禁止操作盘符根目录' };
  const anc = isAncestorOfProtected(p, roots);
  if (anc) return { ok: false, reason: '包含受保护目录：' + anc.label, hit: anc };
  let protDepth = -1, protHit = null;
  for (const r of roots) {
    if (isWithin(p, r.path)) {
      const d = norm(r.path).length;
      if (d > protDepth) { protDepth = d; protHit = r; }
    }
  }
  let allowDepth = -1;
  for (const a of allowRoots) {
    if (isWithin(p, a)) {
      const d = norm(a).length;
      if (d > allowDepth) allowDepth = d;
    }
  }
  if (allowDepth < 0) return { ok: false, reason: '不在可清理白名单范围内' };
  if (protHit && protDepth >= allowDepth) return { ok: false, reason: '受保护目录：' + protHit.label, hit: protHit };
  return { ok: true };
}

function isReparsePoint(p) {
  // readlink 成功 => 符号链接/联接点；EINVAL => 普通文件/目录；ENOENT => 不存在（非链接）；其它错误保守视为链接
  try { fs.readlinkSync(p); return true; }
  catch (e) { return e.code !== 'EINVAL' && e.code !== 'ENOENT'; }
}

module.exports = {
  norm, isWithin, driveRoot, buildProtectedRoots, protectedRootFor,
  isAncestorOfProtected, assertSafe, isReparsePoint, PERSONAL_KIND_LABEL
};