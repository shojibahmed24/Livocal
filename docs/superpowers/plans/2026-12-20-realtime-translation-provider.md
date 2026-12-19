# Realtime Translation Provider Switch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make live call voice translation provider-agnostic (Gemini, Palabra.ai, future providers), switchable at runtime from the admin panel, with server-driven language capabilities and a localized "coming soon" fallback for unsupported languages.

**Architecture:** Each provider exports one descriptor plus a `createSession`/`sendAudio`/`stop` session contract under `backend/services/translation/providers/`. A pure registry picks the active provider (Firestore admin setting > env default > fallback) and checks per-pair capabilities; `server.js` owns only one generic session object and keeps the existing app WebSocket protocol. The Flutter app fetches `/api/translation/capabilities` and gates translation / shows "coming soon" from that. Azure is removed completely.

**Tech Stack:** Node.js ESM (Express, `ws`, Firebase Admin/Firestore), vanilla admin HTML pages, Flutter/Dart (Riverpod, `http`, SharedPreferences), Node `assert` scripts + Flutter tests.

**Spec:** `docs/superpowers/specs/2026-12-20-realtime-translation-provider-design.md`

## Global Constraints

- Work comments in English; user-visible app copy exists in 7 locales: `en`, `bn`, `hi`, `ar`, `es`, `fr`, `de`.
- Secrets stay in Render env only: `GEMINI_API_KEY`, `PALABRA_API_KEY`; never write keys into Firestore, code, logs, error messages or chat. Never log upstream URLs containing tokens.
- Keep `/ws/live-call` app-facing frames unchanged: `ready`, `audio_out` (base64 PCM16 mono 24 kHz, `mimeType: 'audio/pcm;rate=24000'`), `transcript` (`speaker: 'input'` for standalone only, `'ai_translated'` otherwise), `interrupted`, `error` (`{code, message}`), `billing_update`.
- Error codes used by the app: `LANG_UNSUPPORTED` (pair unsupported), `TRANSLATION_UNAVAILABLE` (no provider configured), `TRANSLATION_CAPACITY`, `TRANSLATION_PROVIDER_ERROR`.
- Billing/metering starts only inside `handleUpstreamReady()` via provider `onReady`; an unsupported/unconfigured pair must return before any session is ready, so it stays unbilled.
- Palabra WS API: input PCM16 mono 16 kHz (`sample_rate: 16000`, `format: 'pcm_s16le'`), output always 24 kHz mono PCM16; batch input into ~320 ms chunks (10,240 bytes); only send audio after `task_status` (`command: 'set_task'`, `task_status: 'running'`) confirms readiness.
- Out of scope: text translation `/api/translate`, call summaries, proposals (OpenRouter migration separate), per-provider billing cost accounting, renaming internal Dart class/file names.
- Each task ends with targeted tests passing and a commit. Full `flutter analyze`, full `flutter test`, all backend checks and emulator suite run in Task 11.

## Review Focus

- **Admin switches provider while a call is live / reconnecting / swapping languages / second participant joins:** the call must stay on the provider pinned at first relay setup for its `callId`; no mid-call migration. Pinned by relay memory + tests in Task 4 and server wiring assertions in Task 5.
- **Palabra active + Bangla pair (`bn`, `bn-IN`):** must not start a provider session, must stay direct voice and unbilled, and app must show the coming-soon notice on caller and callee. Covered by Task 1 registry tests, Task 5 relay check, Task 9/10 policy + incoming-call tests.
- **Stale/offline app capability cache or an older app build connecting for an unsupported pair:** relay must reject with `LANG_UNSUPPORTED` before readiness/billing; app falls back to direct voice and shows the notice. Covered by Task 4 runtime/session ordering tests, Task 5 server assertions, Task 9 fallback tests, Task 10 error-code handling assertions.
- **Admin override points to a provider whose key was removed from Render env (or unknown id in Firestore):** runtime must not crash or bill; it falls back to env default (or next configured provider) and admin page shows the override as unavailable. Covered by Task 1/Task 4 `pickActiveProvider` (`env_fallback`) and Task 7 admin renderer tests.
- **Callee translationEnabled mismatch in incoming calls:** callee must use the Firestore call document flag + refreshed capabilities, never hardcode `translationEnabled: true`, and must not allow enabling translation for an unsupported pair. Covered by Task 10 policy/source tests and Task 9 policy unit tests.

---

### Task 1: Backend app-language list, Palabra language map, pure registry helpers

**Files:**
- Create: `backend/services/translation/app_languages.js`
- Create: `backend/services/translation/providers/palabra_languages.js`
- Create: `backend/services/translation/registry.js`
- Test: `backend/scripts/test_translation_registry.js`

**Interfaces:**
- Consumes: existing `lib/features/calls/models/call_language.dart` (only read by the test for parity).
- Produces:
  - `APP_LANGUAGE_CODES: string[]` — the 76 canonical `code:` values in registry order: `bn, bn-IN, en, en-GB, es, es-MX, ar, hi, ur, fr, de, zh, zh-TW, ja, ko, pt, pt-PT, ru, tr, it, id, ms, ta, te, mr, gu, kn, ml, pa, ne, si, as, or, th, vi, tl, my, km, lo, mn, fa, he, ps, uz, kk, az, nl, pl, uk, el, cs, ro, hu, sv, da, fi, no, bg, hr, sr, sk, sl, lt, lv, et, ca, sw, am, ha, yo, zu, af, jv, su, sd, rw`.
  - `PALABRA_LANGUAGES: Record<string, { source: string, target: string }>` with exactly 47 entries: `en→en/en, en-GB→en/en-gb, es→es/es, es-MX→es/es-mx, ar→ar/ar, hi→hi/hi, ur→ur/ur, fr→fr/fr, de→de/de, zh→zh/zh-hans, zh-TW→zh/zh-hant, ja→ja/ja, ko→ko/ko, pt→pt/pt-br, pt-PT→pt/pt-eu, ru→ru/ru, tr→tr/tr, it→it/it, id→id/id, ms→ms/ms, ta→ta/ta, th→th/th, vi→vi/vi, tl→fil/fil, he→he/he, kk→kk/kk, nl→nl/nl, pl→pl/pl, uk→uk/uk, el→el/el, cs→cs/cs, ro→ro/ro, hu→hu/hu, sv→sv/sv, da→da/da, fi→fi/fi, no→no/no, bg→bg/bg, hr→hr/hr, sr→sr/sr, sk→sk/sk, sl→sl/sl, lt→lt/lt, lv→lv/lv, et→et/et, ca→ca/ca, sw→sw/sw`. Bangla is intentionally absent (Palabra has no `bn` target/TTS).
  - `palabraLanguage(code: string): { source, target } | null`.
  - From `registry.js`:
    - `pickActiveProvider({ providers, storedId = null, envValue = '', env = process.env }): { provider, source }` where `source` is `'admin' | 'env' | 'env_fallback' | 'fallback' | 'none'`.
    - `providerForPair(provider, fromCode, toCode): provider | null` (returns provider only when `supportsCode(from)` and `supportsCode(to)`).
    - `providerCapabilities(provider): { provider: string | null, languages: string[] }`.
    - `validateProviderSelection(providerId, providers, env = process.env): { ok: true, provider } | { ok: false, error: 'invalid_provider' | 'not_configured' }`.
    - `describeProvider(provider, env = process.env): { id, displayName, configured, requiredEnv, supportedCount, totalCount, notes, limits }`.

- [ ] **Step 1: Write the failing test** `backend/scripts/test_translation_registry.js`

