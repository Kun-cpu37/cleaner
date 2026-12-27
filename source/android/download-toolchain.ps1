$ErrorActionPreference = 'Continue'
$tc = 'C:\Users\Administrator\RaccoonWork\jingpan-guardian\android\toolchain'
New-Item -ItemType Directory -Force -Path $tc | Out-Null
$jobs = @(
  @{ url='https://mirrors.tuna.tsinghua.edu.cn/Adoptium/17/jdk/x64/windows/OpenJDK17U-jdk_x64_windows_hotspot_17.0.21.1_2.zip'; out='jdk17.zip' },
  @{ url='https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip'; out='cmdtools.zip' },
  @{ url='https://mirrors.cloud.tencent.com/gradle/gradle-8.7-bin.zip'; out='gradle.zip' }
)
foreach ($j in $jobs) {
  $dest = Join-Path $tc $j.out
  Write-Output ("START " + $j.out)
  curl.exe -sSL --retry 3 --connect-timeout 20 -o $dest $j.url
  if (Test-Path $dest) { Write-Output ("DONE " + $j.out + " " + [math]::Round((Get-Item $dest).Length/1MB,1) + "MB") } else { Write-Output ("FAIL " + $j.out) }
}
Write-Output 'ALL_DOWNLOADS_FINISHED'