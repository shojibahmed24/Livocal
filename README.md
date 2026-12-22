# Livocal 🎙️🌐

> **Real-Time AI Voice Translation Calling & Secure Messaging**
> Built with Flutter, WebRTC, Firebase, Node.js Gateway, and realtime speech translation via Google Gemini 4 Live Translate, Palabra.ai or Soniox.ai (selectable at runtime; Gemini is the default).

---

## 🌟 Overview

**Livocal** is an AI-powered voice calling and real-time messaging application designed to break down language barriers across the globe. By combining WebRTC peer-to-peer VoIP with provider-agnostic realtime speech translation (Google Gemini 4 Live Translate by default, or Palabra.ai / Soniox.ai when configured), Livocal translates conversational voice between 70+ languages in real time while preserving natural conversation flow.

### Key Highlights
- **🗣️ Real-Time P2P Voice Translation:** Speak in Bengali, English, Spanish, Arabic, Hindi, Japanese, or 70+ other languages — the recipient hears fluent, low-latency translated audio in their own language.
- **⚡ WebRTC Full-Duplex Audio:** Hardware Acoustic Echo Cancellation (AEC), noise suppression, and automatic gain control with 24kHz PCM peer-to-peer audio streaming over WebRTC DataChannel.
- **💬 Real-Time Messaging:** WhatsApp-style instant messaging with message receipts (pending, sent, delivered, read), voice notes, media attachments, and message actions (Copy, Delete for me, Delete for everyone).
- **🔔 Background Wakeup & CallKit:** Native full-screen incoming call UI on Android and iOS via `flutter_callkit_incoming` and high-priority FCM push notifications.
- **👤 Profile & Appearance:** Profile personalization (custom avatar, display name, About status presets) with dynamic Light, Dark, and System Default themes.

---

## 🏗️ Architecture

```
                                  ┌───────────────────────────────┐
                                  │      Firebase Services        │
                                  │  • Auth (Phone OTP)           │
                                  │  • Firestore (Signaling & DB) │
                                  │  • FCM (Wakeup & Calls)       │
                                  │  • Storage (Media Attachments)│
                                  └───────────────┬───────────────┘
                                                  │
                 ┌────────────────────────────────┴──────────────────────────────┐
                 ▼                                                               ▼
        ┌──────────────────┐                                            ┌──────────────────┐
        │  Livocal Caller  │ ◄══════ WebRTC Audio & DataChannel ══════► │  Livocal Callee  │
        │  (Flutter App)   │                                            │  (Flutter App)   │
        └────────┬─────────┘                                            └────────┬─────────┘
                 │                                                               │
                 │ 16kHz PCM Mic Stream                                          │
                 ▼                                                               ▼
        ┌──────────────────────────────────────────────────────────────────────────────────┐
        │                        Livocal Live Relay Gateway (Node.js)                      │
        │                  Proxy & Authentication to active provider                       │
        └────────────────────────────────────────┬─────────────────────────────────────────┘
                                                 │ WebSocket (Audio in / Translated PCM out)
                                                 ▼
                                ┌──────────────────────────────────┐
                                │  Active translation provider     │
                                │  Gemini 4 Live Translate /       │
                                │  Palabra.ai / Soniox.ai (opt.)   │
                                └──────────────────────────────────┘
```

---

## 🚀 Getting Started

### Prerequisites
1. **Flutter SDK:** 3.47.7 or newer (stable channel; see `flutter --version`)
2. **Dart SDK:** 3.13 or newer (bundled with Flutter 3.47.7+)
3. **Node.js:** v22 or newer (v22+ is required by Firebase Admin / Firestore)
4. **Java:** JDK 25+ for backend Firebase emulators (`firebase-tools` 16); Android Gradle builds use JDK 17
5. **Firebase Account:** Blaze / Pay-As-You-Go plan recommended for FCM and Cloud Storage
6. **Google AI Studio Key:** Gemini API Key

---

### 1. Flutter Client Setup

```bash
# Clone the repository
git clone https://github.com/shojibahmed24/Livocal.git
cd livocal

# Install dependencies
flutter pub get

# Generate local database models
dart run build_runner build --delete-conflicting-outputs

# Run the app
flutter run
```

---

### 2. Backend Relay Gateway Setup

The backend serves as an authenticated proxy for realtime translation provider WebSockets (Gemini 4 Live Translate by default; Palabra.ai and Soniox.ai optional) and high-priority FCM call wakeup messages:

```bash
cd backend
npm install

# Configure environment variables (.env)
cp .env.example .env
```

**Example `.env` configuration:**
```env
PORT=8080
TRANSLATION_PROVIDER=gemini
GEMINI_API_KEY=AIzaSy...
# Optional: enables selecting Palabra.ai or Soniox.ai from /admin/translation-provider
PALABRA_API_KEY=
SONIOX_API_KEY=
# Optional Soniox overrides (defaults shown; URLs default to Soniox STT/TTS WebSockets)
# SONIOX_STT_MODEL=stt-rt-v6
# SONIOX_TTS_MODEL=tts-rt-v2
# SONIOX_VOICE=Adrian
# SONIOX_STT_URL=wss://stt-rt.soniox.com/transcribe-websocket
# SONIOX_TTS_URL=wss://tts-rt.soniox.com/tts-websocket
# SONIOX_ENDPOINT_LATENCY_LEVEL=2
# SONIOX_ENDPOINT_SENSITIVITY=0.3
# SONIOX_MAX_ENDPOINT_DELAY_MS=1500
GEMINI_LIVE_MODEL=models/gemini-4-live-translate
GEMINI_BOOT_PROBE=true
GEMINI_TEXT_MODEL=gemini-3.5-flash
DEFAULT_VOICE=Aoede
FIREBASE_SERVICE_ACCOUNT={"type":"service_account",...}
FIREBASE_STORAGE_BUCKET=livocal24.firebasestorage.app
ADMIN_SECRET=your_strong_admin_secret_16_chars_min
TURN_URL=turn:your-turn-server:3478?transport=udp
TURN_SECRET=your_coturn_static_auth_secret
```

Start the backend:
```bash
npm start
```

---

### 3. Firebase Security Rules Deployment

Deploy the hardened Firestore and Storage security rules:

```bash
# Deploy Firestore rules (including WebRTC ICE candidate subcollections)
firebase deploy --only firestore:rules

# Deploy Storage rules (with avatar ownership & file size limits)
firebase deploy --only storage:rules
```

---

## 🔒 Security Best Practices

1. **WebRTC Signaling:** ICE candidate exchanges (`callerCandidates`, `calleeCandidates`) and call sessions are restricted to authenticated participants only.
2. **Live Transcripts:** Transcripts are visible only to the active caller and callee, are deleted on hang-up, and carry a 24-hour Firestore TTL backstop.
3. **Attachments:** Cloud Storage attachments enforce authenticated access and a 25MB file size ceiling.
4. **Relay Gateway:** Every relay REST/WS request is authenticated with a verified Firebase ID token; admin endpoints additionally require a timing-safe `x-admin-secret` or an `admin: true` custom claim.
5. **App Check:** Release builds activate App Check (Play Integrity on Android / DeviceCheck on iOS); debug builds use provider debug tokens. Deploy with the matching App Check configuration, verify `/api/ops/health-detail` shows `appCheckEnforced: true`, then enforce App Check for Firestore, Storage, and Auth.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE). Third-party license
notices, including MPL-2.0 dependencies, are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
