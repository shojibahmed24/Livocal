# Certificate pinning & root detection plan

## Current pin set

`android/app/src/main/res/xml/network_security_config.xml` pins
`livocal.app` and `www.livocal.app` to three SPKI hashes:

| Chain element | SHA-256 SPKI |
|---|---|
| `CN=livocal.app` leaf | `JQjb9yhVrtwGH9IqGxGbAZcUi2+pT37zzxwbRbiCWu4=` |
| Google Trust Services `WE1` intermediate | `kIdp6NNEd8wsugYyyIYFsi1ylMCED3hZbSR8ZFsa/A4=` |
| Google Trust Services Root R4 | `mEflZT5enoR1FuXLgYYGqnVEoZvmf9c2bVBpiOjYQ0c=` |

The pin-set expires on **2027-03-31**. After that date Android ignores the
pins (normal CA trust) until a new build is shipped.

## Rotation checklist (before 2027-03-31)

1. Run `keytool -printcert -sslserver livocal.app:443 -rfc` and extract the
   new leaf + intermediates.
2. Convert each public key to SPKI SHA-256 (Node `X509Certificate.publicKey.export({type:'spki',format:'der'})`).
3. Keep at least one old pin that is still in the chain; add the new pins.
4. Set a new expiration (max 12 months out).
5. Build, install on a test device, and verify login, chat, OTP, statuses and
   calls before shipping.
6. If a bad pin ships, publish a rollback build with the `<pin-set>` removed
   (or the expiration already passed). Do not rely on a remote switch for
   recovery.

## Scope note

Android network-security-config pinning applies to native/OkHttp traffic.
Flutter's `dart:io` HTTP/WebSocket stack uses BoringSSL and its own trust
store, so this config is not a complete pin for every Dart request. Treat it
as defence-in-depth; a future Dart `HttpClient`/WebSocket wrapper can enforce
the same pins for Dart traffic.

## Root / Magisk detection

`MainActivity.kt` exposes `com.livocal.app/security.isRooted`, which checks
for `test-keys`, common `su` paths and Magisk paths. `SecurityService` logs a
`rooted_device` analytics/crashlytics signal at startup. It is deliberately a
**warning signal, not a hard block**, because custom ROMs and some vendor
builds can produce false positives.

## App Check

App Check enforcement remains off until the Play-signed build and Play
Integrity registration exist. Status/2FA/change-number/feedback/export calls
already send App Check tokens and are in the protected-path set.