Assertions:
- Parse `call_language.dart` with `/code:\s*'([^']+)'/g`; `APP_LANGUAGE_CODES` equals it (76 unique codes).
- `Object.keys(PALABRA_LANGUAGES).length === 47`; all keys exist in `APP_LANGUAGE_CODES`; `palabraLanguage('bn') === null`; `palabraLanguage('bn-IN') === null`; spot checks `pt-PT → {source:'pt', target:'pt-eu'}`, `tl → {source:'fil', target:'fil'}`, `zh → {source:'zh', target:'zh-hans'}`, `zh-TW → {source:'zh', target:'zh-hant'}`, `en-GB → {source:'en', target:'en-gb'}`, `es → {source:'es', target:'es'}`.
- Fake providers `gemini` (configured iff env.GEMINI_API_KEY) and `palabra` (configured iff env.PALABRA_API_KEY) implementing `id/displayName/isConfigured/supportsCode/supportedCodes/notes/limits`. Exercise `pickActiveProvider` for: admin configured (`source:'admin'`); admin id configured only in doc but env key missing → env default (`source:'env_fallback'`); unknown stored id → env; env unset → `gemini`; env `palabra` with key → palabra; env unknown → first configured (`source:'fallback'`); no keys → `{provider:null, source:'none'}`.
- `providerForPair(palabraFake,'hi','en')` returns provider; `('bn','en')`, `('en','bn')`, `('bn-IN','en')` return `null`; `providerForPair(geminiFake,'bn','en')` returns provider.
- `providerCapabilities(null)` → `{provider:null, languages:[]}`; capabilities of Palabra fake → 47 codes.
- `validateProviderSelection('nope', ...)` → `invalid_provider`; `'palabra'` without key → `not_configured`; with key → `ok:true`.
- `describeProvider` returns configured flag, `supportedCount`, `totalCount:76`, non-empty `notes` for Palabra mentioning `Bangla`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend; node scripts/test_translation_registry.js`
Expected: FAIL with module-not-found for `../services/translation/app_languages.js`.

- [ ] **Step 3: Implement `app_languages.js`, `providers/palabra_languages.js`, `registry.js`**

`pickActiveProvider` order: stored provider if in `providers` and `isConfigured(env)` (`admin`); env value (`TRANSLATION_PROVIDER`, default `gemini` when blank, lowercased) if configured (`storedId ? 'env_fallback' : 'env'`); first configured provider in order (`fallback`); else `{ provider: null, source: 'none' }`. `supportsCode(code)` should be called with the canonical app code and return a boolean; descriptors own normalization.

- [ ] **Step 4: Run test to verify it passes, then commit**

Run: `cd backend; node scripts/test_translation_registry.js` → PASS.
```bash
git add backend/services/translation/app_languages.js backend/services/translation/providers/palabra_languages.js backend/services/translation/registry.js backend/scripts/test_translation_registry.js
git commit -m "feat(translation): add provider registry and language maps"
```

---

### Task 2: Gemini provider adapter

**Files:**
- Create: `backend/services/translation/providers/gemini.js`
- Test: `backend/scripts/test_gemini_provider.js`

**Interfaces:**
- Consumes: `GEMINI_TRANSLATE_LANGUAGES`, `geminiLanguageCode` from `../languages.js`; `geminiSocketOptions` from `../transport.js`; `buildProbeSetup`, `probeCloseState` from `../probe.js`.
- Produces: `geminiProvider` descriptor for `registry.js`; `createSession({ fromLang, toLang, voice, model, callbacks, env = process.env, WebSocketImpl = WebSocket })`; `probe({ model, env = process.env, WebSocketImpl = WebSocket }): Promise<{ state, code?, reason?, at }>`; callbacks `{ onReady, onAudio(buffer), onTranscript(text), onSourceTranscript(text), onPartial(text), onInterrupted(), onError({code,message}), onClosed({code, reason}) }` (optional callbacks noop). Session methods: `start()`, `sendAudio(buffer)`, `stop()`.

- [ ] **Step 1: Write failing test** `backend/scripts/test_gemini_provider.js` with a fake WebSocket class (supports `.on(event, fn)`, `.send(str)`, `.close()`, `.readyState = 1`, `.removeAllListeners()`, plus a `emit(event, ...args)` helper):
- Descriptor: `id==='gemini'`, `isConfigured({GEMINI_API_KEY:'k'}) === true`, `isConfigured({}) === false`; `targetCode('bn') === 'bn'`, `targetCode('zh-TW') === 'zh-Hant'`, `targetCode('tl') === 'fil'`, `targetCode('as') === ''`; `supportedCodes().length === 72` (all app codes except `as, or, ps, yo`); `notes()` mentions 72.
- Session setup: call `createSession({ fromLang:{code:'bn',englishName:'Bengali',nativeName:'বাংলা'}, toLang:{code:'en-GB',englishName:'English',nativeName:'English'}, voice:'Aoede', model:'models/gemini-4-live-translate', callbacks, WebSocketImpl: Fake })`, then `start()`. The fake records the URL (contains `BidiGenerateContent` and `key=test-key` from env) and options `{ family: 4, autoSelectFamily: false }`. On `emit('open')` the sent setup JSON has `setup.model`, `generationConfig.responseModalities=['AUDIO']`, `generationConfig.translationConfig.targetLanguageCode === 'en'`, `echoTargetLanguage === true`, `speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName === 'Aoede'`, non-empty `systemInstruction` mentioning `English`, and `inputAudioTranscription`/`outputAudioTranscription` objects.
- Readiness/output: `emit('message', Buffer.from(JSON.stringify({ setupComplete: {} })))` → `onReady` called once. `sendAudio(Buffer.from([1,2,3]))` sends `realtimeInput.audio` with `mimeType:'audio/pcm;rate=16000'` and base64 `AQID`. Feed `serverContent` with `modelTurn.parts[0].inlineData` (`mimeType:'audio/pcm;rate=24000'`, base64 bytes) → `onAudio` receives decoded Buffer; `outputTranscription.text:'hola'` → `onTranscript('hola')`; `inputTranscription.text:'hi'` → `onSourceTranscript('hi')`; `interrupted:true` → `onInterrupted()`.
- Error/close/stop: socket `emit('error', new Error('boom'))` → `onError` with safe `{code:'GEMINI_UPSTREAM_ERROR', message}` not containing `key=`; `emit('close', 1007, 'bad')` → `onClosed({code:1007, reason:'bad'})`; `stop()` closes socket and later messages do not call callbacks.
- Probe: `await geminiProvider.probe({ env: {}, WebSocketImpl: Fake })` resolves `{state:'no_key', at:...}`; with `{ GEMINI_API_KEY:'k', GEMINI_BOOT_PROBE:'false' }` → `state:'disabled'`; with fake socket emitting `open` then `message {setupComplete:{}}` → resolves `{state:'ready'}`; fake socket emitting `close(1007, 'very long')` → `state:'closed', code:1007`, reason length ≤ 160 and any `key=...` redacted.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend; node scripts/test_gemini_provider.js`
Expected: FAIL module-not-found.

- [ ] **Step 3: Implement `providers/gemini.js`**

Move the existing logic from `server.js` `initGeminiSession()` (lines ~13493-13735), the system prompt builder `buildInterpreterPrompt(target)` (~12205-12216), `buildProbeSetup` and close-state logic, and `runGeminiBootProbe()` (~13865-13915) into this module. `onAudio` passes the decoded raw Buffer (`Buffer.from(part.inlineData.data, 'base64')`); the relay/server wraps frames. `sendAudio` ignores calls before ready/after stop. `probe` honours `GEMINI_BOOT_PROBE === 'false'` → `{state:'disabled'}` and never exposes keys. Keep `probe.js` and `transport.js` exports in place. Do not modify `server.js` in this task.

- [ ] **Step 4: Run test to verify it passes, then commit**

Run: `cd backend; node scripts/test_gemini_provider.js` → PASS.
```bash
git add backend/services/translation/providers/gemini.js backend/scripts/test_gemini_provider.js
git commit -m "feat(translation): extract Gemini provider adapter"
```

---

### Task 3: Palabra provider adapter (mock WebSocket tests)

**Files:**
- Create: `backend/services/translation/providers/palabra.js`
- Test: `backend/scripts/test_palabra_provider.js`

**Interfaces:**
- Consumes: `palabraLanguage` from `./palabra_languages.js`; `ws` (`WebSocket`) and `node:crypto`.
- Produces: `palabraProvider` descriptor: `id:'palabra'`, `displayName:'Palabra.ai'`, `requiredEnv:['PALABRA_API_KEY']`, `isConfigured(env = process.env)`, `sourceCode(code)`, `targetCode(code)`, `supportsCode(code)`, `supportedCodes()` (47 codes), `notes()` (mentions Bangla not supported yet, 47 of 76, 10 concurrent streams ≈ 5 two-way calls), `limits: { concurrentStreams: 10 }`, `probe({ env = process.env }) → Promise<{state:'configured'|'no_key', at}>`, `createSession({ fromLang, toLang, callbacks, env = process.env, wsBaseUrl, WebSocketImpl = WebSocket })` → `PalabraTranslationSession` with `start()`, `sendAudio(buffer)`, `stop()`.

