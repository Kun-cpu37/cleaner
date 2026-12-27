$ErrorActionPreference = 'Continue'
$root = 'C:\Users\Administrator\RaccoonWork\jingpan-guardian\android'
$tc = Join-Path $root 'toolchain'
$sdk = Join-Path $root 'sdk'
if (-not (Test-Path (Join-Path $sdk 'cmdline-tools\latest\bin\sdkmanager.bat'))) {
  Write-Output '== extract =='
  Expand-Archive -Path (Join-Path $tc 'jdk17.zip') -DestinationPath $tc -Force
  Expand-Archive -Path (Join-Path $tc 'gradle.zip') -DestinationPath $tc -Force
  Expand-Archive -Path (Join-Path $tc 'cmdtools.zip') -DestinationPath (Join-Path $sdk 'cmdline-tools-tmp') -Force
  New-Item -ItemType Directory -Force -Path (Join-Path $sdk 'cmdline-tools') | Out-Null
  if (Test-Path (Join-Path $sdk 'cmdline-tools\latest')) { Remove-Item (Join-Path $sdk 'cmdline-tools\latest') -Recurse -Force }
  Move-Item (Join-Path $sdk 'cmdline-tools-tmp\cmdline-tools') (Join-Path $sdk 'cmdline-tools\latest')
}
$env:JAVA_HOME = (Get-ChildItem $tc -Directory | Where-Object { $_.Name -like 'jdk-17*' } | Select-Object -First 1).FullName
Write-Output ("JAVA_HOME=" + $env:JAVA_HOME)
$javaVer = & (Join-Path $env:JAVA_HOME 'bin\java.exe') -version 2>&1 | Out-String
Write-Output $javaVer
$env:ANDROID_HOME = $sdk
$sm = Join-Path $sdk 'cmdline-tools\latest\bin\sdkmanager.bat'
Write-Output '== licenses =='
$yes = ("y`n" * 30)
$yes | & $sm --licenses --sdk_root=$sdk 2>&1 | Select-Object -Last 2 | Out-String | Write-Output
Write-Output '== install components =='
& $sm --sdk_root=$sdk "platform-tools" "platforms;android-34" "build-tools;34.0.0" 2>&1 | Select-Object -Last 4 | Out-String | Write-Output
Write-Output 'SDK_SETUP_DONE'