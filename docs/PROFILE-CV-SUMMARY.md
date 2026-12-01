# Freelancer profile, CV and AI summary

Last updated: 2026-11-28

## What changed

### 1. Keyboard no longer closes while typing

Cause: the editor passed `ValueKey(profile.updatedAt…)` to `ProfileProFields`.
The 450 ms autosave updates `updatedAt`, the key changed, Flutter rebuilt the
widget from scratch and the focused `TextField` was replaced — the keyboard
closed.

Fix:

- `ProfileProFields` has no changing key (`freelancer_profile_screen.dart`).
- The "Saved" badge is a `ValueNotifier`, so autosave no longer calls
  `setState` on the whole editor.
- Every field uses `scrollPadding`, `textInputAction.next` and
  `keyboardDismissBehavior: onDrag`.
- A pending debounced save is flushed when the screen closes.
- Regression test: `test/freelancer_profile_focus_test.dart`.

### 2. Editing is possible everywhere

Experience, education, certifications, FAQ, case studies, services and
portfolio rows now support:

- tap the row or the pencil → the same dialog, prefilled (`existing:`)
- delete → instant remove with an **Undo** snackbar
- empty-state text per section
- dialog titles switch between Add and Edit

Shared row widget: `lib/features/freelancer/widgets/editable_entry_tile.dart`.

### 3. CV redesign (app PDF + public web page)

- `lib/features/freelancer/services/cv_pdf_service.dart` — A4, bold Noto Sans,
  photo on the right, emerald accent, summary, skill chips, right-aligned
  dates, footer with the public link.
- `backend/pages/profile_page.js` → `renderCvPage` — the same layout in HTML
  with `@page { size: A4; margin: 14mm }` print rules.
- Photo source: `FreelancerProfile.avatarUrl`, uploaded from the phone with
  **Upload image** in *Professional details* (see image upload below). A public
  image URL can still be pasted as a fallback. Hidden when empty.
- PDF smoke test: `test/freelancer_cv_pdf_test.dart` (builds a real PDF with
  every section and checks the `%PDF` header).

### 4. Image upload (public profile media)

No card is needed. The relay uploads to Cloudinary with a **signed** request;
the API secret stays in Render env and never ships in the app.

```
app → POST /api/media/image?folder=profiles|cover|portfolio|cases
      Authorization: Bearer <Firebase ID token>
      Content-Type: image/jpeg
      <raw bytes, max 6 MB>
    → relay → Cloudinary (signed) → { url }
```

- `backend/server.js` — raw body parser, folder whitelist, 6 MB cap,
  `CLOUDINARY_*` env values, `/health` flags `imageUploadConfigured`.
- `lib/shared/services/image_upload_service.dart` — picker + upload + clear
  error codes.
- `lib/shared/widgets/image_upload_button.dart` — gallery/camera sheet, used
  by the profile photo, cover, portfolio and case-study editors.
- Cloudinary is for **public** images only. Private chat files still need the
  later Supabase Storage phase.

Render env (add once, never commit):

```
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
```

Check `https://livocal.app/health` → `"imageUploadConfigured": true`.

### 5. Case-study sample documents

Each case study can carry public sample files: **PDF, Word, Excel,
PowerPoint, CSV, TXT or ZIP**, max 12 MB.

- `backend/server.js` → `POST /api/media/file?ext=…&name=…` (raw bytes, auth,
  Cloudinary `raw` upload, extension whitelist, 12 MB cap).
- `lib/shared/services/document_upload_service.dart` + `DocumentUploadButton`.
- The case-study JSON stores `files: [{name, url, ext}]`; the editor shows
  removable chips.
- The public profile and the CV render clickable **Samples:** links.
- No extra setup: the same `CLOUDINARY_*` env values power images and files.
  Unsigned public samples only — private chat files still go to Supabase later.


### 4. AI summary (English only)

Server: `POST /api/ai/summary` in `backend/server.js`.

```
Authorization: Bearer <Firebase ID token>
{ displayName, headline, skills[], experience[], education[], services[],
  languages[], yearsExperience, rate?, tone: "professional"|"concise"|"friendly" }
→ { text, source, reason }
```

- Provider order: OpenRouter → Gemini → template.
- The prompt allows only facts from the profile; it never invents clients,
  degrees, metrics or years.
- Limit: 2–3 sentences, 55 words, first person, plain text.
- Rate limited by `translateLimiter`; nothing is stored.

App: `lib/features/freelancer/services/ai_summary_service.dart` and the
`Write with AI` sheet (`widgets/summary_sheet.dart`). The result fills the bio
field, which the CV prints as **Summary**. The user can edit it afterwards.

Provider order: Gemini first (10 s cap), OpenRouter paid
`deepseek/deepseek-v4.1-flash-1017` (12 s), then the built-in template.
`/health` reports `summaryModel`. When both providers are down, the sheet
labels the text as a **built-in draft** and offers Regenerate instead of
claiming it is AI-written.

### 6. Account profile photo

Settings → Profile → photo used to upload through Firebase Storage, which is
unavailable while Blaze is off, so `putFile` hung forever. It now uses the same
signed relay → Cloudinary upload as the freelancer photo:

- `lib/features/home/views/profile_edit_screen.dart`
- `lib/features/auth/domain/auth_service.dart` (onboarding avatar)
- Picker resizes to 1200 px / q70; the request times out at 30 s with a clear
  message; the 6 MB cap still applies.

## Not done yet (deferred by the user)

- Private chat files (PDF, voice, documents) still need storage. The user chose
  Supabase Storage for that; it will be built after this task. Public profile
  images already upload through the relay → Cloudinary.
- Phone OTP without Blaze (custom token + local SMS gateway) is also later.
- CV reorder of entries, URL validation messages and unsaved-changes prompts
  are nice-to-haves, not blockers.

## Verification

- `flutter analyze`: 0 errors, 0 warnings (132 pre-existing info notices).
- `flutter test`: 182 passing (includes focus and PDF smoke tests).
- Public CV sample rendered and checked in a browser at desktop width.