- [ ] **Step 1: Write failing test** `backend/scripts/test_palabra_provider.js` using `WebSocketServer` from `ws` on `127.0.0.1` port `0`:
- Descriptor tests: `supportedCodes().length === 47`, `supportsCode('hi') === true`, `supportsCode('bn') === false`, `supportsCode('bn-IN') === false`, `notes()` matches `/Bangla/i` and `/47/`; `isConfigured({PALABRA_API_KEY:'k'}) === true`, `isConfigured({}) === false`; `probe({env:{}})` resolves `state:'no_key'`, with key resolves `state:'configured'`.
- Unsupported pair: `createSession({fromLang:{code:'bn'}, toLang:{code:'en'}, callbacks, env:{PALABRA_API_KEY:'k'}, wsBaseUrl})`, `start()` → `onError({code:'PALABRA_LANG_UNSUPPORTED'})` and no WS connection is made.
- Happy path with `fromLang.code='hi'`, `toLang.code='en-GB'`, `env:{PALABRA_API_KEY:'test-key'}`, `wsBaseUrl: 'ws://127.0.0.1:' + port`:
  - Server receives one WS connection; capture request URL: path matches `/[0-9a-f]{32}\/v1\/speech-to-speech\/stream/` and query `token=test-key`.
  - First message: `message_type:'set_task'`; `data.input_stream` = `{content_type:'audio', source:{type:'ws', format:'pcm_s16le', sample_rate:16000, channels:1}}`; `data.output_stream.target` = `{type:'ws', format:'pcm_s16le'}`; `data.pipeline.transcription.source_language === 'hi'`; `data.pipeline.translations[0].target_language === 'en-gb'`; `allowed_message_types` includes `validated_transcription`, `translated_transcription`, `partial_transcription`.
  - Audio before ack: call `sendAudio(Buffer.alloc(10240))` before server replies `task_status`; assert no `input_audio_data` arrives. Server sends `{message_type:'task_status', data:{command:'set_task', event:'started', task_status:'running'}}` → `onReady` called once.
  - Chunking: `sendAudio(Buffer.alloc(6000, 1))`, assert no frame yet (buffer is 6000 < 10240); `sendAudio(Buffer.alloc(6000, 2))` → one `input_audio_data` with base64 length decoding to 10240 bytes (first 6000 bytes all 1, next 4240 all 2). Send another `Buffer.alloc(10240))` plus check next frame arrives.
  - Output mapping: server sends `{message_type:'output_audio_data', data:{data: Buffer.from([9,8,7]).toString('base64'), last_chunk:false}}` → `onAudio(Buffer.from([9,8,7]))`; `{message_type:'translated_transcription', data:{transcription:{text:'hello'}}}` → `onTranscript('hello')`; `partial_translated_transcription` does not call `onTranscript`; `validated_transcription` → `onSourceTranscript('नमस्ते')`; `partial_transcription` → `onPartial('नम')` if present.
  - Error mapping: server sends `{message_type:'error', data:{code:'X', desc:'too many concurrent sessions'}}` → `onError` with `code:'TRANSLATION_CAPACITY'` and generic message (does not include `too many concurrent` raw desc or token); a separate session with generic error gets `code:'TRANSLATION_PROVIDER_ERROR'`.
  - Stop: `stop()` sends `{message_type:'end_task', data:{force:true}}` before the server observes close; callbacks are ignored after `stop`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend; node scripts/test_palabra_provider.js`
Expected: FAIL module-not-found.

- [ ] **Step 3: Implement `providers/palabra.js`**

- URL: base `(wsBaseUrl || env.PALABRA_WS_URL || 'wss://streaming.palabra.ai/streaming-api')` trimmed of trailing `/` + `/${randomHash}/v1/speech-to-speech/stream?token=${encodeURIComponent(apiKey)}`; `randomHash` = `crypto.randomBytes(16).toString('hex')`.
- `set_task` payload per Palabra docs (see Interfaces/test); transcription includes `segment_confirmation_silence_threshold: 0.7`.
- Track `ready`, `closed`, `started`, `audioBuffer`; readiness only on `task_status` with `command === 'set_task'`, `task_status === 'running'`, event in `started|updated|unchanged|resumed`; 15 s start timeout → `onError({code:'TRANSLATION_PROVIDER_ERROR', message:'Translation provider startup timed out.'})`.
- Parse incoming JSON, unwrap string `data` if needed. Message mapping as in test. `error` mapping: `/concurr|limit|quota|429/i.test(desc||msg||code)` → `TRANSLATION_CAPACITY` with message `"Translation capacity is full. The call continues with direct voice."`; otherwise `TRANSLATION_PROVIDER_ERROR` with `"Translation provider error occurred. Please try again."`.
- `sendAudio` buffers via `Buffer.concat` and drains in 10,240-byte chunks as `{message_type:'input_audio_data', data:{data: <base64>}}` only while ready and not closed. `stop()` sends `end_task` with `force:true` if open, closes socket, clears timeout, sets closed; no callbacks after closed. Socket close while not stopped → `onClosed({code, reason})`; socket error while not stopped → `onError`.
- Commit.

- [ ] **Step 4: Run test to verify it passes, then commit**

Run: `cd backend; node scripts/test_palabra_provider.js` → PASS.
```bash
git add backend/services/translation/providers/palabra.js backend/scripts/test_palabra_provider.js
git commit -m "feat(translation): add Palabra.ai provider adapter"
```

---

### Task 4: Provider setting store, call pin store, runtime index (with temporary legacy exports)

**Files:**
- Create: `backend/services/translation/provider_setting.js`
- Create: `backend/services/translation/pinning.js`
- Rewrite: `backend/services/translation/index.js` (new runtime API plus temporary legacy exports still used by the not-yet-migrated `server.js`)
- Test: `backend/scripts/test_provider_runtime.js`

**Interfaces:**
- `provider_setting.js`:
  - `PROVIDER_SETTING_DOC = 'realtime_translation_provider'`
  - `getStoredProvider(db, { fresh = false } = {}): Promise<string | null>` — 30 s cache; reads `db.collection('system_config').doc(PROVIDER_SETTING_DOC).get()`, returns `data.provider` normalized string or `null`; returns cached value on read error and logs warning; `db == null` → `null`.
  - `saveStoredProvider(db, providerId): Promise<void>` — `.set({ provider: providerId, updatedAt: new Date().toISOString(), updatedBy: 'admin' }, { merge: true })` then invalidates cache.
  - `resetStoredProvider(db): Promise<void>` — `.delete()` then invalidates cache.
  - `invalidateStoredProviderCache()`.
- `pinning.js`:
  - `PIN_TTL_MS = 2 * 60 * 60 * 1000`, `MAX_CALL_PINS = 5000`
  - `pinCallProvider(callId, providerId, now = Date.now())`, `getCallProviderPin(callId, now = Date.now()): string | null` (evicts expired), `clearCallProviderPin(callId)`, `sweepCallProviderPins(now = Date.now())`, `_resetCallPinsForTests()`.
- `index.js` exports:
  - `PROVIDERS` (ordered array `[geminiProvider, palabraProvider]`), `getProvider(id)`, `resolveActiveProvider({ db = null, fresh = false, env = process.env } = {}) → Promise<{ provider, source, storedProvider }>`, `invalidateProviderCache()`, `getActiveCapabilities({ db = null, fresh = false, env = process.env } = {}) → Promise<{ provider: string|null, languages: string[], updatedAt: string }>`, `validateProviderSelection(id, env = process.env)`, `describeProviders({ env = process.env } = {})`, re-exports `providerForPair`, `providerCapabilities` from `registry.js`, plus pin exports and `getStoredProvider`.
  - Temporary legacy exports for the old server (to be deleted in Task 5): `activeProvider()`, `AzureTranslationSession`, `azurePairSupported`, `geminiLanguageCode`, `geminiConfigured`, `providerStatus` implemented over the existing `azure.js` / `languages.js` exactly as before so old tests/server keep working.

- [ ] **Step 1: Write failing test** `backend/scripts/test_provider_runtime.js`

Use a fake `db` (`collection()` → `doc()` → `get/set/delete` against an in-memory object with `system_config` map) and fake env objects:
- `getStoredProvider`: missing doc → `null`; `saveStoredProvider(fakeDb,'palabra')` writes doc `{provider:'palabra', updatedBy:'admin', updatedAt}` and returns `'palabra'` on fresh read; second read without `fresh` hits cache even if fake doc changes externally until `invalidateStoredProviderCache()`; `resetStoredProvider` deletes doc and returns `null`.
- `getActiveCapabilities`:
  - env `{GEMINI_API_KEY:'k'}` → `{provider:'gemini', languages:[72 codes incl 'bn','bn-IN','en-GB' but not 'as','or','ps','yo'], updatedAt: ISO}`.
  - env `{GEMINI_API_KEY:'k', PALABRA_API_KEY:'p', TRANSLATION_PROVIDER:'palabra'}` → provider `palabra`, 47 languages, no `bn`.
  - stored doc `palabra` with both keys → provider palabra even if env says gemini.
  - stored doc `palabra` but only `GEMINI_API_KEY` set → provider gemini (`source:'env_fallback'` from `resolveActiveProvider`).
  - stored unknown id `'foo'` + gemini key → provider gemini (`env_fallback`).
  - no keys → `{provider:null, languages:[]}`.
- `validateProviderSelection('palabra', {GEMINI_API_KEY:'k'})` → `{ok:false,error:'not_configured'}`; with palabra key → `{ok:true}`.
- `describeProviders({env})` includes gemini+palabra with configured booleans and notes.
- Pinning: pin call `'c1'` → gemini; `getCallProviderPin('c1')` returns gemini; pin again ignored or refreshed but same; before/after TTL using injected `now` returns null after `PIN_TTL_MS`; `clearCallProviderPin` removes; filling `MAX_CALL_PINS + 1` distinct calls evicts oldest; `sweepCallProviderPins(now)` clears expired.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend; node scripts/test_provider_runtime.js` → FAIL module-not-found.

