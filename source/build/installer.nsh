; 净盘卫士 · 强力清理版 NSIS 自定义段
; 安装目录由用户在安装向导中自由选择（支持 D:\ 等任意盘符），
; 桌面快捷方式与开始菜单快捷方式由 electron-builder nsis 配置自动创建。

!macro customInit
  ;  assisted 安装模式：保留安装目录选择页
!macroend

!macro customInstall
  ; 安装后写入标记文件，便于绿色版/安装版识别
  FileOpen $0 "$INSTDIR\installed.marker" w
  FileWrite $0 "JingPanGuardian installed $\r$\n"
  FileClose $0
  ; 确保桌面快捷方式存在（静默安装时 NSIS 可能跳过默认创建）
  SetShellVarContext all
  CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  SetShellVarContext current
  CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
!macroend