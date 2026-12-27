'use strict';
/*
 * 净盘卫士 · 内存模块
 * 实时内存占用：GlobalMemoryStatusEx（精确到字节，异步调用不阻塞 UI）。
 * 一键释放：EmptyWorkingSet 收缩可安全访问进程的工作集，前后对比为真实测量值。
 */
const os = require('os');
const { execFile } = require('child_process');

const PS_STATUS = `
$ErrorActionPreference='Stop'
Add-Type -Namespace Win32 -Name Mem -MemberDefinition '
[DllImport("kernel32.dll", SetLastError=true)] public static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);
[StructLayout(LayoutKind.Sequential)] public struct MEMORYSTATUSEX { public uint dwLength; public uint dwMemoryLoad; public ulong ullTotalPhys; public ulong ullAvailPhys; public ulong ullTotalPageFile; public ulong ullAvailPageFile; public ulong ullTotalVirtual; public ulong ullAvailVirtual; public ulong ullAvailExtendedVirtual; }'
$s = New-Object Win32.Mem+MEMORYSTATUSEX
$s.dwLength = [System.Runtime.InteropServices.Marshal]::SizeOf($s)
[void][Win32.Mem]::GlobalMemoryStatusEx([ref]$s)
@{ total=[double]$s.ullTotalPhys; avail=[double]$s.ullAvailPhys; load=[int]$s.dwMemoryLoad } | ConvertTo-Json -Compress
`;

const PS_RELEASE = `
$ErrorActionPreference='SilentlyContinue'
Add-Type -Namespace Win32 -Name Ps -MemberDefinition '
[DllImport("psapi.dll")] public static extern bool EmptyWorkingSet(IntPtr hProcess);'
$n=0
foreach ($p in Get-Process) {
  try {
    if ($p.Id -le 4) { continue }
    if ($p.ProcessName -match '^(csrss|wininit|services|lsass|smss|winlogon|fontdrvhost|dwm|LogonUI|System|Registry|Memory Compression)$') { continue }
    if ([Win32.Ps]::EmptyWorkingSet($p.Handle)) { $n++ }
  } catch {}
}
[GC]::Collect(); [GC]::WaitForPendingFinalizers()
@{ trimmed=$n } | ConvertTo-Json -Compress
`;

function runPS(script, timeout = 25000) {
  return new Promise((resolve, reject) => {
    const enc = Buffer.from(script, 'utf16le').toString('base64');
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc],
      { encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err) return reject(err);
        try { resolve(JSON.parse(String(stdout).trim())); } catch (e) { reject(e); }
      });
  });
}

async function status() {
  try {
    const r = await runPS(PS_STATUS, 12000);
    const total = r.total, avail = r.avail;
    return { total, avail, used: total - avail, percent: Math.round((total - avail) / total * 1000) / 10, source: 'GlobalMemoryStatusEx' };
  } catch (_) {
    const total = os.totalmem(), free = os.freemem();
    return { total, avail: free, used: total - free, percent: Math.round((total - free) / total * 1000) / 10, source: 'os' };
  }
}

async function release() {
  const before = await status();
  let trimmed = 0;
  try { trimmed = (await runPS(PS_RELEASE, 30000)).trimmed || 0; } catch (_) {}
  await new Promise(r => setTimeout(r, 900));
  const after = await status();
  return {
    before, after, trimmed,
    freed: Math.max(0, before.used - after.used),
    percentBefore: before.percent, percentAfter: after.percent,
    at: new Date().toISOString()
  };
}

module.exports = { status, release };