- [ ] **Step 3: Implement modules and run new test plus old `test_translation_pairs.js`**

Run: `cd backend; node scripts/test_provider_runtime.js; node scripts/test_translation_pairs.js` → both PASS (legacy exports keep old test green).

- [ ] **Step 4: Commit**

```bash
git add backend/services/translation/provider_setting.js backend/services/translation/pinning.js backend/services/translation/index.js backend/scripts/test_provider_runtime.js
git commit -m "feat(translation): resolve providers at runtime and pin per call"
```

---

### Task 5: Switch relay to generic provider sessions, remove Azure, generic probe/health

**Files:**
- Modify: `backend/server.js`
- Modify: `backend/services/translation/index.js` (delete temporary legacy exports + Azure imports)
- Modify: `backend/services/translation/languages.js` (remove Azure map/functions; keep `GEMINI_TRANSLATE_LANGUAGES`, `geminiLanguageCode`, `normaliseCode`)
- Delete: `backend/services/translation/azure.js`, `backend/scripts/test_azure_speech.cjs`
- Modify: `backend/package.json` (remove `microsoft-cognitiveservices-speech-sdk`; add new test scripts)
- Update tests: `backend/scripts/test_translation_pairs.js`, `test_gemini_ipv4.js`, `test_gemini_probe.js` (rewrite assertions for new contracts)

**Interfaces:**
- Consumes: Task 1-4 modules; `PROVIDERS`, `resolveActiveProvider`, `getProvider`, `providerForPair`, `describeProviders`, `pinCallProvider`, `getCallProviderPin`, `clearCallProviderPin`, `sweepCallProviderPins`.
- Produces: `initTranslationSession()`, callback wiring, generic `runTranslationProbe()`, `/health.translationProbe`, `/api/ops/health-detail.translation`.

- [ ] **Step 1: Update tests first (they must fail on current server)**
  - Rewrite `test_translation_pairs.js`: Gemini app targets = 72 (all app codes except `as, or, ps, yo`, including `bn`, `bn-IN`, `zh-TW→zh-Hant`, `pt→pt-BR`, `tl→fil`); Palabra supports 47 and NOT `bn`/`bn-IN`; `providerForPair(palabra,'bn','en') === null`, `providerForPair(palabra,'hi','en') === palabra`, `providerForPair(gemini,'bn','en') === gemini`; env default resolves gemini; admin stored provider behavior covered in runtime test; assert `server.js` has no `/azure/i` and no `microsoft-cognitiveservices` in `package.json`; assert `providers/gemini.js` contains `preferIpv4Egress` usage or `geminiSocketOptions()` and URL `generativelanguage.googleapis.com`; assert `providers/palabra.js` contains `streaming.palabra.ai`.
  - Update `test_gemini_ipv4.js`: keep `preferIpv4Egress` / `geminiSocketOptions` import assertions; replace server-source assertion with provider source assertions (`providers/gemini.js` opens `new WebSocket(...geminiSocketOptions())`).
  - Update `test_gemini_probe.js`: keep `buildProbeSetup`/`probeCloseState` tests; assert `server.js` contains `runTranslationProbe()` and `translationProbe,` and does not contain `geminiProbe`; assert `providers/gemini.js` contains `buildProbeSetup`.
  - Run `cd backend; node scripts/test_translation_pairs.js; node scripts/test_gemini_ipv4.js; node scripts/test_gemini_probe.js` → FAIL.

- [ ] **Step 2: Rewrite `server.js` live-call path**
  - Imports: replace the old translation imports (line ~32-36) with new modules from `./services/translation/index.js`; keep `preferIpv4Egress` import from `./services/translation/transport.js` and call it once at startup; remove `geminiSocketOptions`, `buildProbeSetup`, `probeCloseState` imports.
  - Live socket state per connection: `let translationSession = null; let isTranslationReady = false;` (replace `geminiWs`, `azureSession`, `isGeminiReady`).
  - Delete `initAzureSession()` and the old inline Gemini setup/message/close/error logic and `buildInterpreterPrompt()` from `server.js`; replace call site (~12851) and `swap_languages` re-init (~12929) with `await initTranslationSession()`.
  - Implement `initTranslationSession()`:
    1. Stop existing `translationSession`; `isTranslationReady=false`.
    2. Provider choice: if `activeCallId` and `getCallProviderPin(activeCallId)` returns an id and `getProvider(id)` exists → use `{ provider, source:'pinned' }`; else `{ provider, source, storedProvider } = await resolveActiveProvider({ db: firestoreDb })`; if `activeCallId && provider` then `pinCallProvider(activeCallId, provider.id)`.
    3. If no provider → send error frame `{type:'error', code:'TRANSLATION_UNAVAILABLE', message:'Translation is not available right now. Call continues with direct voice.'}`; return (no billing).
    4. `const pairProvider = providerForPair(provider, sessionConfig.langA.code, sessionConfig.langB.code); if (!pairProvider)` → send existing `{type:'error', code:'LANG_UNSUPPORTED', message:\`Translation is not available for ${langA.englishName} ⇄ ${langB.englishName}. Call continues with direct voice.\`}`; return (no billing).
    5. Send `{type:'status', state:'connecting', message:'Connecting to live translation...'}`.
    6. `translationSession = provider.createSession({ fromLang: sessionConfig.langA, toLang: sessionConfig.langB, voice: sessionConfig.voice, model: sessionConfig.model, callbacks: { onReady(){ isTranslationReady=true; handleUpstreamReady(); }, onAudio(buffer){ sendTranslationFrame({type:'audio_out', mimeType:'audio/pcm;rate=24000', data: buffer.toString('base64')}); }, onTranscript(text){ sendTranslationFrame({type:'transcript', speaker:'ai_translated', text}); }, onPartial(){}, onSourceTranscript(text){ if (!activeCallId) clientWs.send(JSON.stringify({type:'transcript', speaker:'input', text})); }, onInterrupted(){ sendTranslationFrame({type:'interrupted'}); }, onError(err){ /* safe log + send error frame + close client 4502 + cleanup, preserving old app fallback behavior */ }, onClosed(info){ /* before ready: error frame + close 4502; after ready: status disconnected + close 1011; cleanup */ } } }); await translationSession.start();` catch → same error path.
    - Error frame from `onError`: `{type:'error', code: err?.code || 'TRANSLATION_PROVIDER_ERROR', message: String(err?.message || 'Translation error occurred. Please try again.').replace(/key=[^&\s]+/gi,'key=[redacted]').slice(0,200)}`; log provider id + code/message only (never URL/key).
  - Audio forwarding (both binary frames and `audio_base64` JSON): if `isTranslationReady && translationSession` → `translationSession.sendAudio(buffer)` return. Keep chunk rate limiter.
  - `cleanup()`: stop `translationSession` (replace Azure block), null it, reset ready; **do not clear call pin** here.
  - Call pin clear: call `clearCallProviderPin(sessionKey)` / `clearCallProviderPin(activeCallId)` inside `finalizeBillingSession(key)` and in the `call_ended`/`hangup` handling path; also call `sweepCallProviderPins()` on a periodic interval (e.g., every 10 minutes, `.unref?.()`).
  - `handleUpstreamReady()`: keep all billing logic unchanged; change only its log line to generic (`[${clientId}] Translation upstream ready`).
  - Replace `geminiProbe` with `let translationProbe = { state: 'disabled' };` and implement `async function runTranslationProbe()`: resolve active provider (via `db: firestoreDb`, `fresh: true`); none → `{provider:null, state:'no_key', at}`; provider has `probe` → merge `{provider: provider.id, ...result, at: result.at || ISO}`; no probe → `{provider: provider.id, state:'configured', at}`. Call `setTimeout(() => { void runTranslationProbe(); }, 3000).unref?.()`. Update `/health` to return `translationProbe` instead of `geminiProbe`.
  - `/api/ops/health-detail`: replace `hasApiKey`, `translationProvider`, `azureTranslationEnabled`, `azureConfigured`, `geminiConfigured`, `translationFallback`, `liveModel` with `translation: { active, source, providers: describeProviders().map(p => ({ id, configured, supportedCount, notes })) }` where `active = await resolveActiveProvider({ db: firestoreDb })`. Keep unrelated keys (`textModel`, `proposalProvider`, etc.).
  - Boot log: replace "Livocal Gemini Live Relay Gateway" banner lines with provider-neutral gateway logs (no hardcoded Gemini key check) — include active translation provider source after probe or leave simple.

