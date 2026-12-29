; 净盘卫士 · 强力清理版 NSIS 自定义段
; 默认安装到 F:\净盘卫士（若 F 盘存在）；安装向导仍保留目录选择页，
; 用户可自由改到 D:\ 等任意盘符。桌面/开始菜单快捷方式由 electron-builder 自动创建，
; 本段额外在安装结束时兜底创建当前用户与所有用户的桌面快捷方式。

!macro customInit
  IfFileExists "F:\*" 0 jpNoFDefault
    StrCpy $INSTDIR "F:\净盘卫士"
  jpNoFDefault:
!macroend

!macro customInstall
  FileOpen $0 "$INSTDIR\installed.marker" w
  FileWrite $0 "JingPanGuardian installed $\r$\n"
  FileClose $0

  SetShellVarContext all
  CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  SetShellVarContext current
  CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
!macroend
