# Production build with obfuscation and split debug symbols.
#
# Usage:
#   pwsh tool/build_release.ps1                 # App Bundle (Play Store)
#   pwsh tool/build_release.ps1 -Target apk     # APK for direct install
#
# Set the relay URL for the environment you are shipping (defaults to the
# pinned custom domain; staging should only override with an https host):
#   -Stage prod|staging [-RelayUrl https://...]
param(
    [ValidateSet('aab', 'apk')]
    [string]$Target = 'aab',
    [ValidateSet('prod', 'staging')]
    [string]$Stage = 'prod',
    [string]$RelayUrl = 'https://livocal.app',
    [switch]$PlayBilling
)

$ErrorActionPreference = 'Stop'

if (-not $RelayUrl.StartsWith('https://')) {
    throw "Release builds require an https:// relay URL (got: $RelayUrl)"
}
$relay = $RelayUrl.TrimEnd('/')
if ($relay -notmatch '^https://(www\.)?livocal\.app$') {
    Write-Warning "Relay URL $relay is not the pinned livocal.app host; verify App Check and TLS pinning before release."
}

Write-Host "Building $Target for $Stage (relay: $relay)"

$symbolsDir = "build/symbols/$Stage"
New-Item -ItemType Directory -Force -Path $symbolsDir | Out-Null

$common = @(
    '--release',
    '--obfuscate',
    "--split-debug-info=$symbolsDir",
    "--dart-define=RELAY_URL=$relay"
)
if ($PlayBilling) {
    $common += '--dart-define=PLAY_BILLING_ENABLED=true'
}

if ($Target -eq 'aab') {
    flutter build appbundle @common
    Write-Host "AAB: build/app/outputs/bundle/release/app-release.aab"
} else {
    flutter build apk @common
    Write-Host "APK: build/app/outputs/flutter-apk/app-release.apk"
}

Write-Host @"

Symbols: $symbolsDir
Keep this folder private. To de-obfuscate a Crashlytics stack trace:

  flutter symbolize -i <stacktrace.txt> -d $symbolsDir/app.android-arm64.symbols

Reminders:
  - android/key.properties + upload keystore must exist for a release build.
  - Play App Signing must be enabled before the first upload.
  - Play Billing build: pwsh tool/build_release.ps1 -PlayBilling (hides manual
    bKash/crypto gateways to comply with Google Play Payments policy).
"@
