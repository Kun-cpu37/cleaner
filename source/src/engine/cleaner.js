'use strict';
/*
 * 净盘卫士 · 强力清理执行器
 * 删除前逐项实时安全复检（白名单+受保护根+重解析点），绝不触碰个人文件。
 * 强力模式：先清除只读属性再删除；被占用/无权限的文件跳过并如实记录。
 */
const fs = require('fs');
const path = require('path');
const P = require('./paths');

function clearReadonly(p) {
  try {
    const st = fs.lstatSync(p);
    if (st.isFile() && (st.mode & 0o200) === 0) fs.chmodSync(p, 0o666);
  } catch (_) {}
}

function deleteEntry(p) {
  clearReadonly(p);
  fs.rmSync(p, { recursive: true, force: true, maxRetries: 1, retryDelay: 120 });
}

/**
 * 执行清理。items: 扫描结果中被勾选的项。
 * opts: { allowRoots, roots, onProgress, cancelled }
 * 返回 { freedBytes, deletedFiles, deletedItems, failed:[{path,reason}], results:[...] }
 */
function clean(items, opts) {
  const { allowRoots, roots } = opts;
  const onProgress = opts.onProgress || (() => {});
  const state = opts.state || { cancelled: false };
  let freedBytes = 0, deletedFiles = 0, deletedItems = 0;
  const failed = [];
  const results = [];
  const total = items.length;

  items.forEach((it, idx) => {
    if (state.cancelled) return;
    onProgress({ phase: 'cleaning', index: idx, total, path: it.path, name: it.name });
    const chk = P.assertSafe(it.path, allowRoots, roots);
    if (!chk.ok) { failed.push({ path: it.path, reason: '安全拦截：' + chk.reason }); results.push({ id: it.id, path: it.path, ok: false, reason: chk.reason, bytes: 0 }); return; }
    if (P.isReparsePoint(it.path)) { failed.push({ path: it.path, reason: '安全拦截：符号链接/联接点' }); results.push({ id: it.id, path: it.path, ok: false, reason: 'reparse', bytes: 0 }); return; }

    let bytes = 0, files = 0;
    let st;
    try { st = fs.lstatSync(it.path); }
    catch (e) {
      if (e.code === 'ENOENT') { // 已被其它类别删除：按扫描尺寸归属，保证分类明细勾稽
        results.push({ id: it.id, path: it.path, ok: true, bytes: it.size || 0, files: it.files || 0, category: it.category, dedup: true });
        return;
      }
      failed.push({ path: it.path, reason: e.code || String(e) });
      results.push({ id: it.id, path: it.path, ok: false, reason: e.code || String(e), bytes: 0 });
      return;
    }
    try {
      if (st.isDirectory()) {
        // 重新实测（扫描后可能有变化），逐子项删除以统计真实释放量；
        // 目录整体消失（被其它类别先删）时按扫描尺寸归属，保证分类明细与总量勾稽
        let existed = true;
        try { fs.statSync(it.path); } catch (_) { existed = false; }
        const walk = (dir) => {
          let entries;
          try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) {
            if (e.code !== 'ENOENT') failed.push({ path: dir, reason: e.code || String(e) });
            return;
          }
          for (const en of entries) {
            if (state.cancelled) return;
            const full = path.join(dir, en.name);
            if (P.isReparsePoint(full)) continue;
            try {
              if (en.isDirectory()) { walk(full); try { fs.rmdirSync(full); } catch (_) {} }
              else {
                let fst; try { fst = fs.lstatSync(full); } catch (_) { continue; } // 已被其它类别删除
                deleteEntry(full);
                bytes += fst.size; files++;
              }
            } catch (e) { if (e.code !== 'ENOENT') failed.push({ path: full, reason: e.code || String(e) }); }
          }
        };
        walk(it.path);
        try { fs.rmdirSync(it.path); } catch (_) {}
        if (!existed) { bytes = it.size || 0; files = it.files || 0; }
        deletedItems++;
      } else {
        let st2; try { st2 = fs.lstatSync(it.path); } catch (_) { results.push({ id: it.id, path: it.path, ok: true, bytes: it.size || 0, files: it.files || 1, category: it.category, dedup: true }); return; }
        bytes = st2.size; files = 1;
        deleteEntry(it.path);
        deletedItems++;
      }
    } catch (e) {
      failed.push({ path: it.path, reason: e.code || String(e) });
      results.push({ id: it.id, path: it.path, ok: false, reason: e.code || String(e), bytes: 0 });
      return;
    }
    freedBytes += bytes; deletedFiles += files;
    results.push({ id: it.id, path: it.path, ok: true, bytes, files, category: it.category });
    onProgress({ phase: 'cleaned', index: idx, total, path: it.path, freed: bytes });
  });

  return { freedBytes, deletedFiles, deletedItems, failed, results, cancelled: !!state.cancelled };
}

module.exports = { clean };