- [ ] **Step 3: Remove Azure and clean exports/deps**
  - Delete `azure.js` and `test_azure_speech.cjs`.
  - Remove `AZURE_LANGUAGES`, `azureLanguage`, `azurePairSupported` from `languages.js` and update its header comment to Gemini only.
  - Remove temporary legacy exports from `index.js` and any imports of `azure.js`/`azureLanguage`/`azurePairSupported` in `index.js`.
  - Remove `microsoft-cognitiveservices-speech-sdk` from `backend/package.json`; add scripts: `"test:registry": "node scripts/test_translation_registry.js"`, `"test:gemini-provider": "node scripts/test_gemini_provider.js"`, `"test:palabra-provider": "node scripts/test_palabra_provider.js"`, `"test:runtime": "node scripts/test_provider_runtime.js"`.
  - Search `server.js` for `geminiWs|azureSession|isGeminiReady|initGeminiSession|initAzureSession|runGeminiBootProbe|geminiProbe|AZURE_|Azure` and remove every hit.

- [ ] **Step 4: Run backend checks and commit**
  - Run: `cd backend; node --check server.js; node scripts/test_translation_registry.js; node scripts/test_gemini_provider.js; node scripts/test_palabra_provider.js; node scripts/test_provider_runtime.js; node scripts/test_translation_pairs.js; node scripts/test_gemini_ipv4.js; node scripts/test_gemini_probe.js; node scripts/test_translation_routing.js; node scripts/test_ws_router.js; node scripts/test_health_version.js; node scripts/test_minute_packs.js` → all PASS (if any static legacy test references removed fields, update it in this task and include in commit).
  - Run `cd backend; node scripts/test_privacy_provider_copy.js` — if it fails only from copy not yet updated, leave Task 8 to update copy/test; note it and continue (CI becomes green at Task 8). Prefer updating privacy copy in Task 8 and not running this test here.
```bash
git add -A backend
git commit -m "refactor(relay): use provider-agnostic translation sessions and remove Azure"
```

---

### Task 6: Capability endpoint for the app

**Files:**
- Modify: `backend/server.js` (add `GET /api/translation/capabilities` near `/api/wallet/p2p-rate`)
- Modify: `backend/package.json` (script `"test:capabilities": "node scripts/test_translation_capabilities.js"`)
- Test: `backend/scripts/test_translation_capabilities.js`

**Interfaces:**
- Consumes: `getActiveCapabilities`, `apiLimiter`, `authenticateRequest`, `firestoreDb`.
- Produces: `GET /api/translation/capabilities` → `{ success: true, provider: string|null, languages: string[], updatedAt: string }` (authenticated, `Cache-Control: no-store`; errors → JSON `{ error: 'capabilities_unavailable' }` 503).

- [ ] **Step 1: Write failing test** `backend/scripts/test_translation_capabilities.js`:
  - Import `getActiveCapabilities`; assert env `{GEMINI_API_KEY:'k'}` returns 72 languages including `bn` and `bn-IN`; env `{GEMINI_API_KEY:'k', PALABRA_API_KEY:'p', TRANSLATION_PROVIDER:'palabra'}` returns 47 languages without `bn`/`bn-IN`; env `{}` returns `provider:null, languages:[]`; response payload has exactly keys `provider`, `languages`, `updatedAt` (call helper or check object keys).
  - Read `server.js`: assert it matches `/app\.get\(\s*'\/api\/translation\/capabilities'/`; within the next 900 chars contains `apiLimiter`, `authenticateRequest`, `Cache-Control`, `no-store`, `getActiveCapabilities`, `success: true`. Assert it does not expose `GEMINI_API_KEY` or `PALABRA_API_KEY` strings in that route block.

- [ ] **Step 2: Run test → FAIL** (`cd backend; node scripts/test_translation_capabilities.js`).

- [ ] **Step 3: Implement route**
```js
app.get('/api/translation/capabilities', apiLimiter, authenticateRequest, async (req, res) => {
  try {
    const caps = await getActiveCapabilities({ db: firestoreDb });
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, ...caps });
  } catch (err) {
    console.error('[Capabilities] lookup failed:', err.message);
    return res.status(503).json({ error: 'capabilities_unavailable' });
  }
});
```
  Use the same middleware order as adjacent authenticated routes; verify `apiLimiter`/`authenticateRequest` names exist in `server.js`.

- [ ] **Step 4: Run test → PASS, commit**
```bash
git add backend/server.js backend/package.json backend/scripts/test_translation_capabilities.js
git commit -m "feat(api): expose active translation language capabilities"
```

---

### Task 7: Admin panel — Translation Provider page and setting routes

**Files:**
- Create: `backend/pages/admin_translation_provider.js`
- Modify: `backend/server.js` (imports + GET/POST `/admin/translation-provider`, probe refresh on save)
- Modify: `backend/public/admin/index.html` (sidebar link after Minute Packs)
- Modify: `backend/package.json` (script `"test:admin-provider": "node scripts/test_admin_translation_provider.js"`)
- Test: `backend/scripts/test_admin_translation_provider.js`

**Interfaces:**
- Consumes: `describeProviders`, `resolveActiveProvider`, `validateProviderSelection`, `saveStoredProvider`, `resetStoredProvider`, `PROVIDERS`, `runTranslationProbe()`, `currentAdminSession`, `loginCsrf`, `verifyCsrf`, `logAdminAuthEvent`, `firestoreDb`.
- Produces: `renderAdminTranslationProvider({ providers, active, activeSource, csrf, saved = false, reset = false, error = '' })` returning full HTML; GET/POST `/admin/translation-provider`.

- [ ] **Step 1: Write failing test** `backend/scripts/test_admin_translation_provider.js`:
  - Renderer fixtures: two providers (`gemini` configured, `palabra` unconfigured), `active = { id: 'gemini' }`, `activeSource: 'env'`, csrf `'tok'`. Assert HTML contains: `Translation Provider`, form action `/admin/translation-provider`, hidden `name="csrf" value="tok"`, radio `name="provider" value="gemini"` with `checked`, radio `value="palabra"` with `disabled`, text `GEMINI_API_KEY`, `PALABRA_API_KEY`, `Configured`, `Not configured`, `value="reset"` reset form/action, link `/admin`. With `error: 'not_configured'` banner mentions not configured; with `saved: true` shows saved banner; with `reset: true` shows reset banner. Escaping test: provider displayName containing `<script>` is escaped.
  - Static server source assertions: `server.js` matches GET and POST routes for `/admin/translation-provider`; GET block contains `currentAdminSession`, `loginCsrf`, `renderAdminTranslationProvider`, `resolveActiveProvider({ db: firestoreDb, fresh: true })`; POST block contains `verifyCsrf`, `resetStoredProvider`, `saveStoredProvider`, `validateProviderSelection`, `logAdminAuthEvent(req, 'translation_provider_update', 'success')`, `runTranslationProbe()`.
  - `backend/public/admin/index.html` contains `href="/admin/translation-provider"` and the label `Translation Provider`.

- [ ] **Step 2: Run test → FAIL**.

