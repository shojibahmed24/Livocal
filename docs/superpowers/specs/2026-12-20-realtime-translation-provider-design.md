# Realtime Translation Provider Switch (Admin-Controlled) — Design

Date: 2026-12-20
Status: Draft for owner approval

## 1. Intent and why

Livocal's live call translation is currently wired to one engine: Google Gemini 4
Live Translate (with a dormant Microsoft Azure branch). The owner cannot always
pay for Gemini (card/billing problems) and wants the platform to be
provider-agnostic:

- Switch the **realtime voice translation** provider from the admin panel at any
  time (today: **Gemini** or **Palabra.ai**; future providers must be pluggable
  without editing the relay).
- If the active provider cannot translate a language pair, the app tells the
  user in their own language that translation for that language is not
  available yet and is coming soon, and the call continues as direct voice.
  When the active provider does support the pair (for example Gemini for
  Bangla), that message must not appear.
- Azure is not wanted; remove it completely.

Non-realtime AI work (chat text translation, call summaries, proposals) is
**not** part of this change. The owner has decided those will move to
OpenRouter separately; this design only covers the live voice translation
provider.

## 2. Goals

- **G1 — Admin switch:** Admin panel page lists realtime providers, shows
  configuration and language coverage, and lets the admin select the active
  provider. The choice is stored in Firestore, applies to new calls immediately
  (no redeploy/restart), and leaves calls already in progress on their current
  provider. Once a call starts its first relay session, its provider is pinned
  to the logical call (`callId`) across both participants, reconnects and
  mid-call language changes until the call ends.
- **G2 — Provider-agnostic core:** `/ws/live-call` in `backend/server.js` talks
  only to a generic translation-session contract. Adding a provider means
  adding one module under `backend/services/translation/providers/` and
  registering it; `server.js` is not edited per provider.
- **G3 — Remove Azure:** delete `azure.js`, Azure language maps, the
  `microsoft-cognitiveservices-speech-sdk` dependency, Azure branches in
  `server.js`, the Azure proof script and Azure docs/copy.
- **G4 — Capability routing:** a language pair is translated only when the
  active provider supports both directions for both languages. Otherwise the
  relay answers `LANG_UNSUPPORTED` and the call continues direct voice, unbilled
  (exactly like unsupported languages today). No partial one-way translation.
- **G5 — Server-driven language capabilities for the app:** the Flutter app no
  longer hardcodes Gemini's language list. It reads the active provider's
  supported languages from the relay, so switching provider changes which
  languages translate and where the "coming soon" message appears without an
  app release.
- **G6 — Palabra provider ready:** ship a Palabra.ai adapter using its
  server-side WebSocket Speech-to-Speech API (`PALABRA_API_KEY`). It is
  selectable in admin as soon as the key is configured; without the key it is
  listed but disabled.
- **G7 — Persistence and safe defaults:** Firestore stores the admin choice;
  `TRANSLATION_PROVIDER` env remains the default/fallback when no admin choice
  exists or the chosen provider is no longer configured. Nothing changes for an
  existing Gemini-only deployment until the admin switches.
- **G8 — Legal/ops truth:** privacy policy, `DATA_SAFETY.md`, provider docs,
  health probe and alert workflow reflect that audio may go to the configured
  provider (Gemini or Palabra.ai, both zero-retention live processors).

## 3. Non-goals / out of scope

- Text translation (`/api/translate`), call summaries, proposals: unchanged in
  this task.
- Per-provider cost accounting in billing ledger/admin profit views: the
  existing `geminiCostUsd` rate (`GEMINI_MINUTE_COST_USD`, default 0.035) stays
  as-is for now; Palabra's real cost ($0.04/min per stream, ~2 streams per
  two-way call) is not modelled here. Noted as follow-up.
- In-app rename of internal Dart classes/files (`GeminiLiveTranslator`,
  `gemini_live_translator.dart`); only user-visible strings change.
- Palabra LiveKit/WebRTC mobile SDK path, voice cloning, glossaries, auto
  language detection, provider fallback chains or automatic failover.
- Changing minute pricing or retail packs.

## 4. Current state (what this touches)

- `backend/server.js` (~14k lines) owns the live path inline: `geminiWs`,
  `azureSession`, `isGeminiReady`, `initAzureSession()`, `initGeminiSession()`,
  binary/base64 audio forwarding, `swap_languages`, `cleanup()`, boot probe
  `runGeminiBootProbe()`, `/health.geminiProbe`, `/api/ops/health-detail`.
- `backend/services/translation/index.js` hard-codes `gemini | azure`;
  `languages.js` holds Gemini + Azure maps; `routing.js` picks the peer socket
  (`selectTranslationTarget`); `probe.js` builds the Gemini handshake probe;
  `azure.js` is the dormant SDK session.
