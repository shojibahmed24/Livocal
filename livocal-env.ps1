# Livocal portable Windows toolchain (all dependencies outside C:).
# Usage in PowerShell:  . .\livocal-env.ps1
$LivocalRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

$required = @(
  'G:\src\flutter\bin\flutter.bat',
  'G:\src\jdk-17\bin\java.exe',
  'G:\Android\Sdk\platform-tools\adb.exe',
  'G:\.gradle',
  'G:\livocal-env\pub-cache-livocal',
  'G:\livocal-env\android-home\debug.keystore',
  'H:\FormPilotTools\node-v26.13.0-win-x64\node.exe',
  'H:\FormPilotTools\node-v26.13.0-win-x64\npm.cmd',
  'H:\FormPilotTools\git\cmd\git.exe'
)
foreach ($path in $required) {
  if (-not (Test-Path -LiteralPath $path)) {
    throw "Livocal portable toolchain item missing: $path"
  }
}

$env:JAVA_HOME = 'G:\src\jdk-17'
$env:ANDROID_HOME = 'G:\Android\Sdk'
$env:ANDROID_SDK_ROOT = 'G:\Android\Sdk'
$env:ANDROID_USER_HOME = 'G:\livocal-env\android-home'
$env:GRADLE_USER_HOME = 'G:\.gradle'
$env:PUB_CACHE = 'G:\livocal-env\pub-cache-livocal'
$env:npm_config_cache = 'G:\livocal-env\npm-cache'
$env:FLUTTER_ROOT = 'G:\src\flutter'

$prefix = @(
  'G:\src\flutter\bin',
  'H:\FormPilotTools\node-v26.13.0-win-x64',
  'H:\FormPilotTools\bin',
  'H:\FormPilotTools\git\cmd',
  'H:\FormPilotTools\git\bin',
  'G:\src\jdk-17\bin',
  'G:\Android\Sdk\platform-tools'
) -join ';'
if (Test-Path -LiteralPath 'G:\livocal-env\gh\gh.exe') {
  $prefix = "G:\livocal-env\gh;$prefix"
}
$env:PATH = "$prefix;$env:PATH"

Write-Host "Livocal portable toolchain ready (no C: dependency). Repo: $LivocalRoot"
Write-Host "flutter=G:\src\flutter  node=H:\FormPilotTools\node-v26.13.0-win-x64  jdk=G:\src\jdk-17  android=G:\Android\Sdk"
