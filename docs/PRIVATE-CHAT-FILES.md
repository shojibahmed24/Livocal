# Private chat files (Supabase Storage)

Last updated: 2026-11-29

## Why

Public profile media (photo, cover, portfolio, case studies) stays on
Cloudinary. Private chat attachments must not have public URLs. They now live in
a **private Supabase Storage bucket** and are served only to the two chat
participants after a Firebase token check.

This is stricter than a plain signed URL: the URL alone grants nothing; every
download is authorised by the relay.

## Flow

```
app → POST /api/files/upload?ext=…&peerId=…&name=…
      Authorization: Bearer <Firebase ID token>
      <raw bytes, max 25 MB>
    → relay → Supabase Storage (private bucket)
    → { url: https://livocal.app/api/files/private/chat/<sender>/<receiver>/<id>.<ext> }

app → GET /api/files/private/chat/<sender>/<receiver>/<id>.<ext>
      Authorization: Bearer <Firebase ID token>
    → relay checks uid == sender or receiver
    → streams the object from Supabase
```

- `POST /api/files/upload` — auth required; extension whitelist; 25 MB cap.
- `GET /api/files/private/...` — auth + participant check; `Cache-Control:
  private`; streams from Supabase.
- `SUPABASE_SERVICE_ROLE_KEY` stays in Render env; the app never sees it.
- Downloads (`DownloadService`), the media gallery and video playback add the
  Firebase token for private URLs.

## Configuration (Render)

1. supabase.com → **New project** (free, no card).
2. Storage → **New bucket** → name `chat-files` → **Private**.
3. Project Settings → API → copy **Project URL** and **service_role** key.
4. Render → Environment:

```
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service_role key>
SUPABASE_CHAT_BUCKET=chat-files
```

Never paste the service_role key in chat or commit it.

Check `https://livocal.app/health`:

```
"privateFilesProvider": "supabase",
"privateFilesConfigured": true
```

## Fallback

Until the three env values are set, chat uploads fall back to **Cloudinary**
(public, but unguessable). `/health` shows `privateFilesConfigured: false`.
Once configured, new chat attachments use Supabase automatically; existing
messages keep their old URLs.

## Limits / notes

- Supabase free tier: 1 GB storage, 5 GB egress, 50 MB per file; projects pause
  after 7 days without activity (add a keep-alive ping later).
- The relay buffers nothing on disk; uploads and downloads stream through it.
- **Forwarding media** across chats is not supported yet: the proxy only
  authorises the original sender/receiver. Text forwarding is unaffected.
- If a signed URL is ever required for external sharing, add
  `POST /api/files/sign` with the same participant check and a short TTL.