- App-facing `/ws/live-call` protocol is already provider-neutral: `ready`,
  `audio_out` (base64 PCM16 24 kHz mono), `transcript`, `interrupted`,
  `error`, `billing_update`. App streams binary PCM16 16 kHz mono (or
  `realtimeInput.audio` JSON frames) and sends a `setup` message with
  `langA`/`langB` (`code`, names, hint), `model`, `voice`, `callId`.
- App (`lib/features/calls/`) statically knows Gemini's limits:
  `CallLanguageRegistry.directVoiceOnlyCodes = {'as','or','ps','yo'}`,
  `CallLanguage.geminiCode`, `CallRepository.isTranslatableLanguage`,
  `spoken_language_gate.dart` filters `translatableLanguages`,
  `different_language_call_sheet.dart` shows the existing snackbar, and
  `gemini_live_translator.dart` refuses `_langB.geminiCode.isEmpty` and still
  has a legacy direct-to-Gemini fallback with a saved personal API key.
- Billing starts only in `handleUpstreamReady()` (upfront minute 1 +
  metering), which every provider triggers via `onReady`. A provider that is
  never ready therefore never bills.
- Admin panel: `/admin` dashboard (`backend/public/admin/index.html` sidebar)
  plus server-rendered pages under `/admin/*` (for example
  `/admin/minute-packs` in `backend/pages/admin_packs.js`), protected by the
  admin session cookie + CSRF and audited via `logAdminAuthEvent`. Runtime
  settings use Firestore `system_config/<doc>` (e.g. `minute_packs`,
  `deposit_gateways`).

## 5. Approaches considered

1. **Adapter registry + generic session contract (chosen).** Extract Gemini
   into a provider module, add Palabra as another module, and make
   `server.js` drive a single session object. Pros: adding a provider is one
   file + registry entry; each adapter testable against a local mock socket;
   admin page lists providers automatically. Cons: one-time refactor of the
   live-call path in `server.js`; Gemini quirks (IPv4 socket, 1007 handling,
   transcripts) must be preserved while moving.
2. **Keep Gemini inline and add more branches** (what Azure did). Fastest
   short-term, but directly violates G2; every provider grows `server.js`.
   Rejected.
3. **Separate sidecar gateway microservice** with a uniform WS protocol.
   Clean isolation but adds a second Render service, cost, cold starts,
   latency, and deployment surface. Overkill for current scale. Rejected.
4. **Env-var switching only (`TRANSLATION_PROVIDER` + restart).** Owner
   explicitly asked for admin-panel switching; rejected as primary control
   (kept only as the environment default/fallback).

## 6. Design

### 6.1 Provider contract

Each provider module exports a descriptor and a session class/factory.

```js
// backend/services/translation/providers/<id>.js
export const descriptor = {
  id: 'gemini',                       // stable key stored in Firestore
  displayName: 'Google Gemini',
  requiredEnv: ['GEMINI_API_KEY'],    // names only, never values
  isConfigured(),                    // reads process.env on each call
  sourceCode(appCode),               // app code -> provider source code or ''
  targetCode(appCode),               // app code -> provider target code or ''
  supportsCode(appCode),             // sourceCode && targetCode for this app code
  supportedCodes(),                  // subset of the 76 app codes
  notes(),                           // optional admin-facing warnings (e.g. Bangla)
  limits: { concurrentStreams: 10 }, // optional, display only
  probe?(),                          // optional handshake probe -> {state, code?, reason?, at}
  createSession({ options, callbacks }),
};
```

One session = one speaker direction (same as today). Contract:

- `start()` — connect/configure upstream; resolves once started/connecting;
  readiness is signalled through `callbacks.onReady()`.
- `sendAudio(pcm16kBuffer)` — raw PCM16 mono 16 kHz chunk from the app; ignored
  before ready or after stop.
