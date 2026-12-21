# Translation providers (voice-to-voice)

Livocal's realtime call translation is provider-agnostic. The active
voice-to-voice provider is resolved at runtime from the provider registry in
`backend/services/translation/`:

- **Google Gemini 4 Live Translate** (`gemini`, default) — covers 72 of the 76
  app languages. Assamese, Odia, Pashto and Yoruba (`as`, `or`, `ps`, `yo`)
  stay on direct voice.
- **Palabra.ai** (`palabra`) — covers 47 of the 76 app languages. Bangla
  (`bn`, `bn-IN`) is not supported yet, and up to 10 concurrent streams per
  account (~5 two-way calls) are allowed.
- **Soniox.ai** (`soniox`) — covers 58 of the 76 app languages. Bangla
  (`bn`, `bn-IN`) is supported as both source and target. Chinese Traditional
  (`zh-TW`), Punjabi (`pa`) and 16 app languages without a Soniox code stay on
  direct voice. Runs a two-stage STT + translation → TTS pipeline; live-key
  verification is still pending.

Same-language-family pairs (for example `bn`/`bn-IN`, `en`/`en-GB`,
`pt`/`pt-PT`, `zh`/`zh-TW`) stay on free direct voice: the app keeps
same-language calls on direct voice without requesting translation, and the
relay, registry and every adapter reject provider sessions for them as defense
in depth. No provider session opens and no billing occurs.

Text translation and call summaries always use Google Gemini, regardless of
the active realtime voice provider.

## Active provider resolution

`resolveActiveProvider()` runs whenever a call needs a provider. It reads
`system_config/realtime_translation_provider` fresh from Firestore on every
resolution (so an admin switch on one instance applies to new calls on every
instance immediately) and pins each call's provider in a Firestore collection
shared across relay instances:

1. **Admin override** — Firestore
   `system_config/realtime_translation_provider` (`{ provider, updatedAt,
   updatedBy }`) when that provider is registered and configured
   (`GEMINI_API_KEY`, `PALABRA_API_KEY` or `SONIOX_API_KEY` present) → source
   `admin`.
2. **Environment default** — `TRANSLATION_PROVIDER` (defaults to `gemini` when
   unset or empty) when that provider is registered and configured → source
   `env`, or `env_fallback` when a stored override existed but was unusable.
3. **Registry fallback** — first configured provider in registry order
   (`gemini`, then `palabra`, then `soniox`) → source `fallback`.
4. **None configured** — `{ provider: null, source: 'none' }`. Calls continue
   with direct voice and the relay sends `TRANSLATION_UNAVAILABLE`.

An unknown or unconfigured stored override logs a warning and falls through to
the env default. API keys are never written to Firestore.

A call pins the first provider it resolves for all sockets that belong to that
call (callee join, reconnect, `swap_languages` re-init, another relay instance
or a restarted process). The shared pin lives at admin-only
`call_provider_pins/{callId}` (`{ providerId, createdAtMs, expiresAtMs }`;
`firestore.rules` denies all client read/write access) with a sliding 2-hour
TTL. The in-memory pin map remains a fast local cache for the hot path; a
reservation uses a Firestore transaction so the first writer wins even when two
instances resolve different providers at the same time. An admin switch
applies to new calls; existing calls stay on their pinned provider. If the
pinned provider does not support a pair (including after a mid-call language
change), the relay sends `LANG_UNSUPPORTED` before any upstream session starts,
so the call stays direct voice and is not billed.

Multi-instance behavior: the stored provider setting is read fresh per new call
and call pins are shared in Firestore, so admin switches and provider pins stay
consistent across relay instances. `getStoredProvider()` keeps its 30-second
cache for other callers, while the local pin map stays a fast cache. Shared
pins are cleaned on call end/finalize and expired pins are removed by a
10-minute sweep; if Firestore is unavailable, resolution falls back to the
local cache/registry behavior without failing the call.

## Layout

