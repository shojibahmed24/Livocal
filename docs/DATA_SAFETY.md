# Livocal - Google Play Data Safety & App Store Privacy Specification

**Document Version:** 1.3.0  
**Effective Date:** December 2026  
**Last Reviewed:** 2026-12-21  
**Application Name:** Livocal  
**Package ID (Android):** `com.livocal.app`  
**Bundle ID (iOS):** `com.livocal.app`  
**Hosted Privacy Policy:** `https://livocal.app/privacy-policy`  
**Support & Data Protection:** `support@livocal.app`

---

## 1. Executive Summary & Security Architecture

Livocal is a secure cross-lingual communication platform offering realtime messaging, WebRTC peer-to-peer voice calling, and zero-retention AI speech translation. Realtime voice-to-voice translation can run on **Google Gemini 4 Live Translate**, **Palabra.ai** or **Soniox.ai**; the active provider is selected by the Livocal operator/admin for the deployment. Each provider processes call audio in real time with zero data retention — audio and text are not stored or used for model training. Text translation and call summaries currently use Google Gemini. If Palabra.ai or Soniox.ai becomes the active provider, the Google Play Console Data Safety declaration must be reviewed and updated before rollout.

### Core Security Guarantees:
* **Encryption in Transit:** All traffic between client applications and backend relays operates over **TLS 1.3** and **WSS**. Peer-to-peer voice media is secured using **DTLS-SRTP**.
* **Zero-Retention Voice Translation:** During cross-lingual calls, microphone PCM16 audio chunks are streamed through an authenticated, volatile in-memory gateway to the configured realtime provider — **Google Gemini 4 Live Translate**, **Palabra.ai** or **Soniox.ai** (selected by the operator/admin). Each provider processes audio in real time with zero data retention; **audio frames are never written to disk, never logged, and never retained for AI model training**. Text translation and call summaries currently use Google Gemini.
* **Intelligent Same-Language Bypass:** When both participants share the same spoken language, the AI interpreter is automatically bypassed for 100% direct peer-to-peer WebRTC audio streaming.
* **No Address-Book Harvesting:** The full device address book is never uploaded, stored or sold. Friend discovery normalizes phone numbers on the device and sends only SHA-256 hashes to an authenticated backend endpoint for matching against registered accounts; the backend returns matched profiles without exposing other users' numbers.
* **Authenticator-App 2FA (TOTP):** Two-step verification uses a standard authenticator app (RFC 6238 TOTP). The secret is stored server-side in a relay-only Firestore document, never in the client, and login attempts are rate-limited with lockout protection. There is no hardware PIN keystore for two-step verification.
* **Full Data Erasure:** Users can permanently delete individual messages, clear chat histories, or execute complete account erasure via **Settings > Account > Delete my account**.

---

## 2. Google Play Console Data Safety Questionnaire Answers

Use the exact responses below when completing the Google Play Console Data Safety declaration:

> [!IMPORTANT]
> These answers cover the current **Google Gemini 4 Live Translate** default. If the active realtime provider is switched to **Palabra.ai** or **Soniox.ai**, review and update the Google Play Console Data Safety form (and App Store privacy answers) before that configuration is released.

### 2.1 Overview & Security Practices
| Question | Answer | Details / Justification |
| :--- | :--- | :--- |
| **Does your app collect or share any user data?** | **Yes** | Phone number (auth), profile (name/avatar), user-generated messages and voice notes. |
| **Is all user data collected by your app encrypted in transit?** | **Yes** | Enforced via TLS 1.3, HTTPS, WSS, and DTLS-SRTP. |
| **Do you provide a way for users to request that their data is deleted?** | **Yes** | In-app self-service via `Settings > Account > Delete my account`. |
| **Is your app committed to following Play Families policy?** | **No** | Target audience is 13+ / general communication. |
| **Has your app been independently validated against a global security standard (MASA)?** | Optional / In progress | Complies with OWASP MASVS Level 1. |

---

### 2.2 Data Types Collected, Purpose, and Handling

#### A. Personal Info
| Field | Collected? | Shared? | Processing Type | Purpose | Deletion Mechanism |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Name** | Yes | No | Ephemeral / Stored | App functionality, Account management | Account deletion or Profile edit |
| **Phone number** | Yes | No | Ephemeral / Stored | Account auth (Firebase SMS OTP), Call routing | Account deletion |
| **User IDs** | Yes | No | Stored | Account management, Scoped storage authorization | Account deletion |

#### B. Messages
| Field | Collected? | Shared? | Processing Type | Purpose | Deletion Mechanism |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **In-app messages** | Yes | No | Stored (encrypted at rest by Firebase) | App functionality (User communication) | Delete for me, Delete for everyone, Clear chats |