- [ ] **Step 3: Implement page + routes + sidebar**
  - `admin_translation_provider.js`: mirror `admin_packs.js` style (self-contained `<style>`, `esc()` helper). Render current provider/source summary; provider cards with radio + name + id + configured/not configured + coverage `${supportedCount} / ${totalCount} app languages` + notes + `limits.concurrentStreams` hint; disabled radio if `!configured`; Save button; separate reset form with hidden csrf + `action=reset` labelled "Use environment default"; error messages map `invalid_provider`, `not_configured`, `save_failed`.
  - `server.js` GET route:
    ```js
    app.get('/admin/translation-provider', async (req, res) => {
      if (!process.env.ADMIN_SECRET) return res.status(404).end();
      if (!currentAdminSession(req)) return res.redirect('/admin/login');
      if (!firestoreDb) return res.status(503).send('unavailable');
      const active = await resolveActiveProvider({ db: firestoreDb, fresh: true });
      const providers = describeProviders();
      const csrf = loginCsrf(req, res);
      res.setHeader('Cache-Control', 'no-store');
      return res.type('html').send(renderAdminTranslationProvider({
        providers, active, activeSource: active.source, csrf,
        saved: req.query.saved === '1', reset: req.query.reset === '1',
        error: String(req.query.error || ''),
      }));
    });
    ```
  - POST route: same auth + `express.urlencoded({extended:false, limit:'16kb'})`; missing session redirect login; `!firestoreDb` 503; invalid CSRF 400 `'Session expired'`; `action === 'reset'` → `resetStoredProvider(firestoreDb)`, audit `translation_provider_reset`, redirect `/admin/translation-provider?reset=1`, catch → `?error=save_failed`; else `const choice = validateProviderSelection(String(req.body?.provider || '').trim().toLowerCase())`; `!choice.ok` → redirect `?error=${choice.error}`; else `saveStoredProvider(firestoreDb, choice.provider.id)`, `void runTranslationProbe()`, audit `translation_provider_update` success, redirect `?saved=1`; catch log + `?error=save_failed`.
  - Sidebar link in `index.html` after Minute Packs link (lines ~88-91).

- [ ] **Step 4: Run new test + existing admin tests → PASS, commit**
  - `cd backend; node scripts/test_admin_translation_provider.js; node scripts/test_admin_auth.js; node scripts/test_admin_reports.js; node --check server.js`
```bash
git add backend/pages/admin_translation_provider.js backend/server.js backend/public/admin/index.html backend/package.json backend/scripts/test_admin_translation_provider.js
git commit -m "feat(admin): add runtime translation provider switch page"
```

---

### Task 8: Privacy copy, docs, ops workflows, CI wiring

**Files:**
- Modify: `backend/server.js` (privacy HTML EN + BN blocks ~lines 2365-2455)
- Modify: `backend/scripts/test_privacy_provider_copy.js`
- Modify: `docs/DATA_SAFETY.md`, `docs/TRANSLATION-PROVIDERS.md`, `docs/DEPLOYMENT.md`, `docs/OPS-RUNBOOK.md`, `docs/RELEASE-RUNBOOK.md`
- Modify: `render.yaml`, `.gitignore`, `.github/workflows/health-alert.yml`, `.github/workflows/flutter_ci.yml`
- Modify: `README.md` env examples if they mention Azure/Gemini provider default

- [ ] **Step 1: Update privacy copy and `test_privacy_provider_copy.js` first (failing test)**
  - EN ephemeral paragraph: `Voice-to-voice translation is performed by the third-party AI speech translation provider configured by Livocal for the call — currently <strong>Google Gemini 4 Live Translate</strong> or <strong>Palabra.ai</strong>. Both process audio in real time and do not store or train on it. Text translation and AI summaries are currently processed by Google Gemini.`
  - EN subprocessor list: `Google Gemini / Google Cloud - voice-to-voice translation (Gemini 4 Live Translate) when selected, text translation and AI summaries.` and add `Palabra.ai - voice-to-voice translation when selected as the active live translation provider.`
  - BN blocks (~2420, ~2451): parallel Bengali text stating ভয়েস-টু-ভয়েস অনুবাদ Livocal-এর কনফিগার করা তৃতীয় পক্ষের AI স্পিচ অনুবাদ প্রোভাইডার (বর্তমানে Google Gemini 4 Live Translate অথবা Palabra.ai) করে এবং Palabra.ai subprocessor entry যোগ করুন; remove all Azure/Microsoft wording from `server.js`.
  - Update test: assert `/Voice-to-voice translation is performed by the third-party AI speech translation provider configured by Livocal/`, `/Google Gemini 4 Live Translate/`, `/Palabra.ai/`, Bengali block includes `Palabra.ai`; `assert.doesNotMatch(source, /Azure|AZURE_|Microsoft Azure Speech/)`; `DATA_SAFETY.md` matches `/Gemini 4 Live Translate/`, `/Palabra\.ai/`, `/TOTP/`, and does not match `/Azure/`.

- [ ] **Step 2: Run updated test → FAIL**, then update `docs/DATA_SAFETY.md`:
  - Describe admin-selectable realtime voice provider: Google Gemini 4 Live Translate or Palabra.ai (both zero data retention; audio/text not stored or trained on). Text translation and call summaries currently use Google Gemini. Remove all Azure/Microsoft paragraphs. Keep existing TOTP/2FA statements. Note Play Console Data Safety must be updated if Palabra becomes active.

- [ ] **Step 3: Docs/ops/config updates**
  - `docs/TRANSLATION-PROVIDERS.md`: rewrite for registry/adapters/admin switch/capabilities endpoint/app coming-soon behavior/env vars (`TRANSLATION_PROVIDER` env default/fallback, `GEMINI_API_KEY`, `PALABRA_API_KEY`, optional `PALABRA_WS_URL`, `GEMINI_LIVE_MODEL`, `GEMINI_BOOT_PROBE`); steps to add a provider (new `providers/<id>.js` descriptor, register in `index.js` PROVIDERS, language map, tests); Palabra limits (47/76 app languages, no Bangla target, 10 concurrent streams); reset via admin; health `/health.translationProbe`.
  - `render.yaml`: remove Azure comment; keep `TRANSLATION_PROVIDER=gemini` documented as default/fallback; add `PALABRA_API_KEY` with `sync: false`.
  - `OPS-RUNBOOK.md`, `RELEASE-RUNBOOK.md`, `DEPLOYMENT.md`: replace `geminiProbe` with `translationProbe` (including JSON field `translationProbe.state`, `.provider`), update health-detail fields (`translation` block instead of `hasApiKey`/`liveModel`), mention provider switch from admin and Palabra key as owner action.
  - `.github/workflows/health-alert.yml`: `probe=$(jq -r '.translationProbe.state // "unknown"' health.json)` and issue body label `Translation probe`.
  - `.gitignore`: comment "Local test artefacts (Palabra/Gemini proof clips)".
  - `.github/workflows/flutter_ci.yml`: under "Translation & media unit checks" add `node scripts/test_translation_registry.js`, `node scripts/test_gemini_provider.js`, `node scripts/test_palabra_provider.js`, `node scripts/test_provider_runtime.js`, `node scripts/test_translation_capabilities.js`, `node scripts/test_admin_translation_provider.js`.
  - `README.md`: update env section examples if needed (remove Azure; add PALABRA_API_KEY optional).

- [ ] **Step 4: Run privacy + docs-related tests, commit**
  - `cd backend; node scripts/test_privacy_provider_copy.js; node scripts/test_gemini_probe.js; node scripts/test_health_version.js` → PASS.
```bash
git add backend/server.js backend/scripts/test_privacy_provider_copy.js docs render.yaml .gitignore .github README.md
git commit -m "docs(legal,ops): disclose switchable providers and update runbooks"
```

---

### Task 9: Flutter capabilities service + translation policy

**Files:**
- Modify: `lib/shared/constants/app_config.dart` (add `translationCapabilitiesUrl`)
- Create: `lib/features/calls/services/translation_capabilities.dart`
- Create: `lib/features/calls/services/call_translation_policy.dart`
- Test: `test/unit/translation_capabilities_test.dart`, `test/unit/call_translation_policy_test.dart`

