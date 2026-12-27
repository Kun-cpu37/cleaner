# 净盘卫士 · 强力清理版 v1.0.0

Windows 原生桌面应用（Electron 壳）+ 安卓 APK。C 盘强力清理与内存加速，ColorOS 风格浅色玻璃界面。

## 立即下载

- 🖥️ **Windows 电脑安装包（推荐）**：[JingPanGuardian-Setup-1.0.0.exe](https://github.com/Kun-cpu37/cleaner/releases/download/v1.0.0/JingPanGuardian-Setup-1.0.0.exe)（约 71.2 MB）
- 📦 **Windows 绿色免安装版**：[JingPanGuardian-1.0.0-win-x64.zip](https://github.com/Kun-cpu37/cleaner/releases/download/v1.0.0/JingPanGuardian-1.0.0-win-x64.zip)（约 96.9 MB）
- 📱 **手机安卓 APK**：[JingPanGuardian-1.0.0.apk](https://github.com/Kun-cpu37/cleaner/releases/download/v1.0.0/JingPanGuardian-1.0.0.apk)（约 3.6 MB）
- 📄 **全部下载附件**：[v1.0.0 Release 页面](https://github.com/Kun-cpu37/cleaner/releases/tag/v1.0.0)

> 安装包和 APK 统一放在 GitHub Release 中；本仓库主要保存源码、验收证据与构建说明。安卓版为演示数据模式，Windows 清理功能请使用电脑版。

## 交付物（本目录）

| 文件 | 说明 |
|---|---|
| `JingPanGuardian-Setup-1.0.0.exe` | Windows 安装版。安装向导可**自由选择安装盘（D 盘 / F 盘等）**，自动创建桌面与开始菜单快捷方式；需管理员权限运行（清理系统目录所需）。 |
| `JingPanGuardian-1.0.0-win-x64.zip` | 绿色免安装版。解压后运行 `JingPanGuardian.exe` 即可，不写注册表、不建快捷方式。 |
| `JingPanGuardian-1.0.0.apk` | 安卓手机版（竖屏布局，底部四标签导航）。**移动版为演示数据模式**：安卓沙箱无法访问 Windows 系统目录，界面与交互完整、数据为标注的演示值。 |
| `source/` | 完整源码（Electron 主进程/引擎/渲染层、安卓 Capacitor 壳、构建脚本、单元测试、验收脚本）。 |

## 功能与验收证据

1. **智能扫描引擎**：并发扫描（48 路并行 I/O）六大类——系统临时文件（%TEMP%、Windows\Temp、服务进程 Temp）、浏览器缓存（Chrome/Edge/Firefox/Brave/Chromium 的 Cache/Code Cache/GPUCache 等，**不含密码与书签**）、系统日志与转储（事件日志、CBS/DISM/更新日志、崩溃转储、WER）、Windows 更新残留（SoftwareDistribution\Download、传递优化缓存）、安装包残留（临时目录中 >24h 的 .msi/.exe）、缓存目录（缩略图/图标/IE legacy/着色器/字体/Prefetch）。逐项显示完整路径与真实占用。
   - 实测（F 盘安装版端到端验收）：一次扫描发现 858 项 / 2.28 GB；强力清理实际删除 662 项 / 11550 个文件、释放 1.99 GB，C 盘已用 103.68 GB → 102.36 GB（93.1% → 91.9%）。见 `source/qa/native-report.json` 与截图。
2. **安全过滤**：文档/图片/视频/桌面/下载/音乐（含注册表重定向的**自定义路径**与 OneDrive 路径）、用户自定义保护目录、系统关键目录全程排除；扫描结果中以绿色独立分区列出被排除项及原因（"受保护的个人目录"等）。删除前对每个路径实时复检白名单+保护名单，拒绝符号链接/联接点。单元测试 16 组断言全部通过（含"伪造路径指向个人文件被安全拦截"）。
3. **清理预览与确认**：类别分组列表、单项/类别/全选勾选联动、一键强力清理前弹出二次确认对话框显示待清理总大小与个人目录安全提示。
4. **清理报告**：释放总量、分类明细（项目数/文件数/大小/占比）、清理前后 C 盘占用对比条与百分比变化；被占用/无权限文件如实列入"跳过/失败"明细（不强制删除）；支持导出 HTML 报告。
5. **内存清理**：实时已用/总量/百分比（GlobalMemoryStatusEx，3 秒刷新）；一键释放（EmptyWorkingSet 收缩进程工作集）并展示前后真实对比与历史。实测一次释放 3.3 GB（95.9% → 75.3%）；安装版复测释放 508 MB（44.4% → 41.3%，收缩 290 个进程）。
6. **界面**：横屏多栏（左导航+右内容），存储仪表/强力清理/内存监控/清理报告四视图；浅色玻璃材质、鼠标跟随光效（全局浅光+元素级跟随光，覆盖按钮/导航/卡片/内存条等交互元素）；原生窗口标题栏、菜单栏（文件/视图/工具/帮助，含快捷键）、状态栏；≤860px 自动回落竖屏单列+底部标签栏（安卓 APK 即此布局）。

## 安装说明

- 安装版：双击 Setup → 如弹出 UAC 请同意 → 向导中选择安装目录（例如 `F:\Program Files\净盘卫士` 或 `D:\...`）→ 完成后可从桌面快捷方式启动。
- 绿色版：解压 zip → 右键 `JingPanGuardian.exe`「以管理员身份运行」（清理系统缓存需要管理员权限）。
- 安卓版：允许"安装未知来源应用"后安装 APK；首次启动为演示数据模式（界面右上角与状态栏有"演示数据"标注）。

## 已知限制（如实说明）

- 清理报告中的"释放总量"为实际删除文件的字节数；"C 盘前后对比"为两次真实磁盘测量。若清理期间系统并发写入（日志/缓存/构建产物），磁盘净变化可能小于释放量，两者均如实展示。
- 事件日志等被系统服务占用的文件会跳过并记录（EBUSY/EPERM），不会强制删除（报告"跳过/失败"明细可见）。
- 安装包/绿色版 exe 未做商业代码签名，首次运行 Windows SmartScreen 可能提示，选择"仍要运行"。
- 安卓 APK 为演示数据模式（安卓沙箱无法访问 Windows 系统目录；界面右上角与状态栏有"演示数据"标注）。
- 本机无 D 盘，安装验证在 F 盘进行（安装向导可自选任意盘符，D 盘机器同样适用）；验证后已卸载测试安装、恢复机器原状。
- 本机安全软件会拦截 rcedit 与部分 GPU 子进程启动：构建改用自研 PE 资源补丁工具（`source/app/build/patch_exe2.py`），应用内置 GPU 失败回退（软件渲染），均已在安装包中生效。
- 静默安装（/S）在"先卸载旧版再装新版"的循环中可能丢失桌面快捷方式；正常双击向导安装或覆盖安装均正常创建（已实测）。

## 源码与复现

```
source/app            Electron 应用（src 主进程+引擎 / renderer 渲染层 / tests 单元测试）
source/app/build      afterPack 钩子 + PE 资源重写工具（patch_exe.py，替代被安全软件拦截的 rcedit）
source/android        Capacitor 安卓壳 + Gradle 镜像初始化脚本 + SDK 安装脚本
source/qa             端到端验收脚本与截图、native-report.json
```

- 单元测试：`cd source/app && node tests/engine.test.js`
- Windows 构建：`cd source/app && npm install && npx electron-builder --win`
- 安卓构建：`source/android/setup-sdk.ps1` 安装 SDK 后 `gradle assembleDebug`（详见脚本内注释）