#### C. Photos and Videos
| Field | Collected? | Shared? | Processing Type | Purpose | Deletion Mechanism |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Photos** | Yes | No | Stored (Scoped) | User communication, Profile avatars, Statuses | Delete message, Auto-purge (Statuses: 24h) |
| **Videos** | Yes | No | Stored (Scoped) | User communication, Statuses | Delete message, Auto-purge (Statuses: 24h) |

#### D. Audio Files
| Field | Collected? | Shared? | Processing Type | Purpose | Deletion Mechanism |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Voice / Sound recordings** | Yes | No | Ephemeral (Call Audio) / Stored (Voice Notes) | Real-time speech translation, Voice messaging | Calls: Ephemeral RAM only. Notes: User delete. |

> [!NOTE]
> **Ephemeral Processing Exception for Voice Calls:** Spoken audio processed during active translated calls meets Google Play's definition of "ephemeral processing" because it is transmitted in real-time, processed in volatile memory only, and not retained on persistent storage longer than necessary to service the live translation request.

#### E. Contacts
| Field | Collected? | Shared? | Processing Type | Purpose | Deletion Mechanism |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Contacts** | Yes | No | Client-side SHA-256 hashed match via authenticated backend | App functionality (Friend discovery) | No contact list is persisted; each matched account's own phone stays in that account's profile |

#### F. Device or Other Identifiers
| Field | Collected? | Shared? | Processing Type | Purpose | Deletion Mechanism |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FCM Push Token** | Yes | No | Stored | App functionality (Incoming call wakeup & chat alerts) | Cleared on logout / account deletion |
| **Device fingerprint / trial guard** | Yes | No | SHA-256 hash stored | Abuse prevention for one-time free trial | Deleted on account deletion |

#### G. Diagnostics & Analytics (Release Builds)

| Field | Collected? | Shared? | Processing Type | Purpose | Deletion Mechanism |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Crash logs & diagnostics** | Yes (release only) | No | Stored by Firebase Crashlytics, linked to a rotating installation ID | Stability and crash fixing | Cleared on logout / account deletion request to support |
| **Product analytics events** | Yes (release only, no ad ID) | No | Stored by Firebase Analytics, not used for advertising | Feature usage and performance | Cleared on logout; Firebase Analytics collection disabled in debug builds |

> [!NOTE]
> Livocal does **not** use the Android Advertising ID or advertising-services permissions. The manifest explicitly removes the transitive `AD_ID` / `ACCESS_ADSERVICES_*` permissions added by Firebase Analytics, and analytics is not used for cross-app tracking.

---

## 3. Apple App Store Privacy Nutrition Labels

When submitting Livocal to App Store Connect, configure App Privacy as follows:

### 3.1 Data Used to Track You
* **None** — Livocal does not track users across apps and websites owned by other companies.

### 3.2 Data Linked to You
* **Contact Info:** Phone Number, Name
* **User Content:** Photos or Videos, Audio Data, Customer Support Messages
* **Identifiers:** User ID, Device ID (Push Token)

### 3.3 Data Not Linked to You
* **Diagnostics:** Crash Data (Firebase Crashlytics for native & Flutter crash monitoring), Performance Metrics

---

## 4. Android Runtime Permissions Justification

| Permission | Reason for Request | User Facing Notice |
| :--- | :--- | :--- |
| `android.permission.RECORD_AUDIO` | Real-time speech translation and voice notes | "For online voice chat and live speech translation" |
| `android.permission.CAMERA` | Capturing photos/videos for chat and status updates | "To take photo for user profile and statuses" |
| `android.permission.READ_CONTACTS` | Discovering which friends are registered on Livocal | "To identify friends registered on Livocal" |
| `android.permission.POST_NOTIFICATIONS` | Alerting users of incoming calls and chat messages | "To notify you of incoming calls and messages" |
| `android.permission.USE_FULL_SCREEN_INTENT` | Waking device screen for incoming voice calls | Required for WhatsApp/CallKit-style call notifications |

---

## 5. User Data Deletion Policy & Procedure

Livocal respects privacy rights globally (including GDPR, CCPA, and Google Play Data Safety requirements):

1. **Self-Service Account Erasure:**  
   Users can navigate to `Settings > Account > Delete my account`.  
   Upon confirmation:
   * Firebase Authentication user record is deleted.
   * Cloud Firestore profile, contact associations, and status records are deleted.
   * Private Supabase chat attachments, Cloudinary profile/status/portfolio media, and legacy Firebase Storage objects owned by the user are deleted.
   * Local Isar database and SharedPreferences are completely wiped.

2. **Manual Deletion Requests:**  
   Users who no longer have access to their device may email `support@livocal.app` with proof of phone number ownership. Deletion requests are processed within 14 business days.
