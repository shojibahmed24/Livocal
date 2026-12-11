# Livocal — Play Store Release Kit

**Updated:** 2026-12-11  
**Package:** `com.livocal.app`  
**Privacy policy:** `https://livocal.app/privacy-policy`  
**Account deletion:** `https://livocal.app/delete-account`  
**Support:** `support@livocal.app`

Do not put test-account passwords, keystore passwords, or API keys in this file.

---

## 1. Store listing

**App name:** Livocal — Live Translation Calls

**Short description (80 chars max):**  
Call, chat and translate in real time across 70+ languages.

**Full description (draft):**

> Livocal breaks the language barrier. Call or message someone who speaks another language and hear them in yours — powered by Google Gemini 4 Live Translate.
>
> • Real-time AI voice translation on 1:1 calls
> • Same-language calls connect directly and stay free
> • Secure 1:1 messaging with media, voice notes and translated messages
> • 24-hour text and photo status updates
> • Freelancer tools: public profile, bookings, invoices, proposals, CRM and a browser guest room
> • 7 app languages, 70+ call languages, 4 direct-only languages
>
> New accounts get a 14-day trial with 20 translation minutes. Same-language calls and messaging stay free. Translation minutes are available through Google Play Billing where offered.
>
> Privacy: voice audio is processed in memory for live translation; it is not stored or used for model training. See the privacy policy for details.

**Category:** Communication  
**Tags:** calling, translation, messaging, freelancer  
**Contact email:** support@livocal.app  
**Website:** https://livocal.app  
**Privacy policy:** https://livocal.app/privacy-policy  
**Account deletion:** https://livocal.app/delete-account

---

## 2. Graphics checklist

- [ ] App icon 512×512 (32-bit PNG, no alpha for Play listing)
- [ ] Feature graphic 1024×500
- [ ] Phone screenshots (min 2, recommend 6): Home, translated call, chat, status, freelancer profile, language picker
- [ ] 7-inch / 10-inch tablet screenshots if tablet support is claimed
- [ ] Short promo video (optional)

Use real UI screenshots, not mockups with unshipped features.

---

## 3. Data Safety (align with `docs/DATA_SAFETY.md`)

| Data type | Collected | Shared | Purpose | Deletion |
|---|---|---|---|---|
| Phone number | Yes | No | Auth, calls | Account deletion |
| Name / avatar | Yes | Public profile if published | App functionality | Edit / account deletion |
| Messages | Yes | No | Chat | Delete for me/everyone, clear chat, account deletion |
| Voice/audio | Ephemeral for live calls; stored for voice notes | No | Translation / messaging | Notes: delete; calls: not stored |
| Photos/videos | Yes | No | Avatars, chat media, statuses | Delete; statuses purge after 24h |
| Contacts | Normalized match only | No | Friend discovery | Not persisted as a contact list |
| FCM token | Yes | No | Calls/notifications | Logout / account deletion |
| Purchase history | Yes | No | Minute packs / Play Billing | Account deletion / legal retention |

**Security practices:** data encrypted in transit; account deletion available; no ads; no data sold; no AI training on voice.

**Not claimed:** end-to-end encryption of stored messages. The UI says “encrypted in transit and stored securely,” not E2E.

---

## 4. App content questionnaire

- **Ads:** No
- **In-app purchases:** Yes — translation minute packs via Google Play Billing (where enabled)
- **Target audience:** 13+; not designed for children
- **News app:** No
- **COVID/health:** No
- **Government app:** No
- **Financial features:** Yes — prepaid minute wallet and user-to-user payment *records*; no lending, banking, or investment
- **User-generated content:** Yes — chat, statuses, public freelancer profiles; block/report and moderation exist
- **Location:** Not collected
- **Camera/microphone:** Camera for avatar/chat media; microphone for calls/voice notes

---

## 5. Permissions declaration

| Permission | Why |
|---|---|
| `READ_CONTACTS` | Friend discovery (read-only; normalized match) |
| `CAMERA` | Avatar/chat media capture |
| `RECORD_AUDIO` | Calls and voice notes |
| `READ_MEDIA_IMAGES/VIDEO/AUDIO` | User-selected media/notification tones |
| `POST_NOTIFICATIONS` | Chat/call notifications |
| `MANAGE_OWN_CALLS`, `FOREGROUND_SERVICE_PHONE_CALL`, `USE_FULL_SCREEN_INTENT` | Native incoming-call experience |
| `USE_BIOMETRIC` | Optional app lock |
| `BLUETOOTH_CONNECT` | Bluetooth audio routing |

`WRITE_CONTACTS` was removed in Phase 2.

---

## 6. Play policy decisions before submission

1. **Manual top-ups:** bKash/Nagad/Binance/USDT minute sales inside Android are a Play Payments risk. Choose Play Billing only, or move manual top-up to web/eligible regions.
2. **User-to-user payments:** keep them clearly separate from buying Livocal credits; no escrow claim.
3. **Subscriptions:** none.
4. **Account deletion:** in-app + web page; both work without installing the app.

---

## 7. Testing instructions for Play review

Provide a reviewer test account through Play Console — never in this repo. Include:
- A phone number that can receive the OTP (or a pre-verified test account).
- Steps: Home → New call → choose contact → answer on second device → verify translation.
- Note that translation requires a second device and Gemini availability.
- If Gemini is temporarily unavailable, the app falls back to direct voice and does not charge.

---

## 8. Release tracks

1. Internal testing → App Check smoke test → enable `APP_CHECK_ENFORCE=true`.
2. Closed testing → two-phone matrix (`docs/RELEASE-RUNBOOK.md`).
3. Production staged rollout (10% → 50% → 100%).

**Do not submit until** the preflight passes and the Play policy decision is implemented.
