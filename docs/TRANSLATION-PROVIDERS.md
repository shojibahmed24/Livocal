# Translation providers (voice-to-voice)

Gemini 4 Live Translate is the product engine. Azure is dormant and opt-in
only, so a stale `TRANSLATION_PROVIDER=azure` from an old deployment does not
switch calls back to Microsoft.

```
TRANSLATION_PROVIDER=gemini   # default

# Azure only when explicitly enabled:
TRANSLATION_PROVIDER=azure
AZURE_TRANSLATION_ENABLED=true
```

Both implementations live in the repo at the same time:

```
backend/services/translation/
  index.js      provider switch + status
  languages.js  app language code -> Gemini target + Azure locale
  azure.js      Azure Speech Translation session (dormant)
  transport.js  IPv4-first Gemini socket (1007 workaround)
  routing.js    translated audio -> peer socket
  probe.js      one-shot Gemini handshake smoke test
backend/server.js  /ws/live-call  (protocol identical for both providers)
```

## Protocols the app sees (unchanged)

| Message | Meaning |
|---|---|
| `ready` | upstream is live, billing metering started |
| `audio_out` | base64 PCM16 of the translated voice |
| `transcript` | translated text for the subtitle |
| `interrupted` | barge-in |
| `error` | provider error (app falls back to direct voice) |

## Any two languages

The app registry has 76 languages. 72 resolve to a documented Gemini 4 Live
Translate target; the remaining four (`as`, `or`, `ps`, `yo`) are direct-voice
only because Gemini has no target for them. Gemini codes are exact:
`bn-IN → bn`, `zh → zh-Hans`, `zh-TW → zh-Hant`, `pt → pt-BR`,
`pt-PT → pt-PT`, `tl → fil`, `no → no`. Run `npm run test:languages` to verify
that every app language is either mapped to a supported target or explicitly
direct-voice only, and that 70+ languages translate.

The only case that falls back to direct voice is when the pair has no
supported Gemini target or the provider is not configured.

## Spoken language (call routing)

Each user chooses one spoken language at registration; they can change it in
Settings and the change applies to future calls only. Calls use both profiles:
same language family (bn/bn-IN, zh/zh-TW, pt/pt-PT) dials as a free direct
voice call, while different languages dial with automatic Gemini translation.
There is no in-call language picker or translation toggle. The four app
languages without a Gemini target (`as`, `or`, `ps`, `yo`) are not offered as
translation languages; existing users with those codes are prompted to choose
a supported language and fall back to direct voice until they do.

## Azure specifics

- One `TranslationRecognizer` per speaker direction (Azure allows a single
  target language per recogniser).
- **Voice-to-voice** requires `voiceName`; without it Azure returns text only.
  `services/translation/azure.js` always sets it from `AZURE_LANGUAGES`.
- Output format: raw 24 kHz PCM16 mono (the format the app already plays).
- Input: 16 kHz PCM16 mono pushed into `AudioInputStream`.
- Languages Azure cannot pair (the app has 73, Azure fewer) return
  `LANG_UNSUPPORTED`; the app keeps the call as direct voice.

## Environment

```
TRANSLATION_PROVIDER=azure
AZURE_SPEECH_KEY=...
AZURE_SPEECH_REGION=eastus
# optional: AZURE_SPEECH_ENDPOINT=https://eastus.api.cognitive.microsoft.com/
```

## Proof script

```bash
cd backend
node scripts/test_azure_speech.cjs --from bn --to en
```

It synthesises a Bengali sentence, translates it to English, writes
`tmp/azure-translated-en.wav`, and prints the audio byte count. PASS means the
voice actually came back.

## Going back to Gemini

1. `TRANSLATION_PROVIDER=gemini` in Render → Save (the service restarts).
2. `GEMINI_API_KEY` must be present.
3. Nothing else changes; `azure.js` stays for later.