```
backend/services/translation/
  index.js                 registry imports, active provider resolution, capabilities
  registry.js              pure selection / validation / capability helpers
  provider_setting.js      Firestore setting (fresh read for call resolution, 30 s cache)
  pinning.js               in-memory per-call provider pin cache (2 h sliding TTL, capped)
  shared_pin.js            Firestore-backed shared per-call provider pins (Admin SDK only)
  app_languages.js         76 canonical app language codes
  languages.js             Gemini target-language map
  errors.js                provider error-code -> app allow-list mapping
  providers/gemini.js      Gemini descriptor, session and probe
  providers/palabra.js     Palabra descriptor, session and probe
  providers/palabra_languages.js  Palabra source/target language map
  providers/soniox.js      Soniox STT+TTS descriptor, session and probe
  providers/soniox_languages.js   Soniox source/target language map
  transport.js             IPv4-first Gemini socket (1007 workaround)
  routing.js               translated audio -> peer socket
  probe.js                 Gemini boot-probe setup/close helpers
backend/server.js          /ws/live-call (protocol identical for every provider)
backend/pages/admin_translation_provider.js  admin provider page
```

## App-facing protocol (unchanged)

| Message | Meaning |
|---|---|
| `ready` | upstream is live, billing metering started |
| `audio_out` | base64 PCM16 of the translated voice (24 kHz) |
| `transcript` | translated text for the subtitle |
| `interrupted` | barge-in |
| `error` | provider error mapped to the app-facing allow-list (`LANG_UNSUPPORTED`, `TRANSLATION_UNAVAILABLE`, `TRANSLATION_CAPACITY`, `TRANSLATION_PROVIDER_ERROR`); app falls back to direct voice |

Provider adapters may raise provider-specific codes for diagnostics (for
example `GEMINI_UPSTREAM_ERROR`, `PALABRA_LANG_UNSUPPORTED`,
`SONIOX_NOT_CONFIGURED`, `SONIOX_LANG_UNSUPPORTED`,
`SONIOX_SAME_LANGUAGE_DIRECT` or `SONIOX_START_TIMEOUT`). Before sending an
`error` frame, the relay maps every code through `normalizeProviderErrorCode()`
in `services/translation/errors.js` to the app-facing allow-list:
`*_LANG_UNSUPPORTED` and `*_SAME_LANGUAGE_DIRECT` → `LANG_UNSUPPORTED`;
`TRANSLATION_UNAVAILABLE`, `*_NOT_CONFIGURED` and `*MISSING_API_KEY*` →
`TRANSLATION_UNAVAILABLE`; `TRANSLATION_CAPACITY` → `TRANSLATION_CAPACITY`;
everything else → `TRANSLATION_PROVIDER_ERROR`. The app never receives a
provider-specific error code.

## Capabilities endpoint and "coming soon" behavior

`GET /api/translation/capabilities` requires a Firebase ID token, is
rate-limited (`apiLimiter`), and is included in `APP_CHECK_PROTECTED_PATHS`
when `APP_CHECK_ENFORCE=true`. `Cache-Control: no-store` is set before the
lookup so both success and `503 capabilities_unavailable` responses carry it:

```json
{
  "success": true,
  "provider": "gemini",
  "languages": ["bn", "bn-IN", "en", "en-GB", "..."],
  "updatedAt": "2026-12-20T10:00:00.000Z"
}
```

- `provider` is the active provider id (`gemini`, `palabra`, `soniox`, or
  `null`).
- `languages` lists the active provider's supported canonical app codes. It is
  empty when no provider is configured.
- Provider env/key names are never exposed.

The app refreshes capabilities on launch, on incoming ring/answer and after an
admin switch (next call). Language rows the active provider cannot translate
are marked with the localized "coming soon" tag. When call participants use a
pair the active provider does not support (for example Palabra with Bangla, or
Soniox with `zh-TW`/`pa`), the app shows the localized coming-soon/direct-voice
notice and keeps the call as direct voice. The relay stays the final authority:
unsupported pairs return `LANG_UNSUPPORTED` before `onReady`, so no minutes are
charged. Older app builds still fall back to direct voice on that error.

## Spoken language (call routing)

Each user chooses one spoken language at registration; they can change it in
Settings and the change applies to future calls only. Calls use both profiles:
same-language-family calls (bn/bn-IN, zh/zh-TW, pt/pt-PT) dial as a free direct
voice call, while different supported languages dial with automatic
translation. There is no in-call language picker or translation toggle. The
four app languages without a Gemini target (`as`, `or`, `ps`, `yo`) stay
direct-voice only and are marked coming soon for translation.