**Interfaces:**
- `AppConfig.translationCapabilitiesUrl` → `'$relayHttpBaseUrl/api/translation/capabilities'`.
- `TranslationCapabilities`:
  - `static final TranslationCapabilities instance`
  - `static const String prefKey = 'translation_capabilities_v1'`
  - `Future<void> init()` loads persisted `{"languages":[...]}` from SharedPref (sets loaded set if non-empty).
  - `Future<bool> refresh({http.Client? client, String? idToken, Map<String, String>? headers})` — if `headers` is provided use `{'Authorization':'Bearer $idToken', ...headers}`; otherwise obtain token via `FirebaseAuth.instance.currentUser?.getIdToken()` and use `await AppCheckService.withAppCheck({'Authorization': 'Bearer $token'})` (token missing → return false). GET `AppConfig.translationCapabilitiesUrl`, timeout 3 s; on 200 parse JSON map, read `languages` list of strings into `_supported`, mark loaded, persist JSON to SharedPref, return true; on any failure/non-200 return false leaving previous set.
  - `bool supports(String? code)` — normalize via `CallLanguageRegistry.normalizeCode`; if loaded return `_supported.contains(normalized)` (also allow base exact? keep exact); if never loaded use offline fallback: return true for any registered language whose normalized base is not in `{'as','or','ps','yo'}` (matches old Gemini behavior).
  - `@visibleForTesting void resetForTests()`, `@visibleForTesting void applySupportedCodes(Iterable<String> codes)`, `Set<String> get supportedCodes`, `bool get isLoaded`.
- `call_translation_policy.dart`:
  - `bool canTranslatePair(String langA, String langB, {bool Function(String)? supports})` — false when same family (`CallLanguageRegistry.isSameLanguageFamily`), else both languages supported (`supports ?? TranslationCapabilities.instance.supports`).
  - `bool shouldTranslateCall({required bool requested, required String myLang, required String peerLang, bool Function(String)? supports})` — `requested && canTranslatePair(myLang, peerLang, supports: supports)`.

- [ ] **Step 1: Write failing tests**
  - `translation_capabilities_test.dart`: setUp `SharedPreferences.setMockInitialValues({}); await SharedPref.init(); TranslationCapabilities.instance.resetForTests();` Tests: default offline fallback supports `bn`, `bn-IN`, `en-GB`, not `as`, `yo`; `applySupportedCodes(['en','hi','bn-IN'])` → `supports('en') true`, `supports('bn-IN') true`, `supports('bn') false`, `supports('fil') false` (`fil` normalizes to `tl` not in set); `refresh` with `MockClient` from `package:http/testing.dart` returning 200 `{"success":true,"provider":"palabra","languages":["en","hi"]}` and `idToken:'t'`, `headers: const {}` → returns true, `supports('bn')` false, `supports('hi')` true, persisted JSON contains `"hi"`; check request URL equals `AppConfig.translationCapabilitiesUrl` and Authorization header `Bearer t`; subsequent `resetForTests(); await init()` restores persisted codes; refresh with MockClient returning 500 → false and previous codes kept.
  - `call_translation_policy_test.dart`: `canTranslatePair('bn','bn-IN', supports: (_) => true)` false; `('bn','en', supports: (c)=>c=='en')` false; both true → true; `shouldTranslateCall(requested:false, ... supports true)` false; `shouldTranslateCall(requested:true, myLang:'bn', peerLang:'en', supports:(c)=>c=='bn'||c=='en')` true.

- [ ] **Step 2: Run tests → FAIL** (`flutter test test/unit/translation_capabilities_test.dart test/unit/call_translation_policy_test.dart`).

- [ ] **Step 3: Implement the 3 file changes; also add necessary imports (http, shared_pref, app_check_service, firebase_auth, call_language).** Ensure `TranslationCapabilities.init()` is called at app startup next to other bootstrap calls (find `_safeBootstrap` in `main.dart` or call lazily inside `supports` if not loaded — call `init()` in `main.dart` bootstrap; if that file edit is risky, initialize via fire-and-forget `TranslationCapabilities.instance.init()` in `AppBootstrap`/`main` before runApp). Add that call in `lib/main.dart` next to existing `_safeBootstrap` lines.

- [ ] **Step 4: Run tests → PASS, commit**
```bash
git add lib/shared/constants/app_config.dart lib/features/calls/services/translation_capabilities.dart lib/features/calls/services/call_translation_policy.dart lib/main.dart test/unit/translation_capabilities_test.dart test/unit/call_translation_policy_test.dart
git commit -m "feat(app): fetch translation capabilities and add call policy"
```

---

### Task 10: App call flow, incoming-call truth, picker tags and localized copy

**Files:**
- Modify: `lib/features/calls/models/call_language.dart` (remove `directVoiceOnlyCodes`, `translatableLanguages`, `geminiCode`)
- Modify: `lib/features/calls/repositories/call_repository.dart` (`isTranslatableLanguage` → `TranslationCapabilities.instance.supports`; `needsSpokenLanguageSetup()` → `!hasExplicitLanguage()`); check `resolveCallTranslation` and keep same-language behavior.
- Modify: `lib/features/calls/services/gemini_live_translator.dart`
- Modify: `lib/features/calls/controllers/call_controller.dart`
- Modify: `lib/features/calls/views/widgets/different_language_call_sheet.dart`
- Modify: `lib/features/calls/views/widgets/incoming_call_screen.dart` → actual path `lib/features/calls/views/incoming_call_screen.dart`
- Modify: `lib/features/calls/views/widgets/spoken_language_gate.dart`, `lib/features/calls/views/widgets/language_picker_sheet.dart`, `lib/features/settings/views/account_settings_screen.dart`
- Modify: `lib/features/home/views/base.dart`
- Modify: `lib/shared/utils/app_localizations.dart`
- Tests: update `test/unit/call_language_test.dart`; add `test/unit/coming_soon_copy_test.dart`, `test/unit/incoming_call_translation_test.dart`, update/extend `test/unit/accessibility_labels_test.dart` only if a test breaks.

**Interfaces:**
- Consumes: `TranslationCapabilities.instance`, `canTranslatePair`, `shouldTranslateCall` from Task 9.
- Produces: provider-neutral app call flow; call doc `translationEnabled` honored by callee; localized `translationComingSoon` key + updated `translationNotSupportedForLanguage`.

- [ ] **Step 1: Write/adjust failing tests**
  - Update `test/unit/call_language_test.dart`: replace static translatable/geminiCode tests with: all languages 76; `CallRepository.needsSpokenLanguageSetup()` false after `setMyLanguageCode('as', isExplicit:true)`; `isTranslatableLanguage` reflects `TranslationCapabilities` (`applySupportedCodes(['bn','bn-IN','en'])` → `bn` true, `hi` false; `resetForTests` after); keep normalize/inference tests; remove `geminiCode` assertions.
  - New `test/unit/coming_soon_copy_test.dart`: for each `lang` in `['en','bn','hi','ar','es','fr','de']`: `AppStrings.get('translationNotSupportedForLanguage', lang)` contains the localized coming-soon token (`soon`, `শীঘ্রই`, `जल्द`, `قريبًا`, `próximamente`, `bientôt`, `bald`); `AppStrings.get('translationComingSoon', lang)` non-empty; across all `AppStrings.localizedValues[lang].values`, no value contains `Gemini` (case-insensitive) or `জেমিনি` (user-visible branding removed).
  - New `test/unit/incoming_call_translation_test.dart`: read `call_controller.dart` and assert `receiveIncomingCall` signature contains `bool translationEnabled` and the `CallSession(` created inside `receiveIncomingCall` does not contain literal `translationEnabled: true`; `base.dart` passes `translationEnabled: incomingSession.translationEnabled`; `incoming_call_screen.dart` initializes `_answerWithTranslation` from `activeSession?.translationEnabled` and references `canTranslatePair`; `gemini_live_translator.dart` does not reference `forceDirect` or `MISSING_API_KEY` fallback; handles `TRANSLATION_UNAVAILABLE` alongside `LANG_UNSUPPORTED`.
  - Run: `flutter test test/unit/call_language_test.dart test/unit/coming_soon_copy_test.dart test/unit/incoming_call_translation_test.dart` → FAIL expected.

