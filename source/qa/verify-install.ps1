$s = (New-Object -ComObject WScript.Shell).CreateShortcut('E:\Desktop\净盘卫士 · 强力清理版.lnk')
Write-Output ("TARGET=" + $s.TargetPath)
Write-Output ("WORKDIR=" + $s.WorkingDirectory)
Start-Process -FilePath 'F:\JingPanGuardian\JingPanGuardian.exe' -ArgumentList '--remote-debugging-port=9224'
Write-Output 'LAUNCHED'