## Admin switch

Sign in to the admin dashboard (`/admin/login`, admin session/TOTP as
configured), then open **Translation Provider**
(`/admin/translation-provider`, linked from the sidebar):

- Each registered provider card shows configured/not configured status,
  required env var name, language coverage (`supportedCount / totalCount`),
  notes and limits. Unconfigured providers have their radio disabled (for
  example Palabra without `PALABRA_API_KEY` or Soniox without `SONIOX_API_KEY`).
  The active provider summary also shows the current probe state (for example
  `Probe: ready`, `Probe: configured`, `Probe: running` or `Probe: disabled`).
- Saving validates that the selected provider is registered and configured,
  writes `system_config/realtime_translation_provider`, invalidates the local
  cache, re-runs the boot probe, and logs a
  `translation_provider_update` admin audit event. Because new calls read the
  setting fresh, the switch applies immediately on every relay instance.
- **Use environment default** (`action=reset`) deletes the stored setting,
  invalidates the cache, re-runs the boot probe, and logs
  `translation_provider_reset`; resolution falls back to the
  `TRANSLATION_PROVIDER` env default.

No server restart is needed. Active calls keep their pinned provider (shared in
`call_provider_pins`); the next new call on any instance uses the new provider.

## Health and operations

- Public `GET /health` includes `translationProbe` (never keys or upstream
  URLs), normally `{ provider, state, code?, reason?, at }`.
  - Before the first probe starts (the boot probe runs after ~3 s; save/reset
    also trigger a probe), `/health` reports the initial `{ state: 'disabled' }`
    without `provider` or `at`.
  - Starting any probe immediately publishes
    `{ provider, state: 'running', at }`; the newest probe generation owns the
    final state, and a superseded older probe cannot overwrite it.
  - Gemini runs a real one-shot Live handshake at boot (after ~3 s, no audio
    generated) and finishes as `ready`, `closed` + close `code`/`reason`,
    `timeout`, `error`, `disabled` (`GEMINI_BOOT_PROBE=false`) or `no_key`.
  - Palabra and Soniox do not open a billed upstream session on probe; they
    finish as `configured` or `no_key` without network access (while the
    lookup runs the shared state is `running`).
  - No configured provider reports `{ provider: null, state: 'no_key', at }`;
    an unexpected probe failure reports `{ provider: null, state: 'error', at }`.
- Private `GET /api/ops/health-detail` (requires `x-deploy-key:
  RULES_DEPLOY_SECRET`) exposes the current probe state, active provider and
  registry summary:

```json
{
  "translation": {
    "active": "gemini",
    "source": "env",
    "probe": {
      "provider": "gemini",
      "state": "ready",
      "at": "2026-12-20T10:00:00.000Z"
    },
    "providers": [
      {
        "id": "gemini",
        "configured": true,
        "supportedCount": 72,
        "notes": "Gemini 4 Live Translate covers 72 of 76 app languages..."
      },
      {
        "id": "palabra",
        "configured": false,
        "supportedCount": 47,
        "notes": "Bangla is not supported as a translation target yet..."
      },
      {
        "id": "soniox",
        "configured": false,
        "supportedCount": 58,
        "notes": "Bangla is supported as both source and target; 58 of 76 app languages translatable..."
      }
    ]
  }
}
```

Provider `notes` come from each descriptor; no secret values or environment variable names are returned by this endpoint. `translation.probe` is the same snapshot as `/health` `translationProbe` (it may briefly be `running`, or the initial `{ state: 'disabled' }` before the first probe starts).

## Environment variables