- [ ] **Step 2: Implement Dart code changes**
  - `call_language.dart`: delete provider-specific code; keep registry/normalize/fromCode/inference/isSameLanguageFamily; update comments (no Gemini-specific language limits).
  - `call_repository.dart`: `isTranslatableLanguage(code) => TranslationCapabilities.instance.supports(code)`; `needsSpokenLanguageSetup() => !hasExplicitLanguage()`; if `resolveCallTranslation` uses static lists, keep `return a!=b && !isSameLanguageFamily(a,b)` semantics (verify with existing test; if `isTranslatableLanguage` used inside, replace with `canTranslatePair` or same-family only as appropriate).
  - `gemini_live_translator.dart`: connect() uses relay only; remove `if (_langB.geminiCode.isEmpty)`, `forceDirect` parameter, saved-key/direct endpoint fallback blocks (including `MISSING_API_KEY` and 4403 saved-key branches); relay URL always `getSavedRelayUrl()`; treat `errCode == 'LANG_UNSUPPORTED' || errCode == 'TRANSLATION_UNAVAILABLE'` as `_langUnsupported = true`; no changes to frame parsing.
  - `call_controller.dart`:
    - `_startInCallAudioEngines`: `await TranslationCapabilities.instance.refresh();` (best effort; ignore result) before computing translation; replace `hasGeminiKey/hasTranslationEngine` with `shouldTranslateCall(requested: state.translationEnabled, myLang: state.myLangCode, peerLang: state.peerLangCode)`; direct bubble text/speakerName provider-neutral; when different languages and pair not translatable, `translatedText = AppStrings.get('translationNotSupportedForLanguage', _currentAppLang)`; same-language keeps `sameLanguageDirectCallNotice`; manual off on supported pair uses existing `directVoiceCallActiveNotice`.
    - `receiveIncomingCall({..., required bool translationEnabled})`: set `translationEnabled: translationEnabled && !isSameLanguageFamily(callerLangCode, state.myLangCode)`? Use caller's flag `translationEnabled` directly for non-same; same family callers already write false; to be safe `translationEnabled && !sameFamily`.
    - `acceptAndConnectCall`: `final enableTrans = (withTranslation ?? state.translationEnabled) && canTranslatePair(state.myLangCode, current.isIncoming ? current.callerLangCode : current.calleeLangCode);` then use `enableTrans`.
    - `_handleRemoteCallUpdate`: language-change branch connects translator only when `state.translationEnabled && canTranslatePair(state.myLangCode, remotePeerLang)`; otherwise keep direct voice (disconnect translator, `setAudioMode(originalOnly)`).
  - `different_language_call_sheet.dart`: `await TranslationCapabilities.instance.refresh();`; compute `sameLanguage = CallLanguageRegistry.isSameLanguageFamily(callerLangCode, calleeLangCode)`; `canTranslate = canTranslatePair(callerLangCode, calleeLangCode)`; `translate = canTranslate && CallRepository.resolveCallTranslation(callerLangCode, calleeLangCode)`; show snackbar `translationNotSupportedForLanguage` only when `!sameLanguage && !canTranslate`.
  - `incoming_call_screen.dart`: in `initState`, read session & set `_answerWithTranslation = (session?.translationEnabled ?? false) && canTranslatePair(session.callerLangCode, session.myLangCode)` using cached capabilities; `unawaited(TranslationCapabilities.instance.refresh().then((_) { if (mounted) setState(recompute); }))`; if `!canTranslatePair` & different languages, show coming-soon snackbar once after first frame (`addPostFrameCallback` if mounted). `_openSetupSheet` `onTranslationChanged`: if `!canTranslatePair(session.callerLangCode, session.myLangCode, ...)` force `_answerWithTranslation = false` and do not allow true. Keep `interactive: false` (existing test).
  - `spoken_language_gate.dart`: use `languages: CallLanguageRegistry.allLanguages` and pass `unsupportedCodes` for languages where `!TranslationCapabilities.instance.supports(l.code)`; refresh capabilities best-effort before building list.
  - `language_picker_sheet.dart`: add optional `Set<String> unsupportedCodes = const {}` to `showUniversalLanguagePicker` (and reuse in row rendering): if row code unsupported show small text `AppStrings.tr(ref,'translationComingSoon')`; keep existing search/popular UI intact.
  - `account_settings_screen.dart` line ~64: use `languages: CallLanguageRegistry.allLanguages` and `unsupportedCodes: ...` computed from capabilities.
  - `base.dart`: pass `translationEnabled: incomingSession.translationEnabled` to `receiveIncomingCall`.
  - `app_localizations.dart`:
    - Update `translationNotSupportedForLanguage` in 7 locales:
      - en: `AI translation for this language isn't available yet — coming soon. This call will use direct voice.`
      - bn: `এই ভাষায় এখনো এআই অনুবাদ নেই — শীঘ্রই আসছে। কলটি সরাসরি ভয়েসে চলবে।`
      - hi: `इस भाषा के लिए AI अनुवाद अभी उपलब्ध नहीं है — जल्द आ रहा है। कॉल सीधे वॉइस पर चलेगी।`
      - ar: `الترجمة بالذكاء الاصطناعي لهذه اللغة غير متاحة بعد — قريبًا. ستستخدم المكالمة الصوت المباشر.`
      - es: `La traducción con IA para este idioma aún no está disponible — próximamente. La llamada usará voz directa.`
      - fr: `La traduction IA pour cette langue n'est pas encore disponible — bientôt. L'appel utilisera la voix directe.`
      - de: `KI-Übersetzung für diese Sprache ist noch nicht verfügbar — bald. Der Anruf verwendet direkte Sprache.`
    - Add `translationComingSoon` in `_phase2Values` for all 7 locales: en `Translation coming soon`, bn `অনুবাদ শীঘ্রই আসছে`, hi `अनुवाद जल्द आ रहा है`, ar `الترجمة قريبًا`, es `Traducción próximamente`, fr `Traduction bientôt disponible`, de `Übersetzung bald verfügbar`.
    - Replace user-visible Gemini branding in all 7 locale value maps (keys such as `faqApiKeyQ`, `geminiLiveVoiceTranslation`, `geminiAiRateRule`, `callBadgeTranslated`, `geminiAiLiveTranslation`, `poweredByGeminiFor`, `welcomeBadge2`, `answerWithAiTranslation`, `languagesSupported`, `appInfoDesc`, `privacyPolicyBody`, FAQ translation text) with provider-neutral AI wording ("AI Live", localized AI term); keep key names unchanged. Privacy body should say voice translation uses the provider configured by Livocal (Google Gemini 4 Live Translate or Palabra.ai).
  - Keep other tests compiling (remove references to removed getters; grep `translatableLanguages|directVoiceOnlyCodes|geminiCode` in `lib/` and `test/`).

- [ ] **Step 3: Run targeted tests → PASS**
  - `flutter test test/unit/call_language_test.dart test/unit/coming_soon_copy_test.dart test/unit/incoming_call_translation_test.dart test/unit/incoming_call_setup_test.dart test/unit/translation_capabilities_test.dart test/unit/call_translation_policy_test.dart`
  - Run `flutter analyze --no-fatal-infos` and fix errors/warnings.

- [ ] **Step 4: Commit**
```bash
git add lib test
git commit -m "feat(app): gate live translation from server capabilities"
```

---

### Task 11: Full verification and deploy handoff

- [ ] **Step 1: Backend full checks**
  - `cd backend; node --check server.js`
  - Run every backend test listed in `.github/workflows/flutter_ci.yml` including new scripts (`test_translation_registry.js`, `test_gemini_provider.js`, `test_palabra_provider.js`, `test_provider_runtime.js`, `test_translation_capabilities.js`, `test_admin_translation_provider.js`, `test_privacy_provider_copy.js`, `test_gemini_probe.js`, `test_gemini_ipv4.js`, `test_translation_pairs.js`, `test_translation_routing.js`, `test_ws_router.js`, `test_health_version.js`, `test_minute_packs.js`, etc.) — all PASS.
  - Optionally (if local Java/Firebase CLI available): `cd backend; npm run test:emulator` → rules + call-end emulator suites PASS.

- [ ] **Step 2: Flutter full verification**
  - `flutter analyze --no-fatal-infos` → no errors/warnings.
  - `flutter test` → all tests pass; record pass/skip counts.

- [ ] **Step 3: Self-check against spec Review Focus**
  - Confirm tests exist and pass for all 5 Review Focus lines; grep `server.js` for `Azure|geminiProbe|initGeminiSession|azureSession` (0 hits), `lib/` for `geminiCode|translatableLanguages|directVoiceOnlyCodes` (0 hits), `lib/shared/utils/app_localizations.dart` values for `Gemini` (0 hits).

- [ ] **Step 4: Commit any final fixes**
```bash
git add -A
git commit -m "chore(translation): final verification fixes"
```
  (Only if there are changes; otherwise skip.)

- [ ] **Step 5: Push & CI (follow existing repo flow)**
  - Push `main` using existing `gh auth switch --user shojibahmed24` → `git -c credential.helper="!gh auth git-credential" push origin main` → switch back to `shojbahmed330`; wait for GitHub Actions `Livocal CI` and `Deploy Firestore Rules & Trigger Live Sync`; verify `https://livocal.app/health` shows `translationProbe.provider === 'gemini'` (default until owner switches) and `commit` matches pushed HEAD; report results, owner actions (`PALABRA_API_KEY` in Render, admin switch, Play Data Safety update), and that live Palabra call verification requires the owner's key.