- `stop()` — idempotent teardown; no callbacks after stop.
- Callbacks: `onReady()`, `onAudio(buffer24k)`, `onTranscript(text)`
  (translated subtitle), `onPartial(text)` (optional), `onSourceTranscript(text)`
  (optional; only forwarded by relay for standalone interpreter demos, not
  two-phone calls, preserving today's behavior), `onInterrupted()`,
  `onError({ code, message })`, `onClosed(reason)`.

The relay keeps ownership of app-facing framing (`audio_out` with
`mimeType: 'audio/pcm;rate=24000'`, `transcript`, `interrupted`, `error`),
billing, routing and call lifecycle. Providers never know about WebSockets
from the app, Firestore, or minutes.

### 6.2 Registry, active provider resolution, capabilities

`backend/services/translation/index.js` becomes the registry:

- `PROVIDERS = { gemini, palabra }`, populated from
  `providers/index.js`/explicit imports. Order defines display order in admin.
- `resolveActiveProvider()` (async):
  1. Runtime admin setting from Firestore
     `system_config/realtime_translation_provider` (`{ provider, updatedAt, updatedBy }`).
     Cached in memory (30 s TTL, invalidated on admin save/reset). If the stored
     provider is registered and `isConfigured()` → `{ provider, source: 'admin' }`.
  2. If stored provider exists but is not configured/valid → log warning and
     fall through (admin page shows the broken override).
  3. Env `TRANSLATION_PROVIDER` (default `gemini` when unset) if registered and
     configured → `{ provider, source: stored ? 'env_fallback' : 'env' }`.
  4. Otherwise first configured provider in order (gemini, then palabra).
  5. Otherwise `{ provider: null, source: 'none' }` → translation unavailable,
     direct voice.
- `providerForPair(fromAppCode, toAppCode)` → active provider if it
  `supportsCode(from)` and `supportsCode(to)`, else `null`. Base-app-code
  canonicalisation lives inside each provider (`bn-IN`→`bn`, `en-GB`→`en` or
  `en-gb`, `tl`→`fil`, `zh-TW`→`zh-Hant` etc.).
- `capabilitiesForActive()` → `{ provider, languages: [...app codes],
  updatedAt }` for the app endpoint and admin display.
- Backend-owned list `backend/services/translation/app_languages.js` holds the
  76 canonical app codes; a test asserts it matches
  `lib/features/calls/models/call_language.dart`.
- Keep `routing.js` unchanged. Remove all Azure exports and `AZURE_*` env
  reads.

### 6.3 Gemini provider (extracted)

`providers/gemini.js` moves the existing inline logic without behavior change:

- `GeminiTranslationSession`: builds the current `setup` payload
  (`models/gemini-4-live-translate`, `DEFAULT_VOICE`/session voice,
  `translationConfig.targetLanguageCode` from `geminiLanguageCode(toCode)`,
  `echoTargetLanguage`, interpreter prompt, input/output transcription),
  connects with `geminiSocketOptions()` (IPv4 pin), maps `setupComplete` →
  `onReady`, `serverContent` audio `inlineData` → `onAudio`,
  `outputTranscription.text` → `onTranscript`,
  `inputTranscription.text` → `onSourceTranscript`, `interrupted` →
  `onInterrupted`, close/error → `onClosed`/`onError` with existing safe
  messages; `stop()` closes the socket.
- `probe()` = current `runGeminiBootProbe()` handshake
  (`buildProbeSetup`), `GEMINI_BOOT_PROBE=false` disables; result states
  unchanged (`ready`, `closed`+code, `no_key`, `timeout`, `error`,
  `running`, `disabled`). Never expose key/URL in errors.
- `supportsCode(code)` uses `geminiLanguageCode(code)` for both directions, so
  the current 72 translatable app languages remain, and `as`, `or`, `ps`, `yo`
  remain unsupported — except this list is no longer hardcoded in the app.
- Gemini env/model/voice config, text-model usage elsewhere, and the
  standalone interpreter demo path stay as they are.

### 6.4 Palabra provider

`providers/palabra.js` + `palabra_languages.js`:

- Env: `PALABRA_API_KEY` (required to become configured). Endpoint default
  `wss://streaming.palabra.ai/streaming-api/{random-hash}/v1/speech-to-speech/stream?token=<key>`
  (random per-session UUID-like path segment). Key stays server-side only.
- `start()`:
  1. Open WS; on open send one `set_task`:
     - `input_stream`: `{ content_type: 'audio', source: { type: 'ws', format: 'pcm_s16le', sample_rate: 16000, channels: 1 } }`
       (the app already streams 16 kHz PCM16 mono; Palabra accepts 16–48 kHz).
     - `output_stream`: `{ content_type: 'audio', target: { type: 'ws', format: 'pcm_s16le' } }`
       (Palabra output is always 24 kHz mono — matches the app's `audio_out`).
     - `pipeline.transcription.source_language` = Palabra source code;
       `pipeline.translations` = `[{ target_language: <palabra target code>, speech_generation: {} }]`;
       `allowed_message_types` includes `partial_transcription`,
       `validated_transcription`, `translated_transcription` (and
       `partial_translated_transcription`), plus default queue configs from
       Palabra's recommended settings.
     - Wait for `task_status` (`command: 'set_task'`, `task_status: 'running'`,
       any of `started|updated|unchanged|resumed`) → `onReady()`; a 15 s
       timeout or `error` message → `onError`.
  2. Audio in: accumulate 16 kHz PCM chunks into ~320 ms buffers (10,240 bytes)
     and send `{ message_type: 'input_audio_data', data: { data: <base64> } }`.
     Flush nothing after stop; drop audio before ready.
  3. Incoming messages: `output_audio_data.data.data` → base64 decode →
     `onAudio(buffer)`; `translated_transcription` (and optionally
     `partial_translated_transcription` only if it does not duplicate finals)
     → `onTranscript(text)`; `validated_transcription` → `onSourceTranscript`;
     `error` → `onError` (map capacity/session-limit errors to
     `TRANSLATION_CAPACITY`, otherwise `TRANSLATION_PROVIDER_ERROR`; message
     must be safe/generic); `warning` (audio pace) → log only.
  4. `stop()`: if open, send `{ message_type: 'end_task', data: { force: true } }`
     and close the socket; mark closed; ignore later events.
- Language capability: static code map built from Palabra's current
  `models-map`: a language is supported only when it is available as **both**
  speech source and translation target (with TTS). Current snapshot
  (2026-12-20): Bangla (`bn`) is source-only (`auto_asr_model.bn = iota`,
  no `bn` in `target_languages_meta`, no `bn` in `auto_tts_model`,
  `to_target: null`), so `bn` is **not** supported and `bn ↔ *` calls fall back
  to direct voice with the "coming soon" message. The mapping table is checked
  in code; tests verify counts and key entries (`bn` unsupported, `en`, `hi`,
  `ar`, `es`, `fr`, `de`, `ur` etc. supported). Revisit the table when Palabra
  adds languages.
- `notes()` for admin: "Bangla is not supported as a translation target yet;
  N of 76 app languages translatable. Up to 10 concurrent streams per account
  (~5 two-way calls)."
- `probe()`: no billed handshake on boot; returns `{ state: isConfigured() ? 'configured' : 'no_key', at }`.
- Not live-verified in this change (no Palabra key available); unit tests run
  the adapter against a local mock WebSocket server using the `ws` package.

### 6.5 Relay (`/ws/live-call`) changes in `server.js`

- Remove `geminiWs`, `azureSession`, `isGeminiReady`, `initAzureSession()`, the
  inline Gemini message/close handlers, and Gemini-specific setup payload
  building. Replace with `let translationSession = null` and
  `let isTranslationReady = false` (or keep a generic `upstreamReady` flag).
- `initTranslationSession()` (replaces `initGeminiSession()`):
  1. `const pinned = await pinProviderForCall(activeCallId)`; for a call this
     resolves the active provider the first time the call reaches the relay and
     reuses that pin for every later socket on the same `callId` (second
     participant, reconnects, `swap_languages`). Standalone sessions (no
     `activeCallId`) have no pin and resolve the active provider per socket.
  2. If none → send error `{ type:'error', code:'TRANSLATION_UNAVAILABLE', message: ... }`; return (call continues direct voice).
  3. If `!providerForPair(langA, langB)` for that provider → send existing
     `{ type:'error', code:'LANG_UNSUPPORTED', message: 'Translation is not available for <A> ⇄ <B>. Call continues with direct voice.' }`; return.
     No wallet deduction/metering happens because `handleUpstreamReady()` is
     never called.
  4. Otherwise create the session from the active provider with
     `{ langA, langB, voice, model }` options and callbacks wired to existing
     `sendTranslationFrame` / `handleUpstreamReady` / status frames. On
     `onReady`: set ready and call `handleUpstreamReady()` (unchanged billing
     start). On `onError`: forward safe error frame and close like today (app
     falls back to direct voice). On `onClosed` before ready: send error and
     close; after ready: existing behavior.
  5. Log provider id and per-provider latency, not keys.
- **Call-level provider pinning** (relay memory, no app or Firestore field):
  `callProviderPins: Map<callId, { providerId, expiresAt }>`. The first relay
  setup for a call pins the provider resolved at that moment; all later
  sessions for the same `callId` (callee join, reconnect, `swap_languages`)
  use the pinned provider. If the pinned provider cannot handle a newly chosen
  language pair after a mid-call language change, the call falls back to direct
  voice for that pair instead of migrating providers mid-call. Pins are
  deleted in `finalizeBillingSession()` / on `call_ended` / terminal status,
  refreshed on use, capped (evict oldest), and expire after 2 hours by a
  periodic sweep so abandoned ringing calls cannot leak memory. A call whose
  first relay setup happens after an admin switch simply pins the new
  provider.
- **One-sided translation guard:** every relay socket for a call resolves the
  same pinned provider and runs the same `providerForPair` check, so both
  participants always get the same translated-or-direct answer. If one side
  never connects to the relay (direct call), the other side's relay attempt
  either succeeds with its own session or is rejected before `onReady`, and
  is never billed without the peer's call.
- Audio forwarding (binary frame or `audio_base64` JSON) calls
  `translationSession.sendAudio(buffer)` when ready. Pre-ready audio is dropped
  as today.
- `swap_languages` re-runs `initTranslationSession()`.
- `cleanup()` stops `translationSession` (replaces Azure/Gemini teardown).
- `buildInterpreterPrompt()` moves into the Gemini adapter (it is
  Gemini-specific).
- Status strings sent to the app become provider-neutral ("Connecting to live
  translation..."), while the app-facing frame shapes and `ready` relay message
  stay identical.

### 6.6 Admin panel

- New server-rendered page `backend/pages/admin_translation_provider.js`:
  `renderAdminTranslationProvider({ providers, active, activeSource, csrf, saved, reset, error })`.
- Routes in `server.js` (same auth/CSRF pattern as `/admin/minute-packs`):
  - `GET /admin/translation-provider` — requires admin session (redirect
    `/admin/login`), no-store, renders:
    - Current active provider and source (`Admin setting`, `Environment
      default`, `Environment fallback — saved choice unavailable`).
    - One card per registered provider: name, short description, status
      Configured / Not configured (shows required env **names** only), language
      coverage ("N of 76 app languages"), notes/gaps (e.g. Bangla not
      translatable on Palabra), plan limits, probe state where available.
    - Radio list (`name="provider"`); unconfigured providers disabled with a
      hint to add the env key in Render. Save button. Secondary form/button
      "Use environment default" (reset).
  - `POST /admin/translation-provider`:
    - Admin session + CSRF checks.
    - `action=reset`: delete `system_config/realtime_translation_provider`,
      invalidate cache, audit `logAdminAuthEvent(req, 'translation_provider_reset', 'success')`, redirect `?reset=1`.
    - Otherwise validate `provider` is registered and `isConfigured()`;
      errors redirect `?error=invalid_provider|not_configured|save_failed`.
    - Save `{ provider, updatedAt, updatedBy: 'admin' }` to
      `system_config/realtime_translation_provider` (merge), invalidate cache,
      kick off the new provider's probe, audit
      `logAdminAuthEvent(req, 'translation_provider_update', 'success')`,
      redirect `?saved=1`.
- Sidebar entry in `backend/public/admin/index.html` (after Minute Packs):
  link to `/admin/translation-provider` labelled "Translation Provider".
- Existing ops detail endpoint `/api/ops/health-detail` reports the active
  provider, source, per-provider configured status, supported-language counts
  and probe state (replaces azure/gemini-only flags where superseded).

### 6.7 Capability endpoint for the app

- `GET /api/translation/capabilities` — `authenticateRequest` + `apiLimiter`,
  `Cache-Control: no-store`, cheap (in-memory active provider + Firestore
  setting cache):
  ```json
  {
    "success": true,
    "provider": "gemini",
    "languages": ["bn", "bn-IN", "en", "en-GB", "..."],
    "updatedAt": "2026-12-20T10:00:00.000Z"
  }
  ```
  `languages` = canonical app codes supported by the active provider for
  two-way translation (both `sourceCode` and `targetCode` non-empty). No keys,
  no model names. If no provider is configured, `provider: null`,
  `languages: []`.

### 6.8 App (Flutter) changes

New `TranslationCapabilities` service (e.g.
`lib/features/calls/services/translation_capabilities.dart`):

- `refresh()` fetches `/api/translation/capabilities` with Firebase ID token
  (3 s timeout), stores `supportedCodes` + timestamp in memory and SharedPref
  for offline/last-known fallback.
- `supports(String code)` normalises via `CallLanguageRegistry.normalizeCode`
  and checks the set. If data was never fetched (fresh install offline), fall
  back to the current bundled Gemini-supported list so behavior is no worse
  than today; the relay remains the source of truth.
- Refresh at app start (fire-and-forget), before `initiateSmartCall`, and
  before connecting a translated call (with last-known fallback). Admin switch
  therefore affects the next call without an app update or restart.

Code changes:

- `gemini_live_translator.dart`:
  - Remove the `_langB.geminiCode.isEmpty` gate and the legacy direct-to-Gemini
    WS path (`forceDirect`, saved personal API keys bypass) so the admin-chosen
    relay provider is always authoritative. The relay remains the only live
    translation transport. (Text-translation local-key code in
    `translation_service.dart` is out of scope.)
  - Treat both `LANG_UNSUPPORTED` and `TRANSLATION_UNAVAILABLE` error codes as
    "language unsupported" → mark unsupported, fall back to direct voice.
  - Keep frame handling (`ready`, `audio_out`, `transcript`, `interrupted`,
    `error`, `billing_update`) unchanged. Class/file names stay for now.
- `call_language.dart`: remove `directVoiceOnlyCodes`, the static
  `translatableLanguages` filter and `geminiCode` once no longer referenced;
  `allLanguages` remains the complete 76-language registry.
- `call_repository.dart`: `isTranslatableLanguage(code)` uses
  `TranslationCapabilities.supports(code)`; `needsSpokenLanguageSetup()` only
  checks that an explicit spoken language exists (any registered language,
  because direct voice calls still work for all languages).
- `spoken_language_gate.dart` + `language_picker_sheet.dart` + account
  settings picker: show all 76 languages; pass the set of currently
  unsupported codes to the picker and show a subtle localized "Translation
  coming soon" tag on those rows. Selecting them is allowed.
- `different_language_call_sheet.dart` (`initiateSmartCall`): refresh
  capabilities, compute `canTranslate` from them; when languages differ and
  `canTranslate` is false, show the localized coming-soon snackbar
  (`translationNotSupportedForLanguage`) and start a direct-voice call
  (`translate = false`), exactly like today's unsupported languages (no minute
  deduction). When `canTranslate` is true (e.g. Gemini active for Bangla), no
  snackbar appears. The Firestore call document is written with this
  `translationEnabled` value (unchanged schema), which is the shared truth for
  the call.
- Incoming call (`receiveIncomingCall`, `incoming_call_screen.dart`,
  `base.dart`): stop hardcoding `translationEnabled: true` for the callee.
  `receiveIncomingCall` takes the incoming session's `translationEnabled` from
  the Firestore snapshot; `IncomingCallScreen` initialises
  `_answerWithTranslation` from that value, refreshes capabilities on
  ring/answer, and forces translation off when the active provider does not
  support the pair. The transcript bubble / call badge shows the localized
  coming-soon notice so both sides know why the call is direct voice.
  Same-language calls remain direct without any coming-soon notice, and
  manually turning translation off for a supported pair keeps the existing
  "direct voice / translation off" wording rather than "coming soon". The
  callee's translation toggle on the incoming screen cannot be enabled for an
  unsupported pair.
- `call_controller.dart` / `active_call_screen.dart`: replace Gemini-specific
  direct-call notice text with provider-neutral wording; when a different-
  language call is running direct voice because the active provider cannot
  translate that pair, show the same localized coming-soon notice (system
  transcript bubble and/or direct-voice badge text) so both caller and callee
  are told. On relay `LANG_UNSUPPORTED`/`TRANSLATION_UNAVAILABLE` mid-flow,
  keep the existing fallback to direct voice and surface the same message.
- Localizations (`lib/shared/utils/app_localizations.dart`, 7 locales):
  - Update `translationNotSupportedForLanguage` to include "coming soon"
    (e.g. EN: "AI translation for this language isn't available yet — coming
    soon. This call will use direct voice."; BN: "এই ভাষায় এখনো AI অনুবাদ নেই
    — শীঘ্রই আসছে। কলটি সরাসরি ভয়েসে চলবে।"), plus a short
    `translationComingSoon` key for picker badges.
  - Replace user-visible "Gemini" branding (12 keys such as
    `callBadgeTranslated`, `geminiLiveVoiceTranslation`,
    `poweredByGeminiFor`, `welcomeBadge2`, `languagesSupported`,
    `geminiAiRateRule`, `geminiSettings`, `answerWithAiTranslation`, privacy
    body) with provider-neutral "AI Live translation" wording in the same 7
    locales. Keys may keep their names; only values change.

### 6.9 Health, probe, ops

- Generalize the boot probe: after server start (3 s) run the active
  provider's `probe()` if it has one; also run it after an admin provider
  change. Store `translationProbe = { provider, state, code?, reason?, at }`.
- `/health` returns `translationProbe` instead of `geminiProbe` (same safe
  fields; no keys/URLs). Update `.github/workflows/health-alert.yml`, `OPS-RUNBOOK.md`,
  `RELEASE-RUNBOOK.md`, `DEPLOYMENT.md`, `test_gemini_probe.js`,
  `test_health_version.js` to read the new field. HTTP status semantics are
  unchanged. Palabra's probe state is `configured` / `no_key`.
- `/api/ops/health-detail`: replace Gemini/Azure-specific booleans with
  `translation: { active, source, providers: [{ id, configured, supportedLanguages, probe }] }`
  while keeping unrelated fields.

### 6.10 Privacy, Data Safety, docs

- `server.js` privacy page (EN + BN blocks): voice translation is performed
  by the configured third-party AI speech-translation provider — Google Gemini
  4 Live Translate or Palabra.ai, both zero-retention live processors. Update
  the subprocessor list accordingly (text translation/summaries remain Google
  Gemini for now). Update `test_privacy_provider_copy.js` to require both
  provider names and forbid Azure.
- `docs/DATA_SAFETY.md`: describe the admin-selectable realtime provider
  (Gemini or Palabra.ai, both zero-data-retention for audio/text); owner
  updates the Play Console Data Safety declaration when Palabra becomes active.
- `docs/TRANSLATION-PROVIDERS.md`: rewrite for admin switching, provider
  capabilities, env vars, adding a provider, Palabra limits.
- `render.yaml`: remove Azure comments; keep `TRANSLATION_PROVIDER=gemini`;
  add optional `PALABRA_API_KEY` (`sync: false`).
- `.gitignore`: remove Azure test-artefact mention.
- `backend/package.json`: remove `microsoft-cognitiveservices-speech-sdk`;
  add test scripts (see §8).

### 6.11 Data model

`system_config/realtime_translation_provider`:

```json
{
  "provider": "gemini",
  "updatedAt": "2026-12-20T10:00:00.000Z",
  "updatedBy": "admin"
}
```

Absent doc = use env default. Keys/secrets are never stored in Firestore.

## 7. Error handling and edge cases

- Admin switches provider while calls are active: existing sockets keep their
  session; new sessions use the new provider immediately (cache invalidated).
- Admin override points to a provider whose key was later removed: runtime
  falls back to env default (or next configured provider) and logs a warning;
  admin page shows the override as unavailable.
- Caller and callee capabilities disagree (one device offline with a stale
  cache, provider switched while ringing, or an older app build): capabilities
  are refreshed on ring/answer where possible, and the relay stays the final
  authority. If the pair is unsupported the relay answers `LANG_UNSUPPORTED`
  before `onReady` (no billing); both current apps then fall back to direct
  voice and show the coming-soon notice. Older app builds already handle
  `LANG_UNSUPPORTED` by falling back to direct voice, so mixed-version calls
  still connect, they just do not show the new localized notice.
- Mid-call language change to a pair the pinned provider does not support:
  relay answers `LANG_UNSUPPORTED`; that call continues direct voice; the
  provider is not swapped mid-call. The next call resolves the admin setting
  again.
- Provider switch while a call is ringing: if the call already has a relay
  session (caller connected first), the pin keeps the call on the old
  provider. If no relay session exists yet, the first setup pins the new
  provider and the normal capability check decides translated vs direct.
- Active provider supports neither source nor target of a pair, or pair
  partially supported (e.g. Palabra `bn → en` works one-way but `en → bn` has
  no target): pair is treated unsupported; `LANG_UNSUPPORTED`; direct voice;
  unbilled.
- Client has stale capabilities (app not refreshed): relay rejects in
  `initTranslationSession()` before opening any session/ready callback, so no
  billing happens; app receives `LANG_UNSUPPORTED`, switches to direct voice
  and shows the localized notice.
- Palabra upstream errors/quota/concurrency (10 streams/account): map to
  `TRANSLATION_CAPACITY` / `TRANSLATION_PROVIDER_ERROR` with safe text;
  existing app error → direct-voice fallback applies.
- Firestore unavailable when reading provider setting: use last cache, then
  env default.
- No provider configured at all: capabilities endpoint returns empty list;
  app shows coming-soon and uses direct voice; relay answers
  `TRANSLATION_UNAVAILABLE` if a stale client connects.

## 8. Testing strategy

Backend (Node scripts, wired into `.github/workflows/flutter_ci.yml` and
`package.json`):

- Rewrite `test_translation_pairs.js` → registry/capability contract:
  Gemini supports 72 app languages; Palabra snapshot supports its expected set
  and **not** `bn`; `providerForPair('bn','en')` is `'gemini'` for Gemini and
  `null` for Palabra; env default resolution; admin override precedence;
  unconfigured override fallback; app-language list parity with
  `call_language.dart`; no Azure references.
- New `test_palabra_provider.js`: local mock WebSocket server using `ws`;
  assert `set_task` payload (16 kHz input, target code, allowed message types),
  readiness only after `task_status running`, 320 ms batching + base64 chunking,
  `output_audio_data` → `onAudio`, `translated_transcription` → `onTranscript`,
  error mapping, `stop()` sends `end_task`/closes, no callbacks after stop.
- Extract Gemini provider test coverage: existing `test_gemini_probe.js`,
  `test_gemini_ipv4.js`, `test_translation_routing.js` updated to new modules.
- New `test_admin_translation_provider.js`: pure validation/page-render tests
  (page renders provider cards/status, unconfigured radio disabled, save/reset
  route checks session + CSRF and validates provider before Firestore write,
  audit event logged; cache invalidation). No real Firestore needed.
- New pure pin-store tests: first call pins provider; same `callId` reuses pin
  after an admin switch; `swap_languages` uses pinned provider; unsupported
  new pair returns null while pinned; pin cleared on finalize/terminal and
  expires by TTL/evicts by cap; standalone sessions do not touch the map.
- Update `test_privacy_provider_copy.js`, `test_health_version.js`; keep all
  existing suites green.

Flutter:

- Unit tests for `TranslationCapabilities` (parse, normalise codes, caching /
  fallback behavior, refresh failure keeps last-known).
- Update existing call-language/call-flow tests for dynamic capabilities;
  widget tests for the picker "coming soon" tag and the unsupported-pair
  snackbar; verify no snackbar for Gemini-supported pairs such as bn↔en.
- Incoming-call tests: `receiveIncomingCall` preserves the call document's
  `translationEnabled` (does not hardcode true); unsupported pair answers
  direct voice with coming-soon notice and a disabled translation toggle;
  same-language calls show no coming-soon notice.
- `flutter analyze` clean and full `flutter test` green.

Manual/owner verification after deploy:

- Admin page loads in dashboard, shows Gemini active (env default), Palabra
  "Not configured"; switching without key is rejected.
- With Gemini key configured (when billing restored): bn↔en call still
  translates, no coming-soon message.
- After owner adds `PALABRA_API_KEY` and selects Palabra: admin shows Palabra
  active; app `bn ↔ en` call shows coming-soon notice and runs direct voice;
  a supported pair (e.g. `hi ↔ en`) translates. (Requires owner key; not
  verifiable in this repo without it.)
- Rollback: select Gemini in admin or "Use environment default".

## 9. Rollout and owner actions

- Default deployment behavior is unchanged (`TRANSLATION_PROVIDER=gemini`,
  admin doc absent).
- Owner actions after merge/deploy:
  1. Add `PALABRA_API_KEY` in Render environment when ready to trial Palabra
     (secret; never in repo/chat).
  2. Switch provider in Admin → Translation Provider.
  3. Update Play Console Data Safety if Palabra becomes active (docs updated
     in repo).
- Rollback: admin switch back to Gemini / reset; or revert deploy.

## 10. Risks and mitigations

- **Refactor regression in Gemini path** (14k-line `server.js` live path):
  keep Gemini behavior/setup/output mapping identical; run existing Gemini
  tests + emulator/unit tests; provider extraction behind identical
  callbacks; rollback via commit revert.
- **Palabra untested live without key:** adapter verified against mock WS in
  tests; admin disables Palabra until key is configured; first live call is a
  controlled owner test. Bangla not supported today is explicitly surfaced in
  admin and app.
- **In-app brand copy mentioning Gemini** becomes wrong if Palabra active:
  genericized in the 7 locales + privacy docs in this change.
- **App capability staleness:** relay remains authoritative and checks before
  billing; app refreshes at call time with cached fallback.
- **Palabra concurrency/cost limits:** documented in admin notes; not
  auto-enforced beyond Palabra's own errors; cost accounting follow-up.

## 11. Decisions log

- Owner: switch is controlled in admin panel (not env-only), applies without
  restart.
- Owner: Azure removed entirely.
- Owner: only realtime voice translation provider is switched here; text
  translation/summaries go to OpenRouter separately.
- Owner: providers translate only languages they support; unsupported
  languages show a localized "not available yet, coming soon" message; no
  message when the active provider (e.g. Gemini) supports the language.
- Our call: adapter registry + generic session contract (Approach 1).
- Our call: Palabra via server-side WebSocket API, not mobile WebRTC SDK.
- Our call: legacy app direct-to-Gemini fallback removed so admin choice is
  authoritative.
- Our call: user-visible Gemini branding genericized in the 7 app locales and
  privacy copy; internal class/file names unchanged.
- Our call: health field renamed `geminiProbe` → `translationProbe` with
  workflow/docs/tests updated.
- Our call: per-provider billing cost accounting left out of scope.
- Our call (review answer): provider is pinned per logical call in relay
  memory across both participants, reconnects and `swap_languages`; standalone
  interpreter sessions pin per socket; new calls use the current admin choice;
  a pinned provider that cannot handle a new pair falls back to direct voice
  rather than switching mid-call.
- Our call (review answer): the caller's Firestore call document
  `translationEnabled` is the shared baseline for the call; the callee reads
  it instead of hardcoding `true` (existing bug), refreshes capabilities on
  ring/answer, and forces direct voice + coming-soon notice for unsupported
  pairs; the relay stays final authority and no call-document schema change is
  needed.