```env
# Environment default when no admin override is stored. "gemini" is the
# built-in default; "palabra" or "soniox" selects that provider when its key is
# configured. An unknown/unconfigured value falls through to the first
# configured provider in registry order (gemini, then palabra, then soniox).
TRANSLATION_PROVIDER=gemini

# Required to configure/select Gemini voice translation and text translation.
GEMINI_API_KEY=

# Optional: required to configure/select Palabra.ai realtime voice translation.
# Keep server-side only; never embed in the app.
PALABRA_API_KEY=

# Optional Palabra WebSocket base URL override (default:
# wss://streaming.palabra.ai/streaming-api). Useful for a local mock/test server.
PALABRA_WS_URL=wss://streaming.palabra.ai/streaming-api

# Optional: required to configure/select Soniox.ai realtime voice translation
# (STT + one-way translation -> TTS). Keep server-side only; never embed in app.
SONIOX_API_KEY=

# Optional Soniox WebSocket endpoint overrides (defaults:
# wss://stt-rt.soniox.com/transcribe-websocket and
# wss://tts-rt.soniox.com/tts-websocket). Useful for local mock/test servers.
SONIOX_STT_URL=wss://stt-rt.soniox.com/transcribe-websocket
SONIOX_TTS_URL=wss://tts-rt.soniox.com/tts-websocket

# Optional Soniox model and TTS voice overrides
# (defaults: stt-rt-v6, tts-rt-v2, Adrian).
SONIOX_STT_MODEL=stt-rt-v6
SONIOX_TTS_MODEL=tts-rt-v2
SONIOX_VOICE=Adrian

# Optional Soniox low-latency endpoint tuning. Recommended profile defaults:
# level 2, sensitivity 0.3, max delay 1500 ms. Valid ranges: level integer 0-3,
# sensitivity -1..1, max delay integer 500-3000 ms; invalid values fall back to
# the defaults.
SONIOX_ENDPOINT_LATENCY_LEVEL=2
SONIOX_ENDPOINT_SENSITIVITY=0.3
SONIOX_MAX_ENDPOINT_DELAY_MS=1500

# Informational only: the relay currently pins DEFAULT_MODEL
# (models/gemini-4-live-translate in server.js / providers/gemini.js) and
# ignores GEMINI_LIVE_MODEL; keep this Render value aligned with that pinned
# model.
GEMINI_LIVE_MODEL=models/gemini-4-live-translate

# Set "false" to disable the Gemini boot handshake probe (default: enabled).
GEMINI_BOOT_PROBE=true

# Optional Gemini live voice and text-translation model settings.
DEFAULT_VOICE=Aoede
GEMINI_TEXT_MODEL=gemini-3.5-flash
```

## Billing cost estimates

Translation cost is accounted per provider, per billed call minute. When a
provider session becomes ready, the relay records `translationProvider` on the
call document. Ledger records (`call_billing_records`), call summaries, admin
metrics and ledger CSV exports record `translationProvider` and
`providerCostUsd`, while keeping the legacy `geminiCostUsd` field as an alias
equal to `providerCostUsd` for older consumers.

| Provider | Default USD / call minute | Env override |
|---|---|---|
| Gemini (`gemini`) | `0.035` | `GEMINI_MINUTE_COST_USD` |
| Palabra (`palabra`) | `0.08` (two streams × `$0.04/min`) | `PALABRA_MINUTE_COST_USD` |
| Soniox (`soniox`) | `0.03` (indicative two-direction estimate) | `SONIOX_MINUTE_COST_USD` |

The Palabra and Soniox defaults are indicative estimates based on current
vendor pricing assumptions; confirm current rates in the provider dashboards
and override them with the env vars above when needed. Non-negative finite
values are accepted (`0` is allowed); empty, invalid or negative values fall
back to the provider default, and unknown provider ids fall back to Gemini
pricing. Older ledger rows and call summaries without a provider field stay on
Gemini pricing.

## Palabra limits

- **47 of 76 app languages** (`providers/palabra_languages.js`); a language is
  listed only when Palabra supports it as both speech source and translation
  target (with TTS).
- **No Bangla target**: `bn` and `bn-IN` are absent, so any Bangla pair falls
  back to direct voice with the coming-soon notice. Keep Gemini active when
  Bangla calls need translation.
- **10 concurrent streams per account** (~5 two-way calls). Capacity or quota
  errors map to `TRANSLATION_CAPACITY`; the call continues on direct voice.
- **Privacy/legal**: Gemini, Palabra and Soniox process audio in real time with
  zero data retention. If Palabra or Soniox becomes the active provider, update
  the Google Play Console Data Safety declaration per `docs/DATA_SAFETY.md`
  before rollout.

## Soniox pipeline, limits and tuning

