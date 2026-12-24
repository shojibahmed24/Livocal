# Livocal Agent Instructions

- Workspace: `H:\dev\livocal-freelancer` (branch usually `refactor/p3-modularization`). Read `docs/NEXT_SESSION_HANDOFF.md` first for current state, remaining work, and history.
- Windows C: will be reinstalled; all project toolchains/caches live on G: and H:. Before running Flutter/Node/Gradle commands in a fresh shell, dot-source the portable environment:
  ` . .\livocal-env.ps1 ` (PowerShell) or ` call livocal-env.cmd ` (cmd).
  This sets `PUB_CACHE=G:\livocal-env\pub-cache-livocal`, Flutter/JDK/Android/Gradle paths on G:, Android user home with the debug keystore on G:, and portable Node/Git from `H:\FormPilotTools`.
- Keep responses concise; user communicates in Bangla. Do not claim live-ready/complete while the server route split or ARB/intl migration is unfinished.
- Preserve all existing functions/behavior when extracting code. Use small tested commits and push after verifying. Never print, copy, or commit secrets from `backend/.env` or other credential files.
- Backend tests: all non-emulator `node scripts/test_*.js` suites (skip `*emulator*`, `*http_billing*`, `*loadtest*`). Flutter checks: `flutter analyze --no-fatal-infos`, `flutter test`, `flutter build apk --debug`.
- `android/local.properties` is local/ignored but required: `sdk.dir=G:\\Android\\Sdk`, `flutter.sdk=G:\\src\\flutter`. Do not commit machine-specific local properties or `G:\` paths into CI-sensitive tracked Gradle settings without guarding them.
