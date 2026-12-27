// 净盘卫士 · electron-builder afterPack 钩子
// 环境中的 rcedit 被安全软件拦截（任何 exe 均 "Unable to commit changes"），
// 改用自研 pefile 资源重写工具写入图标 / 中文版本信息 / 管理员清单。
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

exports.default = async function (context) {
  if (context.electronPlatformName !== 'win32') return;
  const exe = path.join(context.appOutDir, 'JingPanGuardian.exe');
  const py = process.env.BOX_AGENT_PYTHON || 'python';
  const script = path.join(__dirname, 'patch_exe2.py');
  const ico = path.join(__dirname, '..', 'assets', 'icon.ico');
  const manifest = path.join(__dirname, 'app.manifest');
  const log = path.join(__dirname, 'afterpack.log');
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const out = execFileSync(py, [script, exe, ico, manifest], { timeout: 300000, encoding: 'utf8', maxBuffer: 1024 * 1024 });
      fs.writeFileSync(log, 'OK attempt=' + attempt + '\n' + out);
      console.log('  • afterPack: PE 资源已写入（图标/版本/管理员清单）');
      return;
    } catch (e) {
      lastErr = e;
      fs.writeFileSync(log, 'FAIL attempt=' + attempt + '\n' + (e.stdout || '') + '\n' + (e.stderr || '') + '\n' + String(e.message));
      await new Promise(r => setTimeout(r, 5000));
    }
  }
  throw lastErr;
};