- **Pipeline**: Soniox runs as a two-stage pipeline. The relay streams 16 kHz
  PCM16 mono audio to Soniox STT with one-way translation (`SONIOX_STT_MODEL`,
  default `stt-rt-v6`), then sends each translated utterance to Soniox TTS
  (`SONIOX_TTS_MODEL`, default `tts-rt-v2`; `SONIOX_VOICE`, default `Adrian`)
  for 24 kHz PCM16 translated audio. The two hops add latency versus a single
  speech-to-speech session. Soniox is a separate admin-selectable provider and
  does not open any upstream session until a translated call needs it; the
  probe reports `configured` or `no_key` without network access.
- **58 of 76 app languages** (`providers/soniox_languages.js`); a code is
  listed only when Soniox supports it as both speech source and translation
  target (with TTS). Bangla (`bn`, `bn-IN`) is supported as both source and
  target. `zh-TW` (Traditional Chinese; Soniox TTS supports Simplified only),
  `pa` (Punjabi absent from Soniox's translation table) and the 16 app
  languages with no Soniox code remain direct-voice only with the coming-soon
  notice. Live-key verification is still pending, so `zh-TW`/`pa` stay
  excluded defensively until validated.
- **Recommended low-latency endpoint profile**: the adapter defaults are
  `endpoint_latency_adjustment_level=2`, `endpoint_sensitivity=0.3` and
  `max_endpoint_delay_ms=1500`. Override per deployment through
  `SONIOX_ENDPOINT_LATENCY_LEVEL` (integer 0-3),
  `SONIOX_ENDPOINT_SENSITIVITY` (-1..1) and `SONIOX_MAX_ENDPOINT_DELAY_MS`
  (integer 500-3000 ms); invalid or out-of-range values fall back to the
  defaults. Lower latency settings may trade accuracy; validate before
  changing.
- **Indicative cost estimate**: roughly **$0.88/hour per direction** and about
  **$1.76/hour for a two-way translated call**; confirm current rates in the
  Soniox dashboard before launch. Same-language pairs never reach Soniox (or
  any provider) and remain free direct voice.
- **Admin switch/reset**: selecting Soniox requires `SONIOX_API_KEY` in the
  relay environment. Use **Translation Provider**
  (`/admin/translation-provider`) to select Soniox for new calls and **Use
  environment default** to reset the override; save and reset both re-run the
  probe. See the admin section above.
- **Privacy/legal**: Soniox.ai processes audio in real time with zero data
  retention. The public privacy policy (EN/BN) and `docs/DATA_SAFETY.md`
  disclose Soniox.ai alongside Google Gemini 4 Live Translate and Palabra.ai.
  If Soniox becomes the active provider, update the Google Play Console Data
  Safety declaration per `docs/DATA_SAFETY.md` before rollout.

## Adding a provider

1. Add a language map if needed (for example
   `providers/<id>_languages.js`) and derive supported canonical app codes
   from `app_languages.js`.
2. Create `backend/services/translation/providers/<id>.js` exporting a
   descriptor with:
   - `id`, `displayName`, `requiredEnv`, `isConfigured(env)`;
   - `supportsCode(code)` and `supportedCodes()` (canonical app codes);
   - `createSession({ fromLang, toLang, voice, model, callbacks, env })`
     returning a session with `start()`, `sendAudio(buffer)` and `stop()`,
     wired to the generic callbacks (`onReady`, `onAudio`, `onTranscript`,
     `onPartial`, `onSourceTranscript`, `onInterrupted`, `onError`,
     `onClosed`);
   - optional `probe()` returning `{ state, ... }`, plus `notes()` and
     `limits` for the admin card and health detail.
3. Register the descriptor in `PROVIDERS` in
   `backend/services/translation/index.js`. Registry order drives admin
   display and fallback order.
4. Add tests: descriptor and language-map assertions
   (`test_translation_registry.js` or a dedicated script), a mock-WebSocket
   adapter test like `test_palabra_provider.js`, and update
   `test_translation_capabilities.js` / `test_provider_runtime.js` for the new
   provider. Add any new script to `backend/package.json` and
   `.github/workflows/flutter_ci.yml`.
5. Document its env vars in `.env.example`, `render.yaml`, and this file; if
   it processes user audio or text, update the privacy policy HTML, test
   `test_privacy_provider_copy.js`, and `docs/DATA_SAFETY.md`.
6. No relay route changes are needed: `initTranslationSession()` resolves the
   provider generically, and the admin page/health detail are built from the
   registry descriptors.
