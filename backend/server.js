import http from 'http';
import { Readable } from 'node:stream';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import dotenv from 'dotenv';
import cors from 'cors';
import { z } from 'zod';
import { renderProfilePage, renderCvPage } from './pages/profile_page.js';
import { renderBookingPage, bookingIcs } from './pages/booking_page.js';
import { renderRoomPage } from './pages/room_page.js';
import { renderAppHub } from './pages/app_page.js';
import { renderDeleteAccountPage } from './pages/legal_page.js';
import { renderLanding } from './pages/landing_page.js';
import { renderErrorPage } from './pages/error_pages.js';
import { renderPricingPage } from './pages/pricing_page.js';
import { safeBuyerNext } from './services/http/safe_redirect.js';
import { buildExport } from './services/admin/export.js';
import { reverseRecharge, ReverseError } from './services/billing/reverse.js';
import {
  bookingEmail,
  bookingReminderEmail,
  buyerContact,
  emailConfigured,
  emailStatus,
  isEmail,
  paymentReceiptEmail,
  publicUrl,
  rechargeReceiptEmail,
  sendEmailOnce,
  supportReplyEmail,
  waitlistEmail,
} from './services/email/index.js';
import {
  clearCallProviderPin,
  describeProviders,
  getActiveCapabilities,
  getCallProviderPin,
  getProvider,
  pinCallProvider,
  providerForPair,
  resetStoredProvider,
  resolveActiveProvider,
  saveStoredProvider,
  sweepCallProviderPins,
  validateProviderSelection,
} from './services/translation/index.js';
import {
  clearSharedCallProviderPin,
  getSharedCallProviderPin,
  reserveSharedCallProviderPin,
  sweepSharedCallProviderPins,
} from './services/translation/shared_pin.js';
import { preferIpv4Egress } from './services/translation/transport.js';
import {
  SAME_LANGUAGE_DIRECT_MESSAGE,
  isSameLanguageFamily,
} from './services/translation/app_languages.js';
import { normalizeProviderErrorCode } from './services/translation/errors.js';
import { selectTranslationTarget } from './services/translation/routing.js';
import {
  deleteCloudinaryUrls,
  deleteMediaUrl,
  deleteSupabasePrefix,
} from './services/media_cleanup.js';
import {
  isMediaOwnedByUid,
  recordMediaAsset,
} from './services/media_ownership.js';
import { purgeAccountRecords } from './services/account_cleanup.js';
import { canReviewCompletedCall } from './services/review_eligibility.js';
import { isAppCheckProtectedPath } from './services/app_check_gate.js';
import { isMuteActive } from './services/mute_status.js';
import {
  cleanupExpiredOtps,
  consumeOtp,
  normalizePhone,
  otpDebugStatus,
  otpStatus,
  sendOtp,
  verifyOtp,
} from './services/otp/index.js';
import {
  PASSWORD_LOCK_MS,
  hashPassword,
  nextPasswordFailureState,
  passwordLockRemaining,
  validatePassword,
  verifyPassword,
} from './services/password/index.js';
import {
  PASSWORD_RESETS_COLLECTION,
  issuePasswordResetProof,
} from './services/password/reset.js';
import { verifyAccountReauth, verifyAuthFreshness } from './services/password/reauth.js';
import {
  ADMIN_CSRF_COOKIE,
  ADMIN_SESSION_CONFIGURED,
  ADMIN_SESSION_COOKIE,
  clearAdminSessionCookie,
  createAdminSession,
  createCsrfToken,
  readCookie,
  setAdminSessionCookie,
  setCsrfCookie,
  verifyAdminSession,
  verifyCsrf,
} from './services/admin/session.js';
import {
  base32Decode,
  buildOtpAuthUri,
  generateTotpSecret,
  verifyTotpCode,
} from './services/admin/totp.js';
import {
  consumeRecoveryCode,
  generateRecoveryCodes,
  recoveryStatus,
  storeRecoveryCodes,
} from './services/admin/recovery.js';
import { renderAdminLogin } from './pages/admin_login.js';
import { renderAdminSecurity } from './pages/admin_security.js';
import { renderAdminSupport } from './pages/admin_support.js';
import { renderAdminPacks } from './pages/admin_packs.js';
import { renderAdminTranslationProvider } from './pages/admin_translation_provider.js';
import {
  renderBookingDetail,
  renderBookings,
  renderBuyerLogin,
  renderBuyerProfile,
  renderCalls,
  renderDashboard,
  renderFreelancers,
  renderNotifications,
  renderReceipts,
  renderSaved,
  renderSupport,
  renderSupportThread,
} from './pages/buyer_pages.js';
import {
  BUYER_LANG_COOKIE,
  BUYER_PENDING_COOKIE,
  BUYER_SESSION_CONFIGURED,
  buyerCsrfToken,
  clearBuyerSessionCookie,
  clearPendingLoginCookie,
  createBuyerSession,
  createPendingLogin,
  readCookie as readBuyerCookie,
  readPendingLogin,
  setBuyerLangCookie,
  setBuyerSessionCookie,
  setPendingLoginCookie,
  verifyCsrf as verifyBuyerCsrf,
} from './services/buyer/session.js';
import { buyerLang, buyerT } from './services/buyer/i18n.js';
import {
  safeTimeZone,
  zonedWallTimeToUtc,
} from './services/buyer/timezone.js';
import { validateReschedule } from './services/buyer/reschedule.js';
import {
  ensureBuyerProfile,
  hashPhone,
  normalizeBuyerPhone,
  resolveBuyer,
} from './services/buyer/identity.js';
import {
  cleanupExpiredBuyerLinks,
  endBuyerCall,
  linkBuyerToGuestToken,
  listBuyerCalls,
  startBuyerCall,
  takeBuyerForGuestToken,
} from './services/buyer/calls.js';
import {
  createBuyerNotification,
  countUnreadBuyerNotifications,
  listBuyerNotifications,
  markBuyerNotificationsRead,
} from './services/buyer/notifications.js';
import QRCode from 'qrcode';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { initializeApp, cert } from 'firebase-admin/app';
import { getAppCheck } from 'firebase-admin/app-check';
import { getMessaging } from 'firebase-admin/messaging';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';
import {
  playBillingConfigured,
  playBillingEnabled,
} from './services/billing/play.js';
import { verifyPlayPurchase } from './services/billing/verify.js';
import { finalizeCallBilling } from './services/billing/reconcile_call.js';
import { minutesDueForSession } from './services/billing/metering.js';
import { ensureWalletWithTrial } from './services/billing/trial.js';
import {
  DEFAULT_MIN_BSC_CONFIRMATIONS,
  verifyBep20UsdtReceipt,
  verifyTronUsdtTransaction,
} from './services/billing/onchain.js';
import {
  normalizeProviderId,
  providerMinuteCostUsd,
  resolveProviderCostUsd,
} from './services/billing/provider_costs.js';
import { billingRatesFromPacks } from './services/billing/rates.js';
import { summarizeLedgerRows } from './services/billing/ledger_metrics.js';
import { deployFirestoreRules } from './services/deploy_rules.js';
import { deployStorageRules } from './services/deploy_storage_rules.js';
import { attachWsUpgradeRouter } from './services/ws_upgrade_router.js';
import { isCloudflareIp } from './services/cloudflare_ips.js';
import {
  deletePhoneIndex,
  lookupPhoneIndexes,
  phoneIndexKey,
  phoneSha256,
  upsertPhoneIndex,
} from './services/phone_index.js';
import { enableFirestoreTtl } from './services/enable_ttl.js';
import {
  errorReportingConfigured,
  reportError,
} from './services/error_reporter.js';
import {
  startFirestoreExport,
  waitForFirestoreExport,
} from './services/firestore_backup.js';
import { backupSkipReason } from './services/backup_guard.js';
import { OFFICIAL_PACKS, minutesPerUsdFromPacks, normalizePacks, validatePacksInput } from './services/billing/packs.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });
dotenv.config();

// Gemini Live can misclassify hosting IPv6 ranges as unsupported (close 1007).
// Keep every outbound lookup on IPv4; provider adapters pin their upstream sockets.
preferIpv4Egress();

let firebaseApp = null;
let messagingService = null;
let firestoreDb = null;
let authService = null;
let storageService = null;

let serviceAccount = null;

if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  try {
    serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  } catch (e) {
    console.error('[Firebase Admin] Error parsing FIREBASE_SERVICE_ACCOUNT env:', e.message);
  }
} else {
  const localKeyPath = path.join(__dirname, 'serviceAccountKey.json');
  if (fs.existsSync(localKeyPath)) {
    try {
      serviceAccount = JSON.parse(fs.readFileSync(localKeyPath, 'utf8'));
      console.log('[Firebase Admin] Successfully loaded credentials from local serviceAccountKey.json');
    } catch (e) {
      console.error('[Firebase Admin] Error reading local serviceAccountKey.json:', e.message);
    }
  } else {
    console.warn('[Firebase Admin] Warning: Neither FIREBASE_SERVICE_ACCOUNT env nor serviceAccountKey.json found.');
  }
}

// Whitelist of valid Gemini 2.0 / Multimodal Live Translation voices
const ALLOWED_VOICES = new Set([
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
  'Aoede',
  'Leda',
  'Autonoe',
  'Orus',
  'Umbriel',
  'Zephyr',
  // Backwards compatibility mappings for older clients
  'Sularis',
  'Perseus',
]);


const PORT = parseInt(process.env.PORT || '8080', 10);

// Cache-buster for shared public assets (brand.css etc.). Changes per deploy.
const PUBLIC_ASSET_VERSION = (
  process.env.RENDER_GIT_COMMIT ||
  process.env.GIT_COMMIT ||
  'dev'
).slice(0, 8);
const GEMINI_API_KEY = process.env.GEMINI_API_KEY?.trim() || '';
// Default realtime model/voice for provider sessions and probes. The active
// translation provider is resolved at runtime per call.
const DEFAULT_MODEL = 'models/gemini-4-live-translate';
const DEFAULT_VOICE = process.env.DEFAULT_VOICE?.trim() || 'Aoede';
// Last provider-agnostic translation probe result for /health.
let translationProbe = { state: 'disabled' };
let translationProbeGeneration = 0;
// Text translation model (chat messages, call summaries, demos).
// Google retires older Flash models for new keys, so a stale env value is
// ignored instead of silently breaking every text feature.
const RETIRED_TEXT_MODELS = new Set([
  'gemini-1.0-pro',
  'gemini-1.5-flash',
  'gemini-1.5-flash-8b',
  'gemini-1.5-pro',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
]);
const CURRENT_TEXT_MODEL = 'gemini-3.5-flash';
const CURRENT_FALLBACK_TEXT_MODEL = 'gemini-3.6-flash';
const configuredTextModel = process.env.GEMINI_TEXT_MODEL?.trim() || '';
const TEXT_MODEL =
    configuredTextModel && !RETIRED_TEXT_MODELS.has(configuredTextModel)
      ? configuredTextModel
      : CURRENT_TEXT_MODEL;

// Proposal writing: OpenRouter when configured, else Gemini.
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY?.trim() || '';
// Paid DeepSeek is the only proposal/summary model allowed in production.
// A free OpenRouter endpoint must never process client text: free tiers can be
// rate-limited and may use submitted content for model improvement.
const PAID_AI_MODEL = 'deepseek/deepseek-v4.1-flash-1017';
function paidOpenRouterModel(value) {
  const model = String(value || '').trim();
  if (!model || /:free$/i.test(model)) return PAID_AI_MODEL;
  return model;
}
const OPENROUTER_MODEL = paidOpenRouterModel(process.env.OPENROUTER_MODEL);
const SUMMARY_MODEL = paidOpenRouterModel(
  process.env.OPENROUTER_SUMMARY_MODEL
);
const configuredFallbackModel =
    process.env.GEMINI_FALLBACK_TEXT_MODEL?.trim() || '';
const GEMINI_FALLBACK_TEXT_MODEL =
    configuredFallbackModel && !RETIRED_TEXT_MODELS.has(configuredFallbackModel)
      ? configuredFallbackModel
      : CURRENT_FALLBACK_TEXT_MODEL;

const OPENROUTER_FALLBACK_MODEL = paidOpenRouterModel(
  process.env.OPENROUTER_FALLBACK_MODEL
);

// Public profile media (photo, cover, portfolio, case studies). Uploads are
// proxied through the relay so the API secret never ships in the app.
const CLOUDINARY_CLOUD_NAME =
    process.env.CLOUDINARY_CLOUD_NAME?.trim() || '';
const CLOUDINARY_API_KEY = process.env.CLOUDINARY_API_KEY?.trim() || '';
const CLOUDINARY_API_SECRET = process.env.CLOUDINARY_API_SECRET?.trim() || '';
const CLOUDINARY_READY = Boolean(
  CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET
);
const MEDIA_FOLDERS = new Set([
  'profiles',
  'cover',
  'portfolio',
  'cases',
  'chat',
  'status',
]);

// Cheap abuse guard: a signed-in account may upload at most 100 files/day.
// In-memory on purpose; a restart resets it, but it stops a single client from
// burning the Cloudinary/Supabase quota in a loop.
const uploadUsage = new Map();
const UPLOAD_DAILY_LIMIT = 100;
function uploadQuotaGuard(req, res, next) {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'unauthorized' });
  const day = new Date().toISOString().slice(0, 10);
  let usage = uploadUsage.get(uid);
  if (!usage || usage.day !== day) {
    usage = { day, count: 0 };
    uploadUsage.set(uid, usage);
  }
  if (usage.count >= UPLOAD_DAILY_LIMIT) {
    return res.status(429).json({
      error: 'UPLOAD_QUOTA_EXCEEDED',
      message: 'Daily upload limit reached. Try again tomorrow.',
    });
  }
  usage.count += 1;
  return next();
}

// Private chat attachments live in a private Supabase Storage bucket and are
// streamed only to authenticated participants.
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
const SUPABASE_CHAT_BUCKET =
  process.env.SUPABASE_CHAT_BUCKET?.trim() || 'chat-files';
const SUPABASE_READY = Boolean(
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
);
const STATUS_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
};
const DOC_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'csv',
  'txt',
  'zip',
  'rar',
  '7z',
  'json',
  'xml',
  'mp3',
  'm4a',
  'aac',
  'wav',
  'ogg',
  'opus',
  'amr',
  'mp4',
  'mov',
  'webm',
  '3gp',
  'mkv',
  'avi',
]);
const CHAT_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'heic',
  'heif',
  'gif',
  ...DOC_EXTENSIONS,
]);
const DOC_MIME = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  txt: 'text/plain',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  json: 'application/json',
  xml: 'application/xml',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  amr: 'audio/amr',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  '3gp': 'video/3gpp',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
};

// Media that can safely render inline. Everything else (PDF, archives,
// documents, XML/JSON, installers) is forced to download instead.
const INLINE_MEDIA_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'gif',
  'mp3', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'amr',
  'mp4', 'mov', 'webm', '3gp', 'mkv', 'avi',
]);

// Metered TURN: when an API key is configured the relay fetches short-lived ICE
// servers per request instead of shipping static credentials to every client.
// Falls back to the static TURN_URL/TURN_SECRET setup when absent.
const METERED_API_KEY = process.env.METERED_API_KEY?.trim() || '';
const METERED_DOMAIN = (process.env.METERED_DOMAIN?.trim() || 'livocal.metered.live')
    .replace(/^https?:\/\//, '')
    .replace(/\/$/, '');
let meteredIceCache = { at: 0, servers: null };

async function fetchMeteredIceServers() {
  const now = Date.now();
  if (meteredIceCache.servers && now - meteredIceCache.at < 10 * 60 * 1000) {
    return meteredIceCache.servers;
  }
  const res = await fetch(
    `https://${METERED_DOMAIN}/api/v1/turn/credentials?apiKey=${encodeURIComponent(METERED_API_KEY)}`,
    { signal: AbortSignal.timeout(6000) }
  );
  if (!res.ok) throw new Error(`Metered HTTP ${res.status}`);
  const list = await res.json();
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('Metered returned no TURN servers');
  }
  meteredIceCache = { at: now, servers: list };
  return list;
}

function sanitizeBoundedNote(val, maxLen = 500) {
  if (val === undefined || val === null) return '';
  return String(val).trim().slice(0, maxLen);
}

// Concurrent WebSocket session tracking per user UID & per IP (Rate Limiting)
const activeUserSessions = new Map();
const ipWsConnections = new Map();
const MAX_WS_PER_IP = 8;

if (serviceAccount) {
  try {
    firebaseApp = initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.project_id || 'livocal24',
      // New Firebase projects use <projectId>.firebasestorage.app; without
      // this the Admin SDK may default to the legacy appspot.com bucket and
      // account-deletion/cleanup would target the wrong bucket.
      storageBucket:
        process.env.FIREBASE_STORAGE_BUCKET?.trim() ||
        `${serviceAccount.project_id || 'livocal24'}.firebasestorage.app`,
    });
    messagingService = getMessaging(firebaseApp);
    firestoreDb = getFirestore(firebaseApp);
    authService = getAuth(firebaseApp);
    storageService = getStorage(firebaseApp);
    console.log('[Firebase Admin] Successfully initialized with project:', serviceAccount.project_id);
  } catch (err) {
    console.error('[Firebase Admin] Error initializing:', err.message);
  }
} else if (
  process.env.FIRESTORE_EMULATOR_HOST ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST
) {
  // Local emulator harness only; never reached in production because those
  // env vars are not set there.
  try {
    const projectId =
      process.env.GCLOUD_PROJECT ||
      process.env.GOOGLE_CLOUD_PROJECT ||
      'demo-livocal';
    firebaseApp = initializeApp({
      projectId,
      storageBucket: `${projectId}.appspot.com`,
    });
    messagingService = getMessaging(firebaseApp);
    firestoreDb = getFirestore(firebaseApp);
    authService = getAuth(firebaseApp);
    storageService = getStorage(firebaseApp);
    console.log('[Firebase Admin] Emulator mode for project:', projectId);
  } catch (err) {
    console.error('[Firebase Admin] Emulator initialization error:', err.message);
  }
}


/**
 * Returns every active FCM token for a user. New builds store an array so a
 * user can be signed in on more than one device; older builds only stored
 * `token`, which is still honoured.
 */
async function getFcmTokensForUser(uid) {
  if (!firestoreDb || !uid) return [];
  try {
    const snap = await firestoreDb.collection('fcmTokens').doc(uid).get();
    if (!snap.exists) return [];
    const data = snap.data() || {};
    const tokens = new Set();
    if (Array.isArray(data.tokens)) {
      data.tokens.forEach((t) => {
        const token = String(t || '').trim();
        if (token) tokens.add(token);
      });
    }
    const legacy = String(data.token || '').trim();
    if (legacy) tokens.add(legacy);
    return [...tokens];
  } catch (err) {
    console.warn('[Push] token lookup failed:', err.message);
    return [];
  }
}

/**
 * Sends one payload to every device of a user. Returns null when the user has
 * no token. FCM prunes invalid tokens from `tokens` automatically.
 */
async function sendPushToUser(uid, payload) {
  if (!messagingService) return null;
  const tokens = await getFcmTokensForUser(uid);
  if (tokens.length === 0) return null;
  const { token: _ignored, ...rest } = payload || {};
  const response = await messagingService.sendEachForMulticast({
    tokens,
    ...rest,
  });
  // Prune tokens FCM reports as unregistered so the array cannot grow forever.
  try {
    const dead = tokens.filter((_, i) => {
      const code = response.responses?.[i]?.error?.code || '';
      return (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      );
    });
    if (dead.length > 0) {
      await firestoreDb.collection('fcmTokens').doc(uid).update({
        tokens: FieldValue.arrayRemove(...dead),
      });
    }
  } catch (pruneErr) {
    console.warn('[Push] token prune failed:', pruneErr.message);
  }
  return response;
}

const app = express();
app.set('trust proxy', 1); // Trust first-hop reverse proxy (Render / Cloud Run)

process.on('uncaughtExceptionMonitor', (error) => {
  reportError({ source: 'uncaughtException', error });
});
process.on('unhandledRejection', (reason) => {
  reportError({ source: 'unhandledRejection', error: reason });
});

// Cloudflare sits in front of Render. Prefer its connecting-IP header so one
// visitor cannot exhaust an IP bucket shared by the proxy edge.
function requestClientIp(req) {
  const remote = String(req.socket?.remoteAddress || '').replace(
    /^::ffff:/,
    ''
  );
  const cf = String(req.headers['cf-connecting-ip'] || '').trim();
  // Only trust Cloudflare's header when the TCP peer is actually a Cloudflare
  // edge address; a direct Render request can spoof any header.
  if (cf && isCloudflareIp(remote)) return cf;
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  return forwarded || remote || String(req.ip || 'unknown');
}
app.use(helmet({
  contentSecurityPolicy: false,
}));

// Per-response nonce for the few server-rendered pages that still contain an
// inline script. It is added to the CSP header and to each <script nonce>.
app.use((req, res, next) => {
  res.locals.cspNonce = crypto.randomBytes(16).toString('base64');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(self), geolocation=(), payment=(), usb=()'
  );
  if (req.path === '/admin' || req.path.startsWith('/admin/')) setAdminCsp(res);
  if (req.path === '/buyer' || req.path.startsWith('/buyer/')) setBuyerCsp(res);
  next();
});

// ── Admin authentication (password + optional TOTP) ───────────────────────
const ADMIN_TOTP_SECRET = process.env.ADMIN_TOTP_SECRET?.trim() || '';
const ADMIN_TOTP_ENABLED = Boolean(ADMIN_TOTP_SECRET);
const ADMIN_TOTP_ISSUER =
  process.env.ADMIN_TOTP_ISSUER?.trim() || 'Livocal';
const ADMIN_TOTP_ACCOUNT =
  process.env.ADMIN_TOTP_ACCOUNT?.trim() || 'admin';

// Buyer web portal. Disable with BUYER_PORTAL_ENABLED=false during rollout.
const BUYER_PORTAL_ENABLED = process.env.BUYER_PORTAL_ENABLED !== 'false';

const ADMIN_TOTP_CONFIG_VALID =
  !ADMIN_TOTP_ENABLED || Boolean(base32Decode(ADMIN_TOTP_SECRET));
if (!ADMIN_TOTP_CONFIG_VALID) {
  const message =
    '[AdminTOTP] ADMIN_TOTP_SECRET is not valid base32; refusing to start with broken admin 2FA.';
  console.error(message);
  if (process.env.NODE_ENV === 'production') {
    throw new Error(message);
  }
}

// Five failed attempts from one IP in 15 minutes block further tries for
// 15 minutes. Password and TOTP failures share the same counter.
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_LOGIN_MAX_FAILURES = 5;
const adminLoginFailures = new Map();

function adminLoginKey(req) {
  return requestClientIp(req);
}

function adminLoginBlocked(req) {
  const key = adminLoginKey(req);
  const entry = adminLoginFailures.get(key);
  if (!entry) return false;
  if (Date.now() - entry.firstAt > ADMIN_LOGIN_WINDOW_MS) {
    adminLoginFailures.delete(key);
    return false;
  }
  return entry.count >= ADMIN_LOGIN_MAX_FAILURES;
}

function recordAdminLoginFailure(req) {
  const key = adminLoginKey(req);
  const now = Date.now();
  const entry = adminLoginFailures.get(key);
  if (!entry || now - entry.firstAt > ADMIN_LOGIN_WINDOW_MS) {
    adminLoginFailures.set(key, { count: 1, firstAt: now });
  } else {
    entry.count += 1;
  }
}

function clearAdminLoginFailures(req) {
  adminLoginFailures.delete(adminLoginKey(req));
}

function currentAdminSession(req) {
  return verifyAdminSession(readCookie(req, ADMIN_SESSION_COOKIE));
}

function logAdminAuthEvent(req, event, result) {
  if (!firestoreDb) return;
  try {
    firestoreDb
      .collection('admin_audit')
      .add({
        event,
        result,
        method: req.method,
        path: String(req.originalUrl || req.url || '').split('?')[0],
        ip: req.ip || '',
        at: new Date().toISOString(),
        atMs: Date.now(),
        ua: String(req.headers['user-agent'] || '').slice(0, 180),
      })
      .catch(() => {});
  } catch (_) {}
}

function loginCsrf(req, res) {
  const token = readCookie(req, ADMIN_CSRF_COOKIE) || createCsrfToken();
  setCsrfCookie(req, res, token);
  return token;
}

function requireAdminCsrf(req, res) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  const submitted = req.headers['x-csrf-token'] || req.body?.csrf;
  if (verifyCsrf(req, submitted)) return true;
  res.status(403).json({
    error: 'csrf_failed',
    message: 'CSRF token missing or invalid.',
  });
  return false;
}

function sendAdminLoginPage(req, res, { status = 200, error = '' } = {}) {
  const csrfToken = loginCsrf(req, res);
  res.setHeader('Cache-Control', 'no-store');
  return res
    .status(status)
    .type('html')
    .send(
      renderAdminLogin({
        csrfToken,
        totpEnabled: ADMIN_TOTP_ENABLED,
        error,
      })
    );
}

async function sendAdminSecurityPage(
  req,
  res,
  { newCodes = null, message = '', status = 200 } = {}
) {
  const session = currentAdminSession(req);
  if (!session) return res.redirect('/admin/login');
  let qrDataUrl = '';
  let otpauthUri = '';
  if (ADMIN_TOTP_ENABLED) {
    otpauthUri = buildOtpAuthUri({
      secret: ADMIN_TOTP_SECRET,
      issuer: ADMIN_TOTP_ISSUER,
      account: ADMIN_TOTP_ACCOUNT,
    });
    try {
      qrDataUrl = await QRCode.toDataURL(otpauthUri, {
        margin: 1,
        width: 420,
        color: { dark: '#04070d', light: '#ffffff' },
      });
    } catch (err) {
      console.warn('[AdminSecurity] QR generation failed:', err.message);
    }
  }
  const csrfToken = loginCsrf(req, res);
  const recovery = await recoveryStatus(firestoreDb);
  res.setHeader('Cache-Control', 'no-store');
  return res
    .status(status)
    .type('html')
    .send(
      renderAdminSecurity({
        csrfToken,
        totpEnabled: ADMIN_TOTP_ENABLED,
        qrDataUrl,
        otpauthUri,
        recovery,
        newCodes,
        message,
      })
    );
}

function adminUiAuth(req, res, next) {
  const secret = process.env.ADMIN_SECRET;
  if (!secret) return res.status(404).end();

  if (currentAdminSession(req)) {
    const path = String(req.originalUrl || '').split('?')[0];
    if (
      req.method === 'GET' &&
      (path === '/admin' || path === '/admin/' || path === '/admin/index.html')
    ) {
      loginCsrf(req, res);
    }
    return next();
  }

  const accept = String(req.headers.accept || '');
  if (adminLoginBlocked(req)) {
    if (accept.includes('text/html')) {
      return res.redirect(303, '/admin/login');
    }
    return res.status(429).json({ error: 'too_many_attempts' });
  }

  // Legacy password-only mode: Basic auth is still accepted while TOTP is
  // not configured. Once TOTP is enabled, only the login page can create a
  // session.
  if (!ADMIN_TOTP_ENABLED) {
    const header = req.headers.authorization || '';
    if (header.startsWith('Basic ')) {
      const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
      const separator = decoded.indexOf(':');
      const password = separator >= 0 ? decoded.slice(separator + 1) : decoded;
      if (safeCompareSecrets(password, secret)) {
        clearAdminLoginFailures(req);
        setAdminSessionCookie(req, res, createAdminSession('admin'));
        return next();
      }
      recordAdminLoginFailure(req);
    }
  }

  if (accept.includes('text/html')) {
    return res.redirect('/admin/login');
  }
  return res.status(401).json({ error: 'admin_auth_required' });
}

app.get('/admin/login', (req, res) => {
  if (!process.env.ADMIN_SECRET) return res.status(404).end();
  if (currentAdminSession(req)) return res.redirect('/admin');
  if (adminLoginBlocked(req)) {
    res.setHeader('Retry-After', String(ADMIN_LOGIN_WINDOW_MS / 1000));
    return sendAdminLoginPage(req, res, {
      status: 429,
      error: 'Too many failed attempts. Try again in 15 minutes.',
    });
  }
  return sendAdminLoginPage(req, res);
});

app.post(
  '/admin/login',
  express.urlencoded({ extended: false, limit: '16kb' }),
  async (req, res) => {
    const secret = process.env.ADMIN_SECRET;
    if (!secret) return res.status(404).end();
    if (adminLoginBlocked(req)) {
      return sendAdminLoginPage(req, res, {
        status: 429,
        error: 'Too many failed attempts. Try again in 15 minutes.',
      });
    }
    if (!verifyCsrf(req, req.body?.csrf)) {
      return sendAdminLoginPage(req, res, {
        status: 400,
        error: 'Session expired. Reload the page and try again.',
      });
    }

    const password = String(req.body?.password || '');
    if (!safeCompareSecrets(password, secret)) {
      recordAdminLoginFailure(req);
      logAdminAuthEvent(req, 'login', 'bad_password');
      return sendAdminLoginPage(req, res, {
        status: 401,
        error: 'Invalid password or authentication code.',
      });
    }

    let recoveryUsed = false;
    if (ADMIN_TOTP_ENABLED) {
      const code = String(req.body?.code || '').trim();
      let ok = verifyTotpCode(ADMIN_TOTP_SECRET, code);
      if (!ok && firestoreDb) {
        ok = await consumeRecoveryCode(firestoreDb, code);
        recoveryUsed = ok;
      }
      if (!ok) {
        recordAdminLoginFailure(req);
        logAdminAuthEvent(req, 'login', 'bad_totp');
        return sendAdminLoginPage(req, res, {
          status: 401,
          error: 'Invalid password or authentication code.',
        });
      }
    }

    clearAdminLoginFailures(req);
    setAdminSessionCookie(req, res, createAdminSession('admin'));
    logAdminAuthEvent(
      req,
      'login',
      recoveryUsed ? 'recovery_code' : 'success'
    );
    return res.redirect(
      303,
      recoveryUsed ? '/admin/security?recovery_used=1' : '/admin'
    );
  }
);

app.post('/admin/logout', (req, res) => {
  if (currentAdminSession(req) && !requireAdminCsrf(req, res)) return;
  clearAdminSessionCookie(req, res);
  const accept = String(req.headers.accept || '');
  if (accept.includes('text/html')) return res.redirect(303, '/admin/login');
  return res.json({ ok: true });
});

app.get('/admin/security', async (req, res) => {
  if (!process.env.ADMIN_SECRET) return res.status(404).end();
  const recoveryUsed =
    String(req.query.recovery_used || '') === '1'
      ? 'Recovery code used. Generate a fresh set now.'
      : '';
  return sendAdminSecurityPage(req, res, { message: recoveryUsed });
});

app.post(
  '/admin/security/recovery',
  express.urlencoded({ extended: false, limit: '8kb' }),
  async (req, res) => {
    const session = currentAdminSession(req);
    if (!session) return res.redirect('/admin/login');
    if (!verifyCsrf(req, req.body?.csrf)) {
      return sendAdminSecurityPage(req, res, {
        status: 400,
        message: 'Session expired. Reload and try again.',
      });
    }
    if (!firestoreDb) {
      return sendAdminSecurityPage(req, res, {
        status: 503,
        message: 'Firestore is unavailable; recovery codes were not saved.',
      });
    }
    const codes = generateRecoveryCodes();
    try {
      await storeRecoveryCodes(firestoreDb, codes);
      logAdminAuthEvent(req, 'recovery_codes', 'generated');
      return sendAdminSecurityPage(req, res, {
        newCodes: codes,
        message: 'New recovery codes generated. Save them now.',
      });
    } catch (err) {
      console.error('[AdminSecurity] recovery save failed:', err.message);
      return sendAdminSecurityPage(req, res, {
        status: 500,
        message: 'Could not save recovery codes. Try again.',
      });
    }
  }
);

async function loadAdminFeedback(limit = 300) {
  if (!firestoreDb) return [];
  const feedbackSnap = await firestoreDb.collection('feedback').limit(limit).get();
  return feedbackSnap.docs
    .map((doc) => {
      const data = doc.data() || {};
      const phone = String(data.phoneNumber || '');
      const createdAt =
        data.createdAt?.toDate?.().toISOString?.() ||
        (typeof data.createdAt === 'string' ? data.createdAt : '');
      return {
        id: doc.id,
        ...data,
        createdAt,
        phoneMasked: phone.length >= 4 ? `••••${phone.slice(-4)}` : '',
      };
    })
    .sort(
      (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
    );
}

async function loadAdminReports(limit = 300) {
  if (!firestoreDb) return [];
  const snap = await firestoreDb.collection('reports').limit(limit).get();
  return snap.docs
    .map((doc) => {
      const data = doc.data() || {};
      const timestamp =
        data.timestamp?.toDate?.().toISOString?.() ||
        data.createdAt?.toDate?.().toISOString?.() ||
        (typeof data.timestamp === 'string' ? data.timestamp : '') ||
        (typeof data.createdAt === 'string' ? data.createdAt : '');
      return { id: doc.id, ...data, timestamp };
    })
    .sort(
      (a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0)
    );
}

function filterAdminFeedback(feedback, { query = '', status = 'all' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return (feedback || []).filter((item) => {
    const itemStatus = String(item.status || 'open').toLowerCase();
    if (status !== 'all' && itemStatus !== status) return false;
    if (!q) return true;
    return [item.message, item.userId, item.phoneMasked, item.platform, item.appVersion, item.id]
      .some((value) => String(value || '').toLowerCase().includes(q));
  });
}

function csvCell(value) {
  let text = String(value == null ? '' : value);
  // Neutralise spreadsheet formula injection before quoting.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

app.get('/admin/support/feedback.csv', async (req, res) => {
  if (!process.env.ADMIN_SECRET) return res.status(404).end();
  if (!currentAdminSession(req)) return res.redirect('/admin/login');
  if (!firestoreDb) return res.status(503).send('unavailable');
  try {
    const query = String(req.query.q || '').trim().slice(0, 120);
    const statusRaw = String(req.query.status || 'all').toLowerCase();
    const status = ['open', 'resolved'].includes(statusRaw) ? statusRaw : 'all';
    const feedback = filterAdminFeedback(await loadAdminFeedback(500), {
      query,
      status,
    });
    const rows = [
      ['id', 'createdAt', 'status', 'userId', 'phoneMasked', 'platform', 'appVersion', 'message'],
      ...feedback.map((f) => [
        f.id,
        f.createdAt,
        f.status || 'open',
        f.userId,
        f.phoneMasked,
        f.platform,
        f.appVersion,
        f.message,
      ]),
    ];
    const body = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="livocal-feedback-${stamp}.csv"`
    );
    res.setHeader('Cache-Control', 'no-store');
    return res.send(`\uFEFF${body}`);
  } catch (err) {
    console.error('[AdminSupport] feedback csv error:', err.message);
    return res.status(500).send('error');
  }
});

app.get('/admin/support', async (req, res) => {
  if (!process.env.ADMIN_SECRET) return res.status(404).end();
  if (!currentAdminSession(req)) return res.redirect('/admin/login');
  if (!firestoreDb) return res.status(503).send('unavailable');
  try {
    const snap = await firestoreDb.collection('support_threads').limit(100).get();
    const threads = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
    threads.sort((a, b) => {
      const am = Date.parse(a.lastMessageAt || a.createdAt) || 0;
      const bm = Date.parse(b.lastMessageAt || b.createdAt) || 0;
      return bm - am;
    });

    let feedback = [];
    try {
      feedback = await loadAdminFeedback(300);
    } catch (feedbackErr) {
      console.warn('[AdminSupport] feedback list failed:', feedbackErr.message);
    }
    const feedbackQuery = String(req.query.q || '').trim().slice(0, 120);
    const statusRaw = String(req.query.status || 'all').toLowerCase();
    const feedbackStatus = ['open', 'resolved'].includes(statusRaw)
      ? statusRaw
      : 'all';
    const filteredFeedback = filterAdminFeedback(feedback, {
      query: feedbackQuery,
      status: feedbackStatus,
    });
    const feedbackPageSize = 20;
    const requestedPage = Math.max(
      1,
      parseInt(String(req.query.page || '1'), 10) || 1
    );
    const feedbackPageCount = Math.max(
      1,
      Math.ceil(filteredFeedback.length / feedbackPageSize)
    );
    const feedbackPage = Math.min(requestedPage, feedbackPageCount);
    const feedbackPageItems = filteredFeedback.slice(
      (feedbackPage - 1) * feedbackPageSize,
      feedbackPage * feedbackPageSize
    );
    let reports = [];
    try {
      reports = await loadAdminReports(300);
    } catch (reportsErr) {
      console.warn('[AdminSupport] reports list failed:', reportsErr.message);
    }
    const selectedId = String(req.query.thread || '');
    let selected = null;
    let messages = [];
    if (selectedId) {
      const threadSnap = await firestoreDb
        .collection('support_threads')
        .doc(selectedId)
        .get();
      if (threadSnap.exists) {
        selected = { id: threadSnap.id, ...(threadSnap.data() || {}) };
        const msgSnap = await threadSnap.ref.collection('messages').limit(200).get();
        messages = msgSnap.docs
          .map((doc) => ({ id: doc.id, ...(doc.data() || {}) }))
          .sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
      }
    }
    const csrf = loginCsrf(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(
      renderAdminSupport({
        threads,
        selected,
        messages,
        feedback: feedbackPageItems,
        reports,
        csrf,
        feedbackQuery,
        feedbackStatus,
        feedbackPage,
        feedbackTotal: filteredFeedback.length,
        feedbackPageSize,
      })
    );
  } catch (err) {
    console.error('[AdminSupport] list error:', err.message);
    return res.status(500).send('error');
  }
});

app.post('/admin/support/:id/reply', express.urlencoded({ extended: false, limit: '16kb' }), async (req, res) => {
  if (!currentAdminSession(req)) return res.redirect('/admin/login');
  if (!firestoreDb) return res.status(503).send('unavailable');
  if (!verifyCsrf(req, req.body?.csrf)) return res.status(400).send('Session expired');
  const body = String(req.body?.message || '').trim().slice(0, 4000);
  if (!body) return res.status(400).send('Message required');
  try {
    const ref = firestoreDb.collection('support_threads').doc(String(req.params.id));
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).send('Not found');
    const messageRef = await ref.collection('messages').add({
      senderUid: 'admin',
      senderRole: 'admin',
      body,
      createdAt: new Date().toISOString(),
    });
    await ref.set(
      {
        status: 'waiting_buyer',
        lastMessageAt: new Date().toISOString(),
      },
      { merge: true }
    );
    const thread = snap.data() || {};
    if (thread.buyerUid) {
      try {
        await createBuyerNotification(firestoreDb, {
          buyerUid: thread.buyerUid,
          type: 'support_reply',
          titleKey: 'supportReplyTitle',
          bodyKey: 'supportReplyBody',
          params: { subject: thread.subject || 'Support' },
          link: `/buyer/support/${encodeURIComponent(req.params.id)}`,
        });
        const contact = await buyerContact(firestoreDb, thread.buyerUid);
        if (contact.email) {
          const template = supportReplyEmail({
            subject: thread.subject || 'Support',
            link: publicUrl(`/buyer/support/${encodeURIComponent(req.params.id)}`),
            locale: thread.locale || contact.locale || 'en',
          });
          sendEmailOnce({
            firestore: firestoreDb,
            dedupeKey: `support_${req.params.id}_${messageRef.id}`,
            to: contact.email,
            subject: template.subject,
            html: template.html,
            text: template.text,
            tag: template.tag,
          }).catch(() => {});
        }
      } catch (notifyErr) {
        console.warn('[AdminSupport] notification failed:', notifyErr.message);
      }
    }
    logAdminAuthEvent(req, 'support_reply', 'success');
    return res.redirect(303, `/admin/support?thread=${encodeURIComponent(req.params.id)}`);
  } catch (err) {
    console.error('[AdminSupport] reply error:', err.message);
    return res.status(500).send('error');
  }
});

app.post('/admin/support/:id/resolve', express.urlencoded({ extended: false, limit: '8kb' }), async (req, res) => {
  if (!currentAdminSession(req)) return res.redirect('/admin/login');
  if (!firestoreDb) return res.status(503).send('unavailable');
  if (!verifyCsrf(req, req.body?.csrf)) return res.status(400).send('Session expired');
  try {
    await firestoreDb
      .collection('support_threads')
      .doc(String(req.params.id))
      .set({ status: 'resolved', updatedAt: new Date().toISOString() }, { merge: true });
    logAdminAuthEvent(req, 'support_resolve', 'success');
    return res.redirect(303, `/admin/support?thread=${encodeURIComponent(req.params.id)}`);
  } catch (err) {
    console.error('[AdminSupport] resolve error:', err.message);
    return res.status(500).send('error');
  }
});

app.post('/admin/feedback/:id/resolve', express.urlencoded({ extended: false, limit: '4kb' }), async (req, res) => {
  if (!currentAdminSession(req)) return res.redirect('/admin/login');
  if (!firestoreDb) return res.status(503).send('unavailable');
  if (!verifyCsrf(req, req.body?.csrf)) return res.status(400).send('Session expired');
  try {
    await firestoreDb
      .collection('feedback')
      .doc(String(req.params.id))
      .set(
        { status: 'resolved', resolvedAt: new Date().toISOString() },
        { merge: true }
      );
    logAdminAuthEvent(req, 'feedback_resolve', 'success');
    return res.redirect(303, '/admin/support');
  } catch (err) {
    console.error('[AdminFeedback] resolve error:', err.message);
    return res.status(500).send('error');
  }
});

app.post(
  '/admin/reports/:id/action',
  express.urlencoded({ extended: false, limit: '4kb' }),
  async (req, res) => {
    if (!currentAdminSession(req)) return res.redirect('/admin/login');
    if (!firestoreDb) return res.status(503).send('unavailable');
    if (!verifyCsrf(req, req.body?.csrf)) {
      return res.status(400).send('Session expired');
    }
    const action = String(req.body?.action || '').toLowerCase();
    if (!['reviewed', 'actioned', 'dismissed'].includes(action)) {
      return res.status(400).send('Invalid action');
    }
    try {
      await firestoreDb.collection('reports').doc(String(req.params.id)).set(
        {
          status: action,
          reviewedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      logAdminAuthEvent(req, `report_${action}`, 'success');
      return res.redirect(303, '/admin/support#reports');
    } catch (err) {
      console.error('[AdminReports] action error:', err.message);
      return res.status(500).send('error');
    }
  }
);

app.use('/admin', adminUiAuth, express.static(path.join(__dirname, 'public/admin')));

// Secure CORS configuration: Restrict origins, allow mobile apps without Origin header
const defaultAllowedOrigins = [
  'https://livocal.app',
  'https://www.livocal.app',
  'https://livocal.web.app',
  'https://livocal.firebaseapp.com',
  'https://livocal24.web.app',
  'https://livocal24.firebaseapp.com',
  'https://livocal-relay.onrender.com',
];
const configuredOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
  : [];
const allowedOrigins = Array.from(new Set([...defaultAllowedOrigins, ...configuredOrigins]));

// Canonical public origin. When PUBLIC_BASE_URL is set (for example
// https://livocal.app) every generated link uses it and the old Render host
// keeps serving, but browsers are redirected to the custom domain.
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
// Custom domain is the canonical origin even when the env var is missing, so
// links created from an onrender request still point at livocal.app.
const CANONICAL_ORIGIN = PUBLIC_BASE_URL || 'https://livocal.app';
const CANONICAL_HOST = CANONICAL_ORIGIN.replace(/^https?:\/\//i, '').toLowerCase();
const RENDER_HOST_SUFFIX = '.onrender.com';

/** Absolute origin used for every link we hand to users. */
function publicOrigin(req) {
  // Never trust the request Host header for canonical/OG/share links: use the
  // configured public origin so a spoofed Host cannot poison links or caches.
  const configured = String(process.env.PUBLIC_ORIGIN || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  return CANONICAL_ORIGIN;
}

/** CSP for server-rendered pages that have no inline JavaScript. Pages with
 * inline handlers/scripts are intentionally excluded until they are migrated
 * to external files with nonces.
 */
function setPublicCsp(res) {
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "img-src 'self' data: https:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self'",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join('; ')
  );
}

/** Strict CSP for /admin (JS externalized, no third-party fonts). */
function setAdminCsp(res) {
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "img-src 'self' data: https:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self'",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
}

/** Strict CSP for buyer portal pages (JS externalized). */
function setBuyerCsp(res) {
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "img-src 'self' data: https:",
      "style-src 'self'",
      "script-src 'self'",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join('; ')
  );
}

/** CSP for pages that still carry one inline <script> block (nonce-based). */
function setNonceCsp(res) {
  const nonce = res.locals.cspNonce || '';
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "img-src 'self' data: https:",
      "style-src 'self' 'unsafe-inline'",
      `script-src 'self' 'nonce-${nonce}'`,
      "font-src 'self' data:",
      "connect-src 'self' ws: wss:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join('; ')
  );
}

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const host = String(req.headers.host || '').toLowerCase();
  if (host === CANONICAL_HOST) return next();
  if (!host.endsWith(RENDER_HOST_SUFFIX)) return next();
  const url = req.originalUrl || req.url || '/';
  if (
    url.startsWith('/api/') ||
    url.startsWith('/ws/') ||
    url.startsWith('/static/') ||
    url.startsWith('/admin') ||
    url === '/health'
  ) {
    return next();
  }
  return res.redirect(301, `${CANONICAL_ORIGIN}${url}`);
});

app.use(cors({
  origin: (origin, callback) => {
    // Mobile apps and native HTTP clients do not supply an Origin header
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    // Only allow localhost if explicitly running in development mode
    if (process.env.NODE_ENV === 'development' && (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))) {
      return callback(null, true);
    }
    // Reject without throwing: a thrown error here surfaced as a 500 page on
    // every cross-origin preflight.
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'idempotency-key'],
  credentials: true,
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '64kb' }));

// Reject prototype-pollution style keys and malformed parser input before any
// route can walk request data. JSON `__proto__`, `constructor` and `prototype`
// keys are only ever sent by hostile clients, never by the app.
const FORBIDDEN_INPUT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function hasForbiddenInputKey(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 12) return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenInputKey(item, depth + 1));
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_INPUT_KEYS.has(key)) return true;
    if (hasForbiddenInputKey(value[key], depth + 1)) return true;
  }
  return false;
}
app.use((req, res, next) => {
  if (
    hasForbiddenInputKey(req.body) ||
    hasForbiddenInputKey(req.query) ||
    hasForbiddenInputKey(req.params)
  ) {
    return res.status(400).json({ error: 'invalid_input' });
  }
  return next();
});

// Input Validation Schemas with Zod
const CallNotifySchema = z.object({
  targetUserId: z.string().min(1, 'targetUserId is required').max(128),
  callId: z.string().min(1, 'callId is required').max(128),
});

const ChatMessageNotifySchema = z.object({
  receiverId: z.string().min(1, 'receiverId is required').max(128),
  messageId: z.string().min(1, 'messageId is required').max(128),
  messageContent: z.string().max(5000).optional(),
  authorId: z.string().max(128).optional(),
  highPriority: z.boolean().optional(),
  expiresAt: z.string().max(64).optional(),
});

const DeleteMessageNotifySchema = z.object({
  receiverId: z.string().min(1, 'receiverId is required').max(128),
  messageId: z.string().min(1, 'messageId is required').max(128),
});

const FeedbackSchema = z.object({
  message: z.string().trim().min(1, 'message is required').max(2000),
  platform: z.string().trim().max(24).optional(),
  appVersion: z.string().trim().max(40).optional(),
});

const MatchContactsSchema = z.object({
  phoneNumbers: z
    .array(z.string().min(1).max(80))
    .min(1, 'At least 1 phone number required')
    .max(500),
});

const TranslateSchema = z.object({
  text: z.string().min(1, 'text is required').max(5000),
  targetLang: z.string().min(2, 'targetLang is required').max(16),
  sourceLang: z.string().max(16).optional(),
});

const CallSummarySchema = z.object({
  callId: z.string().min(1, 'callId is required').max(128),
  durationSeconds: z.number().int().min(0).max(86400),
  langPair: z
    .object({
      a: z.string().max(16).optional(),
      b: z.string().max(16).optional(),
    })
    .optional(),
  transcript: z
    .array(
      z.object({
        speaker: z.enum(['me', 'client']),
        text: z.string().min(1).max(2000),
      })
    )
    .min(1, 'transcript is required')
    .max(300),
});

function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
    }
    req.body = parsed.data;
    next();
  };
}

// Rate limit: 300 requests per 15 min per IP on API endpoints
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests from this IP, please try again later.' },
});
app.use('/api/', apiLimiter);

// ---------------------------------------------------------------------------
// Firebase App Check enforcement (opt-in via APP_CHECK_ENFORCE=true).
// When enabled, client-facing endpoints require a valid App Check token so a
// repackaged/modified client cannot spend AI budget or enumerate users.
// Admin endpoints are intentionally excluded (they use ADMIN_SECRET).
// ---------------------------------------------------------------------------
const APP_CHECK_ENFORCE = process.env.APP_CHECK_ENFORCE === 'true';

const APP_CHECK_PROTECTED_PATHS = new Set([
  '/api/auth/otp/send',
  '/api/auth/otp/verify',
  '/api/auth/password/login',
  '/api/auth/password/set',
  '/api/auth/password/change',
  '/api/translation/capabilities',
  '/api/translate',
  '/api/contacts/match',
  '/api/presence/ping',
  '/api/wallet/init-or-get',
  '/api/wallet/balance',
  '/api/wallet/deduct-minute',
  '/api/wallet/call-end',
  '/api/wallet/p2p-transfer',
  '/api/wallet/deposit-info',
  '/api/wallet/p2p-rate',
  '/api/wallet/recipient-payment-settings',
  '/api/wallet/my-payment-settings',
  '/api/wallet/payment-request',
  '/api/wallet/play/verify',
  '/api/ai/proposal',
  '/api/ai/summary',
  '/api/call/summary',
  '/api/call/review',
  '/api/media/image',
  '/api/media/file',
  '/api/files/upload',
  '/api/profile/username',
  '/api/share/invoice',
  '/api/share/proposal',
  '/api/status/media',
  '/api/feedback',
  '/api/account/export',
  '/api/account/change-number',
  '/api/account/2fa/status',
  '/api/account/2fa/setup',
  '/api/account/2fa/enable',
  '/api/account/2fa/disable',
  '/api/account/delete',
  '/api/auth/2fa/verify',
  '/api/notify/chat-message',
  '/api/notify/delete-message',
  '/api/webrtc/ice-servers',
  '/api/turn-credentials',
]);

async function verifyAppCheckToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 20) {
    return { ok: false, reason: 'missing' };
  }
  try {
    await getAppCheck().verifyToken(rawToken.trim());
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

app.use(async (req, res, next) => {
  if (!APP_CHECK_ENFORCE) return next();
  if (!isAppCheckProtectedPath(req.path, APP_CHECK_PROTECTED_PATHS)) return next();
  const result = await verifyAppCheckToken(req.headers['x-firebase-appcheck']);
  if (result.ok) return next();
  console.warn(`[AppCheck] Rejected ${req.method} ${req.path}: ${result.reason}`);
  return res.status(401).json({
    error: 'App Check verification failed. Update the app to the latest version.',
    code: 'APP_CHECK_REQUIRED',
  });
});

// Specific rate limiter for push notification endpoints (prevent notification flooding)
// Per-user rate limiting using authenticated UID (prevents collateral blocking behind reverse proxy)
const pushLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30, // max 30 push notifications per minute per authenticated user
  keyGenerator: (req) => req.user?.uid || req.ip,
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many push notification requests. Please slow down.' },
});

// Per-user quotas for cost-bearing endpoints, keyed by the verified Firebase UID
// so a modified client cannot rotate IPs to keep spending the same budget.
const makeUserLimiter = ({ windowMs, max, message }) =>
  rateLimit({
    windowMs,
    max,
    keyGenerator: (req) => req.user?.uid || req.ip,
    validate: { keyGeneratorIpFallback: false },
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: message },
  });

const translateLimiter = makeUserLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Too many translation requests. Please slow down.',
});

const contactsLimiter = makeUserLimiter({
  windowMs: 60 * 60 * 1000,
  max: 120,
  message: 'Contact matching limit reached. Try again later.',
});

const paymentSettingsLimiter = makeUserLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: 'Too many payment-detail requests. Please slow down.',
});

const feedbackLimiter = makeUserLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Too many support messages. Please wait before sending more.',
});

const accountExportLimiter = makeUserLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: 'Too many data export requests. Please try again later.',
});

const accountSecurityLimiter = makeUserLimiter({
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: 'Too many account security changes. Please try again later.',
});

const buyerWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  keyGenerator: (req) => req.buyerProfile?.uid || requestClientIp(req),
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
});

const buyerSupportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => req.buyerProfile?.uid || requestClientIp(req),
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many support messages. Please try again later.' },
});

// OTP endpoints are public (the app is not signed in yet), so limit by IP.
const otpSendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'OTP_RATE_LIMIT', message: 'Too many code requests. Try again later.' },
});
const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'OTP_RATE_LIMIT', message: 'Too many verification attempts. Try again later.' },
});

/**
 * Strict Firebase ID Token Authentication Middleware.
 * No hardcoded secrets, no x-api-secret fallback, no environment bypass.
 */
async function authenticateRequest(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Missing or malformed Authorization header. Bearer Firebase ID token is required.',
    });
  }

  const token = authHeader.substring(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Empty Bearer token provided.' });
  }

  if (!authService) {
    console.error('[Auth] Cannot verify ID token: Firebase Auth service is not initialized.');
    return res.status(503).json({ error: 'Firebase Auth service is unavailable on the server.' });
  }

  try {
    const decoded = await authService.verifyIdToken(token);
    req.user = decoded; // { uid: string, phone_number?: string, email?: string, ... }
    return next();
  } catch (err) {
    console.warn('[Auth] Firebase ID Token invalid or expired:', err.message);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired Firebase ID token.' });
  }
}

// Health & Status endpoint (Sanitized)

let supabaseBucketCache = { at: 0, value: 'unknown', detail: '' };
let supabaseBucketReady = false;
let supabaseBucketPromise = null;
let supabaseBucketFailedAt = 0;
let supabaseBucketRetryAfterMs = 15000;
let supabaseCreateDetail = '';

async function ensureSupabaseBucket() {
  if (!SUPABASE_READY) return false;
  if (supabaseBucketReady) return true;
  const now = Date.now();
  if (
    !supabaseBucketPromise &&
    supabaseBucketFailedAt &&
    now - supabaseBucketFailedAt < supabaseBucketRetryAfterMs
  ) {
    return false;
  }
  if (!supabaseBucketPromise) {
    supabaseBucketPromise = (async () => {
      try {
        const check = await fetch(
          `${SUPABASE_URL}/storage/v1/bucket/${SUPABASE_CHAT_BUCKET}`,
          {
            headers: {
              Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            },
            signal: AbortSignal.timeout(5000),
          }
        );
        if (check.ok) {
          supabaseBucketReady = true;
          supabaseBucketFailedAt = 0;
          supabaseBucketRetryAfterMs = 15000;
          return true;
        }
        const create = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            id: SUPABASE_CHAT_BUCKET,
            name: SUPABASE_CHAT_BUCKET,
            public: false,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!create.ok && create.status !== 409) {
          const detail = await create.text().catch(() => '');
          supabaseCreateDetail = `${create.status}:${detail.slice(0, 160)}`;
          console.error(
            '[Supabase] create bucket',
            create.status,
            detail.slice(0, 200)
          );
          supabaseBucketFailedAt = Date.now();
          supabaseBucketRetryAfterMs = Math.min(
            5 * 60 * 1000,
            supabaseBucketRetryAfterMs * 2
          );
          return false;
        }
        supabaseBucketReady = true;
        supabaseBucketFailedAt = 0;
        supabaseBucketRetryAfterMs = 15000;
        return true;
      } catch (err) {
        console.error('[Supabase] ensure bucket:', err.message);
        supabaseBucketFailedAt = Date.now();
        supabaseBucketRetryAfterMs = Math.min(
          5 * 60 * 1000,
          supabaseBucketRetryAfterMs * 2
        );
        return false;
      } finally {
        supabaseBucketPromise = null;
      }
    })();
  }
  return supabaseBucketPromise;
}

async function checkSupabaseBucket() {
  if (!SUPABASE_READY) return 'not_configured';
  if (Date.now() - supabaseBucketCache.at < 60000) {
    return supabaseBucketCache.value;
  }
  await ensureSupabaseBucket();
  let value = 'error';
  let detail = '';
  try {
    const res = await fetch(
      `${SUPABASE_URL}/storage/v1/bucket/${SUPABASE_CHAT_BUCKET}`,
      {
        headers: {
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      value = data.public === true ? 'public' : 'private';
    } else {
      value = `http_${res.status}`;
      detail = (await res.text().catch(() => '')).slice(0, 160);
    }
  } catch (err) {
    value = 'error';
    detail = err.message;
    console.error('[Supabase] bucket check:', err.message);
  }
  supabaseBucketCache = { at: Date.now(), value, detail };
  return value;
}

async function buildHealthDetail() {
  const supabaseBucket = await checkSupabaseBucket();
  const active = await resolveActiveProvider({ db: firestoreDb });
  return {
    status: 'ok',
    service: 'Livocal Live Relay Gateway',
    uptime: Math.round(process.uptime()),
    translation: {
      active: active.provider?.id || null,
      source: active.source,
      probe: translationProbe,
      providers: describeProviders().map((provider) => ({
        id: provider.id,
        configured: provider.configured,
        supportedCount: provider.supportedCount,
        notes: provider.notes,
      })),
    },
    hasTurn: Boolean(
      METERED_API_KEY ||
        (process.env.TURN_URL &&
          (process.env.TURN_SECRET ||
            (process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL)))
    ),
    turnProvider: METERED_API_KEY ? 'metered' : 'static',
    textModel: TEXT_MODEL,
    proposalProvider: OPENROUTER_API_KEY
      ? 'openrouter'
      : (GEMINI_API_KEY ? 'gemini' : 'fallback'),
    openrouterModel: OPENROUTER_MODEL,
    openrouterFallbackModel: OPENROUTER_FALLBACK_MODEL || null,
    openrouterModelIsFree: /:free$/i.test(OPENROUTER_MODEL),
    summaryModel: SUMMARY_MODEL,
    imageUploadProvider: CLOUDINARY_READY ? 'cloudinary' : 'none',
    imageUploadConfigured: CLOUDINARY_READY,
    privateFilesProvider: SUPABASE_READY ? 'supabase' : 'none',
    privateFilesConfigured: SUPABASE_READY,
    supabaseBucket,
    joinSecretConfigured: Boolean(JOIN_SECRET_ENV),
    joinSecretMode: JOIN_SECRET_ENV ? 'env' : 'ephemeral',
    otp: otpStatus(),
    email: emailStatus(),
    adminTotpEnabled: ADMIN_TOTP_ENABLED,
    adminSessionConfigured: ADMIN_SESSION_CONFIGURED,
    buyerPortalEnabled: BUYER_PORTAL_ENABLED,
    buyerSessionConfigured: BUYER_SESSION_CONFIGURED,
    playBillingEnabled: playBillingEnabled(),
    playBillingConfigured: playBillingConfigured(),
    appCheckEnforced: APP_CHECK_ENFORCE,
    publicBaseUrl: CANONICAL_ORIGIN,
    androidAppLinksConfigured: ANDROID_CERT_SHA256.length > 0,
    digestConfigured: Boolean(process.env.DIGEST_SECRET?.trim()),
    supportEmailConfigured: Boolean(process.env.SUPPORT_EMAIL?.trim()),
    errorReportingConfigured: errorReportingConfigured(),
    privacyRoute: true,
    timestamp: new Date().toISOString(),
  };
}

// Public liveness probe: nothing configuration-specific. Detailed provider /
// probe status is available only via the ops-key protected health-detail route.
app.get('/health', (req, res) => {
  const ready = Boolean(firebaseApp) && ADMIN_TOTP_CONFIG_VALID;
  if (!ready) {
    res.status(503);
    return res.json({
      status: 'error',
      service: 'Livocal Live Relay Gateway',
      uptime: Math.round(process.uptime()),
      commit: process.env.RENDER_GIT_COMMIT?.slice(0, 8) || null,
      timestamp: new Date().toISOString(),
    });
  }
  return res.json({
    status: 'ok',
    service: 'Livocal Live Relay Gateway',
    uptime: Math.round(process.uptime()),
    commit: process.env.RENDER_GIT_COMMIT?.slice(0, 8) || null,
    timestamp: new Date().toISOString(),
  });
});

// Detailed configuration is for the private monitor only.
app.get('/api/ops/health-detail', apiLimiter, async (req, res) => {
  if (!RULES_DEPLOY_SECRET) {
    return res.status(503).json({ error: 'ops_disabled' });
  }
  if (!safeEqualSecret(req.headers['x-deploy-key'], RULES_DEPLOY_SECRET)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  try {
    return res.json(await buildHealthDetail());
  } catch (err) {
    console.error('[Health] detail failed:', err.message);
    return res.status(502).json({ error: 'health_detail_failed' });
  }
});

// ── Phone OTP (Twilio global / SMS Bangladesh local) ───────────────────────
function sendOtpError(res, err) {
  const status = Number(err?.status) || 500;
  const body = {
    error: err?.code || 'OTP_ERROR',
    message:
      status >= 500
        ? 'OTP service is temporarily unavailable.'
        : err?.message || 'OTP request failed.',
  };
  if (err?.retryAfter) body.retryAfter = err.retryAfter;
  if (status >= 500) {
    console.error('[OTP] request failed:', err?.code || 'UNKNOWN', err?.message);
  }
  return res.status(status).json(body);
}

app.post('/api/auth/otp/send', otpSendLimiter, async (req, res) => {
  if (!firestoreDb) {
    return res.status(503).json({ error: 'OTP_UNAVAILABLE' });
  }
  const phone = String(req.body?.phone || '');
  try {
    const result = await sendOtp({ firestore: firestoreDb, phone });
    return res.json({ ok: true, expiresIn: result.expiresIn });
  } catch (err) {
    return sendOtpError(res, err);
  }
});

app.post('/api/auth/otp/verify', otpVerifyLimiter, async (req, res) => {
  if (!firestoreDb || !authService) {
    return res.status(503).json({ error: 'OTP_UNAVAILABLE' });
  }
  const phone = String(req.body?.phone || '');
  const code = String(req.body?.code || '');
  try {
    const result = await verifyOtp({
      firestore: firestoreDb,
      auth: authService,
      phone,
      code,
    });

    const hasExistingPassword = await hasPassword(result.uid);

    // Accounts with authenticator-app 2FA enabled never receive a custom token
    // from the OTP step. They must complete the TOTP challenge first.
    if (await isTwoFactorEnabled(result.uid)) {
      const challengeId = crypto.randomUUID();
      await firestoreDb.collection(TWO_FACTOR_CHALLENGES).doc(challengeId).set({
        uid: result.uid,
        used: false,
        expiresAt: Timestamp.fromMillis(Date.now() + 5 * 60 * 1000),
        createdAt: new Date().toISOString(),
      });
      return res.json({
        ok: true,
        twoFactorRequired: true,
        challengeId,
        uid: result.uid,
        isNewUser: result.isNewUser,
        hasPassword: hasExistingPassword,
      });
    }

    // A verified OTP is the only proof that may reset an existing password.
    // The token is one-time, short-lived and server-only.
    let resetToken = null;
    if (hasExistingPassword) {
      resetToken = await issuePasswordResetProof({
        firestore: firestoreDb,
        uid: result.uid,
      });
    }

    return res.json({
      ok: true,
      token: result.token,
      uid: result.uid,
      isNewUser: result.isNewUser,
      hasPassword: hasExistingPassword,
      resetToken,
    });
  } catch (err) {
    return sendOtpError(res, err);
  }
});

// ── Phone + password login (no SMS after registration) ─────────────────────
const AUTH_PASSWORDS = 'auth_passwords';
const passwordLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'PASSWORD_RATE_LIMIT',
    message: 'Too many login attempts. Try again later.',
  },
});
const passwordSetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'PASSWORD_RATE_LIMIT',
    message: 'Too many password changes. Try again later.',
  },
});

function passwordDoc(uid) {
  return firestoreDb.collection(AUTH_PASSWORDS).doc(uid);
}

/**
 * High-risk account actions must prove possession of a password or TOTP code,
 * not just a Firebase session. Legacy OTP-only accounts are tagged and allowed.
 */
function requireFreshAuth(req, res, next) {
  const freshness = verifyAuthFreshness(req.user);
  if (!freshness.ok) {
    return res
      .status(freshness.status || 401)
      .json({ error: freshness.error || 'REAUTH_REQUIRED' });
  }
  return next();
}

async function requireAccountReauth(uid, body) {
  const snap = await passwordDoc(uid).get();
  const passwordData = snap.exists ? snap.data() : null;
  return verifyAccountReauth({
    uid,
    passwordData,
    twoFactorEnabled: await isTwoFactorEnabled(uid),
    currentPassword: body?.currentPassword,
    totpCode: body?.totpCode,
    verifyPasswordFn: verifyPassword,
    verifySecondFactorFn: verifySecondFactor,
  });
}

async function hasPassword(uid) {
  if (!firestoreDb || !uid) return false;
  try {
    const snap = await passwordDoc(uid).get();
    return Boolean(snap.data()?.passwordHash);
  } catch {
    return false;
  }
}

async function findAuthUserByPhone(phone) {
  try {
    return await authService.getUserByPhoneNumber(phone);
  } catch (err) {
    if (
      err.code !== 'auth/user-not-found' &&
      err.code !== 'auth/operation-not-allowed'
    ) {
      throw err;
    }
  }
  const fallbackUid = `phone_${phone.replace(/\D/g, '')}`;
  try {
    return await authService.getUser(fallbackUid);
  } catch (err) {
    if (err.code === 'auth/user-not-found') return null;
    throw err;
  }
}

async function createPasswordChallenge(uid) {
  const challengeId = crypto.randomUUID();
  await firestoreDb.collection(TWO_FACTOR_CHALLENGES).doc(challengeId).set({
    uid,
    used: false,
    expiresAt: Timestamp.fromMillis(Date.now() + 5 * 60 * 1000),
    createdAt: new Date().toISOString(),
  });
  return challengeId;
}

app.post(
  '/api/auth/password/set',
  passwordSetLimiter,
  authenticateRequest,
  requireFreshAuth,
  async (req, res) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });

    const check = validatePassword(req.body?.password);
    if (!check.ok) {
      return res
        .status(400)
        .json({ error: 'WEAK_PASSWORD', reason: check.reason });
    }

    try {
      const existing = await passwordDoc(uid).get();
      const existingHash = existing.exists
        ? existing.data()?.passwordHash
        : null;
      const passwordHash = await hashPassword(req.body.password);

      if (existingHash) {
        const resetToken = String(req.body?.resetToken || '');
        if (!resetToken) {
          return res.status(409).json({ error: 'RESET_REQUIRED' });
        }
        let resetInvalid = false;
        const resetRef = firestoreDb
          .collection(PASSWORD_RESETS_COLLECTION)
          .doc(resetToken);
        await firestoreDb.runTransaction(async (t) => {
          const resetSnap = await t.get(resetRef);
          const resetData = resetSnap.exists ? resetSnap.data() : null;
          const expiresAt = resetData?.expiresAt?.toMillis?.() || 0;
          if (
            !resetData ||
            resetData.uid !== uid ||
            resetData.used ||
            expiresAt < Date.now()
          ) {
            resetInvalid = true;
            return;
          }
          t.delete(resetRef);
          t.set(
            passwordDoc(uid),
            {
              passwordHash,
              failedAttempts: 0,
              lockedUntil: null,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        });
        if (resetInvalid) {
          return res.status(401).json({ error: 'INVALID_RESET_TOKEN' });
        }
      } else {
        await passwordDoc(uid).set(
          {
            passwordHash,
            failedAttempts: 0,
            lockedUntil: null,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      }
      try {
        await authService.revokeRefreshTokens(uid);
      } catch (_) {}
      return res.json({ ok: true });
    } catch (err) {
      console.error('[Password] set failed:', err.message);
      return res.status(500).json({ error: 'failed' });
    }
  }
);

app.post(
  '/api/auth/password/login',
  passwordLoginLimiter,
  async (req, res) => {
    if (!firestoreDb || !authService) {
      return res.status(503).json({ error: 'unavailable' });
    }

    const phone = normalizePhone(req.body?.phone);
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    if (!phone || !password) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    }

    try {
      const user = await findAuthUserByPhone(phone);
      if (!user) {
        return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
      }

      const ref = passwordDoc(user.uid);
      const snap = await ref.get();
      const data = snap.exists ? snap.data() : null;
      if (!data?.passwordHash) {
        // Do not reveal whether this phone exists or has a password. The UI
        // always offers the SMS path, which is the only way to set one.
        return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
      }

      const lockRemaining = passwordLockRemaining(data);
      if (lockRemaining > 0) {
        return res.status(429).json({
          error: 'PASSWORD_LOCKED',
          retryAfter: Math.ceil(lockRemaining / 1000),
        });
      }

      const valid = await verifyPassword(password, data.passwordHash);
      if (!valid) {
        const next = await firestoreDb.runTransaction(async (t) => {
          const latestSnap = await t.get(ref);
          const latest = latestSnap.exists ? latestSnap.data() : {};
          const attempts = Number(latest.failedAttempts || 0) + 1;
          const state = nextPasswordFailureState(attempts);
          t.set(
            ref,
            { ...state, updatedAt: new Date().toISOString() },
            { merge: true }
          );
          return state;
        });
        if (next.lockedUntil) {
          return res.status(429).json({
            error: 'PASSWORD_LOCKED',
            retryAfter: Math.ceil(PASSWORD_LOCK_MS / 1000),
          });
        }
        return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
      }

      await ref.set(
        {
          failedAttempts: 0,
          lockedUntil: null,
          lastLoginAt: new Date().toISOString(),
        },
        { merge: true }
      );

      const userDoc = await firestoreDb
        .collection('users')
        .doc(user.uid)
        .get();

      // Accounts with authenticator-app 2FA must still complete the TOTP step.
      if (await isTwoFactorEnabled(user.uid)) {
        const challengeId = await createPasswordChallenge(user.uid);
        return res.json({
          ok: true,
          twoFactorRequired: true,
          challengeId,
          uid: user.uid,
          isNewUser: !userDoc.exists,
          hasPassword: true,
        });
      }

      const token = await authService.createCustomToken(user.uid);
      return res.json({
        ok: true,
        token,
        uid: user.uid,
        isNewUser: !userDoc.exists,
        hasPassword: true,
      });
    } catch (err) {
      console.error('[Password] login failed:', err.message);
      return res.status(500).json({ error: 'failed' });
    }
  }
);

app.post(
  '/api/auth/password/change',
  passwordSetLimiter,
  authenticateRequest,
  async (req, res) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });

    const check = validatePassword(req.body?.newPassword);
    if (!check.ok) {
      return res
        .status(400)
        .json({ error: 'WEAK_PASSWORD', reason: check.reason });
    }

    try {
      const ref = passwordDoc(uid);
      const snap = await ref.get();
      const data = snap.exists ? snap.data() : null;
      if (!data?.passwordHash) {
        return res.status(409).json({ error: 'NO_PASSWORD' });
      }
      const lockRemaining = passwordLockRemaining(data);
      if (lockRemaining > 0) {
        return res.status(429).json({
          error: 'PASSWORD_LOCKED',
          retryAfter: Math.ceil(lockRemaining / 1000),
        });
      }
      const current =
        typeof req.body?.currentPassword === 'string'
          ? req.body.currentPassword
          : '';
      if (!(await verifyPassword(current, data.passwordHash))) {
        const next = await firestoreDb.runTransaction(async (t) => {
          const latestSnap = await t.get(ref);
          const latest = latestSnap.exists ? latestSnap.data() : {};
          const attempts = Number(latest.failedAttempts || 0) + 1;
          const state = nextPasswordFailureState(attempts);
          t.set(
            ref,
            { ...state, updatedAt: new Date().toISOString() },
            { merge: true }
          );
          return state;
        });
        if (next.lockedUntil) {
          return res.status(429).json({
            error: 'PASSWORD_LOCKED',
            retryAfter: Math.ceil(PASSWORD_LOCK_MS / 1000),
          });
        }
        return res.status(401).json({ error: 'INVALID_CURRENT_PASSWORD' });
      }

      const passwordHash = await hashPassword(req.body.newPassword);
      await ref.set(
        {
          passwordHash,
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      try {
        await authService.revokeRefreshTokens(uid);
      } catch (_) {}
      return res.json({ ok: true });
    } catch (err) {
      console.error('[Password] change failed:', err.message);
      return res.status(500).json({ error: 'failed' });
    }
  }
);

// Presence heartbeat used by the admin "Active Users" metric. This is kept
// outside users/{uid} so a user's last-active time is never readable by other
// authenticated clients.
const presenceLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.uid || req.ip,
  message: { error: 'Too many presence updates.' },
});

app.post(
  '/api/presence/ping',
  authenticateRequest,
  presenceLimiter,
  async (req, res) => {
    if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
    const uid = String(req.user?.uid || '');
    if (!uid) return res.status(401).json({ error: 'unauthorized' });
    const now = new Date().toISOString();
    try {
      await firestoreDb
        .collection('presence')
        .doc(uid)
        .set(
          {
            uid,
            lastActiveAt: now,
            platform: String(req.headers['x-client-platform'] || 'app').slice(0, 32),
            updatedAt: now,
          },
          { merge: true }
        );
      return res.json({ ok: true });
    } catch (err) {
      console.warn('[Presence] ping failed:', err.message);
      return res.status(500).json({ error: 'failed' });
    }
  }
);

// Legacy service descriptor, now on /api (the root is the landing page).
app.get('/api', (req, res) => {
  res.json({
    service: 'Livocal Live Relay Gateway',
    version: '1.0.0',
    status: 'online',
    privacyPolicy: '/privacy-policy',
  });
});

// ── Marketing landing page ─────────────────────────────────────────────────
function renderLandingFor(req, lang, nonce = '') {
  return renderLanding({ lang, origin: publicOrigin(req), nonce });
}

const LANDING_LANGS = ['bn', 'hi', 'ar', 'es', 'fr', 'de'];

/** Best language for this request: ?lang=, then Accept-Language, then English. */
function pickLandingLang(req) {
  const explicit = String(req.query.lang || '').toLowerCase().slice(0, 2);
  if (explicit === 'en' || LANDING_LANGS.includes(explicit)) return explicit;
  const accept = String(req.headers['accept-language'] || '').toLowerCase();
  const preferred = accept
    .split(',')
    .map((part) => part.split(';')[0].trim().slice(0, 2));
  for (const code of preferred) {
    if (code === 'en' || LANDING_LANGS.includes(code)) return code;
  }
  return 'en';
}

app.get('/', (req, res) => {
  const lang = pickLandingLang(req);
  if (lang !== 'en') {
    return res.redirect(302, `/${lang}`);
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.setHeader('Vary', 'Accept-Language');
  setNonceCsp(res);
  return res.send(renderLandingFor(req, 'en', res.locals.cspNonce));
});

for (const code of LANDING_LANGS) {
  app.get(`/${code}`, (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    setNonceCsp(res);
    return res.send(renderLandingFor(req, code, res.locals.cspNonce));
  });
}

// Public pricing page: subscription tiers plus the official minute packs.
app.get(['/pricing', '/plans'], async (req, res) => {
  const packs = await getBillingPacks();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Admin price changes should be visible on the next reload, not after a
  // 5-minute browser cache window.
  res.setHeader('Cache-Control', 'no-cache');
  setPublicCsp(res);
  return res.send(
    renderPricingPage({
      origin: publicOrigin(req),
      assetVersion: PUBLIC_ASSET_VERSION,
      packs,
    })
  );
});

// Hosted Public Privacy Policy Page for Google Play & App Store Compliance
app.get(['/privacy-policy', '/privacy'], (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  setPublicCsp(res);
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Livocal - Privacy Policy | গোপনীয়তা নীতি</title>
  <meta name="description" content="How Livocal collects, uses and protects your data, including private calls, chat media and account deletion.">
  <meta name="theme-color" content="#04070d">
  <link rel="canonical" href="${publicOrigin(req)}/privacy-policy">
  <link rel="stylesheet" href="/site/brand.css?v=${PUBLIC_ASSET_VERSION}">
</head>
<body class="pub legal-page">
<a class="skip" href="#main">Skip to content</a>
  <main class="container" id="main">
    <div class="top-bar">
      <a class="pub-brand" href="/" aria-label="Livocal">
        <img src="/site/logo.svg?v=${PUBLIC_ASSET_VERSION}" alt="" width="30" height="30">
        <span>Li<em>vocal</em></span>
      </a>
      <div class="badge" style="margin:0">Privacy Policy</div>
      <div class="lang-switch">
        <button id="btn-en" class="lang-btn active" type="button" aria-pressed="true" data-set-lang="en">English</button>
        <button id="btn-bn" class="lang-btn" type="button" aria-pressed="false" data-set-lang="bn">বাংলা</button>
      </div>
    </div>

    <!-- English Content -->
    <div id="content-en">
      <h1>Livocal Privacy Policy</h1>
      <div class="updated">Last updated: December 2026 | Effective immediately</div>

      <p>Welcome to <strong>Livocal</strong> ("we", "our", or "the App"). We are committed to safeguarding your privacy and ensuring your communications remain secure, private, and confidential.</p>

      <h2>1. Ephemeral Real-Time Voice Translation</h2>
      <div class="card">
        <p><strong>Strict Ephemeral Processing:</strong> During live cross-lingual calls, spoken audio is streamed ephemerally in-memory through our secure gateway. Voice-to-voice translation is performed by the third-party AI speech translation provider configured by Livocal for the call — currently <strong>Google Gemini 4 Live Translate</strong>, <strong>Palabra.ai</strong> or <strong>Soniox.ai</strong>. All three process audio in real time and do not store or train on it. Text translation and AI summaries are currently processed by Google Gemini.</p>
        <ul>
          <li>Audio frames are processed entirely in volatile RAM and are <strong>never written to persistent disk storage</strong>.</li>
          <li>Livocal does <strong>not</strong> use voice data for AI model training or profiling; upstream processing is governed by the active provider's API terms (Google Gemini, Palabra.ai or Soniox.ai), and all process audio in real time without storing or training on it.</li>
          <li>When both participants speak the same language, the AI interpreter is automatically bypassed for 100% direct peer-to-peer WebRTC audio.</li>
          <li><strong>Temporary transcripts:</strong> Live captions/transcripts (the text of spoken content) may be stored for up to 24 hours so participants can follow the call; audio itself is never stored. Call summaries are saved only when a participant chooses.</li>
        </ul>
      </div>

      <h2>2. Information We Collect and Process</h2>
      <ul>
        <li><strong>Account Credentials:</strong> Your verified phone number, processed via Firebase Authentication for secure SMS OTP verification at registration and password reset; everyday sign-in uses your password.</li>
        <li><strong>Profile Information:</strong> Optional display name, about text, avatar, cover and portfolio media. Profile text is stored in Cloud Firestore; public profile/portfolio images are stored in Cloudinary. The spoken language you choose for live call translation is stored on your user profile.</li>
        <li><strong>Contacts (Hashed Matching):</strong> When you look up friends on Livocal, phone numbers are normalized and hashed with SHA-256 on your device before matching; raw address-book entries are never uploaded. We do <em>not</em> store or sell your personal address book.</li>
        <li><strong>Messages & Media:</strong> Chat messages are scoped to the chat participants. Chat photos, voice notes and documents are stored in a private Supabase bucket and are streamed only to the two participants after authentication. Public profile/portfolio media is public by design.</li>
        <li><strong>Ephemeral Status Updates:</strong> Status stories and their media are stored in a private Supabase bucket, served only to the author and the selected audience, and automatically purged by a server-side sweeper after 24 hours.</li>
        <li><strong>Diagnostics:</strong> Release builds use Firebase Crashlytics for crash reports and Firebase Analytics for product-usage events (no advertising ID and no cross-app tracking). Debug builds keep collection disabled.</li>
      </ul>

      <h2>3. Device Permissions & Purpose</h2>
      <ul>
        <li><strong>Microphone:</strong> Required to capture voice for live calls and audio voice notes.</li>
        <li><strong>Camera & Photo Library:</strong> Required for capturing and sharing photos, videos, and updating your profile picture.</li>
        <li><strong>Contacts:</strong> Optional permission used solely to identify which of your contacts are already registered on Livocal.</li>
        <li><strong>Notifications:</strong> Required to alert you of incoming voice calls and chat messages when the app is in the background or device is locked.</li>
      </ul>

      <h2>4. Security Standards</h2>
      <p>All network traffic between Livocal and backend services is encrypted using <strong>TLS</strong>. Peer-to-peer audio streams use <strong>DTLS-SRTP</strong> encryption. App security PINs are protected using hardware-backed keychains (Android Keystore / iOS Keychain) and stored only as salted hashes.</p>
      <h2>5. Service Providers</h2>
      <ul>
        <li><strong>Google Gemini / Google Cloud</strong> — voice-to-voice translation (Gemini 4 Live Translate) when selected, text translation and AI summaries.</li>
        <li><strong>Palabra.ai</strong> — voice-to-voice translation when selected as the active live translation provider.</li>
        <li><strong>Soniox.ai</strong> — voice-to-voice translation when selected as the active live translation provider.</li>
        <li><strong>Cloudinary</strong> — public profile and portfolio media.</li>
        <li><strong>Supabase</strong> — private chat, status and voice-note storage.</li>
        <li><strong>Firebase / Google Cloud</strong> — authentication, Firestore, push notifications, and release crash diagnostics/analytics (no advertising ID, no cross-app tracking).</li>
        <li><strong>Render</strong> — relay and website hosting; <strong>Resend</strong> — transactional email.</li>
      </ul>

      <h2>6. Data Deletion and Account Removal</h2>
      <p>You have full ownership of your data. You may delete individual messages, clear chat histories, or permanently delete your account at any time via <strong>Settings &gt; Account &gt; Delete my account</strong>. Account deletion erases your profile, your inbox, attachments you own (including private chat files and public profile/portfolio media), freelancer profile, bookings, invoices, proposals, reviews and feedback, and your authentication record. Copies of messages already delivered to another user's inbox remain with that recipient, as with any messaging service.</p>

      <h2>7. Contact Us</h2>
      <p>If you have any questions or privacy inquiries regarding Livocal, please contact our support team at:</p>
      <p><strong>Email:</strong> <a href="mailto:support@livocal.app">support@livocal.app</a></p>
      <p>Livocal is operated from Bangladesh. This policy is governed by the laws of Bangladesh without limiting mandatory consumer or privacy rights available where you live.</p>
    </div>

    <!-- Bengali Content -->
    <div id="content-bn" style="display: none;">
      <h1>Livocal গোপনীয়তা নীতি</h1>
      <div class="updated">সর্বশেষ আপডেট: ডিসেম্বর ২০২৬ | অবিলম্বে কার্যকর</div>

      <p><strong>Livocal</strong> ("আমরা", "আমাদের", বা "অ্যাপ") এ আপনাকে স্বাগতম। আমরা আপনার ব্যক্তিগত তথ্যের গোপনীয়তা রক্ষা করতে এবং আপনার প্রতিটি যোগাযোগ সম্পূর্ণরূপে সুরক্ষিত, ব্যক্তিগত এবং গোপনীয় রাখতে প্রতিশ্রুতিবদ্ধ।</p>

      <h2>১. ক্ষণস্থায়ী লাইভ ভয়েস অনুবাদ</h2>
      <div class="card">
        <p><strong>সম্পূর্ণ ক্ষণস্থায়ী প্রসেসিং:</strong> লাইভ দ্বিভাষিক কলের সময়, ব্যবহারকারীর কথ্য অডিও শুধুমাত্র ক্ষণস্থায়ী সুরক্ষিত র‍্যামে (RAM) প্রক্রিয়া করা হয়। ভয়েস-টু-ভয়েস অনুবাদ Livocal-এর কনফিগার করা তৃতীয় পক্ষের AI স্পিচ অনুবাদ প্রোভাইডার (বর্তমানে Google Gemini 4 Live Translate, Palabra.ai অথবা Soniox.ai) করে। তিনটিই রিয়েল টাইমে অডিও প্রক্রিয়া করে এবং তা সংরক্ষণ বা প্রশিক্ষণে ব্যবহার করে না। টেক্সট অনুবাদ ও AI সারাংশ বর্তমানে Google Gemini দ্বারা প্রক্রিয়া করা হয়।</p>
        <ul>
          <li>কথোপকথনের অডিও ফ্রেম কখনোই <strong>কোনো স্থায়ী ডিস্ক স্টোরেজে সংরক্ষণ বা রেকর্ড করা হয় না</strong>।</li>
          <li>Livocal আপনার ভয়েস ডেটা <strong>এআই মডেল প্রশিক্ষণ বা প্রোফাইলিং-এ ব্যবহার করে না</strong>; আপনার কথা সক্রিয় প্রোভাইডারের (Google Gemini, Palabra.ai বা Soniox.ai) API শর্তাবলী অনুযায়ী প্রক্রিয়া হয়, এবং প্রতিটিই রিয়েল টাইমে অডিও প্রক্রিয়া করে ও তা সংরক্ষণ বা প্রশিক্ষণে ব্যবহার করে না।</li>
          <li>কলের উভয় পক্ষ একই ভাষায় কথা বললে, এআই অনুবাদক স্বয়ংক্রিয়ভাবে বাইপাস হয়ে ১০০% সরাসরি P2P WebRTC সংযোগে চলে।</li>
          <li><strong>সাময়িক ট্রান্সক্রিপ্ট:</strong> লাইভ ক্যাপশন/ট্রান্সক্রিপ্ট (বলা কথার টেক্সট) সর্বোচ্চ ২৪ ঘণ্টা সংরক্ষিত থাকতে পারে, যাতে অংশগ্রহণকারীরা কল অনুসরণ করতে পারেন; অডিও কখনো সংরক্ষিত হয় না। কল সারাংশ শুধু অংশগ্রহণকারী চাইলে সংরক্ষিত হয়।</li>
        </ul>
      </div>

      <h2>২. যে সকল তথ্য আমরা সংগ্রহ ও প্রক্রিয়া করি</h2>
      <ul>
        <li><strong>অ্যাকাউন্ট প্রমাণীকরণ:</strong> আপনার যাচাইকৃত ফোন নম্বর, যা Firebase Authentication-এর মাধ্যমে নিবন্ধন ও পাসওয়ার্ড রিসেটে SMS OTP যাচাইয়ের জন্য ব্যবহৃত হয়; প্রতিদিনের লগইনে পাসওয়ার্ড ব্যবহৃত হয়।</li>
        <li><strong>প্রোফাইল তথ্য:</strong> আপনার ডিসপ্লে নাম, স্ট্যাটাস বায়ো, প্রোফাইল ছবি, কভার ও পোর্টফোলিও মিডিয়া। প্রোফাইল টেক্সট Cloud Firestore-এ এবং পাবলিক প্রোফাইল/পোর্টফোলিও ছবি Cloudinary-তে সংরক্ষিত থাকে। লাইভ কল অনুবাদের জন্য নির্বাচিত কথ্য ভাষা আপনার user profile-এ সংরক্ষিত থাকে।</li>
        <li><strong>কন্টাক্ট তালিকা (হ্যাশড ম্যাচিং):</strong> বন্ধুদের খুঁজে পেতে ফোন নম্বর আপনার ডিভাইসেই SHA-256 হ্যাশ করে নিরাপদ সার্ভার এন্ডপয়েন্টে পাঠানো হয়; কাঁচা অ্যাড্রেস বুক কখনো আপলোড হয় না। আপনার সম্পূর্ণ অ্যাড্রেস বুক সংরক্ষণ বা কারো কাছে বিক্রি করা হয় না।</li>
        <li><strong>মেসেজ ও মিডিয়া:</strong> চ্যাট মেসেজ শুধুমাত্র চ্যাট অংশগ্রহণকারীদের মধ্যেই সীমাবদ্ধ। চ্যাটের ছবি, ভয়েস নোট ও ডকুমেন্ট প্রাইভেট Supabase বাকেটে থাকে এবং শুধু দুই অংশগ্রহণকারী authentication-এর পর দেখতে পারেন। পাবলিক প্রোফাইল/পোর্টফোলিও মিডিয়া স্বাভাবিকভাবেই পাবলিক।</li>
        <li><strong>২৪-ঘণ্টার স্ট্যাটাস:</strong> স্ট্যাটাস পোস্ট এবং তার Supabase ছবি সার্ভার-সাইড sweeper দ্বারা ২৪ ঘণ্টা পর স্থায়ীভাবে মুছে ফেলা হয়।</li>
      </ul>

      <h2>৩. ডিভাইসের অনুমতিসমূহ ও ব্যবহারের উদ্দেশ্য</h2>
      <ul>
        <li><strong>মাইক্রোফোন:</strong> লাইভ ভয়েস কল এবং অডিও ভয়েস নোট রেকর্ডিংয়ের জন্য প্রয়োজন।</li>
        <li><strong>ক্যামেরা ও গ্যালারি:</strong> ছবি তোলা, ভিডিও পাঠানো এবং প্রোফাইল ছবি পরিবর্তনের জন্য প্রয়োজন।</li>
        <li><strong>কন্টাক্টস:</strong> আপনার পরিচিতদের মধ্যে কারা Livocal ব্যবহার করছেন তা শনাক্ত করতে ঐচ্ছিক অনুমতি।</li>
        <li><strong>নোটিফিকেশন:</strong> অ্যাপ বন্ধ থাকলে বা স্ক্রিন লক থাকলে ইনকামিং কল ও বার্তার অ্যালার্ট প্রদানের জন্য প্রয়োজন।</li>
      </ul>

      <h2>৪. নিরাপত্তা মানদণ্ড</h2>
      <p>অ্যাপ এবং সার্ভারের মধ্যকার সমস্ত যোগাযোগ <strong>TLS</strong> দ্বারা এনক্রিপ্ট করা। সরাসরি অডিও স্ট্রিমগুলো <strong>DTLS-SRTP</strong> এনক্রিপশন ব্যবহার করে। অ্যাপ সিকিউরিটি পিন ডিভাইসের হার্ডওয়্যার-সমর্থিত Keystore/Keychain-এ শুধুমাত্র সল্টেড হ্যাশ হিসেবে সংরক্ষিত হয়।</p>

      <h2>৫. সেবা প্রদানকারী</h2>
      <ul>
        <li><strong>Google Gemini / Google Cloud</strong> — নির্বাচিত হলে ভয়েস-টু-ভয়েস অনুবাদ (Gemini 4 Live Translate), টেক্সট অনুবাদ ও এআই সারাংশ।</li>
        <li><strong>Palabra.ai</strong> — সক্রিয় লাইভ অনুবাদ প্রোভাইডার হিসেবে নির্বাচিত হলে ভয়েস-টু-ভয়েস অনুবাদ।</li>
        <li><strong>Soniox.ai</strong> — সক্রিয় লাইভ অনুবাদ প্রোভাইডার হিসেবে নির্বাচিত হলে ভয়েস-টু-ভয়েস অনুবাদ।</li>
        <li><strong>Cloudinary</strong> — পাবলিক প্রোফাইল ও পোর্টফোলিও মিডিয়া।</li>
        <li><strong>Supabase</strong> — প্রাইভেট চ্যাট, স্ট্যাটাস ও ভয়েস-নোট স্টোরেজ।</li>
        <li><strong>Firebase / Google Cloud</strong> — authentication, Firestore, পুশ নোটিফিকেশন এবং রিলিজ ক্র্যাশ ডায়াগনস্টিকস/অ্যানালিটিক্স (কোনো বিজ্ঞাপন আইডি বা ক্রস-অ্যাপ ট্র্যাকিং নেই)।</li>
        <li><strong>Render</strong> — রিলে ও ওয়েবসাইট হোস্টিং; <strong>Resend</strong> — ট্রানজ্যাকশনাল ইমেইল।</li>
      </ul>

      <h2>৬. অ্যাকাউন্ট ও ডেটা অপসারণ</h2>
      <p>আপনার তথ্যের সম্পূর্ণ নিয়ন্ত্রণ আপনার হাতে। আপনি যেকোনো সময় নির্দিষ্ট বার্তা মুছতে, চ্যাট হিস্ট্রি পরিষ্কার করতে বা <strong>Settings &gt; Account &gt; Delete my account</strong> থেকে আপনার অ্যাকাউন্ট স্থায়ীভাবে মুছে ফেলতে পারেন। অ্যাকাউন্ট মুছলে আপনার প্রোফাইল, ইনবক্স, আপনার মালিকানাধীন অ্যাটাচমেন্ট (প্রাইভেট চ্যাট ফাইল ও পাবলিক প্রোফাইল/পোর্টফোলিও মিডিয়া), ফ্রিল্যান্সার প্রোফাইল, বুকিং, ইনভয়েস, প্রপোজাল, রিভিউ, ফিডব্যাক এবং লগইন রেকর্ড মুছে যায়। অন্য ব্যবহারকারীর ইনবক্সে ইতিমধ্যে পৌঁছে যাওয়া বার্তার কপি তাদের কাছে থাকে।</p>

      <h2>৭. যোগাযোগ</h2>
      <p>গোপনীয়তা সংক্রান্ত যেকোনো জিজ্ঞাসা বা অনুরোধের জন্য আমাদের সাপোর্ট টিমের সাথে যোগাযোগ করুন:</p>
      <p><strong>ইমেইল:</strong> <a href="mailto:support@livocal.app">support@livocal.app</a></p>
      <p>Livocal বাংলাদেশ থেকে পরিচালিত হয়। এই নীতিটি বাংলাদেশের আইন অনুযায়ী প্রযোজ্য, তবে আপনার বসবাসের দেশের বাধ্যতামূলক ভোক্তা বা গোপনীয়তা অধিকার সীমিত করে না।</p>
    </div>

    <footer>
      &copy; 2026 Livocal. All rights reserved. সুরক্ষিত বৈশ্বিক যোগাযোগের জন্য নিবেদিত।
      · <a href="/pricing">Pricing</a>
      · <a href="/terms-of-service">Terms</a>
      · <a href="/delete-account">Delete account</a>
    </footer>
  </main>

  <script src="/site/legal.js?v=${PUBLIC_ASSET_VERSION}" defer></script>
</body>
</html>`);
});

// Public freelancer profile: shareable page that works without the app.
// ── Public share snapshots (invoices, proposals) ────────────────────────────
const InvoiceShareSchema = z.object({
  ownerName: z.string().max(80).optional(),
  number: z.string().min(1).max(40),
  clientName: z.string().max(80).optional(),
  items: z
    .array(
      z.object({
        description: z.string().max(300),
        qty: z.number().min(0).max(100000),
        rate: z.number().min(0).max(10000000),
      })
    )
    .max(50),
  currency: z.string().max(8).optional(),
  taxPct: z.number().min(0).max(100).optional(),
  discount: z.number().min(0).max(10000000).optional(),
  total: z.number().min(0).max(100000000),
  status: z.string().max(16).optional(),
  dueDate: z.string().max(40).optional().nullable(),
  notes: z.string().max(1000).optional(),
});

const ProposalShareSchema = z.object({
  ownerName: z.string().max(80).optional(),
  clientName: z.string().max(80).optional(),
  headline: z.string().min(1).max(2000),
  scope: z.string().max(4000).optional(),
  timeline: z.string().max(1000).optional(),
  price: z.string().max(1000).optional(),
  terms: z.string().max(2000).optional(),
});

const profileViewThrottle = new Map();
const PROFILE_VIEW_THROTTLE_MAX = 5000;
const profilePageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  keyGenerator: requestClientIp,
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

function shouldCountProfileView(ip, nowMs = Date.now()) {
  if (!ip) return false;
  const seen = profileViewThrottle.get(ip) || 0;
  if (nowMs - seen <= 10 * 60 * 1000) return false;
  profileViewThrottle.set(ip, nowMs);
  if (profileViewThrottle.size > PROFILE_VIEW_THROTTLE_MAX) {
    const cutoff = nowMs - 10 * 60 * 1000;
    for (const [key, at] of profileViewThrottle) {
      if (at <= cutoff) profileViewThrottle.delete(key);
    }
    while (profileViewThrottle.size > PROFILE_VIEW_THROTTLE_MAX) {
      const oldest = profileViewThrottle.keys().next().value;
      if (oldest === undefined) break;
      profileViewThrottle.delete(oldest);
    }
  }
  return true;
}

function shareToken() {
  return crypto.randomBytes(16).toString('hex');
}

app.post(
  '/api/share/invoice',
  apiLimiter,
  authenticateRequest,
  validateBody(InvoiceShareSchema),
  async (req, res) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
    try {
      let ownerName = req.body.ownerName || '';
      if (!ownerName) {
        const userSnap = await firestoreDb.collection('users').doc(uid).get();
        ownerName = userSnap.exists ? (userSnap.data()?.name || '') : '';
      }
      const token = shareToken();
      await firestoreDb
        .collection('public_invoices')
        .doc(token)
        .set({
          ...req.body,
          ownerUid: uid,
          ownerName,
          createdAt: new Date().toISOString(),
        });
      return res.json({ ok: true, token });
    } catch (err) {
      console.error('[Share] invoice error:', err.message);
      return res.status(500).json({ error: 'failed' });
    }
  }
);

app.post(
  '/api/share/proposal',
  apiLimiter,
  authenticateRequest,
  validateBody(ProposalShareSchema),
  async (req, res) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
    try {
      let ownerName = req.body.ownerName || '';
      if (!ownerName) {
        const userSnap = await firestoreDb.collection('users').doc(uid).get();
        ownerName = userSnap.exists ? (userSnap.data()?.name || '') : '';
      }
      const token = shareToken();
      await firestoreDb
        .collection('public_proposals')
        .doc(token)
        .set({
          ...req.body,
          ownerUid: uid,
          ownerName,
          createdAt: new Date().toISOString(),
        });
      return res.json({ ok: true, token });
    } catch (err) {
      console.error('[Share] proposal error:', err.message);
      return res.status(500).json({ error: 'failed' });
    }
  }
);

// ── Username (custom profile link) ──────────────────────────────────────────
const PROFILE_RESERVED = new Set([
  'admin', 'api', 'app', 'book', 'u', 'p', 'help', 'support', 'login',
  'settings', 'www', 'mail', 'root', 'livocal',
]);

const UsernameSchema = z.object({
  username: z.string().min(3).max(24),
});

function normalizeUsername(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,22}[a-z0-9])$/.test(value)) return null;
  if (PROFILE_RESERVED.has(value)) return null;
  return value;
}

app.post(
  '/api/profile/username',
  apiLimiter,
  authenticateRequest,
  validateBody(UsernameSchema),
  async (req, res) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });

    const username = normalizeUsername(req.body.username);
    if (!username) return res.status(400).json({ error: 'invalid_username' });

    try {
      await firestoreDb.runTransaction(async (transaction) => {
        const claimRef = firestoreDb.collection('profiles_slug').doc(username);
        const claimSnap = await transaction.get(claimRef);
        const owner = claimSnap.exists ? (claimSnap.data()?.uid || '') : '';
        if (owner && owner !== uid) throw new Error('taken');

        const profileRef = firestoreDb.collection('profiles').doc(uid);
        const profileSnap = await transaction.get(profileRef);
        const oldSlug = String(
          profileSnap.data()?.slug || profileSnap.data()?.username || ''
        )
          .trim()
          .toLowerCase();
        let oldClaimRef = null;
        if (oldSlug && oldSlug !== username) {
          oldClaimRef = firestoreDb.collection('profiles_slug').doc(oldSlug);
          const oldClaimSnap = await transaction.get(oldClaimRef);
          if (oldClaimSnap.exists && oldClaimSnap.data()?.uid !== uid) {
            oldClaimRef = null;
          }
        }
        const now = new Date().toISOString();

        transaction.set(
          claimRef,
          { uid, updatedAt: now },
          { merge: true }
        );
        if (oldClaimRef) transaction.delete(oldClaimRef);
        if (profileSnap.exists) {
          transaction.update(profileRef, {
            username,
            slug: username,
            updatedAt: now,
          });
        } else {
          transaction.set(profileRef, {
            username,
            slug: username,
            published: false,
            updatedAt: now,
          });
        }
      });
      return res.json({ ok: true, username });
    } catch (err) {
      if (err.message === 'taken') {
        return res.status(409).json({ error: 'username_taken' });
      }
      console.error('[Username] error:', err.message);
      return res.status(500).json({ error: 'failed' });
    }
  }
);

app.get('/api/public/profile/:slug', async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!/^[a-z0-9-]{3,32}$/.test(slug)) return res.status(404).json({ error: 'not_found' });
  try {
    const claim = await firestoreDb.collection('profiles_slug').doc(slug).get();
    const uid = claim.exists ? (claim.data()?.uid || '') : '';
    if (!uid) return res.status(404).json({ error: 'not_found' });
    const snap = await firestoreDb.collection('profiles').doc(uid).get();
    if (!snap.exists) return res.status(404).json({ error: 'not_found' });
    const p = snap.data() || {};
    if (p.published !== true) return res.status(404).json({ error: 'not_found' });
    res.setHeader('Cache-Control', 'public, max-age=60');
    return res.json({
      slug,
      displayName: p.displayName || '',
      headline: p.headline || '',
      bio: p.bio || '',
      skills: Array.isArray(p.skills) ? p.skills : [],
      languages: Array.isArray(p.languages) ? p.languages : [],
      rate: p.rate || null,
      availability: p.availability || '',
      portfolio: Array.isArray(p.portfolio) ? p.portfolio : [],
      services: Array.isArray(p.services) ? p.services : [],
      caseStudies: Array.isArray(p.caseStudies) ? p.caseStudies : [],
      experience: Array.isArray(p.experience) ? p.experience : [],
      education: Array.isArray(p.education) ? p.education : [],
      certifications: Array.isArray(p.certifications) ? p.certifications : [],
      faq: Array.isArray(p.faq) ? p.faq : [],
      accentColor: p.accentColor || 'emerald',
      sectionOrder: Array.isArray(p.sectionOrder) ? p.sectionOrder : [],
      avatarUrl: p.avatarUrl || '',
      coverUrl: p.coverUrl || '',
      responseTime: p.responseTime || '',
      githubUrl: p.githubUrl || '',
      linkedinUrl: p.linkedinUrl || '',
      websiteUrl: p.websiteUrl || '',
      cvUrl: p.cvUrl || '',
      projectsDone: Number(p.projectsDone || 0),
      yearsExperience: Number(p.yearsExperience || 0),
      clientsCount: Number(p.clientsCount || 0),
      ratingAvg: Number(p.ratingAvg || 0),
      ratingCount: Number(p.ratingCount || 0),
      verified: p.verified === true && p.published === true,
    });
  } catch (err) {
    console.error('[PublicProfile] error:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

app.get('/cv/:slug', profilePageLimiter, async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  try {
    const host = await loadHostBySlug(req.params.slug);
    if (!host) return res.status(404).send('Not found');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60');
    setPublicCsp(res);
    return res.send(
      renderCvPage({
        profile: host.profile,
        username: host.slug,
        origin: publicOrigin(req),
      })
    );
  } catch (err) {
    console.error('[CV] page error:', err.message);
    return res.status(500).send('error');
  }
});
app.get('/api/public/uid/:slug', authenticateRequest, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  try {
    const host = await loadHostBySlug(req.params.slug);
    if (!host) return res.status(404).json({ error: 'not_found' });
    return res.json({
      uid: host.uid,
      displayName: host.profile.displayName || '',
      avatarUrl: host.profile.avatarUrl || '',
    });
  } catch (err) {
    console.error('[PublicUid] error:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

app.get('/m/:slug', async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  setNonceCsp(res);
  const nonce = res.locals.cspNonce || '';
  try {
    const host = await loadHostBySlug(req.params.slug);
    if (!host) return res.status(404).send('Not found');
    const esc = (value) =>
      String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const name = esc(host.profile.displayName || 'this freelancer');
    const slug = esc(host.slug);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(`<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Message ${name} — Livocal</title>
<style>
  body{margin:0;background:#04070d;color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px}
  .card{max-width:420px;width:100%;background:#0c1424;border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:24px;text-align:center}
  h1{font-size:20px;margin:0 0 8px} p{color:#8b98ad;font-size:13px;line-height:1.6}
  .btn{display:block;margin-top:14px;padding:13px;border-radius:12px;text-decoration:none;font-weight:800;font-size:13.5px}
  .primary{background:#34d399;color:#04120c} .ghost{border:1px solid rgba(255,255,255,.15);color:#f1f5f9}
</style></head><body>
<div class="card">
  <h1>Message ${name}</h1>
  <p>Opening Livocal… If nothing happens, install/open the Livocal app.</p>
  <a class="btn primary" href="livocal://chat/${slug}">Open in Livocal</a>
  <a class="btn ghost" href="/u/${slug}">View profile</a>
  <a class="btn ghost" href="/book/${slug}">Book a call instead</a>
</div>
<script nonce="${esc(nonce)}">
  setTimeout(function(){ location.href = 'livocal://chat/${slug}'; }, 150);
</script>
</body></html>`);
  } catch (err) {
    console.error('[Message] page error:', err.message);
    return res.status(500).send('error');
  }
});
// ── Browser guest rooms (F7.1, voice only) ─────────────────────────────────
// Dedicated secret only. Never reuse ADMIN_SECRET, and never ship a known
// default: an ephemeral secret is safer (links expire on restart) than a
// predictable one that lets anyone mint a host token.
const JOIN_SECRET_ENV = process.env.JOIN_SECRET?.trim() || '';
const JOIN_SECRET =
  JOIN_SECRET_ENV || crypto.randomBytes(32).toString('base64url');
if (!JOIN_SECRET_ENV) {
  console.warn(
    '[GuestRoom] JOIN_SECRET is not configured; using an ephemeral secret. Guest links stop working after a restart.'
  );
}
const joinRooms = new Map();

function signJoinToken(roomId, role, ttlSeconds = 7200) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${roomId}.${role}.${exp}`;
  const sig = crypto
    .createHmac('sha256', JOIN_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyJoinToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 4) return null;
  const [roomId, role, expRaw, sig] = parts;
  const expected = crypto
    .createHmac('sha256', JOIN_SECRET)
    .update(`${roomId}.${role}.${expRaw}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Number(expRaw) * 1000 < Date.now()) return null;
  if (role !== 'host' && role !== 'guest') return null;
  return { roomId, role };
}

const JOIN_ROOM_TTL_MS = 2 * 60 * 60 * 1000;

function memoryRoom(roomId, hostName, expires, slug, hostUid) {
  let room = joinRooms.get(roomId);
  if (!room) {
    room = {
      host: null,
      guest: null,
      hostName: hostName || 'Livocal',
      expires: expires || Date.now() + JOIN_ROOM_TTL_MS,
      slug: slug || '',
      hostUid: hostUid || '',
    };
    joinRooms.set(roomId, room);
  } else {
    if (slug) room.slug = slug;
    if (hostUid) room.hostUid = hostUid;
  }
  return room;
}

/**
 * Reuses the host's live room when it is still open so a browser reload or a
 * relay restart does not invalidate the guest link that was already shared.
 */
async function getOrCreateJoinRoom(slug, hostName, hostUid) {
  const name = hostName || 'Livocal';
  const now = Date.now();
  if (firestoreDb) {
    try {
      const snapshot = await firestoreDb
        .collection('join_rooms')
        .where('slug', '==', slug)
        .limit(5)
        .get();
      let best = null;
      snapshot.forEach((doc) => {
        const data = doc.data() || {};
        const exp = data.expiresAt?.toMillis
          ? data.expiresAt.toMillis()
          : Number(data.expiresAt) || 0;
        if (exp > now && (!best || exp > best.expires)) {
          best = {
            roomId: doc.id,
            exp,
            hostName: data.hostName || name,
            hostUid: data.hostUid || hostUid || '',
          };
        }
      });
      if (best) {
        if (!best.hostUid && hostUid) {
          best.hostUid = hostUid;
          firestoreDb
            .collection('join_rooms')
            .doc(best.roomId)
            .set({ hostUid }, { merge: true })
            .catch(() => {});
        }
        memoryRoom(best.roomId, best.hostName, best.exp, slug, best.hostUid);
        return {
          roomId: best.roomId,
          hostName: best.hostName,
          hostUid: best.hostUid,
          expires: best.exp,
        };
      }
      const roomId = crypto.randomBytes(9).toString('hex');
      const expires = now + JOIN_ROOM_TTL_MS;
      await firestoreDb
        .collection('join_rooms')
        .doc(roomId)
        .set({
          slug,
          roomId,
          hostName: name,
          hostUid: hostUid || '',
          createdAt: FieldValue.serverTimestamp(),
          expiresAt: Timestamp.fromMillis(expires),
        });
      memoryRoom(roomId, name, expires, slug, hostUid);
      return { roomId, hostName: name, hostUid: hostUid || '', expires };
    } catch (err) {
      console.warn('[GuestRoom] registry unavailable:', err.message);
    }
  }
  const roomId = crypto.randomBytes(9).toString('hex');
  const expires = now + JOIN_ROOM_TTL_MS;
  memoryRoom(roomId, name, expires, slug, hostUid);
  return { roomId, hostName: name, hostUid: hostUid || '', expires };
}

async function loadJoinRoom(roomId) {
  const cached = joinRooms.get(roomId);
  if (cached) return cached;
  if (!firestoreDb) return null;
  try {
    const doc = await firestoreDb.collection('join_rooms').doc(roomId).get();
    if (!doc.exists) return null;
    const data = doc.data() || {};
    const exp = data.expiresAt?.toMillis
      ? data.expiresAt.toMillis()
      : Number(data.expiresAt) || 0;
    if (exp < Date.now()) return null;
    return memoryRoom(roomId, data.hostName, exp, data.slug, data.hostUid);
  } catch (err) {
    console.warn('[GuestRoom] room load failed:', err.message);
    return null;
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of joinRooms.entries()) {
    if (room.expires < now && !room.host && !room.guest) {
      joinRooms.delete(roomId);
    }
  }
}, 5 * 60 * 1000).unref();

app.get('/api/public/ice', apiLimiter, async (req, res) => {
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  // TURN credentials are expensive/abusable. The browser guest room and
  // native host pass the short-lived room join token; without a valid token
  // only STUN is returned.
  const join = verifyJoinToken(String(req.query.token || ''));
  if (join) {
    if (METERED_API_KEY) {
      try {
        const metered = await fetchMeteredIceServers();
        iceServers.push(...metered);
      } catch (err) {
        console.warn('[GuestICE] Metered failed:', err.message);
      }
    } else if (process.env.TURN_URL && process.env.TURN_SECRET) {
      const ttlSeconds = Math.max(
        60,
        Math.min(900, parseInt(process.env.TURN_TTL_SECONDS || '300', 10) || 300)
      );
      const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
      const username = `${expiry}:room:${join.roomId}`;
      const hmac = crypto.createHmac('sha1', process.env.TURN_SECRET);
      hmac.update(username);
      const credential = hmac.digest('base64');
      const turnUrls = process.env.TURN_URL.includes(',')
        ? process.env.TURN_URL.split(',').map((u) => u.trim()).filter((u) => u.length > 0)
        : process.env.TURN_URL.trim();
      iceServers.push({ urls: turnUrls, username, credential });
    }
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ iceServers });
});

// ── Account deletion page (Google Play requirement) ────────────────────────
app.get('/delete-account', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  setPublicCsp(res);
  return res.send(
    renderDeleteAccountPage({
      origin: publicOrigin(req),
      supportEmail: process.env.SUPPORT_EMAIL || 'support@livocal.app',
      assetVersion: PUBLIC_ASSET_VERSION,
    })
  );
});

// ── Installable web hub (no app install) ───────────────────────────────────
app.use(
  '/static',
  express.static(path.join(__dirname, 'public', 'pwa'), { maxAge: '7d' })
);

// Landing page assets (CSS, JS, logo, fonts)
app.use(
  '/site',
  express.static(path.join(__dirname, 'public', 'site'), {
    maxAge: '7d',
    etag: true,
  })
);

app.get('/manifest.webmanifest', (req, res) => {
  const slug = String(req.query.slug || '').replace(/[^a-z0-9_-]/gi, '');
  const start = slug ? `/app/${slug}` : '/';
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.send(
    JSON.stringify({
      name: 'Livocal',
      short_name: 'Livocal',
      description: 'Live voice translation, secure messaging and calling',
      start_url: start,
      scope: '/',
      display: 'standalone',
      background_color: '#04070d',
      theme_color: '#04070d',
      icons: [
        {
          src: `/static/icon-192.png?v=${(
            process.env.RENDER_GIT_COMMIT || 'dev'
          ).slice(0, 8)}`,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/static/icon-512.png?v=${(
            process.env.RENDER_GIT_COMMIT || 'dev'
          ).slice(0, 8)}`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any maskable',
        },
      ],
    })
  );
});

app.get('/sw.js', (req, res) => {
  res.type('application/javascript');
  res.setHeader('Cache-Control', 'no-cache');
  return res.sendFile(path.join(__dirname, 'public', 'pwa', 'sw.js'));
});

// ── Site plumbing: favicon, robots, sitemap, Android App Links ─────────────
const ANDROID_CERT_SHA256 = [
  process.env.ANDROID_CERT_SHA256 || '',
  // Debug builds from this repo are signed with the local debug keystore.
  // Add the Play App Signing SHA-256 in ANDROID_CERT_SHA256 before release.
  process.env.ANDROID_DEBUG_CERT_SHA256 ||
    '13:D8:8D:D7:CE:5D:72:A6:07:99:AF:E0:2F:FF:73:01:92:00:3D:04:4F:AD:90:18:B1:13:1D:5D:AD:F0:31:18',
]
  .flatMap((value) => String(value).split(','))
  .map((value) => value.trim())
  .filter(Boolean);

app.get('/favicon.ico', (req, res) => res.redirect(301, '/static/icon-192.png'));

app.get('/robots.txt', (req, res) => {
  const origin = publicOrigin(req);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /admin',
      'Disallow: /join/',
      'Disallow: /buyer/',
      'Disallow: /room/',
      'Disallow: /i/',
      'Disallow: /pr/',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
      '',
    ].join('\n')
  );
});

app.get('/sitemap.xml', async (req, res) => {
  const origin = publicOrigin(req);
  const urls = [
    '/',
    '/bn',
    '/hi',
    '/ar',
    '/es',
    '/fr',
    '/de',
    '/privacy-policy',
    '/terms-of-service',
    '/delete-account',
    '/pricing',
  ];
  try {
    if (firestoreDb) {
      const snapshot = await firestoreDb
        .collection('profiles')
        .where('published', '==', true)
        .limit(500)
        .get();
      snapshot.forEach((doc) => {
        const data = doc.data() || {};
        const slug = String(data.slug || data.username || '').toLowerCase();
        if (/^[a-z0-9-]{3,32}$/.test(slug)) {
          urls.push(`/u/${slug}`, `/book/${slug}`, `/cv/${slug}`, `/app/${slug}`);
        }
      });
    }
  } catch (err) {
    console.warn('[Sitemap] profile list failed:', err.message);
  }
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((path) => `  <url><loc>${origin}${path}</loc></url>`).join('\n') +
    '\n</urlset>\n';
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('application/xml').send(body);
});

// Verified Android App Links: https://livocal.app/u/<name> opens the app.
const IOS_ASSOCIATED_TEAM_ID =
  process.env.IOS_TEAM_ID?.trim() || 'Y67TM5W75J';
const IOS_BUNDLE_ID = process.env.IOS_BUNDLE_ID?.trim() || 'com.livocal.app';

app.get(['/.well-known/apple-app-site-association', '/apple-app-site-association'], (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.json({
    applinks: {
      details: [
        {
          appIDs: [`${IOS_ASSOCIATED_TEAM_ID}.${IOS_BUNDLE_ID}`],
          components: [
            { '/': '/u/*', comment: 'Public profile deep link' },
            { '/': '/add/*', comment: 'Add contact deep link' },
          ],
        },
      ],
    },
  });
});

app.get('/.well-known/assetlinks.json', (req, res) => {
  if (!ANDROID_CERT_SHA256.length) {
    return res.status(404).json({ error: 'not_configured' });
  }
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'com.livocal.app',
        sha256_cert_fingerprints: ANDROID_CERT_SHA256,
      },
    },
  ]);
});

app.get('/app/:slug', profilePageLimiter, async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  try {
    const host = await loadHostBySlug(req.params.slug);
    if (!host) return res.status(404).send('Not found');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=120');
    setPublicCsp(res);
    return res.send(
      renderAppHub({
        slug: req.params.slug,
        displayName: host.profile.displayName,
        headline: host.profile.headline,
        avatarUrl: host.profile.avatarUrl,
      })
    );
  } catch (err) {
    console.error('[AppHub] error:', err.message);
    return res.status(500).send('error');
  }
});


// ── Landing page: waitlist and anonymous counters ──────────────────────────
const waitlistLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 3,
  keyGenerator: requestClientIp,
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'rate_limited' },
});

const eventLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'rate_limited' },
});

app.post('/api/public/waitlist', waitlistLimiter, async (req, res) => {
  const body = req.body || {};
  const raw = String(body.contact || '').trim().slice(0, 120);
  const locale = body.locale === 'bn' ? 'bn' : 'en';
  const source = String(body.source || 'landing').slice(0, 40);
  if (!raw) return res.status(400).json({ ok: false, error: 'missing_contact' });

  const compact = raw.replace(/[\s-]/g, '');
  const isPhone = /^(\+?8801[3-9]\d{8}|01[3-9]\d{8})$/.test(compact);
  const isEmailContact = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw);

  let contact;
  if (isEmailContact) {
    contact = raw.toLowerCase();
  } else if (isPhone) {
    contact = compact.startsWith('0')
      ? '+88' + compact
      : '+' + compact.replace(/^\+?/, '');
  } else {
    return res.status(400).json({ ok: false, error: 'invalid_contact' });
  }

  if (!firestoreDb) return res.status(503).json({ ok: false, error: 'unavailable' });

  const id = crypto.createHash('sha256').update(contact).digest('hex').slice(0, 32);
  const ip = String(req.headers['x-forwarded-for'] || req.ip || '')
    .split(',')[0]
    .trim();
  const ipHash = ip
    ? crypto.createHash('sha256').update(ip).digest('hex').slice(0, 16)
    : '';

  try {
    await firestoreDb.collection('waitlist').doc(id).set(
      {
        contact,
        locale,
        source,
        ipHash,
        createdAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    if (isEmail(contact)) {
      const template = waitlistEmail(locale);
      // Never let an email-provider problem turn a saved signup into a 500.
      setImmediate(() => {        try {
          sendEmailOnce({
            firestore: firestoreDb,
            dedupeKey: `waitlist_${id}`,
            to: contact,
            subject: template.subject,
            html: template.html,
            text: template.text,
            tag: 'waitlist',
          }).catch((emailErr) => {
            console.warn('[Waitlist] confirmation email failed:', emailErr.message);
          });
        } catch (emailErr) {
          console.warn('[Waitlist] confirmation email failed:', emailErr.message);
        }
      });
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('[Waitlist] write failed:', err.message);
    return res.status(500).json({ ok: false, error: 'failed' });
  }
});

app.post('/api/public/landing-event', eventLimiter, async (req, res) => {
  const type = String(req.body?.type || '');
  if (!['view', 'cta', 'waitlist', 'demo', 'listen'].includes(type)) {
    return res.status(204).end();
  }
  if (firestoreDb) {
    try {
      await firestoreDb
        .collection('stats')
        .doc('landing')
        .set(
          {
            [type]: FieldValue.increment(1),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
    } catch (err) {
      // Analytics must never break the page.
    }
  }
  return res.status(204).end();
});

const ROOM_LANGS = new Set(['en', 'bn', 'hi', 'ar', 'es', 'fr', 'de']);
function roomLang(req) {
  const query = String(req.query.lang || '').toLowerCase();
  if (ROOM_LANGS.has(query)) return query;
  const accept = String(req.headers['accept-language'] || '').toLowerCase();
  for (const part of accept.split(',')) {
    const code = part.split(';')[0].trim().slice(0, 2);
    if (ROOM_LANGS.has(code)) return code;
  }
  return 'en';
}

app.get('/room/:slug', async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  try {
    const host = await loadHostBySlug(req.params.slug);
    if (!host) return res.status(404).send('Not found');
    const room = await getOrCreateJoinRoom(
      req.params.slug,
      host.profile.displayName || 'Livocal',
      host.uid
    );

    // The host page listens to the buyer's microphone. Only the profile owner
    // may open it, proven by the short-lived token minted by the authenticated
    // room API below.
    const hostInfo = verifyJoinToken(String(req.query.t || ''));
    if (
      !hostInfo ||
      hostInfo.role !== 'host' ||
      hostInfo.roomId !== room.roomId
    ) {
      // A public `/room/<slug>` link is a guest entry, not a host entry.
      return res.redirect(302, `/call/${encodeURIComponent(req.params.slug)}`);
    }

    const guestToken = signJoinToken(room.roomId, 'guest');
    const guestUrl = `${publicOrigin(req)}/join/${guestToken}`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    setNonceCsp(res);
    return res.send(
      renderRoomPage({
        role: 'host',
        roomId: room.roomId,
        token: String(req.query.t),
        peerName: room.hostName || 'Livocal',
        guestUrl,
        assetVersion: PUBLIC_ASSET_VERSION,
        nonce: res.locals.cspNonce,
        lang: roomLang(req),
      })
    );
  } catch (err) {
    console.error('[GuestRoom] host page error:', err.message);
    return res.status(500).send('error');
  }
});

// Authenticated host-room API: owns the guest link and never leaks a host
// token to anyone except the freelancer who owns the profile.
app.get('/api/room/:slug', apiLimiter, authenticateRequest, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  try {
    const host = await loadHostBySlug(req.params.slug);
    if (!host) return res.status(404).json({ error: 'not_found' });
    if (host.uid !== req.user.uid) {
      return res.status(403).json({ error: 'not_room_owner' });
    }
    const room = await getOrCreateJoinRoom(
      req.params.slug,
      host.profile.displayName || 'Livocal',
      host.uid
    );
    const hostToken = signJoinToken(room.roomId, 'host');
    const guestToken = signJoinToken(room.roomId, 'guest');
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      roomId: room.roomId,
      hostName: room.hostName || 'Livocal',
      hostUrl: `${publicOrigin(req)}/room/${encodeURIComponent(
        req.params.slug
      )}?t=${encodeURIComponent(hostToken)}`,
      guestUrl: `${publicOrigin(req)}/join/${guestToken}`,
      expiresAt: new Date(room.expires).toISOString(),
    });
  } catch (err) {
    console.error('[GuestRoom] room api error:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

// Old unauthenticated endpoint: closing it prevents host-token disclosure to
// anyone who knows a public profile slug.
app.get('/api/public/room/:slug', apiLimiter, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(410).json({
    error: 'host_auth_required',
    message: 'Open the guest room from the Livocal app.',
  });
});

// Host declined the browser call: tell the waiting guest immediately.
app.post('/api/room/decline', apiLimiter, (req, res) => {
  const info = verifyJoinToken(String(req.body?.token || ''));
  if (!info || info.role !== 'host') {
    return res.status(403).json({ error: 'invalid_host_token' });
  }
  const room = joinRooms.get(info.roomId);
  if (room?.guest && room.guest.readyState === WebSocket.OPEN) {
    room.guest.send(
      JSON.stringify({
        type: 'host-declined',
        message: 'Host is unavailable right now. Send a message or book a time.',
      })
    );
  }
  return res.json({ ok: true });
});

const guestCallEntryLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'RATE_LIMIT', message: 'Too many call attempts. Try again shortly.' },
});

app.get('/call/:slug', guestCallEntryLimiter, apiLimiter, async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  try {
    const host = await loadHostBySlug(req.params.slug);
    if (!host) return res.status(404).send('Not found');
    const room = await getOrCreateJoinRoom(
      req.params.slug,
      host.profile.displayName || 'Livocal',
      host.uid
    );
    const guestToken = signJoinToken(room.roomId, 'guest');
    try {
      const resolved = await resolveBuyer(req, firestoreDb);
      if (resolved?.profile) {
        await linkBuyerToGuestToken({
          firestore: firestoreDb,
          token: guestToken,
          buyerUid: resolved.profile.uid || resolved.profile.id,
          buyerName: resolved.profile.displayName || '',
          roomId: room.roomId,
        });
      }
    } catch (_) {}
    return res.redirect(302, `/join/${guestToken}`);
  } catch (err) {
    console.error('[GuestRoom] call entry error:', err.message);
    return res.status(500).send('error');
  }
});

app.get('/join/:token', async (req, res) => {
  const info = verifyJoinToken(req.params.token);
  if (!info || info.role !== 'guest') return res.status(404).send('Room not found');
  const room = await loadJoinRoom(info.roomId);
  if (!room) {
    return res.status(410).send('This room has expired. Ask the host for a new link.');
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  setNonceCsp(res);
  return res.send(
    renderRoomPage({
      role: 'guest',
      roomId: info.roomId,
      token: req.params.token,
      peerName: room.hostName,
      guestUrl: '',
      assetVersion: PUBLIC_ASSET_VERSION,
      nonce: res.locals.cspNonce,
      lang: roomLang(req),
    })
  );
});

app.get('/add/:contact', (req, res) => {
  const digits = String(req.params.contact || '').replace(/\D/g, '');
  if (!/^[0-9]{6,15}$/.test(digits)) return res.status(404).send('Not found');
  setPublicCsp(res);
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Open in Livocal</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#04070d;color:#f2f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Bengali',sans-serif}
  .card{max-width:420px;margin:20px;padding:28px;border-radius:20px;background:#0b1422;border:1px solid rgba(255,255,255,.08);text-align:center}
  h1{font-size:22px;margin:0 0 8px}
  p{color:#8fa0b6;font-size:14px;line-height:1.5}
  a.btn{display:inline-block;margin-top:12px;padding:13px 20px;border-radius:12px;background:#34d399;color:#04120c;font-weight:800;text-decoration:none}
</style>
</head>
<body>
<div class="card">
  <h1>Connect on Livocal</h1>
  <p>Open the Livocal app to start a chat with this contact.</p>
  <a class="btn" href="livocal://chat?phone=${digits}">Open in Livocal</a>
</div>
</body>
</html>`);
});

app.get('/p/:slug', (req, res) => {
  const slug = String(req.params.slug || '').trim();
  return res.redirect(301, `/u/${encodeURIComponent(slug)}`);
});
app.get('/u/:slug', profilePageLimiter, async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!/^[a-z0-9-]{3,32}$/.test(slug)) return res.status(404).send('Not found');
  try {
    const claim = await firestoreDb.collection('profiles_slug').doc(slug).get();
    const uid = claim.exists ? (claim.data()?.uid || '') : '';
    if (!uid) return res.status(404).send('Not found');
    const snap = await firestoreDb.collection('profiles').doc(uid).get();
    if (!snap.exists) return res.status(404).send('Not found');
    const profile = snap.data() || {};
    if (profile.published !== true) return res.status(404).send('Not found');
    const canonical = String(profile.slug || profile.username || slug);
    if (canonical && canonical !== slug) {
      return res.redirect(301, '/u/' + encodeURIComponent(canonical));
    }

    // Anonymous, throttled page-view counter (no cookies).
    try {
      const ip = requestClientIp(req);
      if (shouldCountProfileView(ip)) {
        await firestoreDb
          .collection('profiles')
          .doc(uid)
          .set({ viewCount: FieldValue.increment(1) }, { merge: true });
      }
    } catch (viewErr) {
      // Analytics must never break the page.
    }
    const [days, reviews] = await Promise.all([
      computeBookingDays(uid).catch(() => []),
      loadRecentReviews(uid).catch(() => []),
    ]);

    let buyerProfile = null;
    let buyerCsrf = '';
    try {
      const resolved = await resolveBuyer(req, firestoreDb);
      if (resolved?.profile) {
        buyerProfile = resolved.profile;
        buyerCsrf = buyerCsrfToken(req, res);
      }
    } catch (_) {}

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      buyerProfile ? 'private, no-store' : 'public, max-age=60'
    );
    setNonceCsp(res);
    return res.send(
      renderProfilePage({
        profile,
        username: slug,
        days,
        reviews,
        origin: publicOrigin(req),
        hostUid: uid,
        buyer: buyerProfile,
        csrf: buyerCsrf,
        assetVersion: PUBLIC_ASSET_VERSION,
        nonce: res.locals.cspNonce,
      })
    );
  } catch (err) {
    console.error('[Profile] page error:', err.message);
    return res.status(500).send('error');
  }
});

// Public booking: shareable page and request endpoint (no app or login).
const bookingLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many booking attempts, please try again later.' },
});

function parseHm(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || ''));
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function timeZoneOffsetMs(date, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(date)
      .reduce((acc, part) => {
        acc[part.type] = part.value;
        return acc;
      }, {});
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour) % 24,
      Number(parts.minute),
      Number(parts.second)
    );
    return asUtc - date.getTime();
  } catch (_) {
    return 0;
  }
}

function zonedToUtc(dateStr, timeStr, timeZone) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = timeStr.split(':').map(Number);
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  let utc = naive - timeZoneOffsetMs(new Date(naive), timeZone);
  utc = naive - timeZoneOffsetMs(new Date(utc), timeZone);
  return new Date(utc);
}

function fmtHm(minutes) {
  const h = Math.floor(minutes / 60).toString().padStart(2, '0');
  const m = (minutes % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

/** Expands availability windows into fixed 60-minute bookable slots. */
function expandWindows(config, dateStr, timeZone, durationMinutes = 60) {
  const out = [];
  const windows = Array.isArray(config?.slots) ? config.slots : [];
  for (const window of windows) {
    const start = parseHm(window.start);
    const end = parseHm(window.end);
    if (start === null || end === null || start >= end) continue;
    for (let minute = start; minute + durationMinutes <= end; minute += durationMinutes) {
      const startHm = fmtHm(minute);
      const endHm = fmtHm(minute + durationMinutes);
      out.push({
        start: startHm,
        end: endHm,
        startAt: zonedToUtc(dateStr, startHm, timeZone),
        endAt: zonedToUtc(dateStr, endHm, timeZone),
      });
    }
  }
  return out;
}

function hostDateString(date, timeZone) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch (_) {
    return ymd(date);
  }
}

function bookingWeekday(date) {
  const day = date.getUTCDay();
  return day === 0 ? 7 : day;
}

function ymd(date) {
  return date.toISOString().slice(0, 10);
}

async function loadHostBySlug(rawSlug) {
  if (!firestoreDb) return null;
  const slug = String(rawSlug || '').trim().toLowerCase();
  if (!/^[a-z0-9-]{3,32}$/.test(slug)) return null;
  const claim = await firestoreDb.collection('profiles_slug').doc(slug).get();
  const uid = claim.exists ? (claim.data()?.uid || '') : '';
  if (!uid) return null;
  const snap = await firestoreDb.collection('profiles').doc(uid).get();
  if (!snap.exists) return null;
  const profile = snap.data() || {};
  if (profile.published !== true) return null;
  return { uid, slug, profile };
}

async function computeBookingDays(uid) {
  const availSnap = await firestoreDb
    .collection('users')
    .doc(uid)
    .collection('availability')
    .get();
  const availability = {};
  availSnap.docs.forEach((doc) => {
    availability[doc.id] = doc.data();
  });

  const bookingsSnap = await firestoreDb
    .collection('bookings')
    .where('hostUid', '==', uid)
    .get();
  const booked = bookingsSnap.docs
    .map((doc) => doc.data())
    .filter((row) => row.status !== 'cancelled')
    .map((row) => ({ start: Date.parse(row.startAt), end: Date.parse(row.endAt) }))
    .filter((row) => Number.isFinite(row.start) && Number.isFinite(row.end));

  const days = [];
  const now = new Date();
  // Enumerate host-local calendar days, not the server's UTC days.
  const todayParts = hostDateString(now, hostTimeZone(availability))
    .split('-')
    .map(Number);

  for (let i = 0; i < 14; i++) {
    const date = new Date(
      Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2] + i)
    );
    const config = availability[String(bookingWeekday(date))];
    if (!config || config.enabled !== true) continue;

    const timeZone = config.timezone || 'UTC';
    const slots = expandWindows(config, ymd(date), timeZone, 60)
      .filter((slot) => slot.startAt.getTime() > Date.now())
      .filter(
        (slot) =>
          !booked.some(
            (row) =>
              row.start < slot.endAt.getTime() &&
              row.end > slot.startAt.getTime()
          )
      )
      .map((slot) => ({
        start: slot.start,
        end: slot.end,
        startAt: slot.startAt.toISOString(),
        endAt: slot.endAt.toISOString(),
      }));
    if (slots.length > 0) {
      days.push({
        date: ymd(date),
        label: date.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          weekday: 'short',
          timeZone: 'UTC',
        }),
        slots: slots.map((slot) => ({
          start: slot.start,
          end: slot.end,
          startAt: slot.startAt,
          endAt: slot.endAt,
        })),
      });
    }
  }
  return days;
}

function hostTimeZone(availability) {
  for (const key of Object.keys(availability)) {
    const zone = availability[key]?.timezone;
    if (typeof zone === 'string' && zone.trim()) return zone.trim();
  }
  return 'UTC';
}
function shortName(raw) {
  const parts = String(raw || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Client';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

async function loadRecentReviews(uid) {
  const snap = await firestoreDb
    .collection('reviews')
    .where('targetUid', '==', uid)
    .get();
  const rows = snap.docs
    .map((doc) => doc.data())
    .filter((row) => Number(row.rating) > 0)
    .sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    )
    .slice(0, 3);

  const reviews = [];
  for (const row of rows) {
    let name = 'Client';
    try {
      const userSnap = await firestoreDb
        .collection('users')
        .doc(String(row.raterUid))
        .get();
      if (userSnap.exists) {
        name = shortName(userSnap.data()?.name || '');
      }
    } catch (err) {
      // Name is optional.
    }
    reviews.push({
      name,
      rating: Number(row.rating) || 5,
      comment: row.comment || '',
    });
  }
  return reviews;
}

app.get('/api/public/availability/:slug', async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  try {
    const host = await loadHostBySlug(req.params.slug);
    if (!host) return res.status(404).json({ error: 'not_found' });
    const days = await computeBookingDays(host.uid);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ displayName: host.profile.displayName || '', days });
  } catch (err) {
    console.error('[Booking] availability error:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

app.get('/book/:slug', profilePageLimiter, async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  try {
    const host = await loadHostBySlug(req.params.slug);
    if (!host) return res.status(404).send('Not found');
    const days = await computeBookingDays(host.uid);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    setNonceCsp(res);
    return res.send(
      renderBookingPage({
        profile: host.profile,
        days,
        username: host.slug,
        nonce: res.locals.cspNonce,
      })
    );
  } catch (err) {
    console.error('[Booking] page error:', err.message);
    return res.status(500).send('error');
  }
});

app.get('/book/:slug/:bookingId.ics', async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  try {
    const host = await loadHostBySlug(req.params.slug);
    if (!host) return res.status(404).send('Not found');
    const bookingSnap = await firestoreDb
      .collection('bookings')
      .doc(String(req.params.bookingId))
      .get();
    if (!bookingSnap.exists) return res.status(404).send('Not found');
    const booking = bookingSnap.data() || {};
    if (booking.hostUid !== host.uid) return res.status(404).send('Not found');

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="livocal-${req.params.bookingId}.ics"`
    );
    return res.send(
      bookingIcs({
        booking: { ...booking, id: req.params.bookingId },
        hostName: host.profile.displayName || 'Freelancer',
      })
    );
  } catch (err) {
    console.error('[Booking] ics error:', err.message);
    return res.status(500).send('error');
  }
});

app.post('/api/public/book/:slug', bookingLimiter, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  try {
    const host = await loadHostBySlug(req.params.slug);
    if (!host) return res.status(404).json({ error: 'not_found' });

    const body = req.body || {};
    const guestName = String(body.guestName || '').trim().slice(0, 80);
    const guestContact = String(body.guestContact || '').trim().slice(0, 120);
    const note = String(body.note || '').trim().slice(0, 500);
    const slot = String(body.slot || '');
    const slotStart = new Date(slot);
    if (
      !guestName ||
      !guestContact ||
      !slot ||
      !Number.isFinite(slotStart.getTime()) ||
      slotStart.getTime() < Date.now() - 60 * 1000
    ) {
      return res.status(400).json({ error: 'invalid' });
    }

    const availSnap = await firestoreDb
      .collection('users')
      .doc(host.uid)
      .collection('availability')
      .get();
    const availability = {};
    availSnap.docs.forEach((doc) => {
      availability[doc.id] = doc.data();
    });
    const timeZone = hostTimeZone(availability);
    const hostDate = hostDateString(slotStart, timeZone);
    const [year, month, day] = hostDate.split('-').map(Number);
    const dateObj = new Date(Date.UTC(year, month - 1, day));
    if (!Number.isFinite(dateObj.getTime())) {
      return res.status(400).json({ error: 'invalid' });
    }

    const config = availability[String(bookingWeekday(dateObj))];
    const slotConfig = config && config.enabled === true
      ? expandWindows(config, hostDate, timeZone, 60).find(
          (row) =>
            Math.abs(row.startAt.getTime() - slotStart.getTime()) < 60 * 1000
        )
      : null;
    if (!slotConfig || slotConfig.endAt <= slotConfig.startAt) {
      return res.status(400).json({ error: 'slot_unavailable' });
    }

    const startAt = slotConfig.startAt;
    const endAt = slotConfig.endAt;

    const buyer = await resolveBuyer(req, firestoreDb);
    const buyerProfile = buyer?.profile || null;
    const guestPhone = normalizeBuyerPhone(guestContact);
    const buyerPhoneHash =
      buyerProfile?.phoneHash ||
      (guestPhone ? hashPhone(guestPhone) : '');

    // Conflict check and write happen in one Firestore transaction so two
    // simultaneous requests for the same slot cannot both succeed.
    const bookingRef = firestoreDb.collection('bookings').doc();
    const nowIso = new Date().toISOString();
    let slotTaken = false;
    await firestoreDb.runTransaction(async (tx) => {
      const existingSnap = await tx.get(
        firestoreDb
          .collection('bookings')
          .where('hostUid', '==', host.uid)
      );
      const conflict = existingSnap.docs
        .map((doc) => doc.data())
        .filter((row) => row.status !== 'cancelled')
        .some(
          (row) =>
            Date.parse(row.startAt) < endAt.getTime() &&
            Date.parse(row.endAt) > startAt.getTime()
        );
      if (conflict) {
        slotTaken = true;
        return;
      }
      tx.set(bookingRef, {
        hostUid: host.uid,
        guestName,
        guestContact,
        guestEmail: isEmail(guestContact) ? guestContact.toLowerCase() : '',
        locale: String(body.locale || 'en').toLowerCase().slice(0, 2),
        note,
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        status: 'pending',
        buyerUid: buyerProfile?.uid || buyerProfile?.id || buyer?.uid || '',
        buyerName: buyerProfile?.displayName || guestName,
        buyerPhoneHash,
        hostName: host.profile.displayName || 'Freelancer',
        hostSlug: host.slug || '',
        source: buyerProfile ? 'web' : 'guest',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    });
    if (slotTaken) return res.status(409).json({ error: 'slot_taken' });
    const created = { id: bookingRef.id };

    try {
      if (messagingService) {
        await sendPushToUser(host.uid, {
          notification: {
            title: 'New booking request',
            body: `${guestName} · ${startAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`,
          },
          data: { type: 'BOOKING_REQUEST', bookingId: created.id },
          android: {
            priority: 'high',
            notification: { channelId: 'livocal_messages', defaultSound: true },
          },
        });
      }
    } catch (pushErr) {
      console.error('[Booking] push failed:', pushErr.message);
    }

    if (isEmail(guestContact)) {
      const template = bookingEmail({
        kind: 'request',
        hostName: host.profile.displayName || 'Freelancer',
        startAt,
        link: publicUrl('/'),
        locale: String(body.locale || 'en'),
      });
      sendEmailOnce({
        firestore: firestoreDb,
        dedupeKey: `booking_request_${created.id}`,
        to: guestContact,
        subject: template.subject,
        html: template.html,
        text: template.text,
        tag: template.tag,
      }).catch(() => {});
    }

    return res.json({
      ok: true,
      id: created.id,
      startAt: startAt.toISOString(),
      endAt: endAt.toISOString(),
    });
  } catch (err) {
    console.error('[Booking] create error:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

// Host app calls this after confirming/cancelling a booking so the buyer
// portal gets an in-app notification without needing a Firestore trigger.
app.post('/api/buyer/booking-status', authenticateRequest, pushLimiter, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  const bookingId = String(req.body?.bookingId || '').trim();
  const status = String(req.body?.status || '').trim();
  const allowedStatuses = [
    'confirmed',
    'cancelled',
    'rescheduled',
    'reschedule_declined',
  ];
  if (!bookingId || !allowedStatuses.includes(status)) {
    return res.status(400).json({ error: 'invalid' });
  }
  try {
    const ref = firestoreDb.collection('bookings').doc(bookingId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'not_found' });
    const booking = snap.data() || {};
    if (booking.hostUid !== req.user.uid) {
      return res.status(403).json({ error: 'forbidden' });
    }
    if (!booking.buyerUid) {
      return res.json({ ok: true, notified: false });
    }
    const requestValue = booking.rescheduleRequestedAt;
    const requestKey =
      status === 'rescheduled' || status === 'reschedule_declined'
        ? !requestValue
          ? ''
          : typeof requestValue === 'string'
            ? requestValue
            : typeof requestValue.toMillis === 'function'
              ? String(requestValue.toMillis())
              : String(requestValue)
        : '';
    const notifyKey = requestKey ? `${status}_${requestKey}` : status;
    if (booking.lastNotifiedKey === notifyKey) {
      return res.json({ ok: true, notified: false, duplicate: true });
    }
    const kind = {
      confirmed: [
        'booking_confirmed',
        'bookingConfirmedTitle',
        'bookingConfirmedBody',
      ],
      cancelled: [
        'booking_cancelled',
        'bookingCancelledTitle',
        'bookingCancelledBody',
      ],
      rescheduled: [
        'booking_rescheduled',
        'rescheduleApprovedTitle',
        'rescheduleApprovedBody',
      ],
      reschedule_declined: [
        'reschedule_declined',
        'rescheduleDeclinedTitle',
        'rescheduleDeclinedBody',
      ],
    }[status];
    await createBuyerNotification(firestoreDb, {
      buyerUid: booking.buyerUid,
      type: kind[0],
      titleKey: kind[1],
      bodyKey: kind[2],
      params: { host: booking.hostName || 'Freelancer' },
      link: `/buyer/bookings/${encodeURIComponent(bookingId)}`,
      dedupeKey: `booking_${bookingId}_${notifyKey}`,
    });
    await ref.set(
      {
        lastNotifiedStatus: status,
        lastNotifiedKey: notifyKey,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    try {
      const contact = booking.buyerUid
        ? await buyerContact(firestoreDb, booking.buyerUid)
        : { email: '', locale: 'en' };
      const recipient = isEmail(booking.guestContact)
        ? booking.guestContact
        : contact.email;
      if (recipient) {
        const emailKind = {
          confirmed: 'confirmed',
          cancelled: 'cancelled',
          rescheduled: 'rescheduled',
          reschedule_declined: 'declined',
        }[status];
        const template = bookingEmail({
          kind: emailKind,
          hostName: booking.hostName || 'Freelancer',
          startAt: booking.startAt,
          link: publicUrl(
            booking.buyerUid
              ? `/buyer/bookings/${encodeURIComponent(bookingId)}`
              : '/buyer/login'
          ),
          locale: booking.locale || contact.locale || 'en',
        });
        sendEmailOnce({
          firestore: firestoreDb,
          dedupeKey: `booking_status_${bookingId}_${notifyKey}`,
          to: recipient,
          subject: template.subject,
          html: template.html,
          text: template.text,
          tag: template.tag,
        }).catch(() => {});
      }
    } catch (emailErr) {
      console.warn('[Buyer] booking email failed:', emailErr.message);
    }

    return res.json({ ok: true, notified: true });
  } catch (err) {
    console.error('[Buyer] booking notification error:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

// ── Buyer web portal ───────────────────────────────────────────────────────
function buyerPortalAvailable(res) {
  if (!BUYER_PORTAL_ENABLED) {
    res.status(404).send('Not found');
    return false;
  }
  if (!firestoreDb) {
    res.status(503).send('unavailable');
    return false;
  }
  return true;
}

const buyerLoginSendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'OTP_RATE_LIMIT', message: 'Too many code requests. Try again later.' },
});
const buyerLoginVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'OTP_RATE_LIMIT', message: 'Too many verification attempts. Try again later.' },
});
const buyerRescheduleLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => req.buyerProfile?.uid || requestClientIp(req),
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'RATE_LIMIT', message: 'Too many reschedule requests. Try again later.' },
});

function resolveBuyerLanguage(req, res, profile = null) {
  const queryLang = String(req.query.lang || '').toLowerCase().slice(0, 2);
  if (queryLang && buyerLang(queryLang) === queryLang) {
    setBuyerLangCookie(req, res, queryLang);
    return queryLang;
  }
  if (profile?.language && buyerLang(profile.language) === profile.language) {
    return profile.language;
  }
  const cookieLang = String(
    readBuyerCookie(req, BUYER_LANG_COOKIE) || ''
  ).toLowerCase().slice(0, 2);
  if (cookieLang && buyerLang(cookieLang) === cookieLang) {
    return cookieLang;
  }
  const accept = String(req.headers['accept-language'] || '').toLowerCase();
  for (const part of accept.split(',')) {
    const code = part.split(';')[0].trim().slice(0, 2);
    if (code && buyerLang(code) === code) return code;
  }
  return 'en';
}

function dateValue(value) {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function dateIso(value) {
  const ms = dateValue(value);
  return ms ? new Date(ms).toISOString() : '';
}

function maskAdminPhone(value) {
  const text = String(value || '').trim();
  return text ? `••••${text.slice(-4)}` : '';
}

async function emailRechargeReceipt({
  uid,
  minutes,
  amount,
  currency = 'BDT',
  method = 'Livocal',
  reference = '',
  trial = false,
  dedupeKey,
}) {
  try {
    const contact = await buyerContact(firestoreDb, uid);
    if (!contact.email) return;
    const template = rechargeReceiptEmail({
      minutes,
      amount,
      currency,
      method,
      reference,
      trial,
      locale: contact.locale,
    });
    await sendEmailOnce({
      firestore: firestoreDb,
      dedupeKey,
      to: contact.email,
      subject: template.subject,
      html: template.html,
      text: template.text,
      tag: template.tag,
    });
  } catch (emailErr) {
    console.warn('[Email] recharge receipt failed:', emailErr.message);
  }
}

async function buyerPageProfile(req) {
  const resolved = await resolveBuyer(req, firestoreDb);
  return resolved?.profile || null;
}

async function requireBuyerPage(req, res, next) {
  try {
    if (!buyerPortalAvailable(res)) return;
    const profile = await buyerPageProfile(req);
    if (!profile) {
      const nextUrl = encodeURIComponent(req.originalUrl || '/buyer');
      return res.redirect(`/buyer/login?next=${nextUrl}`);
    }
    req.buyerProfile = profile;
    req.buyerLang = resolveBuyerLanguage(req, res, profile);
    try {
      profile.unreadNotifications = await countUnreadBuyerNotifications(
        firestoreDb,
        profile.uid || profile.id
      );
    } catch (_) {
      profile.unreadNotifications = 0;
    }
    return next();
  } catch (err) {
    console.error('[Buyer] page auth error:', err.message);
    return res.status(500).send('error');
  }
}

function sendBuyerLoginPage(req, res, options = {}) {
  const csrf = buyerCsrfToken(req, res);
  const lang = options.lang || resolveBuyerLanguage(req, res);
  res.setHeader('Cache-Control', 'no-store');
  return res
    .status(options.status || 200)
    .type('html')
    .send(
      renderBuyerLogin({
        csrf,
        step: options.step || 'phone',
        phone: options.phone || '',
        next: options.next || '',
        error: options.error || '',
        lang,
      })
    );
}

async function hostSnapshot(hostUid) {
  try {
    const snap = await firestoreDb.collection('profiles').doc(hostUid).get();
    if (!snap.exists) return { hostName: 'Freelancer', hostSlug: '' };
    const p = snap.data() || {};
    return {
      hostName: p.displayName || 'Freelancer',
      hostSlug: p.slug || p.username || '',
    };
  } catch (_) {
    return { hostName: 'Freelancer', hostSlug: '' };
  }
}

async function hydrateBookings(rows) {
  const cache = new Map();
  const out = [];
  for (const row of rows) {
    const booking = { ...row };
    if (booking.hostUid) {
      if (!cache.has(booking.hostUid)) {
        cache.set(booking.hostUid, await hostSnapshot(booking.hostUid));
      }
      const host = cache.get(booking.hostUid);
      booking.hostName = booking.hostName || host.hostName;
      booking.hostSlug = booking.hostSlug || host.hostSlug;
    }
    out.push(booking);
  }
  return out;
}

async function listBuyerBookings(uid) {
  const snap = await firestoreDb
    .collection('bookings')
    .where('buyerUid', '==', uid)
    .limit(100)
    .get();
  const rows = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
  rows.sort((a, b) => dateValue(b.startAt) - dateValue(a.startAt));
  return hydrateBookings(rows);
}

async function claimBuyerBookings(profile) {
  // Only OTP-verified phone identity may claim guest bookings. Email is
  // user-editable contact text and must never authorise booking access.
  if (!profile?.phoneHash) return 0;
  const docsById = new Map();
  const snap = await firestoreDb
    .collection('bookings')
    .where('buyerPhoneHash', '==', profile.phoneHash)
    .limit(50)
    .get();
  snap.docs.forEach((doc) => docsById.set(doc.id, doc));
  const batch = firestoreDb.batch();
  let claimed = 0;
  docsById.forEach((doc) => {
    const row = doc.data() || {};
    if (!row.buyerUid || row.buyerUid === profile.uid) {
      batch.set(
        doc.ref,
        {
          buyerUid: profile.uid,
          buyerName: profile.displayName || '',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      claimed += 1;
    }
  });
  if (claimed > 0) await batch.commit();
  return claimed;
}

async function listSavedFreelancers(uid) {
  const snap = await firestoreDb
    .collection('buyers')
    .doc(uid)
    .collection('saved_freelancers')
    .limit(100)
    .get();
  const rows = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
  rows.sort((a, b) => dateValue(b.savedAt) - dateValue(a.savedAt));
  return rows;
}

async function listBuyerReceipts(uid) {
  const rows = [];
  const receiptAmount = (row) =>
    String(row.currency || 'BDT').toUpperCase() === 'BDT'
      ? (row.bdtAmount ?? row.amount)
      : row.amount;
  try {
    const requests = await firestoreDb
      .collection('payment_requests')
      .where('userId', '==', uid)
      .limit(100)
      .get();
    requests.docs.forEach((doc) => {
      const r = doc.data() || {};
      rows.push({
        id: `req_${doc.id}`,
        createdAt: dateIso(r.createdAt),
        label: `Minute pack: ${r.packName || r.packId || 'Minutes'}`,
        reference: doc.id,
        amount: r.amount,
        currency: r.currency || 'BDT',
        status: r.status || 'pending',
      });
    });
  } catch (_) {}

  try {
    const sent = await firestoreDb
      .collection('p2p_payments')
      .where('senderId', '==', uid)
      .limit(100)
      .get();
    sent.docs.forEach((doc) => {
      const r = doc.data() || {};
      rows.push({
        id: `p2p_s_${doc.id}`,
        createdAt: dateIso(r.createdAt),
        label: `Payment sent to ${r.recipientName || 'freelancer'}`,
        reference: doc.id,
        amount: receiptAmount(r),
        currency: r.currency || 'BDT',
        status: r.status || 'pending',
      });
    });
  } catch (_) {}

  try {
    const received = await firestoreDb
      .collection('p2p_payments')
      .where('recipientId', '==', uid)
      .limit(100)
      .get();
    received.docs.forEach((doc) => {
      const r = doc.data() || {};
      rows.push({
        id: `p2p_r_${doc.id}`,
        createdAt: dateIso(r.createdAt),
        label: `Payment received from ${r.senderName || 'client'}`,
        reference: doc.id,
        amount: receiptAmount(r),
        currency: r.currency || 'BDT',
        status: r.status || 'pending',
      });
    });
  } catch (_) {}

  rows.sort((a, b) => dateValue(b.createdAt) - dateValue(a.createdAt));
  return rows;
}

async function listSupportThreads(uid) {
  const snap = await firestoreDb
    .collection('support_threads')
    .where('buyerUid', '==', uid)
    .limit(100)
    .get();
  const rows = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
  rows.sort(
    (a, b) =>
      dateValue(b.lastMessageAt || b.createdAt) -
      dateValue(a.lastMessageAt || a.createdAt)
  );
  return rows;
}

async function supportThreadMessages(threadId) {
  const snap = await firestoreDb
    .collection('support_threads')
    .doc(threadId)
    .collection('messages')
    .limit(200)
    .get();
  const rows = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
  rows.sort((a, b) => dateValue(a.createdAt) - dateValue(b.createdAt));
  return rows;
}

app.use(
  '/buyer-assets',
  express.static(path.join(__dirname, 'public', 'buyer'), { maxAge: '7d' })
);

app.get('/buyer/login', (req, res) => {
  if (!BUYER_PORTAL_ENABLED) return res.status(404).send('Not found');
  const pending = readPendingLogin(readBuyerCookie(req, BUYER_PENDING_COOKIE));
  const next = safeBuyerNext(req.query.next || pending?.next || '');
  if (pending) {
    return sendBuyerLoginPage(req, res, {
      step: 'code',
      phone: pending.phone,
      next,
    });
  }
  return sendBuyerLoginPage(req, res, { step: 'phone', next });
});

app.post('/buyer/login/send', buyerLoginSendLimiter, async (req, res) => {
  if (!buyerPortalAvailable(res)) return;
  if (!verifyBuyerCsrf(req, req.body?.csrf)) {
    return sendBuyerLoginPage(req, res, {
      status: 400,
      error: 'Session expired. Reload and try again.',
      next: safeBuyerNext(req.body?.next),
    });
  }
  const phone = normalizeBuyerPhone(req.body?.phone);
  const next = safeBuyerNext(req.body?.next);
  if (!phone) {
    return sendBuyerLoginPage(req, res, {
      status: 400,
      error: 'Enter a valid phone number with the country code.',
      next,
    });
  }
  try {
    await sendOtp({ firestore: firestoreDb, phone });
    setPendingLoginCookie(
      req,
      res,
      createPendingLogin(phone, next)
    );
    return res.redirect(303, '/buyer/login');
  } catch (err) {
    return sendBuyerLoginPage(req, res, {
      status: err.status || 500,
      error: err.message || 'Could not send the code. Try again.',
      phone,
      next,
    });
  }
});

app.post('/buyer/login/verify', buyerLoginVerifyLimiter, async (req, res) => {
  if (!buyerPortalAvailable(res)) return;
  if (!authService) return res.status(503).send('unavailable');
  if (!verifyBuyerCsrf(req, req.body?.csrf)) {
    return sendBuyerLoginPage(req, res, {
      status: 400,
      error: 'Session expired. Reload and try again.',
      step: 'code',
      next: safeBuyerNext(req.body?.next),
    });
  }
  const pending = readPendingLogin(
    readBuyerCookie(req, BUYER_PENDING_COOKIE)
  );
  if (!pending) {
    return res.redirect(303, '/buyer/login');
  }
  const code = String(req.body?.code || '').trim();
  try {
    const verified = await verifyOtp({
      firestore: firestoreDb,
      auth: authService,
      phone: pending.phone,
      code,
    });
    const profile = await ensureBuyerProfile(firestoreDb, {
      uid: verified.uid,
      phone: pending.phone,
      timezone: String(req.body?.timezone || ''),
      language: String(req.body?.language || ''),
    });
    setBuyerSessionCookie(
      req,
      res,
      createBuyerSession(
        verified.uid,
        profile?.sessionVersion || 1
      )
    );
    clearPendingLoginCookie(req, res);
    const next = safeBuyerNext(req.body?.next || pending.next);
    if (profile && !profile.displayName) {
      return res.redirect(303, '/buyer/profile');
    }
    return res.redirect(303, next);
  } catch (err) {
    return sendBuyerLoginPage(req, res, {
      status: err.status || 400,
      step: 'code',
      phone: pending.phone,
      next: safeBuyerNext(req.body?.next || pending.next),
      error: err.message || 'Invalid or expired code.',
    });
  }
});

app.post('/buyer/logout', async (req, res) => {
  if (!verifyBuyerCsrf(req, req.body?.csrf)) {
    return res.status(400).send('Session expired');
  }
  try {
    if (firestoreDb) {
      const resolved = await resolveBuyer(req, firestoreDb);
      if (resolved?.uid) {
        const currentVersion = Number(
          resolved.profile?.sessionVersion || 1
        );
        await firestoreDb
          .collection('buyers')
          .doc(resolved.uid)
          .set(
            { sessionVersion: currentVersion + 1 },
            { merge: true }
          );
      }
    }
  } catch (err) {
    console.warn('[Buyer] logout session revoke failed:', err.message);
  }
  clearBuyerSessionCookie(req, res);
  clearPendingLoginCookie(req, res);
  return res.redirect(303, '/buyer/login');
});

app.get('/buyer', requireBuyerPage, async (req, res) => {
  try {
    const buyer = req.buyerProfile;
    await claimBuyerBookings(buyer);
    const [bookings, saved, receipts] = await Promise.all([
      listBuyerBookings(buyer.uid),
      listSavedFreelancers(buyer.uid),
      listBuyerReceipts(buyer.uid),
    ]);
    const csrf = buyerCsrfToken(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(
      renderDashboard({ buyer, csrf, bookings, saved, receipts, lang: req.buyerLang })
    );
  } catch (err) {
    console.error('[Buyer] dashboard error:', err.message);
    return res.status(500).send('error');
  }
});

app.get('/buyer/notifications', requireBuyerPage, async (req, res) => {
  try {
    const notifications = await listBuyerNotifications(
      firestoreDb,
      req.buyerProfile.uid
    );
    await markBuyerNotificationsRead(firestoreDb, req.buyerProfile.uid);
    req.buyerProfile.unreadNotifications = 0;
    notifications.forEach((n) => {
      n.read = true;
    });
    const csrf = buyerCsrfToken(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(
      renderNotifications({
        buyer: req.buyerProfile,
        csrf,
        notifications,
        lang: req.buyerLang,
      })
    );
  } catch (err) {
    console.error('[Buyer] notifications error:', err.message);
    return res.status(500).send('error');
  }
});

app.get('/buyer/freelancers', requireBuyerPage, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const snap = await firestoreDb
      .collection('profiles')
      .where('published', '==', true)
      .limit(60)
      .get();
    let profiles = snap.docs.map((doc) => ({
      id: doc.id,
      ...(doc.data() || {}),
    }));
    if (q) {
      profiles = profiles.filter((p) => {
        const haystack = [
          p.displayName,
          p.headline,
          p.bio,
          ...(Array.isArray(p.skills) ? p.skills : []),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });
    }
    const csrf = buyerCsrfToken(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(
      renderFreelancers({
        buyer: req.buyerProfile,
        csrf,
        profiles,
        q: req.query.q || '',
        lang: req.buyerLang,
      })
    );
  } catch (err) {
    console.error('[Buyer] freelancers error:', err.message);
    return res.status(500).send('error');
  }
});

app.get('/buyer/saved', requireBuyerPage, async (req, res) => {
  try {
    const saved = await listSavedFreelancers(req.buyerProfile.uid);
    const csrf = buyerCsrfToken(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(
      renderSaved({ buyer: req.buyerProfile, csrf, saved, lang: req.buyerLang })
    );
  } catch (err) {
    console.error('[Buyer] saved error:', err.message);
    return res.status(500).send('error');
  }
});

app.post('/buyer/saved', requireBuyerPage, buyerWriteLimiter, async (req, res) => {
  if (!verifyBuyerCsrf(req, req.body?.csrf)) {
    return res.status(400).send('Session expired');
  }
  const hostUid = String(req.body?.hostUid || '').trim();
  const slug = String(req.body?.slug || '').trim();
  const action = String(req.body?.action || 'save');
  const redirect = safeBuyerNext(req.body?.redirect || '/buyer/saved');
  if (!hostUid) return res.redirect(303, redirect);
  try {
    const ref = firestoreDb
      .collection('buyers')
      .doc(req.buyerProfile.uid)
      .collection('saved_freelancers')
      .doc(hostUid);
    if (action === 'remove') {
      await ref.delete();
    } else {
      const snap = await firestoreDb.collection('profiles').doc(hostUid).get();
      if (!snap.exists) return res.status(404).send('Not found');
      const p = snap.data() || {};
      if (p.published !== true) return res.status(404).send('Not found');
      await ref.set({
        hostUid,
        slug: p.slug || slug,
        displayName: p.displayName || '',
        headline: p.headline || '',
        avatarUrl: p.avatarUrl || '',
        savedAt: new Date().toISOString(),
      });
    }
    return res.redirect(303, redirect);
  } catch (err) {
    console.error('[Buyer] saved action error:', err.message);
    return res.status(500).send('error');
  }
});

app.get('/buyer/bookings', requireBuyerPage, async (req, res) => {
  try {
    await claimBuyerBookings(req.buyerProfile);
    const bookings = await listBuyerBookings(req.buyerProfile.uid);
    const csrf = buyerCsrfToken(req, res);
    const message =
      String(req.query.claimed || '') === '1'
        ? 'Guest bookings matched to your phone were claimed.'
        : '';
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(
      renderBookings({ buyer: req.buyerProfile, csrf, bookings, message, lang: req.buyerLang })
    );
  } catch (err) {
    console.error('[Buyer] bookings error:', err.message);
    return res.status(500).send('error');
  }
});

app.post('/buyer/bookings/claim', requireBuyerPage, buyerWriteLimiter, async (req, res) => {
  if (!verifyBuyerCsrf(req, req.body?.csrf)) {
    return res.status(400).send('Session expired');
  }
  try {
    await claimBuyerBookings(req.buyerProfile);
    return res.redirect(303, '/buyer/bookings?claimed=1');
  } catch (err) {
    console.error('[Buyer] claim error:', err.message);
    return res.status(500).send('error');
  }
});

app.get('/buyer/bookings/:id', requireBuyerPage, async (req, res) => {
  try {
    const snap = await firestoreDb
      .collection('bookings')
      .doc(String(req.params.id))
      .get();
    if (!snap.exists) return res.status(404).send('Not found');
    const booking = { id: snap.id, ...(snap.data() || {}) };
    if (booking.buyerUid !== req.buyerProfile.uid) {
      return res.status(404).send('Not found');
    }
    const [hydrated] = await hydrateBookings([booking]);
    const csrf = buyerCsrfToken(req, res);
    const errorKey = String(req.query.error || '');
    const message =
      String(req.query.rescheduled || '') === '1'
        ? buyerT(req.buyerLang, 'rescheduleRequestSent')
        : String(req.query.reschedule_cancelled || '') === '1'
          ? buyerT(req.buyerLang, 'rescheduleRequestCancelled')
          : errorKey
            ? buyerT(req.buyerLang, errorKey)
            : '';
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(
      renderBookingDetail({
        buyer: req.buyerProfile,
        csrf,
        booking: hydrated,
        message,
        lang: req.buyerLang,
      })
    );
  } catch (err) {
    console.error('[Buyer] booking detail error:', err.message);
    return res.status(500).send('error');
  }
});

app.post('/buyer/bookings/:id/cancel', requireBuyerPage, buyerWriteLimiter, async (req, res) => {
  if (!verifyBuyerCsrf(req, req.body?.csrf)) {
    return res.status(400).send('Session expired');
  }
  try {
    const ref = firestoreDb.collection('bookings').doc(String(req.params.id));
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).send('Not found');
    const booking = snap.data() || {};
    if (booking.buyerUid !== req.buyerProfile.uid) {
      return res.status(404).send('Not found');
    }
    if (booking.status !== 'cancelled') {
      const nowIso = new Date().toISOString();
      await ref.set(
        {
          status: 'cancelled',
          cancelledBy: 'buyer',
          cancelledAt: nowIso,
          rescheduleStatus: 'withdrawn',
          rescheduleResolvedAt: nowIso,
          rescheduleResolvedBy: 'buyer',
          requestedStartAt: FieldValue.delete(),
          requestedEndAt: FieldValue.delete(),
          rescheduleNote: FieldValue.delete(),
          updatedAt: nowIso,
        },
        { merge: true }
      );

      // A cancelled booking frees a slot, so tell the host even when the app
      // is backgrounded instead of waiting for the next inbox refresh.
      try {
        if (messagingService && booking.hostUid) {
          await sendPushToUser(booking.hostUid, {
            notification: {
              title: 'Booking cancelled',
              body: `${booking.buyerName || 'A buyer'} cancelled the booking.`,
            },
            data: {
              type: 'BOOKING_CANCELLED',
              bookingId: String(req.params.id),
            },
            android: { priority: 'high' },
          });
        }
      } catch (pushErr) {
        console.warn('[Buyer] cancel push failed:', pushErr.message);
      }
    }
    return res.redirect(303, `/buyer/bookings/${encodeURIComponent(req.params.id)}`);
  } catch (err) {
    console.error('[Buyer] cancel error:', err.message);
    return res.status(500).send('error');
  }
});

function buyerRescheduleErrorKey(reason) {
  return (
    {
      invalid_time: 'rescheduleInvalidTime',
      too_soon: 'rescheduleTooSoon',
      slot_taken: 'slotTaken',
      cancelled: 'bookingCancelledTitle',
      pending: 'rescheduleAlreadyPending',
      past: 'reschedulePast',
      duration: 'rescheduleInvalidTime',
    }[reason] || 'rescheduleInvalidTime'
  );
}

app.post(
  '/buyer/bookings/:id/reschedule',
  requireBuyerPage,
  buyerRescheduleLimiter,
  async (req, res) => {
    if (!verifyBuyerCsrf(req, req.body?.csrf)) {
      return res.status(400).send('Session expired');
    }
    try {
      const ref = firestoreDb
        .collection('bookings')
        .doc(String(req.params.id));
      const timezone = safeTimeZone(req.buyerProfile.timezone);
      const start = zonedWallTimeToUtc(
        req.body?.newDate,
        req.body?.newTime,
        timezone
      );
      const nowIso = new Date().toISOString();
      let outcome = { status: 'not_found' };

      // Re-read booking and host conflicts inside one transaction so a
      // reschedule request cannot race another request/booking into the slot.
      await firestoreDb.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) {
          outcome = { status: 'not_found' };
          return;
        }
        const booking = { id: snap.id, ...(snap.data() || {}) };
        if (booking.buyerUid !== req.buyerProfile.uid) {
          outcome = { status: 'not_found' };
          return;
        }
        const originalStart =
          booking.startAt?.toMillis?.() ?? new Date(booking.startAt).getTime();
        const originalEnd =
          booking.endAt?.toMillis?.() ?? new Date(booking.endAt).getTime();
        const duration =
          Math.max(0, originalEnd - originalStart) || 60 * 60 * 1000;
        const end = start ? new Date(start.getTime() + duration) : null;

        let conflicts = [];
        if (booking.hostUid) {
          const conflictSnap = await tx.get(
            firestoreDb
              .collection('bookings')
              .where('hostUid', '==', booking.hostUid)
          );
          conflicts = conflictSnap.docs.map((doc) => ({
            id: doc.id,
            ...(doc.data() || {}),
          }));
        }

        const check = validateReschedule({
          booking,
          requestedStartAt: start,
          requestedEndAt: end,
          conflicts,
        });
        if (!check.ok) {
          outcome = { status: 'invalid', reason: check.reason };
          return;
        }

        tx.set(
          ref,
          {
            rescheduleStatus: 'pending',
            requestedStartAt: start.toISOString(),
            requestedEndAt: end.toISOString(),
            rescheduleNote: String(req.body?.note || '').trim().slice(0, 300),
            rescheduleRequestedAt: nowIso,
            rescheduleRequestedBy: 'buyer',
            updatedAt: nowIso,
          },
          { merge: true }
        );
        outcome = {
          status: 'ok',
          bookingId: booking.id,
          hostUid: booking.hostUid || '',
        };
      });

      if (outcome.status === 'not_found') return res.status(404).send('Not found');
      if (outcome.status === 'invalid') {
        return res.redirect(
          303,
          `/buyer/bookings/${encodeURIComponent(
            req.params.id
          )}?error=${buyerRescheduleErrorKey(outcome.reason)}`
        );
      }
      const bookingId = outcome.bookingId;
      const hostUid = outcome.hostUid;

      // Alert the host even when the app is backgrounded; the bookings screen
      // also live-refreshes through Firestore when it is open.
      try {
        if (messagingService && hostUid) {
          await sendPushToUser(hostUid, {
            notification: {
              title: 'New reschedule request',
              body: 'A buyer requested a new time for a booking.',
            },
            data: {
              type: 'RESCHEDULE_REQUEST',
              bookingId,
            },
            android: { priority: 'high' },
          });
        }
      } catch (pushErr) {
        console.warn('[Buyer] reschedule push failed:', pushErr.message);
      }

      return res.redirect(
        303,
        `/buyer/bookings/${encodeURIComponent(bookingId)}?rescheduled=1`
      );
    } catch (err) {
      console.error('[Buyer] reschedule error:', err.message);
      return res.status(500).send('error');
    }
  }
);

app.post(
  '/buyer/bookings/:id/reschedule/cancel',
  requireBuyerPage,
  buyerRescheduleLimiter,
  async (req, res) => {
    if (!verifyBuyerCsrf(req, req.body?.csrf)) {
      return res.status(400).send('Session expired');
    }
    try {
      const ref = firestoreDb
        .collection('bookings')
        .doc(String(req.params.id));
      const snap = await ref.get();
      if (!snap.exists) return res.status(404).send('Not found');
      const booking = snap.data() || {};
      if (booking.buyerUid !== req.buyerProfile.uid) {
        return res.status(404).send('Not found');
      }
      if (booking.rescheduleStatus === 'pending') {
        const nowIso = new Date().toISOString();
        await ref.set(
          {
            rescheduleStatus: 'withdrawn',
            rescheduleResolvedAt: nowIso,
            rescheduleResolvedBy: 'buyer',
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }
      return res.redirect(
        303,
        `/buyer/bookings/${encodeURIComponent(
          req.params.id
        )}?reschedule_cancelled=1`
      );
    } catch (err) {
      console.error('[Buyer] reschedule cancel error:', err.message);
      return res.status(500).send('error');
    }
  }
);

app.get('/buyer/calls', requireBuyerPage, async (req, res) => {
  try {
    const calls = await listBuyerCalls(firestoreDb, req.buyerProfile.uid);
    const csrf = buyerCsrfToken(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(
      renderCalls({
        buyer: req.buyerProfile,
        csrf,
        calls,
        lang: req.buyerLang,
      })
    );
  } catch (err) {
    console.error('[Buyer] calls error:', err.message);
    return res.status(500).send('error');
  }
});

app.get('/buyer/receipts', requireBuyerPage, async (req, res) => {
  try {
    const receipts = await listBuyerReceipts(req.buyerProfile.uid);
    const csrf = buyerCsrfToken(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(
      renderReceipts({ buyer: req.buyerProfile, csrf, receipts, lang: req.buyerLang })
    );
  } catch (err) {
    console.error('[Buyer] receipts error:', err.message);
    return res.status(500).send('error');
  }
});

app.get('/buyer/support', requireBuyerPage, async (req, res) => {
  try {
    const threads = await listSupportThreads(req.buyerProfile.uid);
    const csrf = buyerCsrfToken(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(
      renderSupport({ buyer: req.buyerProfile, csrf, threads, lang: req.buyerLang })
    );
  } catch (err) {
    console.error('[Buyer] support error:', err.message);
    return res.status(500).send('error');
  }
});

app.post('/buyer/support', requireBuyerPage, buyerSupportLimiter, async (req, res) => {
  if (!verifyBuyerCsrf(req, req.body?.csrf)) {
    return res.status(400).send('Session expired');
  }
  const subject = String(req.body?.subject || '').trim().slice(0, 120);
  const category = String(req.body?.category || 'other').trim().slice(0, 30);
  const message = String(req.body?.message || '').trim().slice(0, 4000);
  if (!subject || !message) {
    return res.status(400).send('Subject and message are required');
  }
  try {
    const threadRef = await firestoreDb.collection('support_threads').add({
      buyerUid: req.buyerProfile.uid,
      buyerName: req.buyerProfile.displayName || '',
      locale: req.buyerLang || 'en',
      subject,
      category,
      status: 'waiting_admin',
      createdAt: new Date().toISOString(),
      lastMessageAt: new Date().toISOString(),
    });
    await threadRef.collection('messages').add({
      senderUid: req.buyerProfile.uid,
      senderRole: 'buyer',
      body: message,
      createdAt: new Date().toISOString(),
    });
    return res.redirect(303, `/buyer/support/${threadRef.id}`);
  } catch (err) {
    console.error('[Buyer] support create error:', err.message);
    return res.status(500).send('error');
  }
});

app.get('/buyer/support/:id', requireBuyerPage, async (req, res) => {
  try {
    const ref = firestoreDb.collection('support_threads').doc(String(req.params.id));
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).send('Not found');
    const thread = { id: snap.id, ...(snap.data() || {}) };
    if (thread.buyerUid !== req.buyerProfile.uid) {
      return res.status(404).send('Not found');
    }
    const messages = await supportThreadMessages(thread.id);
    const csrf = buyerCsrfToken(req, res);
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(
      renderSupportThread({
        buyer: req.buyerProfile,
        csrf,
        thread,
        messages,
        lang: req.buyerLang,
      })
    );
  } catch (err) {
    console.error('[Buyer] support thread error:', err.message);
    return res.status(500).send('error');
  }
});

app.post('/buyer/support/:id/messages', requireBuyerPage, buyerSupportLimiter, async (req, res) => {
  if (!verifyBuyerCsrf(req, req.body?.csrf)) {
    return res.status(400).send('Session expired');
  }
  const body = String(req.body?.message || '').trim().slice(0, 4000);
  if (!body) return res.status(400).send('Message is required');
  try {
    const ref = firestoreDb.collection('support_threads').doc(String(req.params.id));
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).send('Not found');
    const thread = snap.data() || {};
    if (thread.buyerUid !== req.buyerProfile.uid) {
      return res.status(404).send('Not found');
    }
    await ref.collection('messages').add({
      senderUid: req.buyerProfile.uid,
      senderRole: 'buyer',
      body,
      createdAt: new Date().toISOString(),
    });
    await ref.set(
      {
        status: 'waiting_admin',
        lastMessageAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return res.redirect(303, `/buyer/support/${encodeURIComponent(req.params.id)}`);
  } catch (err) {
    console.error('[Buyer] support reply error:', err.message);
    return res.status(500).send('error');
  }
});

app.get('/buyer/profile', requireBuyerPage, async (req, res) => {
  const csrf = buyerCsrfToken(req, res);
  res.setHeader('Cache-Control', 'no-store');
  return res.type('html').send(
    renderBuyerProfile({ buyer: req.buyerProfile, csrf, lang: req.buyerLang })
  );
});

app.post('/buyer/profile', requireBuyerPage, buyerWriteLimiter, async (req, res) => {
  if (!verifyBuyerCsrf(req, req.body?.csrf)) {
    return res.status(400).send('Session expired');
  }
  const displayName = String(req.body?.displayName || '').trim().slice(0, 80);
  const language = buyerLang(String(req.body?.language || 'bn'));
  const timezone = String(req.body?.timezone || '').trim().slice(0, 64);
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
  if (!displayName) {
    return res.status(400).send('Display name is required');
  }
  if (/[<>]/.test(displayName)) {
    return res.status(400).send('Display name contains unsupported characters');
  }
  if (email && !isEmail(email)) {
    return res.status(400).send('Enter a valid email address');
  }
  try {
    await firestoreDb
      .collection('buyers')
      .doc(req.buyerProfile.uid)
      .set(
        {
          displayName,
          language,
          timezone: timezone || 'Asia/Dhaka',
          email,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    return res.redirect(303, '/buyer/profile');
  } catch (err) {
    console.error('[Buyer] profile update error:', err.message);
    return res.status(500).send('error');
  }
});

// Public invoice view: no login, no Storage. Print/Save as PDF in the browser.
app.get('/i/:token', async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  setNonceCsp(res);
  const nonce = res.locals.cspNonce || '';
  const token = String(req.params.token || '').trim();
  if (!/^[a-z0-9]{16,40}$/.test(token)) return res.status(404).send('Not found');
  try {
    const doc = await firestoreDb.collection('public_invoices').doc(token).get();
    if (!doc.exists) return res.status(404).send('Not found');
    const inv = doc.data() || {};
    const esc = (value) =>
      String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const currency = esc(inv.currency || 'USD');
    const money = (value) =>
      `${currency} ${(Number(value) || 0).toFixed(2)}`;
    const items = (Array.isArray(inv.items) ? inv.items : [])
      .map(
        (item) => `<tr>
          <td>${esc(item.description || '')}</td>
          <td class="num">${esc(item.qty ?? '')}</td>
          <td class="num">${money(item.rate)}</td>
          <td class="num">${money((Number(item.qty) || 0) * (Number(item.rate) || 0))}</td>
        </tr>`
      )
      .join('');
    const due = inv.dueDate
      ? new Date(inv.dueDate).toLocaleDateString('en-GB')
      : '';
    const status = String(inv.status || 'sent');
    const subtotal = (Array.isArray(inv.items) ? inv.items : []).reduce(
      (sum, item) =>
        sum + (Number(item.qty) || 0) * (Number(item.rate) || 0),
      0
    );

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>${esc(inv.number || 'Invoice')} — ${esc(inv.ownerName || 'Livocal')}</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#eef2f7;color:#0b1220;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Bengali',sans-serif;line-height:1.55}
  .sheet{max-width:760px;margin:24px auto;background:#fff;border-radius:14px;padding:32px;box-shadow:0 12px 40px rgba(15,40,70,.12)}
  .top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
  h1{font-size:24px;margin:0;color:#0f766e;letter-spacing:-.3px}
  .muted{color:#64748b;font-size:12px}
  .badge{display:inline-block;padding:4px 10px;border-radius:999px;font-size:10px;font-weight:800;text-transform:uppercase;border:1px solid #cbd5e1;background:#f8fafc}
  .parties{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:22px 0}
  table{width:100%;border-collapse:collapse;margin-top:8px}
  th,td{padding:9px 8px;border-bottom:1px solid #e2e8f0;font-size:12.5px;text-align:left}
  th{font-size:10px;letter-spacing:.07em;text-transform:uppercase;color:#64748b}
  .num{text-align:right}
  .totals{margin-left:auto;width:260px;margin-top:14px}
  .totals .row{display:flex;justify-content:space-between;padding:4px 0;font-size:12.5px}
  .totals .grand{border-top:1px solid #cbd5e1;margin-top:6px;padding-top:8px;font-weight:800;font-size:15px;color:#0f766e}
  .notes{margin-top:18px;font-size:12px;color:#475569}
  .actions{margin-top:22px;display:flex;gap:10px}
  .btn{padding:10px 16px;border-radius:10px;border:0;background:#0f9d76;color:#fff;font-weight:800;font-size:12.5px;cursor:pointer;text-decoration:none}
  footer{margin-top:24px;text-align:center;color:#94a3b8;font-size:10.5px}
  @media(max-width:600px){.sheet{margin:10px;padding:20px}.parties{grid-template-columns:1fr}.totals{width:100%}}
  @media print{body{background:#fff}.sheet{box-shadow:none;margin:0;border-radius:0;padding:0}.actions{display:none}}
</style>
</head>
<body>
<div class="sheet">
  <div class="top">
    <div>
      <h1>INVOICE</h1>
      <div class="muted">${esc(inv.number || '')}</div>
    </div>
    <div style="text-align:right">
      <span class="badge">${esc(status)}</span>
      ${due ? `<div class="muted" style="margin-top:6px">Due ${esc(due)}</div>` : ''}
    </div>
  </div>

  <div class="parties">
    <div>
      <div class="muted">From</div>
      <strong>${esc(inv.ownerName || 'Freelancer')}</strong>
      <div class="muted">Livocal</div>
    </div>
    <div>
      <div class="muted">Bill to</div>
      <strong>${esc(inv.clientName || 'Client')}</strong>
    </div>
  </div>

  <table>
    <thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead>
    <tbody>${items}</tbody>
  </table>

  <div class="totals">
    <div class="row"><span>Subtotal</span><span>${money(subtotal)}</span></div>
    ${Number(inv.taxPct) > 0 ? `<div class="row"><span>Tax ${esc(inv.taxPct)}%</span><span>${money(subtotal * Number(inv.taxPct) / 100)}</span></div>` : ''}
    ${Number(inv.discount) > 0 ? `<div class="row"><span>Discount</span><span>- ${money(inv.discount)}</span></div>` : ''}
    <div class="row grand"><span>Total</span><span>${money(inv.total)}</span></div>
  </div>

  ${inv.notes ? `<div class="notes"><strong>Notes:</strong> ${esc(inv.notes)}</div>` : ''}

  <div class="actions">
    <button class="btn" type="button" data-print>Print / Save PDF</button>
  </div>
  <footer>Powered by Livocal · live voice translation for freelancers</footer>
</div>
<script nonce="${esc(nonce)}">
  document.querySelectorAll('[data-print]').forEach(function (button) {
    button.addEventListener('click', function () { window.print(); });
  });
</script>
</body>
</html>`);
  } catch (err) {
    console.error('[Invoice] page error:', err.message);
    return res.status(500).send('error');
  }
});

// Public proposal view (share link, no login).
app.get('/pr/:token', async (req, res) => {
  if (!firestoreDb) return res.status(503).send('unavailable');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  setNonceCsp(res);
  const nonce = res.locals.cspNonce || '';
  const token = String(req.params.token || '').trim();
  if (!/^[a-z0-9]{16,40}$/.test(token)) return res.status(404).send('Not found');
  try {
    const doc = await firestoreDb.collection('public_proposals').doc(token).get();
    if (!doc.exists) return res.status(404).send('Not found');
    const p = doc.data() || {};
    const esc = (value) =>
      String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const section = (title, body) =>
      body
        ? `<section><h2>${esc(title)}</h2><p>${esc(body).replace(/\n/g, '<br>')}</p></section>`
        : '';

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Proposal — ${esc(p.ownerName || 'Freelancer')}</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#eef2f7;color:#0b1220;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Bengali',sans-serif;line-height:1.6}
  .sheet{max-width:780px;margin:24px auto;background:#fff;border-radius:14px;padding:34px;box-shadow:0 12px 40px rgba(15,40,70,.12)}
  .top{display:flex;justify-content:space-between;gap:14px;align-items:flex-start;border-bottom:2px solid #0f766e;padding-bottom:14px}
  h1{font-size:22px;margin:0;color:#0f766e}
  .muted{color:#64748b;font-size:12px}
  h2{font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#0f766e;margin:18px 0 6px}
  p{margin:0;font-size:13px}
  section{border-bottom:1px solid #e2e8f0;padding-bottom:12px}
  .actions{margin:16px 0}
  .btn{border:0;background:#0f9d76;color:#fff;border-radius:10px;padding:10px 16px;font-weight:800;font-size:12.5px;cursor:pointer}
  footer{margin-top:20px;text-align:center;color:#94a3b8;font-size:10.5px}
  @media(max-width:600px){.sheet{margin:10px;padding:20px}}
  @media print{body{background:#fff}.sheet{box-shadow:none;margin:0;border-radius:0;padding:0}.actions{display:none}}
</style>
</head>
<body>
<div class="sheet">
  <div class="actions"><button class="btn" type="button" data-print>Print / Save PDF</button></div>
  <div class="top">
    <div>
      <h1>${esc(p.headline || 'Proposal')}</h1>
      <div class="muted">Prepared for ${esc(p.clientName || 'Client')}</div>
    </div>
    <div class="muted" style="text-align:right">${esc(p.ownerName || 'Freelancer')}</div>
  </div>
  ${section('Scope', p.scope)}
  ${section('Timeline', p.timeline)}
  ${section('Price', p.price)}
  ${section('Terms', p.terms)}
  <footer>Powered by Livocal · live voice translation for freelancers</footer>
</div>
<script nonce="${esc(nonce)}">
  document.querySelectorAll('[data-print]').forEach(function (button) {
    button.addEventListener('click', function () { window.print(); });
  });
</script>
</body>
</html>`);
  } catch (err) {
    console.error('[Proposal] page error:', err.message);
    return res.status(500).send('error');
  }
});

// Daily booking digest (free GitHub Actions cron calls this with a secret).
app.post('/api/digest/run', async (req, res) => {
  const secret = process.env.DIGEST_SECRET || '';
  if (!secret) return res.status(503).json({ error: 'digest_disabled' });
  if (req.headers['x-digest-key'] !== secret) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  if (!firestoreDb || !messagingService) {
    return res.status(503).json({ error: 'unavailable' });
  }

  try {
    const dateKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const start = new Date(`${dateKey}T00:00:00+06:00`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

    const snap = await firestoreDb
      .collection('bookings')
      .where('startAt', '>=', start.toISOString())
      .get();
    const today = snap.docs
      .map((doc) => doc.data())
      .filter(
        (row) =>
          row.status !== 'cancelled' &&
          Date.parse(row.startAt) < end.getTime()
      );

    const byHost = new Map();
    for (const row of today) {
      const list = byHost.get(row.hostUid) || [];
      list.push(row);
      byHost.set(row.hostUid, list);
    }

    let sent = 0;
    for (const [hostUid, rows] of byHost.entries()) {
      try {
        const first = rows
          .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0];
        const time = new Date(first.startAt).toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'Asia/Dhaka',
        });
        const result = await sendPushToUser(hostUid, {
          notification: {
            title: `Today: ${rows.length} booking${rows.length > 1 ? 's' : ''}`,
            body: `${first.guestName || 'Guest'} at ${time}`,
          },
          data: { type: 'DAILY_DIGEST' },
          android: {
            priority: 'high',
            notification: { channelId: 'livocal_messages', defaultSound: true },
          },
        });
        if (result) sent += 1;
      } catch (pushErr) {
        console.error('[Digest] push failed:', pushErr.message);
      }
    }

    return res.json({ ok: true, bookings: today.length, hosts: sent });
  } catch (err) {
    console.error('[Digest] error:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

// ── Ops: deploy Firestore rules from the repo ──────────────────────────────
// Uses the relay's existing Firebase service account, so production rules can
// be updated without a separate GitHub/GCP secret. Protected by a dedicated
// RULES_DEPLOY_SECRET (falls back to DIGEST_SECRET) and logged to admin_audit.
const RULES_DEPLOY_SECRET = (
  process.env.RULES_DEPLOY_SECRET ||
  process.env.DIGEST_SECRET ||
  ''
).trim();

function safeEqualSecret(provided, expected) {
  const a = Buffer.from(String(provided || ''));
  const b = Buffer.from(String(expected || ''));
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

app.post('/api/ops/deploy-rules', apiLimiter, async (req, res) => {
  if (!RULES_DEPLOY_SECRET) {
    return res.status(503).json({ error: 'rules_deploy_disabled' });
  }
  if (!safeEqualSecret(req.headers['x-deploy-key'], RULES_DEPLOY_SECRET)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  if (!serviceAccount) {
    return res.status(503).json({ error: 'firebase_credentials_missing' });
  }

  let rulesContent = '';
  if (typeof req.body?.rules === 'string' && req.body.rules.trim()) {
    rulesContent = req.body.rules;
  } else {
    try {
      rulesContent = fs.readFileSync(
        path.resolve(__dirname, '..', 'firestore.rules'),
        'utf8'
      );
    } catch (readErr) {
      console.error('[RulesDeploy] read failed:', readErr.message);
      return res.status(500).json({ error: 'rules_file_missing' });
    }
  }

  try {
    const result = await deployFirestoreRules({
      serviceAccount,
      rulesContent,
      projectId: process.env.FIREBASE_PROJECT_ID || '',
    });
    logAdminAuthEvent(req, 'rules_deploy', 'success');
    console.log(
      `[RulesDeploy] released ${result.rulesetName} for ${result.project} at ${result.updateTime}`
    );
    return res.json({
      ok: true,
      project: result.project,
      ruleset: result.rulesetName,
      updateTime: result.updateTime,
    });
  } catch (err) {
    logAdminAuthEvent(req, 'rules_deploy', 'failed');
    console.error(
      '[RulesDeploy] failed:',
      err?.response?.data ? JSON.stringify(err.response.data).slice(0, 500) : err.message
    );
    const safeCodes = new Set([
      'FIREBASE_CREDENTIALS_MISSING',
      'INVALID_RULES_CONTENT',
      'RULES_TOO_LARGE',
      'RULESET_CREATE_FAILED',
    ]);
    return res.status(502).json({
      error: 'rules_deploy_failed',
      code: safeCodes.has(err.message) ? err.message : 'upstream_error',
    });
  }
});

// Start a managed Firestore export into the private storage bucket. Uses the
// same ops key as rules deployment (RULES_DEPLOY_SECRET or DIGEST_SECRET).
app.post('/api/ops/backup', apiLimiter, async (req, res) => {
  if (!RULES_DEPLOY_SECRET) {
    return res.status(503).json({ error: 'backup_disabled' });
  }
  if (!safeEqualSecret(req.headers['x-deploy-key'], RULES_DEPLOY_SECRET)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  if (!serviceAccount) {
    return res.status(503).json({ error: 'firebase_credentials_missing' });
  }
  if (!firestoreDb) {
    return res.status(503).json({ error: 'firestore_unavailable' });
  }

  const statusRef = firestoreDb
    .collection('system_config')
    .doc('firestore_backup');
  try {
    const statusSnap = await statusRef.get();
    const status = statusSnap.exists ? statusSnap.data() || {} : {};
    const skipReason = backupSkipReason(status, Date.now());
    if (skipReason) {
      return res.json({
        ok: true,
        skipped: true,
        reason: skipReason,
        last: {
          status: status.status || '',
          startedAt: status.startedAt || '',
          completedAt: status.completedAt || '',
          prefix: status.prefix || '',
        },
      });
    }
  } catch (statusErr) {
    console.warn('[Backup] status read failed:', statusErr.message);
  }

  let started;
  try {
    started = await startFirestoreExport({
      serviceAccount,
      bucket: process.env.FIRESTORE_BACKUP_BUCKET || '',
    });
  } catch (err) {
    const detail = err?.response?.data?.error || {};
    console.error(
      '[Backup] start failed:',
      err?.response?.data ? JSON.stringify(err.response.data).slice(0, 500) : err.message
    );
    await statusRef
      .set(
        {
          status: 'failed',
          error: 'start_failed',
          failedAt: new Date().toISOString(),
        },
        { merge: true }
      )
      .catch(() => {});
    return res.status(502).json({
      error: 'backup_start_failed',
      code: String(err.message || '').slice(0, 120),
      googleStatus: String(detail.status || '').slice(0, 80),
      reason: String(detail.message || '').slice(0, 240),
    });
  }

  const { project, bucket, prefix, operation, client } = started;
  await statusRef
    .set(
      {
        status: 'running',
        project,
        bucket,
        prefix,
        operation,
        startedAt: new Date().toISOString(),
        completedAt: '',
        error: '',
      },
      { merge: true }
    )
    .catch(() => {});

  // Finish in the background; the export itself continues even if this
  // instance is recycled, and a later run can inspect the operation.
  void (async () => {
    try {
      const result = await waitForFirestoreExport({ client, operation });
      await statusRef.set(
        {
          status: result.error ? 'failed' : 'completed',
          completedAt: new Date().toISOString(),
          error: result.error || '',
        },
        { merge: true }
      );
      console.log(
        `[Backup] export ${operation} finished: ${result.error || 'ok'}`
      );
    } catch (err) {
      console.error('[Backup] poll failed:', err.message);
      await statusRef
        .set(
          {
            status: 'failed',
            error: 'poll_failed',
            completedAt: new Date().toISOString(),
          },
          { merge: true }
        )
        .catch(() => {});
    }
  })();

  return res.json({
    ok: true,
    project,
    bucket,
    prefix,
    operation,
    status: 'running',
  });
});

app.post('/api/ops/deploy-storage-rules', apiLimiter, async (req, res) => {
  if (!RULES_DEPLOY_SECRET) {
    return res.status(503).json({ error: 'rules_deploy_disabled' });
  }
  if (!safeEqualSecret(req.headers['x-deploy-key'], RULES_DEPLOY_SECRET)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  if (!serviceAccount) {
    return res.status(503).json({ error: 'firebase_credentials_missing' });
  }

  let rulesContent = '';
  if (typeof req.body?.storageRules === 'string' && req.body.storageRules.trim()) {
    rulesContent = req.body.storageRules;
  } else {
    try {
      rulesContent = fs.readFileSync(
        path.resolve(__dirname, '..', 'storage.rules'),
        'utf8'
      );
    } catch (readErr) {
      console.error('[StorageRulesDeploy] read failed:', readErr.message);
      return res.status(500).json({ error: 'rules_file_missing' });
    }
  }

  try {
    const result = await deployStorageRules({
      serviceAccount,
      rulesContent,
      projectId: process.env.FIREBASE_PROJECT_ID || '',
      bucket: process.env.FIREBASE_STORAGE_BUCKET || '',
    });
    logAdminAuthEvent(req, 'storage_rules_deploy', 'success');
    console.log(
      `[StorageRulesDeploy] released ${result.rulesetName} for ${result.bucket}`
    );
    return res.json({
      ok: true,
      project: result.project,
      bucket: result.bucket,
      ruleset: result.rulesetName,
      updateTime: result.updateTime,
    });
  } catch (err) {
    logAdminAuthEvent(req, 'storage_rules_deploy', 'failed');
    console.error(
      '[StorageRulesDeploy] failed:',
      err?.response?.data ? JSON.stringify(err.response.data).slice(0, 500) : err.message
    );
    return res.status(502).json({
      error: 'storage_rules_deploy_failed',
      code: String(err.message || '').slice(0, 120),
      googleStatus: String(err?.response?.data?.error?.status || '').slice(0, 80),
      reason: String(err?.response?.data?.error?.message || '').slice(0, 240),
    });
  }
});

app.post('/api/ops/enable-ttl', apiLimiter, async (req, res) => {
  if (!RULES_DEPLOY_SECRET) {
    return res.status(503).json({ error: 'ops_disabled' });
  }
  if (!safeEqualSecret(req.headers['x-deploy-key'], RULES_DEPLOY_SECRET)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  if (!serviceAccount) {
    return res.status(503).json({ error: 'firebase_credentials_missing' });
  }
  try {
    const result = await enableFirestoreTtl({
      serviceAccount,
      projectId: process.env.FIREBASE_PROJECT_ID || '',
    });
    logAdminAuthEvent(req, 'ttl_enable', 'success');
    const failed = result.results.filter((row) => !row.ok);
    return res.status(failed.length ? 502 : 200).json({
      ok: failed.length === 0,
      ...result,
    });
  } catch (err) {
    logAdminAuthEvent(req, 'ttl_enable', 'failed');
    console.error('[TTL] failed:', err.message);
    return res.status(502).json({
      error: 'ttl_enable_failed',
      code: String(err.message || '').slice(0, 120),
    });
  }
});

// Hosted Public Terms of Service Page for Google Play & App Store Compliance
app.get(['/terms-of-service', '/terms'], (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  setPublicCsp(res);
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Livocal - Terms of Service | সেবার শর্তাবলী</title>
  <link rel="stylesheet" href="/site/brand.css?v=${PUBLIC_ASSET_VERSION}">
</head>
<body class="pub legal-page">
  <header class="legal-head">
    <a class="pub-brand" href="/" aria-label="Livocal">
      <img src="/site/logo.svg?v=${PUBLIC_ASSET_VERSION}" alt="" width="30" height="30">
      <span>Li<em>vocal</em></span>
    </a>
    <h1 style="margin-top:20px">Terms of Service</h1>
    <div class="sub">Livocal · Last updated: 25 November 2026</div>
  </header>
  <main id="main">
    <section>
      <h2>1. Acceptance</h2>
      <p>By creating an account or using Livocal you agree to these terms. If you do not agree, please do not use the app.</p>
    </section>
    <section>
      <h2>2. What Livocal does</h2>
      <p>Livocal provides messaging, voice calls and real-time AI speech translation. Translation is generated automatically by third-party AI models and may contain mistakes, especially with names, numbers, accents and technical terms. Always confirm critical information yourself.</p>
    </section>
    <section>
      <h2>3. Accounts</h2>
      <ul>
        <li>You must be at least 13 years old (or the minimum age in your country).</li>
        <li>Keep your phone number and verification codes private.</li>
        <li>You are responsible for activity on your account.</li>
      </ul>
    </section>
    <section>
      <h2>4. Acceptable use</h2>
      <ul>
        <li>No harassment, threats, hate speech, or illegal content.</li>
        <li>No impersonation, spam, or automated abuse of the service.</li>
        <li>No attempts to bypass usage limits, billing or security controls.</li>
      </ul>
      <p>We may suspend accounts that break these rules.</p>
    </section>
    <section>
      <h2>5. Translation minutes and payments</h2>
      <p>Translated calls use prepaid minutes. Free trial minutes and premium minutes are shown in the app. Purchases may be completed through Google Play Billing where available, or through the manual bKash, Nagad, Binance Pay or USDT gateways shown in the app. Manual payments are verified by our team before minutes are credited.</p>
      <p>Google Play purchases follow Google Play's refund policy. For manual payments, unused minutes may be refunded within 7 days of purchase by contacting support; blockchain network fees are non-refundable. Purchased minutes can be transferred to other Livocal users through the in-app P2P transfer feature where available. Paid minutes do not expire unless stated at purchase; promotional and trial minutes expire as shown in the app.</p>
      <p><strong>No escrow:</strong> Livocal is not a party to agreements between freelancers and clients and does not hold client funds in escrow. Payments made directly between users are at their own risk. Use the in-app report and support tools if a dispute arises.</p>
      <p><strong>Crypto notice:</strong> USDT/Binance Pay availability depends on your local law and the policies of your wallet or exchange. You are responsible for confirming that crypto payments are lawful where you live.</p>
    </section>
    <section>
      <h2>6. Privacy</h2>
      <p>How we handle data is described in our <a href="/privacy-policy">Privacy Policy</a>, which forms part of these terms.</p>
    </section>
    <section>
      <h2>7. Availability</h2>
      <p>The service depends on network connectivity and third-party providers. We may change, suspend or discontinue features, and we do not guarantee uninterrupted availability.</p>
    </section>
    <section>
      <h2>8. Limitation of liability</h2>
      <p>To the extent permitted by law, Livocal is not liable for indirect or consequential losses, or for decisions made based on machine translation output.</p>
    </section>
    <section>
      <h2>9. Termination</h2>
      <p>You may delete your account at any time from Settings → Account. We may terminate accounts that violate these terms.</p>
    </section>
    <section>
      <h2>10. Contact</h2>
      <p>Questions about these terms: <a href="mailto:support@livocal.app">support@livocal.app</a>. Livocal is operated from Bangladesh and these terms are governed by the laws of Bangladesh, without limiting mandatory consumer rights where you live.</p>
    </section>
  </main>
  <footer>
    © 2026 Livocal. All rights reserved.
    · <a href="/pricing">Pricing</a>
    · <a href="/privacy-policy">Privacy</a>
    · <a href="/delete-account">Delete account</a>
  </footer>
</body>
</html>`);
});


// Send Full-Screen Incoming Call Wakeup Push via FCM
// Anti-Phishing: Enforces callerId = req.user.uid and pulls verified name/phone from Firestore
app.post(
  '/api/call/notify-incoming',
  authenticateRequest,
  pushLimiter,
  validateBody(CallNotifySchema),
  async (req, res) => {
    if (!firebaseApp || !messagingService) {
      return res.status(503).json({ error: 'Firebase Admin not initialized on server' });
    }

    const { targetUserId, callId } = req.body;

    const callerUid = req.user.uid;
    if (targetUserId === callerUid) {
      return res.status(400).json({ error: 'Cannot send call notification to oneself' });
    }

    try {
      // 0. Anti-Spam Relationship Check: Verify valid, active call session in Firestore (Fail-Closed)
      if (!firestoreDb) {
        return res.status(503).json({ error: 'Firestore database service is currently unavailable' });
      }
      const callDoc = await firestoreDb.collection('calls').doc(String(callId)).get();
      if (!callDoc.exists) {
        return res.status(403).json({ error: 'Forbidden: No active call record found for callId' });
      }
      const callData = callDoc.data();
      if (callData.callerId !== callerUid || callData.calleeId !== targetUserId) {
        return res.status(403).json({ error: 'Forbidden: Caller/callee mismatch with call session' });
      }

      // Check if target user has blocked the caller
      const blockDoc = await firestoreDb
        .collection('users')
        .doc(targetUserId)
        .collection('blocked_users')
        .doc(callerUid)
        .get();
      if (blockDoc.exists) {
        return res.status(403).json({ error: 'Caller is blocked by recipient' });
      }

      // Check if target user has muted the caller
      let isMutedByRecipient = false;
      try {
        const muteDoc = await firestoreDb
          .collection('users')
          .doc(targetUserId)
          .collection('muted_contacts')
          .doc(callerUid)
          .get();
        if (muteDoc.exists && isMuteActive(muteDoc.data())) {
          isMutedByRecipient = true;
        }
      } catch (muteErr) {
        console.warn(`[CallNotify] Could not check mute status for ${targetUserId}:`, muteErr.message);
      }

      // 1. Authoritative caller identification: Lock caller to req.user.uid
      let verifiedCallerName = 'Livocal User';
      let verifiedCallerNumber = req.user.phone_number || '';

      if (firestoreDb) {
        try {
          const callerDoc = await firestoreDb.collection('users').doc(callerUid).get();
          if (callerDoc.exists) {
            const data = callerDoc.data();
            if (data.name && typeof data.name === 'string' && data.name.trim().length > 0) {
              verifiedCallerName = data.name.trim();
            }
            if (data.phone && data.phone.formattedNumber) {
              verifiedCallerNumber = data.phone.formattedNumber;
            } else if (data.phone && data.phone.number) {
              verifiedCallerNumber = `${data.phone.code || ''}${data.phone.number}`;
            }
          }
        } catch (profileErr) {
          console.warn(`[CallNotify] Could not fetch caller profile for ${callerUid}:`, profileErr.message);
        }
      }

      // 2. Authoritative target lookup: every device token for the recipient.
      // Data-only, high-priority message: the Flutter background isolate must
      // run to show CallKit. Adding an android.notification block lets the OS
      // draw the notification itself and can skip the background handler.
      const message = {
        data: {
          type: 'INCOMING_CALL',
          callId: String(callId),
          callerId: String(callerUid),
          callerName: String(verifiedCallerName),
          callerNumber: String(verifiedCallerNumber),
          timestamp: String(Date.now()),
          isMuted: isMutedByRecipient ? 'true' : 'false',
        },
        android: {
          priority: 'high',
          ttl: 45000,
        },
        apns: {
          headers: {
            'apns-priority': '10',
            'apns-push-type': 'background',
          },
          payload: {
            aps: { 'content-available': 1 },
          },
        },
      };

      const response = await sendPushToUser(targetUserId, message);
      if (!response) {
        return res.status(404).json({ error: 'Target user has no registered FCM push token' });
      }
      res.json({ success: true, sent: response.successCount });
    } catch (err) {
      console.error('FCM Call Notify Send Error:', err.message);
      res.status(500).json({ error: 'Failed to send incoming call notification' });
    }
  }
);

// Send Chat Message Push via FCM
// Anti-Impersonation: Enforces authorId = req.user.uid and pulls verified name/avatar from Firestore
app.post(
  '/api/notify/chat-message',
  authenticateRequest,
  pushLimiter,
  validateBody(ChatMessageNotifySchema),
  async (req, res) => {
    if (!firebaseApp || !messagingService) {
      return res.status(503).json({ error: 'Firebase Admin not initialized on server' });
    }

    const { receiverId, messageId, authorId } = req.body;

    const callerUid = req.user.uid;
    if (authorId && authorId !== callerUid) {
      return res.status(403).json({ error: 'Forbidden: Cannot send push notifications impersonating another user' });
    }

    try {
      // 0. Anti-Spam Relationship Check: Verify verifiable message in Firestore sent by callerUid (Fail-Closed)
      if (!firestoreDb) {
        return res.status(503).json({ error: 'Firestore database service is currently unavailable' });
      }
      const msgDoc = await firestoreDb
        .collection('chats')
        .doc(receiverId)
        .collection('messages')
        .doc(String(messageId))
        .get();
      if (!msgDoc.exists) {
        return res.status(403).json({ error: 'Forbidden: No verifiable message found in recipient inbox' });
      }
      const msgData = msgDoc.data() || {};
      if (msgData.senderId !== callerUid) {
        return res.status(403).json({ error: 'Forbidden: Sender identity does not match message record' });
      }
      const verifiedMessageContent = (
        msgData.attachment
          ? 'Sent an attachment'
          : String(msgData.content || 'Sent a message')
      ).slice(0, 500);

      // 1. Authoritative author identification
      let verifiedAuthorName = 'Livocal User';
      let verifiedAuthorAvatar = '';

      if (firestoreDb) {
        try {
          const authorDoc = await firestoreDb.collection('users').doc(callerUid).get();
          if (authorDoc.exists) {
            const data = authorDoc.data();
            if (data.name && typeof data.name === 'string' && data.name.trim().length > 0) {
              verifiedAuthorName = data.name.trim();
            }
            if (data.avatarUrl && typeof data.avatarUrl === 'string') {
              verifiedAuthorAvatar = data.avatarUrl;
            }
          }
        } catch (authorErr) {
          console.warn(`[ChatNotify] Could not fetch author profile for ${callerUid}:`, authorErr.message);
        }
      }

      // 2. Authoritative target lookup: every device token for the recipient.
      const targetTokens = await getFcmTokensForUser(receiverId);
      if (targetTokens.length === 0) {
        return res.status(404).json({ error: 'Recipient has no registered FCM push token' });
      }

      // 3. Check if recipient has blocked this author
      const blockDoc = await firestoreDb
        .collection('users')
        .doc(receiverId)
        .collection('blocked_users')
        .doc(callerUid)
        .get();
      if (blockDoc.exists) {
        return res.status(403).json({ error: 'Author is blocked by recipient' });
      }

      // 4. Check if recipient has muted this author
      let isMutedByRecipient = false;
      try {
        const muteDoc = await firestoreDb
          .collection('users')
          .doc(receiverId)
          .collection('muted_contacts')
          .doc(callerUid)
          .get();
        if (muteDoc.exists && isMuteActive(muteDoc.data())) {
          isMutedByRecipient = true;
        }
      } catch (muteErr) {
        console.warn(`[ChatNotify] Could not check mute status for ${receiverId}:`, muteErr.message);
      }

      // High Priority Semantics: The RECIPIENT's preference is the sole authority
      let isHighPriority = true;
      try {
        if (firestoreDb) {
          const customDoc = await firestoreDb
            .collection('users')
            .doc(receiverId)
            .collection('notification_settings')
            .doc(callerUid)
            .get();
          if (customDoc.exists && typeof customDoc.data().highPriority === 'boolean') {
            isHighPriority = customDoc.data().highPriority;
          } else {
            const prefDoc = await firestoreDb
              .collection('users')
              .doc(receiverId)
              .collection('notification_settings')
              .doc('preferences')
              .get();
            if (prefDoc.exists && typeof prefDoc.data().highPriority === 'boolean') {
              isHighPriority = prefDoc.data().highPriority;
            }
          }
        }
      } catch (prefErr) {
        console.warn(`[ChatNotify] Could not check recipient highPriority pref for ${receiverId}:`, prefErr.message);
      }

      // If contact is muted by recipient, send a silent data-only push without system tray notification
      const payload = {
        ...(isMutedByRecipient
          ? {}
          : {
              notification: {
                title: verifiedAuthorName,
                body: verifiedMessageContent,
                imageUrl: verifiedAuthorAvatar || undefined,
              },
            }),
        data: {
          type: 'CHAT_MESSAGE',
          messageId: String(messageId),
          authorName: String(verifiedAuthorName),
          authorId: String(callerUid),
          authorAvatar: String(verifiedAuthorAvatar),
          isMuted: isMutedByRecipient ? 'true' : 'false',
          ...(req.body.expiresAt ? { expiresAt: String(req.body.expiresAt) } : {}),
        },
        android: {
          priority: isHighPriority ? 'high' : 'normal',
          notification: {
            channelId: isHighPriority ? 'livocal_high_importance' : 'livocal_default',
            priority: isHighPriority ? 'high' : 'default',
          },
        },
      };

      const result = await sendPushToUser(receiverId, payload);
      res.json({ success: true, sent: result?.successCount || 0 });
    } catch (err) {
      console.error('Chat FCM Error:', err.message);
      res.status(500).json({ error: 'Failed to send chat notification' });
    }
  }
);

const TWO_FACTOR_COLLECTION = 'account_security';
const TWO_FACTOR_CHALLENGES = 'twofa_challenges';

function twoFactorDoc(uid) {
  return firestoreDb.collection(TWO_FACTOR_COLLECTION).doc(uid);
}

function recoveryCodeHash(uid, code) {
  return crypto
    .createHash('sha256')
    .update(`${uid}:${String(code || '').trim().toUpperCase()}`)
    .digest('hex');
}

async function isTwoFactorEnabled(uid) {
  if (!firestoreDb) return false;
  const snap = await twoFactorDoc(uid).get();
  return Boolean(snap.exists && snap.data()?.enabled === true);
}

async function verifySecondFactor(uid, code) {
  if (!firestoreDb) return false;
  const snap = await twoFactorDoc(uid).get();
  if (!snap.exists) {
    console.warn('[2FA] verify failed: no security document for', uid);
    return false;
  }
  const data = snap.data() || {};
  if (data.enabled !== true) {
    console.warn('[2FA] verify failed: 2FA not enabled for', uid);
    return false;
  }
  const totpOk = verifyTotpCode(data.secret, code, { window: 2 });
  if (totpOk) return true;
  const hash = recoveryCodeHash(uid, code);
  const hashes = Array.isArray(data.recoveryHashes)
    ? data.recoveryHashes
    : [];
  if (!hashes.includes(hash)) {
    console.warn(
      '[2FA] verify failed: invalid TOTP/recovery code for',
      uid,
      `codeLength=${String(code || '').trim().length}`,
      `hasSecret=${Boolean(data.secret)}`,
      `recoveryCodes=${hashes.length}`
    );
    return false;
  }
  await twoFactorDoc(uid).update({
    recoveryHashes: FieldValue.arrayRemove(hash),
  });
  return true;
}

app.get('/api/account/2fa/status', authenticateRequest, async (req, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });
  try {
    return res.json({ enabled: await isTwoFactorEnabled(uid) });
  } catch (err) {
    console.error('[2FA] status failed:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

app.post('/api/account/2fa/setup', apiLimiter, authenticateRequest, accountSecurityLimiter, requireFreshAuth, async (req, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  try {
    if (await isTwoFactorEnabled(uid)) {
      return res.status(409).json({ error: 'ALREADY_ENABLED' });
    }
    const secret = generateTotpSecret();
    const otpauthUrl = buildOtpAuthUri({
      secret,
      issuer: 'Livocal',
      account: uid,
    });
    await twoFactorDoc(uid).set(
      {
        enabled: false,
        pendingSecret: secret,
        pendingCreatedAt: new Date().toISOString(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return res.json({ secret, otpauthUrl });
  } catch (err) {
    console.error('[2FA] setup failed:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

app.post('/api/account/2fa/enable', apiLimiter, authenticateRequest, accountSecurityLimiter, requireFreshAuth, async (req, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  const code = String(req.body?.code || '').trim();
  try {
    const snap = await twoFactorDoc(uid).get();
    const pending = snap.data()?.pendingSecret;
    if (!pending || !verifyTotpCode(pending, code)) {
      return res.status(400).json({ error: 'INVALID_CODE' });
    }
    const recoveryCodes = Array.from({ length: 8 }, () =>
      crypto.randomBytes(5).toString('hex').toUpperCase()
    );
    const recoveryHashes = recoveryCodes.map((c) => recoveryCodeHash(uid, c));
    await twoFactorDoc(uid).set(
      {
        enabled: true,
        secret: pending,
        pendingSecret: FieldValue.delete(),
        pendingCreatedAt: FieldValue.delete(),
        recoveryHashes,
        enabledAt: new Date().toISOString(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return res.json({ ok: true, recoveryCodes });
  } catch (err) {
    console.error('[2FA] enable failed:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

app.post('/api/account/2fa/disable', apiLimiter, authenticateRequest, accountSecurityLimiter, async (req, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  const code = String(req.body?.code || '').trim();
  try {
    if (!(await verifySecondFactor(uid, code))) {
      return res.status(400).json({ error: 'INVALID_CODE' });
    }
    await twoFactorDoc(uid).delete();
    return res.json({ ok: true });
  } catch (err) {
    console.error('[2FA] disable failed:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

const twoFactorLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many 2FA attempts. Try again later.' },
});

/**
 * Second step of login when the account has TOTP enabled. The OTP verify route
 * returns a short-lived challenge instead of a custom token.
 */
app.post('/api/auth/2fa/verify', twoFactorLimiter, async (req, res) => {
  const challengeId = String(req.body?.challengeId || '').trim();
  const code = String(req.body?.code || '').trim();
  if (!challengeId || !code) {
    return res.status(400).json({ error: 'INVALID_CHALLENGE' });
  }
  if (!firestoreDb || !authService) {
    return res.status(503).json({ error: 'unavailable' });
  }
  try {
    const challengeRef = firestoreDb
      .collection(TWO_FACTOR_CHALLENGES)
      .doc(challengeId);
    const challengeSnap = await challengeRef.get();
    if (!challengeSnap.exists) {
      return res.status(400).json({ error: 'CHALLENGE_EXPIRED' });
    }
    const challenge = challengeSnap.data() || {};
    const expiresAt = challenge.expiresAt?.toMillis?.() || 0;
    if (challenge.used === true || !expiresAt || expiresAt < Date.now()) {
      return res.status(400).json({ error: 'CHALLENGE_EXPIRED' });
    }
    const uid = String(challenge.uid || '');
    if (!uid || !(await verifySecondFactor(uid, code))) {
      return res.status(400).json({ error: 'INVALID_CODE' });
    }
    await challengeRef.update({ used: true, usedAt: new Date().toISOString() });
    await authService.getUser(uid);
    const token = await authService.createCustomToken(uid);
    const userDoc = await firestoreDb.collection('users').doc(uid).get();
    const hasExistingPassword = await hasPassword(uid);

    // TOTP is a second proof of possession. A successful 2FA login may also
    // replace a forgotten password, exactly like a verified OTP.
    let resetToken = null;
    if (hasExistingPassword) {
      resetToken = await issuePasswordResetProof({
        firestore: firestoreDb,
        uid,
      });
    }

    return res.json({
      ok: true,
      token,
      uid,
      isNewUser: !userDoc.exists,
      hasPassword: hasExistingPassword,
      resetToken,
    });
  } catch (err) {
    console.error('[2FA] login verify failed:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

// One-click personal data export (GDPR/CCPA). Returns a JSON file containing
// the account document, own chat inbox, calls, statuses, bookings, reviews,
// feedback and public freelancer profile. Media files are not inlined; their
// URLs are included.
function jsonSafe(value, depth = 0) {
  if (depth > 8) return null;
  if (value == null) return value;
  if (typeof value?.toDate === 'function') {
    try {
      return value.toDate().toISOString();
    } catch (_) {
      return null;
    }
  }
  if (Array.isArray(value)) return value.map((v) => jsonSafe(v, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      out[key] = jsonSafe(val, depth + 1);
    }
    return out;
  }
  return value;
}

app.get('/api/account/export', apiLimiter, authenticateRequest, accountExportLimiter, async (req, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  try {
    const MAX_EXPORT_ROWS = 1000;
    const MAX_EXPORT_CHAT_ROWS = 5000;
    const MAX_EXPORT_THREADS = 50;
    const MAX_EXPORT_THREAD_MESSAGES = 500;
    const manifest = {};

    const record = (name, count, truncated = false) => {
      manifest[name] = { count, truncated: Boolean(truncated) };
    };
    const docRow = (doc) => ({ id: doc.id, ...(doc.data() || {}) });
    const fetchByField = async (collection, field, limit = MAX_EXPORT_ROWS) => {
      const snap = await firestoreDb
        .collection(collection)
        .where(field, '==', uid)
        .limit(limit + 1)
        .get();
      const truncated = snap.size > limit;
      const rows = snap.docs.slice(0, limit).map(docRow);
      return { rows, truncated };
    };
    const fetchMerged = async (collection, fields, limit = MAX_EXPORT_ROWS) => {
      const results = await Promise.all(
        fields.map((field) => fetchByField(collection, field, limit))
      );
      const merged = new Map();
      for (const result of results) {
        result.rows.forEach((row) => merged.set(row.id, row));
      }
      const truncated = results.some((r) => r.truncated);
      record(collection, merged.size, truncated);
      return [...merged.values()];
    };

    const userRef = firestoreDb.collection('users').doc(uid);
    const buyerRef = firestoreDb.collection('buyers').doc(uid);
    const [
      userSnap,
      profileSnap,
      buyerSnap,
      walletSnap,
      paymentSettingsSnap,
    ] = await Promise.all([
      userRef.get(),
      firestoreDb.collection('profiles').doc(uid).get(),
      buyerRef.get(),
      userRef.collection('wallet').doc('current').get(),
      userRef.collection('wallet').doc('payment_settings').get(),
    ]);

    const chatSnap = await firestoreDb
      .collection('chats')
      .doc(uid)
      .collection('messages')
      .limit(MAX_EXPORT_CHAT_ROWS + 1)
      .get();
    const chatsTruncated = chatSnap.size > MAX_EXPORT_CHAT_ROWS;
    const chats = chatSnap.docs.slice(0, MAX_EXPORT_CHAT_ROWS).map(docRow);
    record('chats', chats.length, chatsTruncated);

    const statusSnap = await fetchByField('statuses', 'userId');
    const statuses = statusSnap.rows;
    record('statuses', statuses.length, statusSnap.truncated);

    const [
      calls,
      callSummaries,
      callBillingRecords,
      bookings,
      reviews,
      feedback,
      paymentRequests,
      p2pPayments,
      p2pTransfers,
      rechargeTransactions,
      buyerCalls,
      buyerNotifications,
      publicInvoices,
      publicProposals,
      phoneIndex,
      deviceFingerprints,
    ] = await Promise.all([
      fetchMerged('calls', ['callerId', 'calleeId']),
      fetchMerged('call_summaries', ['callerId', 'calleeId']),
      fetchMerged('call_billing_records', ['callerId', 'calleeId']),
      fetchMerged('bookings', ['hostUid', 'buyerUid']),
      fetchMerged('reviews', ['raterUid', 'targetUid']),
      fetchByField('feedback', 'userId').then(({ rows, truncated }) => {
        record('feedback', rows.length, truncated);
        return rows;
      }),
      fetchByField('payment_requests', 'userId').then(({ rows, truncated }) => {
        record('payment_requests', rows.length, truncated);
        return rows;
      }),
      fetchMerged('p2p_payments', ['senderId', 'recipientId']),
      fetchMerged('p2p_transfers', ['fromUserId', 'toUserId']),
      fetchByField('recharge_transactions', 'userId').then(({ rows, truncated }) => {
        record('recharge_transactions', rows.length, truncated);
        return rows;
      }),
      fetchMerged('buyer_calls', ['buyerUid', 'hostUid']),
      fetchByField('buyer_notifications', 'buyerUid').then(({ rows, truncated }) => {
        record('buyer_notifications', rows.length, truncated);
        return rows;
      }),
      fetchByField('public_invoices', 'ownerUid').then(({ rows, truncated }) => {
        record('public_invoices', rows.length, truncated);
        return rows;
      }),
      fetchByField('public_proposals', 'ownerUid').then(({ rows, truncated }) => {
        record('public_proposals', rows.length, truncated);
        return rows;
      }),
      fetchByField('phone_index', 'uid', 10).then(({ rows, truncated }) => {
        record('phone_index', rows.length, truncated);
        return rows;
      }),
      fetchByField('device_fingerprints', 'firstUid', 50).then(({ rows, truncated }) => {
        record('device_fingerprints', rows.length, truncated);
        return rows;
      }),
    ]);

    let savedFreelancers = [];
    let savedTruncated = false;
    try {
      const savedSnap = await buyerRef
        .collection('saved_freelancers')
        .limit(MAX_EXPORT_ROWS + 1)
        .get();
      savedTruncated = savedSnap.size > MAX_EXPORT_ROWS;
      savedFreelancers = savedSnap.docs.slice(0, MAX_EXPORT_ROWS).map(docRow);
    } catch (savedErr) {
      console.warn('[AccountExport] saved freelancers skipped:', savedErr.message);
    }
    record('saved_freelancers', savedFreelancers.length, savedTruncated);

    let supportThreads = [];
    let supportTruncated = false;
    try {
      const threadSnap = await firestoreDb
        .collection('support_threads')
        .where('buyerUid', '==', uid)
        .limit(MAX_EXPORT_THREADS + 1)
        .get();
      supportTruncated = threadSnap.size > MAX_EXPORT_THREADS;
      supportThreads = await Promise.all(
        threadSnap.docs.slice(0, MAX_EXPORT_THREADS).map(async (doc) => {
          const msgSnap = await doc.ref
            .collection('messages')
            .limit(MAX_EXPORT_THREAD_MESSAGES + 1)
            .get();
          if (msgSnap.size > MAX_EXPORT_THREAD_MESSAGES) {
            supportTruncated = true;
          }
          return {
            ...docRow(doc),
            messages: msgSnap.docs
              .slice(0, MAX_EXPORT_THREAD_MESSAGES)
              .map(docRow),
          };
        })
      );
    } catch (threadErr) {
      console.warn('[AccountExport] support threads skipped:', threadErr.message);
    }
    record('support_threads', supportThreads.length, supportTruncated);

    const payload = {
      exportedAt: new Date().toISOString(),
      uid,
      account: userSnap.exists ? userSnap.data() : null,
      wallet: walletSnap.exists ? walletSnap.data() : null,
      paymentSettings: paymentSettingsSnap.exists
        ? paymentSettingsSnap.data()
        : null,
      publicProfile: profileSnap.exists ? profileSnap.data() : null,
      buyerProfile: buyerSnap.exists ? buyerSnap.data() : null,
      chats,
      statuses,
      calls,
      callSummaries,
      callBillingRecords,
      bookings,
      reviews,
      feedback,
      paymentRequests,
      p2pPayments,
      p2pTransfers,
      rechargeTransactions,
      buyerCalls,
      buyerNotifications,
      savedFreelancers,
      publicInvoices,
      publicProposals,
      supportThreads,
      phoneIndex,
      deviceFingerprints,
      manifest: {
        generatedAt: new Date().toISOString(),
        caps: {
          perCollection: MAX_EXPORT_ROWS,
          chatMessages: MAX_EXPORT_CHAT_ROWS,
          supportThreads: MAX_EXPORT_THREADS,
          supportThreadMessages: MAX_EXPORT_THREAD_MESSAGES,
        },
        mediaFiles: 'not_inlined_urls_only',
        collections: manifest,
        truncated: Object.values(manifest).some((entry) => entry.truncated),
      },
    };

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="livocal-account-export.json"'
    );
    return res.send(JSON.stringify(jsonSafe(payload), null, 2));
  } catch (err) {
    console.error('[AccountExport] failed:', err.message);
    return res.status(500).json({ error: 'export_failed' });
  }
});

/**
 * POST /api/account/change-number
 * Verifies an OTP sent to the new number and moves the Firebase sign-in phone
 * to it. The UID (and therefore all chats/calls/wallet data) stays the same.
 */
app.post(
  '/api/account/change-number',
  apiLimiter,
  authenticateRequest,
  accountSecurityLimiter,
  async (req, res) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    if (!firestoreDb || !authService) {
      return res.status(503).json({ error: 'unavailable' });
    }
    const reauth = await requireAccountReauth(uid, req.body);
    if (!reauth.ok) {
      return res.status(reauth.status || 401).json({ error: reauth.error });
    }
    const newPhone = normalizePhone(req.body?.newPhone);
    const code = String(req.body?.code || '').trim();
    if (!newPhone) {
      return res.status(400).json({ error: 'INVALID_PHONE' });
    }
    try {
      await consumeOtp({ firestore: firestoreDb, phone: newPhone, code });
      const existing = await authService
        .getUserByPhoneNumber(newPhone)
        .catch((err) => {
          if (err.code === 'auth/user-not-found') return null;
          throw err;
        });
      if (existing && existing.uid !== uid) {
        return res.status(409).json({ error: 'PHONE_IN_USE' });
      }
      const before = await authService.getUser(uid).catch(() => null);
      const oldPhone = before?.phoneNumber || '';
      await authService.updateUser(uid, { phoneNumber: newPhone });
      await upsertPhoneIndex({
        firestore: firestoreDb,
        phone: newPhone,
        uid,
      });
      if (oldPhone && oldPhone !== newPhone) {
        await deletePhoneIndex({ firestore: firestoreDb, phone: oldPhone });
      }
      try {
        await authService.revokeRefreshTokens(uid);
      } catch (_) {}
      return res.json({ ok: true, phone: newPhone });
    } catch (err) {
      if (err?.code === 'auth/phone-number-already-exists') {
        return res.status(409).json({ error: 'PHONE_IN_USE' });
      }
      console.error('[ChangeNumber] failed:', err.message);
      return res.status(err.status || 500).json({
        error: err.code || 'CHANGE_NUMBER_FAILED',
        message: err.message || 'Could not change the phone number.',
      });
    }
  }
);

// In-app "Contact support" message. Stored for the admin inbox AND emailed to
// the support address so a message can never sit unseen in Firestore.
app.post(
  '/api/feedback',
  apiLimiter,
  authenticateRequest,
  feedbackLimiter,
  validateBody(FeedbackSchema),
  async (req, res) => {
    if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    const message = String(req.body.message || '').trim();
    try {
      const ref = await firestoreDb.collection('feedback').add({
        userId: uid,
        phoneNumber: String(req.user.phone_number || ''),
        message,
        platform: String(req.body.platform || '').slice(0, 24),
        appVersion: String(req.body.appVersion || '').slice(0, 40),
        status: 'open',
        createdAt: FieldValue.serverTimestamp(),
      });

      const support = process.env.SUPPORT_EMAIL?.trim() || 'support@livocal.app';
      const escapeHtml = (value) =>
        String(value ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      const safe = escapeHtml(message);
      const safePlatform = escapeHtml(String(req.body.platform || '').slice(0, 24));
      const safeVersion = escapeHtml(String(req.body.appVersion || '').slice(0, 40));
      const safeUid = escapeHtml(uid);
      const safePhone = req.user.phone_number
        ? ` (${escapeHtml(req.user.phone_number)})`
        : '';
      void sendEmailOnce({
        firestore: firestoreDb,
        dedupeKey: `feedback_${ref.id}`,
        to: support,
        subject: 'New Livocal support message',
        html: `<p><strong>From:</strong> ${safeUid}${safePhone}</p>
               <p><strong>App:</strong> ${safePlatform} ${safeVersion}</p>
               <p>${safe.replace(/\n/g, '<br>')}</p>
               <p><a href="https://livocal.app/admin/support">Open the admin inbox</a></p>`,
        text: `From: ${uid}\n${message}\n\nhttps://livocal.app/admin/support`,
        tag: 'support',
      }).catch((err) =>
        console.warn('[Feedback] email notification failed:', err.message)
      );

      return res.json({ ok: true, id: ref.id });
    } catch (err) {
      console.error('[Feedback] save error:', err.message);
      return res.status(500).json({ error: 'save_failed' });
    }
  }
);

// Remote Delete for Everyone / Purge Silent FCM Push
app.post(
  '/api/notify/delete-message',
  authenticateRequest,
  pushLimiter,
  validateBody(DeleteMessageNotifySchema),
  async (req, res) => {
    if (!firebaseApp || !messagingService) {
      return res.status(503).json({ error: 'Firebase Admin not initialized on server' });
    }

    const { receiverId, messageId } = req.body;
    const callerUid = req.user.uid;

    try {
      if (!firestoreDb) {
        return res.status(503).json({ error: 'Firestore database service is currently unavailable' });
      }

      const recipientDoc = await firestoreDb.collection('users').doc(receiverId).get();
      if (!recipientDoc.exists) {
        return res.status(404).json({ error: 'Recipient user not found' });
      }

      const msgSnap = await firestoreDb
        .collection('chats')
        .doc(receiverId)
        .collection('messages')
        .doc(messageId)
        .get();
      if (!msgSnap.exists) {
        return res.status(404).json({ error: 'message_not_found' });
      }
      const msg = msgSnap.data() || {};
      const senderId = String(msg.senderId || '');
      if (!senderId || senderId !== String(callerUid)) {
        return res.status(403).json({ error: 'forbidden' });
      }
      try {
        const url = String(msg.attachment?.url || '');
        if (
          url &&
          (await isMediaOwnedByUid({
            firestore: firestoreDb,
            uid: callerUid,
            url,
          }))
        ) {
          await deleteMediaUrl(url);
        }
      } catch (mediaErr) {
        console.warn(
          '[DeleteNotify] media cleanup failed:',
          mediaErr?.message || mediaErr
        );
      }

      const result = await sendPushToUser(receiverId, {
        data: {
          type: 'DELETE_MESSAGE',
          messageId: String(messageId),
          senderId: String(callerUid),
        },
        android: {
          priority: 'high',
        },
      });
      if (!result) {
        return res.status(200).json({ success: true, message: 'Recipient has no push token' });
      }
      return res.status(200).json({ success: true, message: 'Delete sync notification dispatched' });
    } catch (err) {
      console.error('[DeleteNotify] Failed to dispatch delete message push:', err.message);
      return res.status(500).json({ error: 'Failed to dispatch delete push' });
    }
  }
);

// Secure ICE Servers endpoint (Metered TURN, coturn HMAC or static credentials)
app.get(['/api/webrtc/ice-servers', '/api/turn-credentials'], authenticateRequest, async (req, res) => {
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ];

  if (METERED_API_KEY) {
    try {
      const metered = await fetchMeteredIceServers();
      // Metered returns [{ urls, username, credential }, ...]
      iceServers.push(...metered);
      res.setHeader('X-Turn-Provider', 'metered');
      return res.json({ iceServers });
    } catch (err) {
      console.warn('[ICE] Metered TURN fetch failed, falling back:', err.message);
    }
  }

  if (process.env.TURN_URL && process.env.TURN_SECRET) {
    // RFC 5766 / Coturn REST API Ephemeral Time-Limited TURN Credentials (HMAC-SHA1, 2-hour TTL)
    const ttlSeconds = parseInt(process.env.TURN_TTL_SECONDS || '7200', 10);
    const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
    const username = `${expiry}:${req.user.uid}`;
    const hmac = crypto.createHmac('sha1', process.env.TURN_SECRET);
    hmac.update(username);
    const credential = hmac.digest('base64');

    const turnUrls = process.env.TURN_URL.includes(',')
      ? process.env.TURN_URL.split(',').map((u) => u.trim()).filter((u) => u.length > 0)
      : process.env.TURN_URL.trim();

    iceServers.push({
      urls: turnUrls,
      username,
      credential,
    });
  } else if (process.env.TURN_URL && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) {
    const turnUrls = process.env.TURN_URL.includes(',')
      ? process.env.TURN_URL.split(',').map((u) => u.trim()).filter((u) => u.length > 0)
      : process.env.TURN_URL.trim();

    iceServers.push({
      urls: turnUrls,
      username: process.env.TURN_USERNAME.trim(),
      credential: process.env.TURN_CREDENTIAL.trim(),
    });
  }
  res.json({ iceServers });
});

// ==========================================
// SaaS Freelancer Wallet & Trial Management
// ==========================================

const walletInitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'RATE_LIMIT',
    message: 'Too many wallet initialization requests. Try again later.',
  },
});

// Initializes user wallet atomically with a one-time device/phone trial.
app.post('/api/wallet/init-or-get', walletInitLimiter, authenticateRequest, async (req, res) => {
  const userId = req.user?.uid;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!firestoreDb) {
    return res.status(503).json({ error: 'Firestore database service is currently unavailable' });
  }

  const verifiedPhone = String(req.user?.phone_number || '').trim();
  const normalizedPhone = verifiedPhone
    ? normalizeBuyerPhone(verifiedPhone)
    : '';
  const phoneKey = normalizedPhone ? hashPhone(normalizedPhone) : '';

  try {
    const result = await ensureWalletWithTrial({
      firestore: firestoreDb,
      userId,
      deviceId: req.body?.deviceId,
      verifiedPhone,
      phoneKey,
    });
    if (result.created) {
      console.log(
        `[SaaS Billing] Initialized wallet for uid ${userId}: grantTrial=${Boolean(result.grantTrial)}, trialMinutes=${result.wallet.trialMinutes}`
      );
    }
    return res.json({ success: true, wallet: result.wallet });
  } catch (err) {
    console.error('[SaaS Billing] Error initializing wallet:', err.message);
    return res.status(500).json({ error: 'Failed to initialize wallet', message: err.message });
  }
});

// Retrieves current wallet balance
app.get('/api/wallet/balance', authenticateRequest, async (req, res) => {
  const userId = req.user.uid;

  if (!firestoreDb) {
    return res.status(503).json({ error: 'Firestore database service is currently unavailable' });
  }

  try {
    const walletSnap = await firestoreDb.collection('users').doc(userId).collection('wallet').doc('current').get();

    if (!walletSnap.exists) {
      return res.status(404).json({ error: 'Wallet not found' });
    }

    return res.json({ success: true, wallet: walletSnap.data() });
  } catch (err) {
    console.error('[SaaS Billing] Error fetching wallet balance:', err.message);
    return res.status(500).json({ error: 'Failed to fetch wallet balance', message: err.message });
  }
});

﻿const playVerifyLimiter = makeUserLimiter({
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: 'Too many Google Play purchase verifications. Please try again later.',
});

app.post(
  '/api/wallet/play/verify',
  authenticateRequest,
  playVerifyLimiter,
  async (req, res) => {
    if (!firestoreDb) {
      return res.status(503).json({ error: 'FIRESTORE_UNAVAILABLE' });
    }
    if (!playBillingConfigured()) {
      return res.status(503).json({ error: 'PLAY_BILLING_NOT_CONFIGURED' });
    }

    const productId = String(req.body?.productId || '').trim();
    const purchaseToken = String(req.body?.purchaseToken || '').trim();
    if (!productId || productId.length > 64) {
      return res.status(400).json({ error: 'INVALID_PRODUCT_ID' });
    }
    if (!purchaseToken || purchaseToken.length > 4096) {
      return res.status(400).json({ error: 'INVALID_PURCHASE_TOKEN' });
    }

    try {
      const result = await verifyPlayPurchase({
        firestore: firestoreDb,
        uid: req.user.uid,
        userPhone: req.user.phone_number || '',
        productId,
        purchaseToken,
        packs: await getBillingPacks(),
      });
      if (result.status !== 200) {
        console.warn(
          '[Play Billing] rejected:',
          result.body?.reason || result.body?.error
        );
      } else if (!result.body?.alreadyCredited) {
        void emailRechargeReceipt({
          uid: req.user.uid,
          minutes: result.body?.minutes || 0,
          amount: 0,
          method: 'Google Play',
          reference: productId,
          dedupeKey: `play_receipt_${req.user.uid}_${result.body?.purchaseTokenHash || productId}`,
        });
      }
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('[Play Billing] verify failed:', err.message);
      return res.status(502).json({ error: 'PLAY_VERIFY_FAILED' });
    }
  }
);

// In-call 60s Heartbeat Minute Metering endpoint (Authoritative atomic transaction)
app.post('/api/wallet/deduct-minute', authenticateRequest, async (req, res) => {
  const callerUid = req.user.uid;
  const { callId } = req.body || {};

  if (!callId || typeof callId !== 'string' || !/^[a-zA-Z0-9_\-]{6,128}$/.test(callId.trim())) {
    return res.status(400).json({ error: 'Valid callId is required' });
  }

  if (!firestoreDb) {
    return res.status(503).json({ error: 'Firestore database service is currently unavailable' });
  }

  const cleanCallId = callId.trim();

  // Server-side truth: ownership and the translation flag come from Firestore,
  // never from the request body (a modified client must not be able to skip or
  // replay billing by lying about the call).
  let callData;
  try {
    const callSnap = await firestoreDb.collection('calls').doc(cleanCallId).get();
    if (callSnap.exists) {
      callData = callSnap.data() || {};
    } else {
      // Call document may already be cleaned up; fall back to the summary so a
      // legitimate final minute is still billable.
      const summarySnap = await firestoreDb
        .collection('call_summaries')
        .doc(cleanCallId)
        .get();
      if (!summarySnap.exists) {
        return res.status(404).json({ error: 'Call session not found' });
      }
      callData = summarySnap.data() || {};
    }
  } catch (verifyErr) {
    console.error('[SaaS Billing] Call verification failed:', verifyErr.message);
    return res.status(500).json({ error: 'Failed to verify call session' });
  }

  if (callData.callerId !== callerUid) {
    return res.status(403).json({ error: 'Forbidden: caller mismatch' });
  }

  // Free local call bypass: translation explicitly disabled for this call.
  if (callData.translationEnabled === false) {
    return res.json({
      success: true,
      deducted: 0,
      isTranslatedCall: false,
      remainingMinutes: null,
      message: 'FREE_LOCAL_CALL',
    });
  }

  // Bound the billable minutes by the call's real age so replaying this call
  // cannot drain or fabricate minutes beyond the elapsed time.
  const parsedCreatedAt = (() => {
    const value = callData.createdAt;
    if (!value) return null;
    if (typeof value?.toDate === 'function') return value.toDate().getTime();
    if (typeof value === 'string') {
      const ms = Date.parse(value);
      return Number.isFinite(ms) ? ms : null;
    }
    return null;
  })();
  const elapsedMinutes = Math.floor(
    (Date.now() - (parsedCreatedAt ?? Date.now())) / 60000,
  ) + 1; // Telecom model: first minute is billed on connect

  let alreadyBilled = 0;
  try {
    const billedSnap = await firestoreDb
      .collection('call_billing_records')
      .where('callId', '==', cleanCallId)
      .get();
    alreadyBilled = billedSnap.size;
  } catch (countErr) {
    console.error('[SaaS Billing] Billing lookup failed:', countErr.message);
    return res.status(500).json({ error: 'Failed to read billing records' });
  }

  if (alreadyBilled >= elapsedMinutes) {
    return res.json({
      success: true,
      deducted: 0,
      alreadyBilled: true,
      remainingMinutes: null,
      message: 'ALREADY_BILLED_FOR_THIS_MINUTE',
    });
  }

  const billingMinuteIndex = alreadyBilled + 1;

  try {
    const walletRef = firestoreDb.collection('users').doc(callerUid).collection('wallet').doc('current');
    const billingRates = billingRatesFromPacks(await getBillingPacks(), callData?.translationProvider || 'gemini');

    const result = await firestoreDb.runTransaction(async (t) => {
      const snap = await t.get(walletRef);
      if (!snap.exists) {
        return { status: 404, error: 'Wallet not found' };
      }

      const data = snap.data();
      const now = new Date();
      const trialActive = data.trialActive && (!data.trialExpiresAt || new Date(data.trialExpiresAt) > now);
      const usableTrial = trialActive ? (data.trialMinutes || 0) : 0;
      const usableBalance = data.balanceMinutes || 0;
      const totalEffective = usableTrial + usableBalance;

      if (totalEffective <= 0) {
        return {
          status: 402,
          success: false,
          exhausted: true,
          remainingMinutes: 0,
          message: 'Minutes exhausted. Call disconnected.',
        };
      }

      let newTrial = data.trialMinutes || 0;
      let newBalance = data.balanceMinutes || 0;

      // Deduct from trial minutes first; if depleted, deduct from purchased balance
      if (trialActive && newTrial > 0) {
        newTrial -= 1;
      } else if (newBalance > 0) {
        newBalance -= 1;
      }

      const newTotalUsed = (data.totalMinutesUsed || 0) + 1;
      const remainingMinutes = (trialActive ? newTrial : 0) + newBalance;

      t.update(walletRef, {
        trialMinutes: newTrial,
        balanceMinutes: newBalance,
        totalMinutesUsed: newTotalUsed,
        updatedAt: now.toISOString(),
      });

      // Audit ledger record in call_billing_records (deterministic id prevents
      // double billing when two requests race for the same minute).
      const billingRef = firestoreDb
        .collection('call_billing_records')
        .doc(`${cleanCallId}_${billingMinuteIndex}`);
      const translationProvider = billingRates.translationProvider;
      const providerCostUsd = billingRates.providerCostUsd;
      const retailBdt = billingRates.bdtPerMinute;
      const usdToBdt = billingRates.exchangeRate;
      const costBdt = providerCostUsd * usdToBdt;
      const netProfitBdt = retailBdt - costBdt;

      t.create(billingRef, {
        recordId: billingRef.id,
        callId: cleanCallId,
        callerId: callerUid,
        calleeId: callData.calleeId || '',
        isTranslatedCall: true,
        durationSeconds: 60,
        minuteIndex: billingMinuteIndex,
        translationProvider,
        providerCostUsd,
        geminiCostUsd: providerCostUsd,
        retailBdt,
        retailBdtPerMinute: retailBdt,
        retailUsdtPerMinute: billingRates.usdtPerMinute,
        exchangeRate: usdToBdt,
        costBdt,
        netProfitBdt,
        remainingMinutesAfter: remainingMinutes,
        timestamp: now.toISOString(),
      });

      return {
        status: 200,
        success: true,
        deducted: 1,
        remainingMinutes,
        lowBalanceWarning: remainingMinutes === 2 || remainingMinutes === 1,
        exhausted: remainingMinutes <= 0,
      };
    });

    if (result.status !== 200) {
      return res.status(result.status).json(result);
    }

    console.log(`[SaaS Billing] Deducted 1 min from ${callerUid} for call ${callId}. Remaining: ${result.remainingMinutes}`);
    return res.json(result);
  } catch (err) {
    const alreadyExists =
      err?.code === 6 || /ALREADY_EXISTS/.test(err?.message || '');
    if (alreadyExists) {
      return res.json({
        success: true,
        deducted: 0,
        alreadyBilled: true,
        remainingMinutes: null,
        message: 'ALREADY_BILLED_FOR_THIS_MINUTE',
      });
    }
    console.error('[SaaS Billing] Error deducting minute:', err.message);
    return res.status(500).json({ error: 'Failed to process minute deduction', message: err.message });
  }
});

// Finalize call billing record on hang-up with strict reconciliation
app.post('/api/wallet/call-end', authenticateRequest, async (req, res) => {
  const { callId } = req.body || {};
  if (!callId || typeof callId !== 'string' || !/^[a-zA-Z0-9_\-]{6,128}$/.test(callId.trim())) {
    return res.status(400).json({ error: 'Valid callId is required (6-128 alphanumeric characters)' });
  }
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });

  const result = await finalizeCallBilling({
    firestore: firestoreDb,
    callId: callId.trim(),
    callerUid: req.user.uid,
  });
  return res.status(result.status).json(result.body);
});

// Official SaaS minute packs come from services/billing/packs.js so the app,
// the manual payment requests and Google Play share one definition.

// Official Promo Codes & Bonuses (Server-side single-use verification)
const OFFICIAL_PROMOS = {
  'LIVOCAL2026': { bonusMinutes: 20, description: 'New Year 2026 Promo' },
  'FREELANCERPRO': { bonusMinutes: 30, description: 'Freelancer Community Bonus' },
};

// Fail-Fast Admin Secret Configuration (Strict: No ephemeral secrets, No log leaks)
const effectiveAdminSecret = process.env.ADMIN_SECRET;
if (!effectiveAdminSecret || effectiveAdminSecret.trim().length < 16) {
  console.error('❌ [FATAL SECURITY ERROR] process.env.ADMIN_SECRET is missing or less than 16 characters in backend/.env!');
  console.error('👉 Please configure a strong ADMIN_SECRET in backend/.env before running the server.');
  process.exit(1);
}
console.log('[Security] Admin Secret initialized and secured via environment.');

// Cryptographic Tron TRC-20 Address Validation (Base58Check with 0x41 prefix and double SHA256 checksum)
function validateTronAddress(addr) {
  if (!addr || typeof addr !== 'string' || addr.length !== 34 || !addr.startsWith('T')) return false;
  const bs58Alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let num = 0n;
  for (const char of addr) {
    const idx = bs58Alphabet.indexOf(char);
    if (idx === -1) return false;
    num = num * 58n + BigInt(idx);
  }
  let hex = num.toString(16);
  if (hex.length % 2 !== 0) hex = '0' + hex;
  const buf = Buffer.from(hex, 'hex');
  if (buf.length !== 25 || buf[0] !== 0x41) return false;
  const payload = buf.slice(0, 21);
  const check = buf.slice(21);
  const h1 = crypto.createHash('sha256').update(payload).digest();
  const h2 = crypto.createHash('sha256').update(h1).digest();
  return h2.slice(0, 4).equals(check);
}

// EVM / BSC BEP-20 Address Validation
function validateBscAddress(addr) {
  return typeof addr === 'string' && /^0x[a-fA-F0-9]{40}$/.test(addr.trim());
}

// Binance Pay ID / Email Validation
function validateBinancePayId(id) {
  if (!id || typeof id !== 'string') return false;
  const trimmed = id.trim();
  return /^\d{8,12}$/.test(trimmed) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

// Bangladeshi MFS Mobile Phone Number Validation (bKash / Nagad)
const BD_PHONE_REGEX = /^(?:\+?8801|01)[3-9]\d{8}$/;

const safeCompareSecrets = (provided, target) => {
  if (typeof provided !== 'string' || typeof target !== 'string') return false;
  const providedBuf = Buffer.from(provided, 'utf8');
  const targetBuf = Buffer.from(target, 'utf8');
  if (providedBuf.length !== targetBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, targetBuf);
};

// Admin Authorization Middleware (Strict: Headers only, No query params, Timing-safe)
const logAdminAction = (req) => {
  if (!firestoreDb) return;
  if (req.method === 'GET') return; // keep the log to state-changing actions
  try {
    const path = String(req.originalUrl || req.url || '').split('?')[0];
    firestoreDb
      .collection('admin_audit')
      .add({
        method: req.method,
        path,
        ip: req.ip || '',
        at: new Date().toISOString(),
        atMs: Date.now(),
        ua: String(req.headers['user-agent'] || '').slice(0, 180),
      })
      .catch(() => {});
  } catch (_) {}
};

const authenticateAdmin = async (req, res, next) => {
  // Browser session created by /admin/login (password + TOTP). A valid
  // session must keep working even if another client on the same IP triggered
  // the lockout.
  const sessionCookie = readCookie(req, ADMIN_SESSION_COOKIE);
  if (sessionCookie && verifyAdminSession(sessionCookie)) {
    clearAdminLoginFailures(req);
    if (!requireAdminCsrf(req, res)) return;
    logAdminAction(req);
    return next();
  }

  if (adminLoginBlocked(req)) {
    return res.status(429).json({ error: 'Too many failed admin attempts. Try again in 15 minutes.' });
  }

  const providedSecret = req.headers['x-admin-secret'];
  if (providedSecret) {
    if (!safeCompareSecrets(providedSecret, effectiveAdminSecret)) {
      recordAdminLoginFailure(req);
      return res.status(403).json({
        error: 'invalid_admin_secret',
        message: 'The x-admin-secret header is not valid.',
      });
    }
    if (ADMIN_TOTP_ENABLED) {
      const providedTotp = String(req.headers['x-admin-totp'] || '').trim();
      if (!verifyTotpCode(ADMIN_TOTP_SECRET, providedTotp)) {
        recordAdminLoginFailure(req);
        return res.status(403).json({
          error: 'admin_totp_required',
          message: 'A valid x-admin-totp header is required.',
        });
      }
    }
    clearAdminLoginFailures(req);
    logAdminAction(req);
    return next();
  }

  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ') && authService) {
    const token = authHeader.substring(7).trim();
    try {
      const decoded = await authService.verifyIdToken(token);
      if (decoded.admin === true || decoded.uid === process.env.SUPER_ADMIN_UID) {
        clearAdminLoginFailures(req);
        req.adminUser = decoded;
        logAdminAction(req);
        return next();
      }
    } catch (err) {
      console.warn('[AdminAuth] Bearer token verification failed:', err.message);
    }
  }

  // Missing credentials are not a failed login attempt. Counting every
  // unauthenticated request here lets an expired dashboard session lock the
  // admin out after a single auto-refresh cycle.
  return res.status(401).json({ error: 'admin_auth_required' });
};

// User (Firebase ID token) OR Admin (session cookie / x-admin-secret / admin
// claim) Authentication Middleware.
const authenticateUserOrAdmin = async (req, res, next) => {
  const sessionCookie = readCookie(req, ADMIN_SESSION_COOKIE);
  if (sessionCookie && verifyAdminSession(sessionCookie)) {
    if (!requireAdminCsrf(req, res)) return;
    return next();
  }

  const providedSecret = req.headers['x-admin-secret'];
  if (providedSecret && safeCompareSecrets(providedSecret, effectiveAdminSecret)) {
    return next();
  }
  return authenticateRequest(req, res, next);
};

// ── Waitlist inbox (admin) ─────────────────────────────────────────────────
app.get('/api/admin/waitlist', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  try {
    const snapshot = await firestoreDb
      .collection('waitlist')
      .orderBy('createdAt', 'desc')
      .limit(500)
      .get();
    const rows = snapshot.docs.map((doc) => {
      const data = doc.data() || {};
      const created = data.createdAt;
      return {
        contact: String(data.contact || ''),
        locale: String(data.locale || ''),
        source: String(data.source || ''),
        createdAt: created?.toDate
          ? created.toDate().toISOString()
          : null,
      };
    });
    return res.json({ count: rows.length, rows });
  } catch (err) {
    console.error('[Waitlist] admin list failed:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

app.get('/admin/waitlist', adminUiAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Waitlist · Livocal admin</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#04070d;color:#e7eef7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:24px}
  h1{font-size:20px;margin:0 0 4px}
  .sub{color:#8fa0b6;font-size:12.5px;margin-bottom:18px}
  .bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
  button{padding:8px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#e7eef7;font-size:12.5px;font-weight:700;cursor:pointer}
  button:hover{background:rgba(255,255,255,.09)}
  .count{color:#34d399;font-weight:800;font-size:12.5px}
  table{width:100%;border-collapse:collapse;font-size:12.5px}
  th,td{text-align:left;padding:9px 10px;border-bottom:1px solid rgba(255,255,255,.07)}
  th{color:#8fa0b6;font-size:10.5px;text-transform:uppercase;letter-spacing:.08em}
  td.mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px}
  .empty{padding:30px;color:#8fa0b6;text-align:center}
  a{color:#34d399}
</style>
</head>
<body>
  <h1>Waitlist</h1>
  <p class="sub">Everyone who asked for early access on <a href="/">livocal.app</a>. Newest first.</p>
  <div class="bar">
    <span class="count" id="count">loading…</span>
    <button id="reload" type="button">Reload</button>
    <button id="csv" type="button">Download CSV</button>
    <button id="copy" type="button">Copy emails</button>
  </div>
  <div id="table"></div>
<script src="/admin/waitlist.js" defer></script>
</body>
</html>`);
});

// Direct client wallet crediting is STRICTLY BLOCKED for P0 security.
// Only authenticated Admin or verified payment callback can invoke this endpoint directly.
app.post('/api/wallet/recharge', authenticateAdmin, async (req, res) => {
  const targetUid = req.body.userId || req.body.uid;
  const { packId, minutes, amount, currency, paymentMethod, transactionId, idempotencyKey, promoCode } = req.body || {};

  if (!targetUid) {
    return res.status(400).json({ error: 'target userId is required' });
  }

  if (!firestoreDb) {
    return res.status(503).json({ error: 'Firestore service unavailable' });
  }

  // Server-side pack validation
  let minutesToAdd = 0;
  let amountPaid = Number(amount) || 0;
  let packName = 'custom';
  const packs = await getBillingPacks();
  if (packId && packs[packId]) {
    minutesToAdd = packs[packId].baseMinutes;
    packName = packs[packId].name;
    if (!amountPaid) amountPaid = packs[packId].priceBdt;
  } else {
    minutesToAdd = parseInt(minutes, 10);
  }

  if (isNaN(minutesToAdd) || minutesToAdd <= 0) {
    return res.status(400).json({ error: 'Invalid minutes amount' });
  }

  // Idempotency key sanitization
  const rawIdempotencyKey = idempotencyKey || req.headers['idempotency-key'] || transactionId;
  const cleanIdempotencyKey = (typeof rawIdempotencyKey === 'string' && rawIdempotencyKey.trim().length > 0)
    ? rawIdempotencyKey.trim().replace(/[^a-zA-Z0-9_-]/g, '').substring(0, 64)
    : null;

  // Keyless deduplication guard: Suppress accidental duplicate recharges within 120s for unkeyed requests
  if (!cleanIdempotencyKey) {
    const twoMinutesAgoIso = new Date(Date.now() - 120 * 1000).toISOString();
    try {
      const recentDuplicates = await firestoreDb.collection('recharge_transactions')
        .where('userId', '==', targetUid)
        .where('status', '==', 'completed')
        .where('createdAt', '>=', twoMinutesAgoIso)
        .limit(5)
        .get();

      for (const d of recentDuplicates.docs) {
        const txData = d.data() || {};
        if (txData.minutesAdded === minutesToAdd) {
          return res.status(200).json({
            success: true,
            alreadyProcessed: true,
            transactionId: d.id,
            minutesAdded: txData.minutesAdded,
            message: `Recharge of ${minutesToAdd}m was already processed for this user within the last 2 minutes (TxID: ${d.id}). Provide an idempotencyKey for distinct transactions.`,
          });
        }
      }
    } catch (dupErr) {
      console.error(
        '[Wallet Recharge] Keyless duplicate check failed (verify composite index):',
        dupErr.code || '',
        dupErr.message
      );
    }
  }

  try {
    const walletRef = firestoreDb.collection('users').doc(targetUid).collection('wallet').doc('current');
    // Deterministic fallback ID tied to user, minutes, and 1-minute time bucket to prevent retry double-credit
    const timeBucket = Math.floor(Date.now() / 60000);
    const txId = cleanIdempotencyKey
      ? (cleanIdempotencyKey.startsWith('tx_') ? cleanIdempotencyKey : `tx_${cleanIdempotencyKey}`)
      : `rcg_tx_${targetUid.substring(0, 8)}_${minutesToAdd}_${timeBucket}`;
    const txRef = firestoreDb.collection('recharge_transactions').doc(txId);

    const result = await firestoreDb.runTransaction(async (transaction) => {
      // 1. Check idempotency: READ txRef before writes!
      const txDoc = await transaction.get(txRef);
      if (txDoc.exists) {
        const existingTx = txDoc.data() || {};
        return {
          alreadyProcessed: true,
          transactionId: txId,
          minutesAdded: existingTx.minutesAdded || minutesToAdd,
        };
      }

      // 2. READ walletRef
      const walletDoc = await transaction.get(walletRef);
      const nowIso = new Date().toISOString();

      let currentData = walletDoc.exists ? walletDoc.data() : {
        balanceMinutes: 0,
        trialMinutes: 0,
        trialActive: false,
        trialExpiresAt: nowIso,
        totalMinutesUsed: 0,
        totalMinutesPurchased: 0,
        currency: currency || 'BDT',
        createdAt: nowIso,
      };

      const newBalance = (currentData.balanceMinutes || 0) + minutesToAdd;
      const newPurchased = (currentData.totalMinutesPurchased || 0) + minutesToAdd;

      const walletUpdate = {
        ...currentData,
        balanceMinutes: newBalance,
        totalMinutesPurchased: newPurchased,
        updatedAt: nowIso,
      };

      transaction.set(walletRef, walletUpdate, { merge: true });

      transaction.set(txRef, {
        transactionId: txId,
        idempotencyKey: cleanIdempotencyKey || null,
        userId: targetUid,
        userPhone: currentData.phone || '',
        packId: packId || 'custom',
        minutesAdded: minutesToAdd,
        amountPaid,
        currency: currency || 'BDT',
        paymentMethod: paymentMethod || 'Admin Direct Credit',
        promoCode: promoCode || null,
        status: 'completed',
        createdAt: nowIso,
      });

      return {
        alreadyProcessed: false,
        wallet: walletUpdate,
        transactionId: txId,
      };
    });

    if (result.alreadyProcessed) {
      console.log(`[SaaS Billing] Recharge idempotent retry detected for ${txId}. Returning existing status.`);
      return res.json({
        success: true,
        alreadyProcessed: true,
        transactionId: txId,
        message: 'Recharge already processed (idempotent)',
      });
    }

    console.log(`[SaaS Billing] Admin recharged ${minutesToAdd} minutes for user ${targetUid}. New balance: ${result.wallet.balanceMinutes} mins.`);
    void emailRechargeReceipt({
      uid: targetUid,
      minutes: minutesToAdd,
      amount: amountPaid,
      currency: currency || 'BDT',
      method: paymentMethod || 'Admin Direct Credit',
      reference: txId,
      dedupeKey: `recharge_receipt_${txId}`,
    });
    return res.json({ success: true, wallet: result.wallet, transactionId: txId });
  } catch (err) {
    console.error('[SaaS Billing] Error processing wallet recharge:', err.message);
    return res.status(500).json({ error: 'Failed to process recharge', message: err.message });
  }
});

// Admin metrics overview endpoint
// One-time privacy migration: remove the legacy `phone` field from user docs so
// an authenticated stranger can no longer read another person's number by uid.
// Safe to run repeatedly; use { "dryRun": true } to preview counts first.
app.post('/api/admin/scrub-user-phones', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) {
    return res.status(503).json({ error: 'Firestore database service is currently unavailable' });
  }
  const dryRun = req.body?.dryRun === true;
  let scanned = 0;
  let scrubbed = 0;

  try {
    let lastDoc = null;
    for (;;) {
      let query = firestoreDb.collection('users').orderBy('__name__').limit(200);
      if (lastDoc) query = query.startAfter(lastDoc);
      const snap = await query.get();
      if (snap.empty) break;

      const batch = firestoreDb.batch();
      let queued = 0;
      snap.forEach((doc) => {
        scanned += 1;
        const data = doc.data() || {};
        if (Object.prototype.hasOwnProperty.call(data, 'phone')) {
          scrubbed += 1;
          if (!dryRun) {
            batch.update(doc.ref, { phone: FieldValue.delete() });
            queued += 1;
          }
        }
      });
      if (!dryRun && queued > 0) await batch.commit();

      lastDoc = snap.docs[snap.docs.length - 1];
      if (snap.size < 200) break;
    }

    return res.json({ success: true, dryRun, scanned, scrubbed });
  } catch (err) {
    console.error('[Privacy] scrub-user-phones failed:', err.message);
    return res.status(500).json({ error: 'Migration failed', message: err.message });
  }
});

app.get('/api/admin/metrics', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) {
    return res.status(503).json({ error: 'Firestore database service is currently unavailable' });
  }

  try {
    const days = Math.min(
      365,
      Math.max(0, parseInt(req.query.days || '0', 10) || 0)
    );
    const cutoff =
      days > 0 ? Date.now() - days * 24 * 60 * 60 * 1000 : 0;
    const toMillis = (value) => {
      if (!value) return 0;
      if (typeof value === 'number') return value;
      if (typeof value.toMillis === 'function') return value.toMillis();
      if (typeof value.toDate === 'function') return value.toDate().getTime();
      const ms = new Date(value).getTime();
      return Number.isFinite(ms) ? ms : 0;
    };

    const MAX_METRIC_ROWS = 5000;
    const fetchRecentRows = async (collectionName, orderField) => {
      const collection = firestoreDb.collection(collectionName);
      let snap;
      try {
        snap = await collection
          .orderBy(orderField, 'desc')
          .limit(MAX_METRIC_ROWS + 1)
          .get();
      } catch (_) {
        snap = await collection.limit(MAX_METRIC_ROWS + 1).get();
      }
      const truncated = snap.size > MAX_METRIC_ROWS;
      const rows = snap.docs
        .slice(0, MAX_METRIC_ROWS)
        .map((doc) => doc.data() || {});
      return { rows, truncated };
    };

    // 1. Aggregate call billing records with the active pack/exchange rates
    let billingPacks = null;
    try {
      billingPacks = await getBillingPacks();
    } catch (_) {
      billingPacks = null;
    }
    const rates = billingRatesFromPacks(billingPacks, 'gemini');
    const billingData = await fetchRecentRows('call_billing_records', 'createdAt');
    const billingRows = billingData.rows;
    const {
      totalBilledMinutes,
      totalRetailBdt,
      totalProviderCostUsd,
      costByProvider,
    } = summarizeLedgerRows(billingRows, {
      rates,
      cutoffMs: cutoff,
      toMillis,
    });

    const totalProviderCostBdt = totalProviderCostUsd * rates.exchangeRate;
    const netProfitBdt = totalRetailBdt - totalProviderCostBdt;

    // 2. Aggregate recharge transactions
    const rechargeData = await fetchRecentRows('recharge_transactions', 'createdAt');
    let totalRechargeRevenueBdt = 0;
    let totalPaidMinutesPurchased = 0;

    rechargeData.rows.forEach((data) => {
      if (data.status === 'refunded' || data.refundStatus === 'refunded') return;
      const ts = toMillis(data.createdAt || data.timestamp);
      if (cutoff && ts && ts < cutoff) return;
      const amount = Number(data.amountPaid) || 0;
      const currency = String(data.currency || 'BDT').toUpperCase();
      const freeCredit =
        data.packId === 'admin_topup' ||
        data.packId === 'admin_trial' ||
        data.paymentMethod === 'Admin Manual Credit' ||
        data.paymentMethod === 'Admin Trial Grant' ||
        amount <= 0;
      // USD/USDT rows store the USD list price; convert them at the active
      // exchange rate. BDT rows are already in taka.
      totalRechargeRevenueBdt +=
        currency === 'USD' || currency === 'USDT'
          ? amount * rates.exchangeRate
          : amount;
      if (!freeCredit) {
        totalPaidMinutesPurchased += (Number(data.minutesAdded) || 0);
      }
    });

    // 3. User count
    let totalUsers = 0;
    try {
      const usersCount = await firestoreDb.collection('users').count().get();
      totalUsers = usersCount.data().count || 0;
    } catch (_) {
      const usersSnap = await firestoreDb.collection('users').limit(1001).get();
      totalUsers = Math.min(usersSnap.size, 1000);
    }

    // Combined revenue and gross profit (call margin + recharge sales).
    const totalRevenueBdt = totalRetailBdt + totalRechargeRevenueBdt;
    const totalProfitBdt = netProfitBdt + totalRechargeRevenueBdt;
    const totalMarginPercent =
      totalRevenueBdt > 0
        ? ((totalProfitBdt / totalRevenueBdt) * 100).toFixed(1)
        : '0.0';

    // 4. Active users in the selected window (all-time means everyone)
    let activeUsers = totalUsers;
    if (cutoff) {
      try {
        const activeSnap = await firestoreDb
          .collection('presence')
          .where('lastActiveAt', '>=', new Date(cutoff).toISOString())
          .count()
          .get();
        activeUsers = Math.min(activeSnap.data().count || 0, totalUsers);
      } catch (activeErr) {
        console.warn('[Admin] active user count failed:', activeErr.message);
        activeUsers = 0;
      }
    }

    const roundedCostByProvider = {};
    for (const providerId of Object.keys(costByProvider)) {
      roundedCostByProvider[providerId] = Number(
        costByProvider[providerId].toFixed(4)
      );
    }

    return res.json({
      success: true,
      metrics: {
        totalUsers,
        activeUsers,
        totalBilledMinutes,
        totalRetailBdt,
        totalProviderCostUsd: Number(totalProviderCostUsd.toFixed(4)),
        totalProviderCostBdt: Math.round(totalProviderCostBdt),
        totalGeminiCostUsd: Number(totalProviderCostUsd.toFixed(4)),
        totalGeminiCostBdt: Math.round(totalProviderCostBdt),
        costByProvider: roundedCostByProvider,
        netProfitBdt: Math.round(netProfitBdt),
        totalProfitBdt: Math.round(totalProfitBdt),
        totalRevenueBdt,
        profitMarginPercent: `${totalMarginPercent}%`,
        totalRechargeRevenueBdt,
        totalPaidMinutesPurchased,
        rangeDays: days,
        activeRatePerMinuteBdt: rates.bdtPerMinute,
        geminiCostPerMinuteUsd: providerMinuteCostUsd('gemini'),
        ledgerRowsScanned: billingData.rows.length,
        rechargeRowsScanned: rechargeData.rows.length,
        truncated: {
          billing: billingData.truncated,
          recharges: rechargeData.truncated,
        },
      },
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[Admin] Error calculating metrics:', err.message);
    return res.status(500).json({ error: 'Failed to compute admin metrics', message: err.message });
  }
});

// Admin list wallets
app.get('/api/admin/wallets', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });

  try {
    const search = (req.query.search || '').trim().toLowerCase();
    const limit = Math.min(parseInt(req.query.limit || '100', 10) || 100, 1000);
    const usersSnap = await firestoreDb.collection('users').limit(limit).get();

    // Phone numbers live in Firebase Auth, not the shared users document.
    const authPhones = new Map();
    if (authService) {
      const uids = usersSnap.docs.map((doc) => doc.id);
      for (let i = 0; i < uids.length; i += 100) {
        try {
          const result = await authService.getUsers(
            uids.slice(i, i + 100).map((uid) => ({ uid }))
          );
          for (const user of result.users || []) {
            if (user.phoneNumber) authPhones.set(user.uid, user.phoneNumber);
          }
        } catch (err) {
          console.warn('[AdminWallets] phone lookup failed:', err.message);
        }
      }
    }

    const walletSnaps = await Promise.all(
      usersSnap.docs.map((userDoc) =>
        firestoreDb
          .collection('users')
          .doc(userDoc.id)
          .collection('wallet')
          .doc('current')
          .get()
      )
    );

    const walletsList = [];
    for (let index = 0; index < usersSnap.docs.length; index += 1) {
      const userDoc = usersSnap.docs[index];
      const uData = userDoc.data();
      const phone =
        uData.phone?.formattedNumber ||
        uData.phone?.number ||
        authPhones.get(userDoc.id) ||
        '';
      const name = uData.name || 'Anonymous';

      if (search && !phone.toLowerCase().includes(search) && !name.toLowerCase().includes(search) && !userDoc.id.includes(search)) {
        continue;
      }

      const wData = walletSnaps[index].exists ? walletSnaps[index].data() : null;

      walletsList.push({
        userId: userDoc.id,
        name,
        phoneMasked: maskAdminPhone(phone),
        balanceMinutes: wData ? (wData.balanceMinutes || 0) : 0,
        trialMinutes: wData ? (wData.trialMinutes || 0) : 0,
        trialActive: wData ? (wData.trialActive ?? false) : false,
        trialExpiresAt: wData?.trialExpiresAt || null,
        totalMinutesUsed: wData ? (wData.totalMinutesUsed || 0) : 0,
        updatedAt: wData?.updatedAt || null,
      });
    }

    return res.json({ success: true, count: walletsList.length, wallets: walletsList });
  } catch (err) {
    console.error('[Admin] Error fetching wallets:', err.message);
    return res.status(500).json({ error: 'Failed to fetch wallets' });
  }
});

// Admin Call Billing Ledger
app.get('/api/admin/billing-ledger', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });

  try {
    const days = Math.min(
      365,
      Math.max(0, parseInt(req.query.days || '0', 10) || 0)
    );
    const cutoff = days > 0 ? Date.now() - days * 24 * 60 * 60 * 1000 : 0;
    const limit = Math.min(
      2000,
      Math.max(1, parseInt(req.query.limit || '100', 10) || 100)
    );
    const ledgerSnap = await firestoreDb.collection('call_billing_records')
      .orderBy('timestamp', 'desc')
      .limit(limit)
      .get();

    const records = [];
    ledgerSnap.forEach((doc) => {
      const data = doc.data() || {};
      if (cutoff) {
        const raw = data.timestamp || data.createdAt || data.completedAt;
        const ts =
          typeof raw?.toMillis === 'function'
            ? raw.toMillis()
            : new Date(raw).getTime();
        if (Number.isFinite(ts) && ts < cutoff) return;
      }
      const translationProvider = normalizeProviderId(
        data.translationProvider || 'gemini'
      );
      const providerCostUsd = resolveLedgerProviderCost(
        data,
        translationProvider
      );
      records.push({
        ...data,
        id: doc.id,
        translationProvider,
        providerCostUsd,
      });
    });

    return res.json({
      success: true,
      count: records.length,
      rangeDays: days,
      records,
    });
  } catch (err) {
    console.error('[Admin] Error fetching billing ledger:', err.message);
    return res.status(500).json({ error: 'Failed to fetch ledger' });
  }
});

// Admin Recharge History
app.get('/api/admin/recharges', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });

  try {
    const limit = Math.min(parseInt(req.query.limit || '100', 10) || 100, 1000);
    const snap = await firestoreDb.collection('recharge_transactions')
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();

    const recharges = [];
    snap.forEach((doc) => {
      const data = doc.data() || {};
      recharges.push({
        id: doc.id,
        ...data,
        userPhone: maskAdminPhone(data.userPhone),
      });
    });

    return res.json({ success: true, count: recharges.length, recharges });
  } catch (err) {
    console.error('[Admin] Error fetching recharges:', err.message);
    return res.status(500).json({ error: 'Failed to fetch recharges' });
  }
});

// Reverse a completed recharge. Minutes only; money refunds stay manual.
app.post(
  '/api/admin/recharges/:id/reverse',
  authenticateAdmin,
  async (req, res) => {
    if (!firestoreDb) {
      return res.status(503).json({ error: 'Firestore unavailable' });
    }
    try {
      const result = await reverseRecharge({
        firestore: firestoreDb,
        rechargeId: req.params.id,
        reason: req.body?.reason,
        admin: req.adminUser?.uid || 'admin',
        ip: req.ip || '',
      });
      return res.json({
        success: true,
        rechargeId: req.params.id,
        refundedMinutes: result.minutes,
        balanceMinutes: result.newBalance,
        message: 'Minutes reversed. Process any money refund separately.',
      });
    } catch (err) {
      if (err instanceof ReverseError) {
        return res.status(err.status).json({
          error: err.code,
          message: err.message,
          ...err.extra,
        });
      }
      console.error('[Admin] Reverse recharge failed:', err.message);
      return res.status(500).json({ error: 'Reverse failed' });
    }
  }
);

// P2P In-Chat Minute Transfer (Atomic User A -> User B) with Idempotency Protection
app.post('/api/wallet/p2p-transfer', authenticateRequest, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });

  const fromUserId = req.user?.uid;
  const { toUserId, minutes, note, idempotencyKey, messageId } = req.body || {};

  if (!fromUserId) {
    return res.status(401).json({ error: 'Unauthorized: missing sender UID' });
  }
  if (!toUserId || typeof toUserId !== 'string' || !/^[a-zA-Z0-9_\-]{6,128}$/.test(toUserId.trim())) {
    return res.status(400).json({ error: 'Valid recipient toUserId is required (6-128 alphanumeric characters)' });
  }
  if (fromUserId === toUserId) {
    return res.status(400).json({ error: 'Cannot transfer minutes to yourself' });
  }

  // Strict payment & idempotency format validation
  if (idempotencyKey && (typeof idempotencyKey !== 'string' || !/^[a-zA-Z0-9_\-]{8,128}$/.test(idempotencyKey.trim()))) {
    return res.status(400).json({ error: 'Invalid idempotencyKey format. Must be 8-128 alphanumeric characters, underscores, or hyphens.' });
  }
  if (messageId && (typeof messageId !== 'string' || !/^[a-zA-Z0-9_\-]{8,128}$/.test(messageId.trim()))) {
    return res.status(400).json({ error: 'Invalid messageId format.' });
  }

  const mins = parseInt(minutes, 10);
  if (isNaN(mins) || mins <= 0) {
    return res.status(400).json({ error: 'Minutes to transfer must be a positive integer' });
  }

  // Idempotency key sanitization
  const rawIdempotencyKey = idempotencyKey || req.headers['idempotency-key'];
  const cleanIdempotencyKey = (typeof rawIdempotencyKey === 'string' && rawIdempotencyKey.trim().length > 0)
    ? rawIdempotencyKey.trim().replace(/[^a-zA-Z0-9_-]/g, '').substring(0, 64)
    : null;

  try {
    // 0. Safety duplicate check: prevent rapid double-debit if client retried or had network timeout
    const oneMinuteAgoIso = new Date(Date.now() - 60 * 1000).toISOString();
    try {
      const recentTransfers = await firestoreDb.collection('p2p_transfers')
        .where('fromUserId', '==', fromUserId)
        .where('toUserId', '==', toUserId)
        .where('status', '==', 'completed')
        .where('createdAt', '>=', oneMinuteAgoIso)
        .limit(5)
        .get();

      for (const d of recentTransfers.docs) {
        const tData = d.data() || {};
        if (tData.minutes === mins) {
          return res.json({
            success: true,
            alreadyProcessed: true,
            transferId: d.id,
            remainingMinutes: tData.senderBalanceAfter ?? null,
            transferredMinutes: tData.minutes || mins,
            message: 'Transfer already processed recently (idempotent duplicate prevention).',
          });
        }
      }
    } catch (dupErr) {
      console.error(
        '[P2P Transfer] Duplicate check failed (verify composite index):',
        dupErr.code || '',
        dupErr.message
      );
    }

    const senderRef = firestoreDb.collection('users').doc(fromUserId).collection('wallet').doc('current');
    const receiverRef = firestoreDb.collection('users').doc(toUserId).collection('wallet').doc('current');
    const transferId = cleanIdempotencyKey
      ? `p2p_idem_${cleanIdempotencyKey}`
      : `p2p_min_${fromUserId.substring(0, 8)}_${toUserId.substring(0, 8)}_${mins}_${Math.floor(Date.now() / 60000)}`;
    const transferRef = firestoreDb.collection('p2p_transfers').doc(transferId);

    const result = await firestoreDb.runTransaction(async (tx) => {
      // 1. Idempotency Check: if transfer was already executed, return existing record without double-debiting
      const transferSnap = await tx.get(transferRef);
      if (transferSnap.exists) {
        const existingData = transferSnap.data() || {};
        if (existingData.fromUserId && existingData.fromUserId !== fromUserId) {
          throw new Error('Idempotency key collision from another user');
        }
        return {
          alreadyProcessed: true,
          transferId,
          remainingMinutes: existingData.senderBalanceAfter ?? null,
          transferredMinutes: existingData.minutes || mins,
        };
      }

      // 2. Fetch sender wallet
      const senderSnap = await tx.get(senderRef);
      if (!senderSnap.exists) {
        throw new Error('Sender wallet does not exist');
      }

      const senderData = senderSnap.data() || {};
      const senderBalance = Number(senderData.balanceMinutes || 0);
      if (senderBalance < mins) {
        throw new Error(`Insufficient minute balance. Current: ${senderBalance}, Requested: ${mins}`);
      }

      // 3. Fetch receiver wallet
      const receiverSnap = await tx.get(receiverRef);
      let receiverBalance = 0;
      let receiverPurchased = 0;
      if (receiverSnap.exists) {
        const rData = receiverSnap.data() || {};
        receiverBalance = Number(rData.balanceMinutes || 0);
        receiverPurchased = Number(rData.totalMinutesPurchased || 0);
      }

      const nowIso = new Date().toISOString();

      // 4. Atomic Deduct & Credit
      tx.set(senderRef, {
        balanceMinutes: senderBalance - mins,
        updatedAt: nowIso,
      }, { merge: true });

      tx.set(receiverRef, {
        balanceMinutes: receiverBalance + mins,
        totalMinutesPurchased: receiverPurchased + mins,
        updatedAt: nowIso,
      }, { merge: true });

      // 5. Immutable central audit record for Admin Panel
      const equivalentUsd = Number((mins / 7).toFixed(2));
      tx.set(transferRef, {
        id: transferId,
        idempotencyKey: cleanIdempotencyKey || null,
        messageId: (typeof messageId === 'string' && messageId.trim().length > 0) ? messageId.trim() : null,
        boundMessageId: (typeof messageId === 'string' && messageId.trim().length > 0) ? messageId.trim() : null,
        type: 'minute_transfer',
        fromUserId,
        toUserId,
        minutes: mins,
        amount: `$${equivalentUsd}`,
        usdAmount: equivalentUsd,
        senderBalanceBefore: senderBalance,
        senderBalanceAfter: senderBalance - mins,
        note: sanitizeBoundedNote(note, 100),
        status: 'completed',
        method: 'Livocal Wallet',
        createdAt: nowIso,
      });

      return {
        alreadyProcessed: false,
        transferId,
        remainingMinutes: senderBalance - mins,
      };
    });

    return res.json({
      success: true,
      message: result.alreadyProcessed
        ? `Transfer already processed (idempotent)`
        : `Successfully transferred ${mins} minutes`,
      ...result,
    });
  } catch (err) {
    console.error('[P2P Transfer] Error transferring minutes:', err.message);
    const statusCode = err.message.includes('Insufficient') ? 400 : 500;
    return res.status(statusCode).json({ error: err.message || 'Failed to transfer minutes' });
  }
});

// Admin In-Chat P2P Transfers & Payments Tracking
app.get('/api/admin/p2p-transfers', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });

  try {
    let transfers = [];
    let payments = [];
    const limit = Math.min(parseInt(req.query.limit || '100', 10) || 100, 1000);

    try {
      const snapTransfers = await firestoreDb.collection('p2p_transfers')
        .orderBy('createdAt', 'desc')
        .limit(limit)
        .get();
      snapTransfers.forEach(doc => transfers.push({ id: doc.id, ...doc.data() }));
    } catch (e) {
      console.warn('[Admin] Fallback fetch p2p_transfers without order:', e.message);
      const snapTransfers = await firestoreDb.collection('p2p_transfers').limit(limit).get();
      snapTransfers.forEach(doc => transfers.push({ id: doc.id, ...doc.data() }));
    }

    try {
      const snapPayments = await firestoreDb.collection('p2p_payments')
        .orderBy('createdAt', 'desc')
        .limit(limit)
        .get();
      snapPayments.forEach(doc => payments.push({ id: doc.id, ...doc.data() }));
    } catch (e) {
      console.warn('[Admin] Fallback fetch p2p_payments without order:', e.message);
      const snapPayments = await firestoreDb.collection('p2p_payments').limit(limit).get();
      snapPayments.forEach(doc => payments.push({ id: doc.id, ...doc.data() }));
    }

    transfers = transfers.map((row) => ({
      ...row,
      senderPhone: maskAdminPhone(row.senderPhone),
      recipientPhone: maskAdminPhone(row.recipientPhone),
    }));
    payments = payments.map((row) => ({
      ...row,
      senderPhone: maskAdminPhone(row.senderPhone),
      recipientPhone: maskAdminPhone(row.recipientPhone),
    }));

    let totalMinutes = 0;
    transfers.forEach(t => {
      if (t.status === 'completed' && Number(t.minutes)) {
        totalMinutes += Number(t.minutes);
      }
    });

    let totalBdt = 0;
    let totalCryptoUsdt = 0;
    let pendingPaymentsCount = 0;
    payments.forEach(p => {
      const parseAmount = (value) => {
        const raw = typeof value === 'string' ? value.replace(/[^0-9.]/g, '') : Number(value);
        return parseFloat(raw) || 0;
      };
      const status = String(p.status || '').toLowerCase();
      if (status === 'pending') {
        pendingPaymentsCount += 1;
        return;
      }
      if (status !== 'verified' && status !== 'completed') return;
      const currency = String(p.currency || '').toUpperCase();
      const method = `${p.methodDisplay || ''} ${p.type || ''}`.toLowerCase();
      if (currency === 'BDT' || method.includes('bkash') || method.includes('nagad') || method.includes('mfs')) {
        totalBdt += parseAmount(p.bdtAmount ?? p.amount);
      } else if (currency === 'USDT' || method.includes('crypto') || method.includes('binance')) {
        totalCryptoUsdt += parseAmount(p.amount);
      }
    });

    return res.json({
      success: true,
      transfers,
      payments,
      stats: {
        totalMinutesTransferred: totalMinutes,
        totalBdtAmount: totalBdt,
        totalCryptoUsdtAmount: totalCryptoUsdt,
        totalTransfersCount: transfers.length,
        totalPaymentsCount: payments.length,
        pendingPaymentsCount,
      },
    });
  } catch (err) {
    console.error('[Admin] Error fetching p2p records:', err.message);
    return res.status(500).json({ error: 'Failed to fetch p2p records' });
  }
});

// Admin update / verify P2P payment record status
app.post('/api/admin/p2p-payment/action', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });

  const { paymentId, action, note } = req.body || {};
  if (!paymentId) {
    return res.status(400).json({ error: 'paymentId is required' });
  }

  const validActions = ['verify', 'flag', 'resolve'];
  if (!validActions.includes(action)) {
    return res.status(400).json({ error: `Invalid action. Must be one of: ${validActions.join(', ')}` });
  }

  const targetStatus = action === 'verify' ? 'verified' : (action === 'flag' ? 'flagged' : 'resolved');

  try {
    const payRef = firestoreDb.collection('p2p_payments').doc(paymentId);
    const snap = await payRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'P2P Payment record not found' });
    }

    await payRef.set({
      status: targetStatus,
      adminNote: sanitizeBoundedNote(note, 500),
      updatedAt: new Date().toISOString(),
    }, { merge: true });

    return res.json({
      success: true,
      paymentId,
      status: targetStatus,
      message: `P2P payment status updated to ${targetStatus}`,
    });
  } catch (err) {
    console.error('[Admin] Error updating p2p payment status:', err.message);
    return res.status(500).json({ error: 'Failed to update p2p payment status' });
  }
});

// ── Minute pack configuration (admin-editable, cached for 60s) ─────────────
const MINUTE_PACKS_DOC = 'minute_packs';
let minutePacksCache = { at: 0, packs: null };

async function getBillingPacks({ fresh = false } = {}) {
  if (!firestoreDb) return normalizePacks(null);
  const now = Date.now();
  if (!fresh && minutePacksCache.packs && now - minutePacksCache.at < 60_000) {
    return minutePacksCache.packs;
  }
  try {
    const doc = await firestoreDb
      .collection('system_config')
      .doc(MINUTE_PACKS_DOC)
      .get();
    const stored = doc.exists ? (doc.data() || {}).packs : null;
    const packs = normalizePacks(stored);
    minutePacksCache = { at: now, packs };
    return packs;
  } catch (err) {
    console.warn('[MinutePacks] load failed:', err.message);
    return minutePacksCache.packs || normalizePacks(null);
  }
}

function invalidateMinutePacksCache() {
  minutePacksCache = { at: 0, packs: null };
}

// Helper to read active deposit gateway configurations (with Firestore fallback for cloud permanence)
async function getDepositGateways() {
  let docData = null;
  if (firestoreDb) {
    try {
      const doc = await firestoreDb.collection('system_config').doc('deposit_gateways').get();
      if (doc.exists) {
        docData = doc.data();
      }
    } catch (e) {
      // Non-blocking fallback
    }
  }

  const bkashNum = (docData?.bkashNumber || process.env.BKASH_NUMBER || '').trim();
  const nagadNum = (docData?.nagadNumber || process.env.NAGAD_NUMBER || '').trim();
  const binancePayId = (docData?.binancePayId || process.env.BINANCE_PAY_ID || '').trim();
  const trc20Addr = (docData?.cryptoUsdtTrc20 || process.env.CRYPTO_USDT_TRC20 || '').trim();
  const bep20Addr = (docData?.cryptoUsdtBep20 || process.env.CRYPTO_USDT_BEP20 || '').trim();

  return { bkashNum, nagadNum, binancePayId, trc20Addr, bep20Addr };
}

// Public / authenticated endpoint for clients to get active deposit accounts & addresses dynamically
app.get('/api/wallet/p2p-rate', authenticateRequest, async (req, res) => {
  try {
    const packs = await getBillingPacks();
    const rates = billingRatesFromPacks(packs);
    return res.json({
      success: true,
      usdToBdt: rates.exchangeRate,
      minutesPerUsd: minutesPerUsdFromPacks(packs),
    });
  } catch (err) {
    console.error('[P2P] rate lookup failed:', err.message);
    return res.status(503).json({ error: 'RATE_UNAVAILABLE' });
  }
});

app.get('/api/translation/capabilities', apiLimiter, authenticateRequest, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const caps = await getActiveCapabilities({ db: firestoreDb });
    return res.json({ success: true, ...caps });
  } catch (err) {
    console.error('[Capabilities] lookup failed:', err.message);
    return res.status(503).json({ error: 'capabilities_unavailable' });
  }
});

app.get('/api/wallet/deposit-info', authenticateUserOrAdmin, async (req, res) => {
  const { bkashNum, nagadNum, binancePayId, trc20Addr, bep20Addr } = await getDepositGateways();
  const packs = await getBillingPacks();

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    success: true,
    depositInfo: {
      bkash: {
        number: bkashNum || null,
        type: 'Personal / Send Money',
        isConfigured: !!bkashNum,
      },
      nagad: {
        number: nagadNum || null,
        type: 'Personal / Send Money',
        isConfigured: !!nagadNum,
      },
      binancePay: {
        payId: binancePayId || null,
        name: 'Livocal Global',
        isConfigured: !!binancePayId,
      },
      cryptoUsdt: {
        trc20: {
          network: 'TRC-20',
          networkName: 'Tron (TRC-20)',
          address: trc20Addr || null,
          explorerUrl: 'https://tronscan.org/#/transaction/',
          isConfigured: !!trc20Addr,
        },
        bep20: {
          network: 'BEP-20',
          networkName: 'BNB Smart Chain (BEP-20)',
          address: bep20Addr || null,
          explorerUrl: 'https://bscscan.com/tx/',
          isConfigured: !!bep20Addr,
        },
      },
    },
    packs,
  });
});

// ── Admin: minute pack editor ──────────────────────────────────────────────
app.get('/admin/minute-packs', async (req, res) => {
  if (!process.env.ADMIN_SECRET) return res.status(404).end();
  if (!currentAdminSession(req)) return res.redirect('/admin/login');
  if (!firestoreDb) return res.status(503).send('unavailable');
  const packs = await getBillingPacks({ fresh: true });
  const csrf = loginCsrf(req, res);
  res.setHeader('Cache-Control', 'no-store');
  return res.type('html').send(
    renderAdminPacks({
      packs,
      csrf,
      saved: req.query.saved === '1',
      reset: req.query.reset === '1',
      error: String(req.query.error || ''),
    })
  );
});

app.post(
  '/admin/minute-packs',
  express.urlencoded({ extended: false, limit: '16kb' }),
  async (req, res) => {
    if (!process.env.ADMIN_SECRET) return res.status(404).end();
    if (!currentAdminSession(req)) return res.redirect('/admin/login');
    if (!firestoreDb) return res.status(503).send('unavailable');
    if (!verifyCsrf(req, req.body?.csrf)) {
      return res.status(400).send('Session expired');
    }

    if (String(req.body?.action || '') === 'reset') {
      try {
        await firestoreDb
          .collection('system_config')
          .doc(MINUTE_PACKS_DOC)
          .delete();
        invalidateMinutePacksCache();
        logAdminAuthEvent(req, 'minute_packs_reset', 'success');
        console.log('[MinutePacks] reset to defaults by admin');
        return res.redirect(303, '/admin/minute-packs?reset=1');
      } catch (err) {
        console.error('[MinutePacks] reset failed:', err.message);
        return res.redirect(303, '/admin/minute-packs?error=save_failed');
      }
    }

    const input = {};
    for (const id of Object.keys(OFFICIAL_PACKS)) {
      input[id] = {
        baseMinutes: req.body?.[`minutes_${id}`],
        priceBdt: req.body?.[`bdt_${id}`],
        priceUsdt: req.body?.[`usdt_${id}`],
      };
    }
    const validated = validatePacksInput(input);
    if (!validated.ok) {
      console.warn('[MinutePacks] rejected admin input:', validated.error);
      return res.redirect(
        303,
        `/admin/minute-packs?error=${encodeURIComponent(validated.error)}`
      );
    }

    try {
      await firestoreDb
        .collection('system_config')
        .doc(MINUTE_PACKS_DOC)
        .set(
          {
            packs: validated.packs,
            updatedAt: new Date().toISOString(),
            updatedBy: 'admin',
          },
          { merge: true }
        );
      invalidateMinutePacksCache();
      logAdminAuthEvent(req, 'minute_packs_update', 'success');
      console.log('[MinutePacks] updated by admin');
      return res.redirect(303, '/admin/minute-packs?saved=1');
    } catch (err) {
      console.error('[MinutePacks] save failed:', err.message);
      return res.redirect(303, '/admin/minute-packs?error=save_failed');
    }
  }
);

// ── Admin: realtime translation provider setting ───────────────────────────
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
    probe: translationProbe,
  }));
});

app.post(
  '/admin/translation-provider',
  express.urlencoded({ extended: false, limit: '16kb' }),
  async (req, res) => {
    if (!process.env.ADMIN_SECRET) return res.status(404).end();
    if (!currentAdminSession(req)) return res.redirect('/admin/login');
    if (!firestoreDb) return res.status(503).send('unavailable');
    if (!verifyCsrf(req, req.body?.csrf)) {
      return res.status(400).send('Session expired');
    }

    if (String(req.body?.action || '') === 'reset') {
      try {
        await resetStoredProvider(firestoreDb);
        void runTranslationProbe();
        logAdminAuthEvent(req, 'translation_provider_reset', 'success');
        console.log('[TranslationProvider] reset to environment default by admin');
        return res.redirect(303, '/admin/translation-provider?reset=1');
      } catch (err) {
        console.error('[TranslationProvider] reset failed:', err.message);
        return res.redirect(303, '/admin/translation-provider?error=save_failed');
      }
    }

    const choice = validateProviderSelection(
      String(req.body?.provider || '').trim().toLowerCase()
    );
    if (!choice.ok) {
      console.warn('[TranslationProvider] rejected admin selection:', choice.error);
      return res.redirect(
        303,
        `/admin/translation-provider?error=${encodeURIComponent(choice.error)}`
      );
    }

    try {
      await saveStoredProvider(firestoreDb, choice.provider.id);
      void runTranslationProbe();
      logAdminAuthEvent(req, 'translation_provider_update', 'success');
      console.log('[TranslationProvider] updated by admin:', choice.provider.id);
      return res.redirect(303, '/admin/translation-provider?saved=1');
    } catch (err) {
      console.error('[TranslationProvider] save failed:', err.message);
      return res.redirect(303, '/admin/translation-provider?error=save_failed');
    }
  }
);

// Admin update deposit gateway configuration endpoint
app.post('/api/admin/deposit-gateways', authenticateAdmin, async (req, res) => {
  const {
    bkashNumber,
    nagadNumber,
    binancePayId,
    cryptoUsdtTrc20,
    cryptoUsdtBep20,
  } = req.body || {};

  // Validation
  const cleanBkash = (bkashNumber || '').trim();
  const cleanNagad = (nagadNumber || '').trim();
  const cleanBinance = (binancePayId || '').trim();
  const cleanTrc20 = (cryptoUsdtTrc20 || '').trim();
  const cleanBep20 = (cryptoUsdtBep20 || '').trim();

  if (cleanBkash && !BD_PHONE_REGEX.test(cleanBkash.replace(/[\s\-]/g, ''))) {
    return res.status(400).json({ error: 'Invalid bKash phone number format. Must be a valid Bangladeshi number (e.g. 017XXXXXXXX or +8801XXXXXXXX).' });
  }
  if (cleanNagad && !BD_PHONE_REGEX.test(cleanNagad.replace(/[\s\-]/g, ''))) {
    return res.status(400).json({ error: 'Invalid Nagad phone number format. Must be a valid Bangladeshi number (e.g. 018XXXXXXXX or +8801XXXXXXXX).' });
  }
  if (cleanBinance && !validateBinancePayId(cleanBinance)) {
    return res.status(400).json({ error: 'Invalid Binance Pay ID (8-12 digits or email)' });
  }
  if (cleanTrc20 && !validateTronAddress(cleanTrc20)) {
    return res.status(400).json({ error: 'Invalid Tron (TRC-20) address (Must start with T and have 34 Base58 characters)' });
  }
  if (cleanBep20 && !validateBscAddress(cleanBep20)) {
    return res.status(400).json({ error: 'Invalid BSC (BEP-20) address (Must start with 0x and have 42 hex characters)' });
  }

  const updates = {};
  if (cleanBkash) updates.bkashNumber = cleanBkash;
  if (cleanNagad) updates.nagadNumber = cleanNagad;
  if (cleanBinance) updates.binancePayId = cleanBinance;
  if (cleanTrc20) updates.cryptoUsdtTrc20 = cleanTrc20;
  if (cleanBep20) updates.cryptoUsdtBep20 = cleanBep20;

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No valid non-empty gateway parameters provided to update' });
  }

  // 1. Persist to Firestore system_config for cloud permanence across container restarts
  if (firestoreDb) {
    try {
      await firestoreDb.collection('system_config').doc('deposit_gateways').set({
        ...updates,
        updatedAt: new Date().toISOString(),
      }, { merge: true });
      console.log('[DepositGateways] Successfully persisted gateways to Firestore system_config/deposit_gateways');
    } catch (err) {
      console.warn('[DepositGateways] Could not persist to Firestore:', err.message);
    }
  }

  // 2. Update memory runtime
  if (cleanBkash) process.env.BKASH_NUMBER = cleanBkash;
  if (cleanNagad) process.env.NAGAD_NUMBER = cleanNagad;
  if (cleanBinance) process.env.BINANCE_PAY_ID = cleanBinance;
  if (cleanTrc20) process.env.CRYPTO_USDT_TRC20 = cleanTrc20;
  if (cleanBep20) process.env.CRYPTO_USDT_BEP20 = cleanBep20;

  console.log('[DepositGateways] Admin updated gateway configuration fields:', Object.keys(updates));
  const current = await getDepositGateways();
  return res.json({
    success: true,
    message: 'Deposit gateway configuration updated successfully',
    depositInfo: {
      bkash: { number: current.bkashNum, type: 'Personal / Send Money' },
      nagad: { number: current.nagadNum, type: 'Personal / Send Money' },
      binancePay: { payId: current.binancePayId, name: 'Livocal Global' },
      cryptoUsdt: {
        trc20: { network: 'TRC-20', networkName: 'Tron (TRC-20)', address: current.trc20Addr },
        bep20: { network: 'BEP-20', networkName: 'BNB Smart Chain (BEP-20)', address: current.bep20Addr },
      },
    },
  });
});

// Fetch recipient's payment receiving accounts for P2P transfers
app.get('/api/wallet/recipient-payment-settings', authenticateRequest, paymentSettingsLimiter, async (req, res) => {
  const recipientId = (req.query.recipientId || req.query.userId || '').trim();
  if (!recipientId) {
    return res.status(400).json({ error: 'recipientId is required' });
  }

  if (!firestoreDb) {
    return res.status(503).json({ error: 'Database service unavailable' });
  }

  const callerUid = req.user.uid;

  try {
    // Payment handles are personal data. A stranger who knows a UID must not
    // be able to collect bKash/Nagad/crypto addresses in bulk. Allow full
    // details only when the recipient already contacted the caller (a reply
    // exists in the caller's inbox) or a payment record already links them.
    if (recipientId !== callerUid) {
      let allowed = false;

      const inbox = firestoreDb
        .collection('chats')
        .doc(callerUid)
        .collection('messages');
      const replySnap = await inbox
        .where('senderId', '==', recipientId)
        .limit(1)
        .get();
      allowed = !replySnap.empty;

      if (!allowed) {
        const paymentSnap = await firestoreDb
          .collection('p2p_payments')
          .where('senderId', '==', callerUid)
          .limit(20)
          .get();
        // Only an admin-verified payment proves a real relationship; a client
        // can create its own "pending" record for any recipient.
        allowed = paymentSnap.docs.some((doc) => {
          const data = doc.data() || {};
          return (
            data.recipientId === recipientId && data.status === 'verified'
          );
        });
      }

      if (!allowed) {
        return res.status(403).json({
          error: 'PAYMENT_CONTEXT_REQUIRED',
          message:
            'Payment details are available after this person replies to your message or after a previous payment.',
        });
      }
    }

    const userDocRef = firestoreDb.collection('users').doc(recipientId);
    const [userDoc, walletSettingsDoc] = await Promise.all([
      userDocRef.get(),
      userDocRef.collection('wallet').doc('payment_settings').get()
    ]);

    if (!userDoc.exists && !walletSettingsDoc.exists) {
      return res.status(404).json({ error: 'Recipient not found' });
    }

    const userData = userDoc.exists ? userDoc.data() : {};
    const walletData = walletSettingsDoc.exists ? walletSettingsDoc.data() : {};

    const binancePayId = (walletData.binancePayId || userData.binancePayId || '').trim();
    const cryptoUsdtTrc20 = (walletData.cryptoUsdtTrc20 || userData.cryptoUsdtTrc20 || '').trim();
    const cryptoUsdtBep20 = (walletData.cryptoUsdtBep20 || userData.cryptoUsdtBep20 || '').trim();
    const bkashNumber = (walletData.bkashNumber || userData.bkashNumber || '').trim();
    const nagadNumber = (walletData.nagadNumber || userData.nagadNumber || '').trim();

    return res.json({
      success: true,
      recipientId,
      binancePayId: binancePayId || null,
      cryptoUsdtTrc20: cryptoUsdtTrc20 || null,
      cryptoUsdtBep20: cryptoUsdtBep20 || null,
      bkashNumber: bkashNumber || null,
      nagadNumber: nagadNumber || null,
      isConfigured: !!(binancePayId || cryptoUsdtTrc20 || cryptoUsdtBep20 || bkashNumber || nagadNumber),
    });
  } catch (err) {
    console.error('[Wallet] recipient-payment-settings error:', err);
    return res.status(500).json({ error: 'Failed to fetch recipient payment settings' });
  }
});

// Authenticated user updates their own receiving payment accounts
app.post('/api/wallet/my-payment-settings', authenticateRequest, async (req, res) => {
  const userId = req.user.uid;
  const {
    binancePayId,
    cryptoUsdtTrc20,
    cryptoUsdtBep20,
    bkashNumber,
    nagadNumber,
  } = req.body || {};

  if (!firestoreDb) {
    return res.status(503).json({ error: 'Database service unavailable' });
  }

  // Address & Account validations
  const cleanBinance = typeof binancePayId === 'string' ? binancePayId.trim() : '';
  const cleanTrc20 = typeof cryptoUsdtTrc20 === 'string' ? cryptoUsdtTrc20.trim() : '';
  const cleanBep20 = typeof cryptoUsdtBep20 === 'string' ? cryptoUsdtBep20.trim() : '';
  const cleanBkash = typeof bkashNumber === 'string' ? bkashNumber.trim() : '';
  const cleanNagad = typeof nagadNumber === 'string' ? nagadNumber.trim() : '';

  if (cleanBinance && !validateBinancePayId(cleanBinance)) {
    return res.status(400).json({ error: 'Invalid Binance Pay ID format. Must be an 8-12 digit ID or a valid email address.' });
  }

  if (cleanBkash && !BD_PHONE_REGEX.test(cleanBkash.replace(/[\s\-]/g, ''))) {
    return res.status(400).json({ error: 'Invalid bKash number. Must be a valid 11-digit Bangladeshi mobile number (e.g. 017XXXXXXXX or +8801XXXXXXXX).' });
  }

  if (cleanNagad && !BD_PHONE_REGEX.test(cleanNagad.replace(/[\s\-]/g, ''))) {
    return res.status(400).json({ error: 'Invalid Nagad number. Must be a valid 11-digit Bangladeshi mobile number (e.g. 018XXXXXXXX or +8801XXXXXXXX).' });
  }

  if (cleanTrc20 && !validateTronAddress(cleanTrc20)) {
    return res.status(400).json({ error: 'Invalid TRC-20 USDT address format. Must start with T and be 34 Base58 characters.' });
  }

  if (cleanBep20 && !validateBscAddress(cleanBep20)) {
    return res.status(400).json({ error: 'Invalid BEP-20 USDT address format. Must start with 0x and be 42 characters.' });
  }

  const payload = {
    binancePayId: cleanBinance,
    cryptoUsdtTrc20: cleanTrc20,
    cryptoUsdtBep20: cleanBep20,
    bkashNumber: cleanBkash,
    nagadNumber: cleanNagad,
    updatedAt: new Date().toISOString(),
  };

  try {
    const userRef = firestoreDb.collection('users').doc(userId);
    const batch = firestoreDb.batch();

    // 1. Save in user's wallet/payment_settings subcollection
    const settingsRef = userRef.collection('wallet').doc('payment_settings');
    batch.set(settingsRef, payload, { merge: true });

    // 2. Scrub any legacy payment fields from the public parent user document to isolate PII
    try {
      const userDoc = await userRef.get();
      if (userDoc.exists) {
        batch.update(userRef, {
          binancePayId: FieldValue.delete(),
          cryptoUsdtTrc20: FieldValue.delete(),
          cryptoUsdtBep20: FieldValue.delete(),
          bkashNumber: FieldValue.delete(),
          nagadNumber: FieldValue.delete(),
        });
      }
    } catch (scrubErr) {
      console.warn('[Wallet] Non-fatal error scrubbing legacy payment fields from user doc:', scrubErr.message);
    }

    await batch.commit();

    return res.json({
      success: true,
      message: 'Payment settings saved successfully',
      settings: payload,
    });
  } catch (err) {
    console.error('[Wallet] my-payment-settings error:', err);
    return res.status(500).json({ error: 'Failed to update payment settings' });
  }
});

// Freelancer submits payment verification request (bKash, Nagad, Binance Pay, USDT TRC20/BEP20)
app.post('/api/wallet/payment-request', authenticateRequest, async (req, res) => {
  const userId = req.user.uid;
  const {
    packId,
    senderIdentifier, // phone number OR Binance ID OR USDT wallet address
    senderPhone,      // backward compatibility for bKash/Nagad
    trxId,            // TrxID, TxHash, or Binance Order ID
    paymentMethod,    // 'bKash', 'Nagad', 'Binance_Pay', 'Crypto_USDT_TRC20', 'Crypto_USDT_BEP20'
    promoCode,
  } = req.body || {};

  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });

  // 1. Server-side pack validation (Never trust client minutes/amount)
  const packs = await getBillingPacks();
  const selectedPack = packs[packId];
  if (!selectedPack) {
    return res.status(400).json({ error: 'Invalid packId. Must be starter_60, pro_180, or agency_500' });
  }

  // 2. Validate TrxID / TxHash against strict regex to prevent stored XSS and injection
  if (!trxId || typeof trxId !== 'string' || !trxId.trim()) {
    return res.status(400).json({ error: 'Transaction ID / TxHash is required' });
  }
  const cleanTrx = trxId.trim().replace(/\s+/g, '');
  if (!/^[a-zA-Z0-9_\-]{6,128}$/.test(cleanTrx)) {
    return res.status(400).json({ error: 'Invalid Transaction ID / TxHash format. Must contain 6-128 alphanumeric characters.' });
  }

  // 3. Validate sender identifier
  const rawIdentifier = (senderIdentifier || senderPhone || '').trim();
  if (!rawIdentifier) {
    return res.status(400).json({ error: 'Sender phone number, Binance ID, or crypto wallet address is required' });
  }
  // Strip whitespace so formatted phone numbers (e.g. "+880 1712 345678" or "01712 345 678")
  // and spaced crypto/Binance inputs pass cleanly without rejecting user
  const cleanIdentifier = rawIdentifier.replace(/\s+/g, '');
  if (!/^[a-zA-Z0-9@.+_\-]{1,64}$/.test(cleanIdentifier)) {
    return res.status(400).json({ error: 'Invalid sender identifier format.' });
  }
  const identifier = cleanIdentifier;

  // 4. Validate payment method & determine currency and amount
  const validMethods = ['bKash', 'Nagad', 'Binance_Pay', 'Crypto_USDT_TRC20', 'Crypto_USDT_BEP20'];
  const method = validMethods.includes(paymentMethod) ? paymentMethod : 'bKash';

  // Format checks for blockchain/crypto payments to stop fraudulent inputs immediately
  if (method === 'Crypto_USDT_TRC20') {
    if (!validateTronAddress(identifier)) {
      return res.status(400).json({ error: 'Invalid Tron (TRC-20) sender wallet address format (Must start with T and have 34 Base58 characters).' });
    }
    const cleanHash = cleanTrx.replace(/^0x/, '');
    if (!/^[a-fA-F0-9]{64}$/.test(cleanHash)) {
      return res.status(400).json({ error: 'Invalid Tron TxHash format (Must be 64 hexadecimal characters).' });
    }
  } else if (method === 'Crypto_USDT_BEP20') {
    if (!validateBscAddress(identifier)) {
      return res.status(400).json({ error: 'Invalid BNB Smart Chain (BEP-20) sender wallet address (Must be 0x followed by 40 hex characters).' });
    }
    const cleanHash = cleanTrx.startsWith('0x') ? cleanTrx : `0x${cleanTrx}`;
    if (!/^0x[a-fA-F0-9]{64}$/.test(cleanHash)) {
      return res.status(400).json({ error: 'Invalid BSC TxHash format (Must be 64 hexadecimal characters).' });
    }
  } else if (method === 'Binance_Pay') {
    if (!validateBinancePayId(identifier)) {
      return res.status(400).json({ error: 'Invalid Binance Pay ID or Email address.' });
    }
  } else if (method === 'bKash' || method === 'Nagad') {
    if (!BD_PHONE_REGEX.test(identifier)) {
      return res.status(400).json({ error: `Invalid ${method} sender phone number. Must be a valid Bangladeshi number (e.g. 017XXXXXXXX or +8801XXXXXXXX).` });
    }
  }

  const isCrypto = method === 'Binance_Pay' || method.startsWith('Crypto_USDT');
  const currency = isCrypto ? 'USDT' : 'BDT';
  const expectedAmount = isCrypto ? selectedPack.priceUsdt : selectedPack.priceBdt;

  // Fail-Closed Guard: Ensure deposit gateway is configured on server
  const gateways = await getDepositGateways();
  let gatewayAddress = '';
  if (method === 'bKash') gatewayAddress = gateways.bkashNum;
  else if (method === 'Nagad') gatewayAddress = gateways.nagadNum;
  else if (method === 'Binance_Pay') gatewayAddress = gateways.binancePayId;
  else if (method === 'Crypto_USDT_TRC20') gatewayAddress = gateways.trc20Addr;
  else if (method === 'Crypto_USDT_BEP20') gatewayAddress = gateways.bep20Addr;

  if (!gatewayAddress) {
    return res.status(503).json({
      error: `Payment gateway for ${method} is not configured on the server. Please select another payment method or contact support.`,
    });
  }

  // 5. Server-side promo code validation
  let bonusMinutes = 0;
  let validatedPromo = null;
  if (promoCode && typeof promoCode === 'string' && promoCode.trim()) {
    const cleanPromo = promoCode.trim().toUpperCase();
    if (!/^[A-Z0-9_]{3,20}$/.test(cleanPromo)) {
      return res.status(400).json({ error: 'Invalid promo code format.' });
    }
    if (OFFICIAL_PROMOS[cleanPromo]) {
      bonusMinutes = OFFICIAL_PROMOS[cleanPromo].bonusMinutes;
      validatedPromo = cleanPromo;
    } else {
      return res.status(400).json({ error: `Invalid or expired promo code: ${cleanPromo}` });
    }
  }

  const totalCalculatedMinutes = selectedPack.baseMinutes + bonusMinutes;
  const nowIso = new Date().toISOString();

  try {
    const normalizedTrx = cleanTrx.toUpperCase().replace(/^0X/, '');
    const reqId = `pay_${normalizedTrx.replace(/[^A-Z0-9_-]/g, '_')}`;
    const reqRef = firestoreDb.collection('payment_requests').doc(reqId);

    const paymentData = {
      id: reqId,
      userId,
      userPhone: req.user.phone_number || '',
      senderIdentifier: identifier,
      senderPhone: !isCrypto ? identifier : '',
      senderCryptoWalletOrBinanceId: isCrypto ? identifier : '',
      trxId: cleanTrx,
      normalizedTrxId: normalizedTrx,
      packId: selectedPack.id,
      packName: selectedPack.name,
      baseMinutes: selectedPack.baseMinutes,
      bonusMinutes,
      minutes: totalCalculatedMinutes,
      amount: expectedAmount,
      currency,
      paymentMethod: method,
      promoCode: validatedPromo,
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // Atomic transaction: verify duplicate TrxID, lock promo code, and write request
    await firestoreDb.runTransaction(async (transaction) => {
      const existing = await transaction.get(reqRef);
      if (existing.exists) {
        throw new Error('DUPLICATE_TRX_ID');
      }

      if (validatedPromo) {
        // 1. Check if user has already redeemed this promo
        const promoRef = firestoreDb.collection('users').doc(userId).collection('redeemed_promos').doc(validatedPromo);
        const promoDoc = await transaction.get(promoRef);
        if (promoDoc.exists) {
          throw new Error('PROMO_ALREADY_USED');
        }

        // 2. Check if user already has an active pending request locking this promo code
        const promoLockRef = firestoreDb.collection('users').doc(userId).collection('active_promo_locks').doc(validatedPromo);
        const lockDoc = await transaction.get(promoLockRef);
        if (lockDoc.exists) {
          throw new Error('PROMO_ALREADY_PENDING');
        }

        // Lock promo code atomically
        transaction.set(promoLockRef, {
          promoCode: validatedPromo,
          requestId: reqId,
          lockedAt: nowIso,
        });
      }

      transaction.set(reqRef, paymentData);
    });

    console.log(`[Payment] Real payment request submitted atomically: ${cleanTrx} (${method}) by ${userId} for ${expectedAmount} ${currency} -> ${totalCalculatedMinutes} mins`);
    return res.json({ success: true, payment: paymentData });
  } catch (err) {
    console.error('[Payment] Error submitting payment request:', err.message);
    if (err.message === 'DUPLICATE_TRX_ID') {
      return res.status(409).json({ error: 'This Transaction ID / TxHash has already been submitted.' });
    }
    if (err.message === 'PROMO_ALREADY_USED') {
      return res.status(400).json({ error: `Promo code ${validatedPromo} has already been used on your account.` });
    }
    if (err.message === 'PROMO_ALREADY_PENDING') {
      return res.status(400).json({ error: `You already have an active pending payment request with promo code ${validatedPromo}. Please wait for admin approval.` });
    }
    return res.status(500).json({ error: 'Failed to submit payment request', message: err.message });
  }
});

// Admin list payment verification requests
app.get('/api/admin/payment-requests', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });

  try {
    const limit = Math.min(parseInt(req.query.limit || '100', 10) || 100, 1000);
    const snap = await firestoreDb.collection('payment_requests')
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();

    const requests = [];
    snap.forEach(doc => requests.push({ id: doc.id, ...doc.data() }));

    return res.json({ success: true, count: requests.length, requests });
  } catch (err) {
    console.error('[Admin] Error fetching payment requests:', err.message);
    return res.status(500).json({ error: 'Failed to fetch payment requests' });
  }
});

// Admin Approve or Reject payment request
app.post('/api/admin/payment-request/action', authenticateAdmin, async (req, res) => {
  const { requestId, action, notes, adminName } = req.body || {};
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });

  if (!requestId || !action) {
    return res.status(400).json({ error: 'requestId and action (approve/reject) are required' });
  }

  try {
    const reqRef = firestoreDb.collection('payment_requests').doc(requestId);
    const nowIso = new Date().toISOString();

    if (action === 'approve') {
      let minutesCredited = 0;
      let targetUser = '';
      let paymentMethodUsed = '';
      let paymentAmount = 0;
      let paymentCurrency = 'BDT';
      let paymentPack = '';
      let paymentTrx = '';

      await firestoreDb.runTransaction(async (transaction) => {
        // 1. Fetch payment request inside transaction to lock and prevent race condition
        const reqDoc = await transaction.get(reqRef);
        if (!reqDoc.exists) {
          throw new Error('PAYMENT_NOT_FOUND');
        }

        const pData = reqDoc.data();
        if (pData.status !== 'pending') {
          throw new Error(`ALREADY_${(pData.status || '').toUpperCase()}`);
        }

        targetUser = pData.userId;
        minutesCredited = Number(pData.minutes) || 0;
        paymentMethodUsed = pData.paymentMethod || 'bKash';
        paymentAmount = Number(pData.amount) || 0;
        paymentCurrency = pData.currency || 'BDT';
        paymentPack = pData.packName || pData.packId || 'Minutes';
        paymentTrx = pData.trxId || '';

        // 2. Atomically verify and redeem promo code inside transaction
        if (pData.promoCode) {
          const promoRef = firestoreDb.collection('users').doc(targetUser).collection('redeemed_promos').doc(pData.promoCode);
          const promoDoc = await transaction.get(promoRef);
          if (promoDoc.exists) {
            throw new Error('PROMO_ALREADY_REDEEMED');
          }
          transaction.set(promoRef, {
            promoCode: pData.promoCode,
            bonusMinutes: pData.bonusMinutes || 0,
            redeemedAt: nowIso,
            paymentRequestId: requestId,
          });
          // Remove active promo lock now that promo is permanently redeemed
          const promoLockRef = firestoreDb.collection('users').doc(targetUser).collection('active_promo_locks').doc(pData.promoCode);
          transaction.delete(promoLockRef);
        }

        // 3. Update wallet balance
        const walletRef = firestoreDb.collection('users').doc(targetUser).collection('wallet').doc('current');
        const txRef = firestoreDb.collection('recharge_transactions').doc(`tx_${pData.trxId.replace(/[^a-zA-Z0-9_-]/g, '_')}`);

        const wDoc = await transaction.get(walletRef);
        let wData = wDoc.exists ? wDoc.data() : {
          balanceMinutes: 0,
          trialMinutes: 0,
          trialActive: false,
          trialExpiresAt: nowIso,
          totalMinutesUsed: 0,
          totalMinutesPurchased: 0,
          currency: pData.currency || 'BDT',
          createdAt: nowIso,
        };

        const newBalance = (wData.balanceMinutes || 0) + minutesCredited;
        const newPurchased = (wData.totalMinutesPurchased || 0) + minutesCredited;

        transaction.set(walletRef, {
          ...wData,
          balanceMinutes: newBalance,
          totalMinutesPurchased: newPurchased,
          updatedAt: nowIso,
        }, { merge: true });

        // 4. Record immutable recharge ledger transaction
        transaction.set(txRef, {
          transactionId: `tx_${pData.trxId}`,
          userId: targetUser,
          userPhone: pData.userPhone || '',
          senderIdentifier: pData.senderIdentifier || pData.senderPhone || '',
          packId: pData.packId || 'custom',
          minutesAdded: minutesCredited,
          amountPaid: Number(pData.amount) || 0,
          currency: pData.currency || 'BDT',
          paymentMethod: paymentMethodUsed,
          trxId: pData.trxId,
          promoCode: pData.promoCode || null,
          status: 'completed',
          approvedBy: adminName || 'Admin',
          createdAt: nowIso,
        });

        // 5. Update request status to approved
        transaction.update(reqRef, {
          status: 'approved',
          approvedAt: nowIso,
          approvedBy: adminName || 'Admin',
          notes: sanitizeBoundedNote(notes || 'Verified and approved', 500),
        });
      });

      console.log(`[Admin] Payment ${requestId} APPROVED atomically. ${minutesCredited} mins credited to ${targetUser} (${paymentMethodUsed}).`);
      try {
        const contact = await buyerContact(firestoreDb, targetUser);
        if (contact.email) {
          const template = paymentReceiptEmail({
            minutes: minutesCredited,
            amount: paymentAmount,
            currency: paymentCurrency,
            method: `${paymentMethodUsed}${paymentPack ? ' · ' + paymentPack : ''}`,
            reference: paymentTrx,
            locale: contact.locale,
          });
          sendEmailOnce({
            firestore: firestoreDb,
            dedupeKey: `payment_receipt_${requestId}`,
            to: contact.email,
            subject: template.subject,
            html: template.html,
            text: template.text,
            tag: template.tag,
          }).catch((emailErr) => {
            console.warn('[Admin] payment receipt email failed:', emailErr.message);
          });
        }
      } catch (emailErr) {
        console.warn('[Admin] payment receipt lookup failed:', emailErr.message);
      }
      return res.json({ success: true, status: 'approved', minutesCredited });
    } else if (action === 'reject') {
      await firestoreDb.runTransaction(async (transaction) => {
        const reqDoc = await transaction.get(reqRef);
        if (!reqDoc.exists) throw new Error('PAYMENT_NOT_FOUND');
        const pData = reqDoc.data();
        if (pData.status !== 'pending') {
          throw new Error(`ALREADY_${(pData.status || '').toUpperCase()}`);
        }
        // If payment had promo code locked, release the lock on rejection
        if (pData.promoCode) {
          const promoLockRef = firestoreDb.collection('users').doc(pData.userId).collection('active_promo_locks').doc(pData.promoCode);
          transaction.delete(promoLockRef);
        }
        transaction.update(reqRef, {
          status: 'rejected',
          rejectedAt: nowIso,
          rejectedBy: adminName || 'Admin',
          notes: sanitizeBoundedNote(notes || 'Payment rejected by admin', 500),
        });
      });

      console.log(`[Admin] Payment ${requestId} REJECTED atomically.`);
      return res.json({ success: true, status: 'rejected' });
    } else {
      return res.status(400).json({ error: 'Invalid action. Must be approve or reject' });
    }
  } catch (err) {
    console.error('[Admin] Error processing payment action:', err.message);
    if (err.message === 'ALREADY_APPROVED') {
      return res.status(409).json({ error: 'Payment request has already been approved.' });
    }
    if (err.message === 'ALREADY_REJECTED') {
      return res.status(409).json({ error: 'Payment request has already been rejected.' });
    }
    if (err.message === 'PROMO_ALREADY_REDEEMED') {
      return res.status(409).json({ error: 'Promo code attached to this request was already redeemed.' });
    }
    if (err.message === 'PAYMENT_NOT_FOUND') {
      return res.status(404).json({ error: 'Payment request not found' });
    }
    return res.status(500).json({ error: 'Failed to process payment action', message: err.message });
  }
});

// Admin on-chain verification endpoint for TRC-20 and BEP-20
app.post('/api/admin/verify-onchain', authenticateAdmin, async (req, res) => {
  const { paymentMethod, trxId, expectedAmount, targetAddress } = req.body || {};
  if (!trxId || !paymentMethod) {
    return res.status(400).json({ error: 'trxId and paymentMethod are required' });
  }

  const cleanHash = trxId.trim();

  try {
    if (paymentMethod === 'Crypto_USDT_TRC20') {
      const gateways = await getDepositGateways();
      const expectedDeposit = targetAddress || gateways.trc20Addr;
      if (!expectedDeposit) {
        return res.status(400).json({ verified: false, error: 'Tron (TRC-20) deposit address is not configured on the server.' });
      }
      const hashHex = cleanHash.replace(/^0x/, '');
      if (!/^[a-fA-F0-9]{64}$/.test(hashHex)) {
        return res.status(400).json({ verified: false, error: 'Invalid Tron transaction hash.' });
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const url = `https://apilist.tronscanapi.com/api/transaction-info?hash=${hashHex}`;
      let response;
      try {
        response = await fetch(url, { signal: controller.signal });
      } finally {
        clearTimeout(timeout);
      }

      if (!response.ok) {
        return res.json({ verified: false, error: `Tronscan returned HTTP ${response.status}`, explorerUrl: `https://tronscan.org/#/transaction/${hashHex}` });
      }

      const data = await response.json();
      if (!data || !data.hash) {
        return res.json({
          verified: false,
          error: 'Transaction not found on Tron blockchain. Either pending confirmation or invalid TxHash.',
          explorerUrl: `https://tronscan.org/#/transaction/${hashHex}`,
        });
      }

      return res.json(
        verifyTronUsdtTransaction({
          data,
          expectedDeposit,
          expectedAmount,
        })
      );
    } else if (paymentMethod === 'Crypto_USDT_BEP20') {
      const gateways = await getDepositGateways();
      const expectedDeposit = targetAddress || gateways.bep20Addr;
      if (!expectedDeposit) {
        return res.status(400).json({ verified: false, error: 'BSC (BEP-20) deposit address is not configured on the server.' });
      }
      const hashFormatted = cleanHash.startsWith('0x') ? cleanHash : `0x${cleanHash}`;
      if (!/^0x[a-fA-F0-9]{64}$/.test(hashFormatted)) {
        return res.status(400).json({ verified: false, error: 'Invalid BSC transaction hash.' });
      }

      const rpcUrl = 'https://bsc-dataseed.binance.org';
      const rpcCall = async (method, params, id) => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 6000);
        try {
          const response = await fetch(rpcUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id,
              method,
              params,
            }),
            signal: controller.signal,
          });
          if (!response.ok) {
            throw new Error(`BSC RPC returned HTTP ${response.status}`);
          }
          return await response.json();
        } finally {
          clearTimeout(timeout);
        }
      };

      const rpcResult = await rpcCall(
        'eth_getTransactionReceipt',
        [hashFormatted],
        1
      );
      const receipt = rpcResult?.result;

      if (!receipt) {
        return res.json({
          verified: false,
          error: 'Transaction receipt not found on BNB Smart Chain. Confirm tx hash or allow time to mine.',
          explorerUrl: `https://bscscan.com/tx/${hashFormatted}`,
        });
      }

      let latestBlockHex = '0x0';
      try {
        const blockResult = await rpcCall('eth_blockNumber', [], 2);
        latestBlockHex = blockResult?.result || '0x0';
      } catch (blockErr) {
        return res.json({
          verified: false,
          error: 'Could not verify BNB Smart Chain confirmations. Try again shortly.',
          explorerUrl: `https://bscscan.com/tx/${receipt.transactionHash}`,
        });
      }

      return res.json(
        verifyBep20UsdtReceipt({
          receipt,
          latestBlockNumber: latestBlockHex,
          expectedDeposit,
          expectedAmount,
          minConfirmations: DEFAULT_MIN_BSC_CONFIRMATIONS,
        })
      );
    } else {
      return res.status(400).json({ error: 'On-chain verification only applies to Crypto_USDT_TRC20 or Crypto_USDT_BEP20' });
    }
  } catch (err) {
    console.error('[OnChainVerify] Error verifying transaction:', err.message);
    return res.status(500).json({ error: 'Verification failed', message: err.message });
  }
});

// Resolves the "phone or UID" field used by admin top-up tools. Phone numbers
// live in Firebase Auth now (the shared users doc deliberately omits them).
async function resolveAdminUserUid({ userId, phone }) {
  const raw = String(userId || phone || '').trim();
  if (!raw || !firestoreDb) return '';

  // Direct UID, or a phone that happens to equal a document id.
  const direct = await firestoreDb.collection('users').doc(raw).get();
  if (direct.exists) return raw;

  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7) return '';

  const e164Candidates = new Set();
  if (raw.startsWith('+')) e164Candidates.add(`+${digits}`);
  if (digits.startsWith('880')) e164Candidates.add(`+${digits}`);
  else if (digits.startsWith('0')) e164Candidates.add(`+880${digits.slice(1)}`);
  else {
    e164Candidates.add(`+880${digits}`);
    e164Candidates.add(`+${digits}`);
  }

  if (authService) {
    for (const e164 of e164Candidates) {
      try {
        const record = await authService.getUserByPhoneNumber(e164);
        if (record?.uid) return record.uid;
      } catch (_) {
        // auth/user-not-found is expected for unknown numbers
      }
    }
  }

  // Legacy rows may still carry a phone field.
  const values = new Set([raw, digits, ...e164Candidates]);
  for (const value of values) {
    for (const field of ['phone.number', 'phone.formattedNumber']) {
      const query = await firestoreDb
        .collection('users')
        .where(field, '==', value)
        .limit(1)
        .get();
      if (!query.empty) return query.docs[0].id;
    }
  }
  return '';
}

// Admin Manual Top-up endpoint with Idempotency Protection
app.post('/api/admin/wallet/topup', authenticateAdmin, async (req, res) => {
  const { phone, userId, minutes, amount, notes, adminName, idempotencyKey, transactionId } = req.body || {};
  const isTrial = req.body?.trial === true || req.body?.trial === 'true';
  const requestedMinutes = parseInt(minutes, 10);
  const minutesToAdd = isTrial ? 20 : requestedMinutes;
  if (isNaN(minutesToAdd) || minutesToAdd <= 0) {
    return res.status(400).json({ error: 'Valid minutes amount required' });
  }

  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });

  // Idempotency key sanitization
  const rawIdempotencyKey = idempotencyKey || req.headers['idempotency-key'] || transactionId;
  const cleanIdempotencyKey = (typeof rawIdempotencyKey === 'string' && rawIdempotencyKey.trim().length > 0)
    ? rawIdempotencyKey.trim().replace(/[^a-zA-Z0-9_-]/g, '').substring(0, 64)
    : null;

  try {
    const targetUid = await resolveAdminUserUid({ userId, phone });

    if (!targetUid) {
      return res.status(404).json({ error: 'User not found with the provided phone or ID' });
    }

    // Safety duplicate prevention: ONLY check 120s window for KEYLESS requests.
    // Distinct requests with distinct idempotency keys (e.g. separate manual topups from modal) must proceed unhindered!
    if (!cleanIdempotencyKey) {
      const twoMinutesAgoIso = new Date(Date.now() - 120 * 1000).toISOString();
      try {
        const recentDuplicates = await firestoreDb.collection('recharge_transactions')
          .where('userId', '==', targetUid)
          .where('packId', '==', isTrial ? 'admin_trial' : 'admin_topup')
          .where('status', '==', 'completed')
          .where('createdAt', '>=', twoMinutesAgoIso)
          .limit(5)
          .get();

        for (const d of recentDuplicates.docs) {
          const txData = d.data() || {};
          if ((txData.minutesAdded || 0) === minutesToAdd || isTrial) {
            return res.status(200).json({
              success: true,
              alreadyProcessed: true,
              trial: isTrial,
              transactionId: d.id,
              minutesAdded: txData.minutesAdded || (isTrial ? 20 : 0),
              message: `Keyless ${isTrial ? 'trial activation' : 'top-up of ' + minutesToAdd + 'm'} was already processed for this user within the last 2 minutes (TxID: ${d.id}). Provide an explicit idempotencyKey for distinct transactions.`,
            });
          }
        }
      } catch (dupErr) {
        console.error(
          '[Admin Topup] Duplicate check failed (verify composite index):',
          dupErr.code || '',
          dupErr.message
        );
      }
    }

    const walletRef = firestoreDb.collection('users').doc(targetUid).collection('wallet').doc('current');
    // Deterministic fallback key tied to user, minutes, and 1-minute time bucket if no idempotency key provided
    const txId = cleanIdempotencyKey
      ? (cleanIdempotencyKey.startsWith('topup_') ? cleanIdempotencyKey : `topup_${cleanIdempotencyKey}`)
      : `adm_tx_${targetUid.substring(0, 8)}_${minutesToAdd}_${Math.floor(Date.now() / 60000)}`;
    const txRef = firestoreDb.collection('recharge_transactions').doc(txId);

    const nowIso = new Date().toISOString();

    const result = await firestoreDb.runTransaction(async (transaction) => {
      // 1. Check idempotency: READ txRef before writes!
      const txDoc = await transaction.get(txRef);
      if (txDoc.exists) {
        const existingTx = txDoc.data() || {};
        if (existingTx.userId && existingTx.userId !== targetUid) {
          return { conflict: true, transactionId: txId };
        }
        return {
          alreadyProcessed: true,
          wallet: null,
          transactionId: txId,
          minutesAdded: existingTx.minutesAdded || minutesToAdd,
        };
      }

      // 2. READ walletRef
      const doc = await transaction.get(walletRef);
      let data = doc.exists ? doc.data() : {
        balanceMinutes: 0,
        trialMinutes: 0,
        trialActive: false,
        trialExpiresAt: nowIso,
        totalMinutesUsed: 0,
        totalMinutesPurchased: 0,
        currency: 'BDT',
        createdAt: nowIso,
      };

      const newBalance = isTrial
        ? (data.balanceMinutes || 0)
        : (data.balanceMinutes || 0) + minutesToAdd;
      const newPurchased = isTrial
        ? (data.totalMinutesPurchased || 0)
        : (data.totalMinutesPurchased || 0) + minutesToAdd;

      const updated = {
        ...data,
        balanceMinutes: newBalance,
        totalMinutesPurchased: newPurchased,
        ...(isTrial
          ? {
              trialMinutes: 20,
              trialActive: true,
              trialExpiresAt: new Date(
                Date.now() + 14 * 24 * 60 * 60 * 1000
              ).toISOString(),
            }
          : {}),
        updatedAt: nowIso,
      };

      transaction.set(walletRef, updated, { merge: true });

      transaction.set(txRef, {
        transactionId: txId,
        idempotencyKey: cleanIdempotencyKey || null,
        userId: targetUid,
        userPhone: phone || data.phone || '',
        packId: isTrial ? 'admin_trial' : 'admin_topup',
        minutesAdded: isTrial ? 0 : minutesToAdd,
        trialMinutes: isTrial ? 20 : 0,
        amountPaid: isTrial ? 0 : Number(amount) || 0,
        currency: 'BDT',
        paymentMethod: isTrial ? 'Admin Trial Grant' : 'Admin Manual Credit',
        notes: sanitizeBoundedNote(
          notes ||
            (isTrial
              ? `Free 20-minute trial granted by ${adminName || 'SuperAdmin'}`
              : `Credited by ${adminName || 'SuperAdmin'}`),
          500
        ),
        status: 'completed',
        createdAt: nowIso,
      });

      return {
        alreadyProcessed: false,
        wallet: updated,
        transactionId: txId,
      };
    });

    if (result.conflict) {
      return res.status(409).json({
        error: 'idempotency_key_conflict',
        message: 'This idempotency key was already used for a different user.',
      });
    }

    if (result.alreadyProcessed) {
      console.log(`[Admin] Topup idempotent retry detected for ${txId}. Returning existing status.`);
      return res.json({
        success: true,
        alreadyProcessed: true,
        trial: isTrial,
        userId: targetUid,
        transactionId: txId,
        message: isTrial
          ? 'Trial grant already processed (idempotent)'
          : 'Top-up already processed (idempotent)',
      });
    }

    console.log(
      isTrial
        ? `[Admin] Activated 20-minute trial for user ${targetUid}`
        : `[Admin] Successfully topped up ${minutesToAdd} minutes for user ${targetUid}`
    );
    void emailRechargeReceipt({
      uid: targetUid,
      minutes: isTrial ? 20 : minutesToAdd,
      amount: isTrial ? 0 : Number(amount) || 0,
      currency: 'BDT',
      method: isTrial ? 'Admin Trial Grant' : 'Admin Manual Credit',
      reference: txId,
      trial: isTrial,
      dedupeKey: `recharge_receipt_${txId}`,
    });
    return res.json({
      success: true,
      trial: isTrial,
      userId: targetUid,
      wallet: result.wallet,
      transactionId: txId,
    });
  } catch (err) {
    console.error('[Admin] Error performing topup:', err.message);
    return res.status(500).json({ error: 'Top-up failed', message: err.message });
  }
});

// Admin endpoint to backfill metadata and prune expired legacy statuses (>24h old)
app.post('/api/admin/cleanup-legacy-storage', authenticateAdmin, async (req, res) => {
  if (!storageService) {
    return res.status(503).json({ error: 'Firebase Storage service is not initialized' });
  }

  try {
    const bucket = storageService.bucket();
    const stats = {
      legacyStatusesScanned: 0,
      expiredStatusesDeleted: 0,
      statusesBackfilled: 0,
      legacyAttachmentsScanned: 0,
      attachmentsBackfilled: 0,
    };

    // 1. Process legacy statuses
    const [statusFiles] = await bucket.getFiles({ prefix: 'statuses/' });
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;

    for (const file of statusFiles) {
      const parts = file.name.split('/');
      // Legacy format: statuses/{fileName} (depth == 2)
      if (parts.length === 2 && parts[1]) {
        stats.legacyStatusesScanned++;
        const [meta] = await file.getMetadata();
        const created = new Date(meta.timeCreated).getTime();

        // Expired status: statuses are strictly ephemeral (24 hours)
        if (created < oneDayAgo) {
          await file.delete();
          stats.expiredStatusesDeleted++;
        } else {
          // If created within 24h, backfill authorId if filename starts with userId
          const fileName = parts[1];
          const authorMatch = fileName.match(/^([a-zA-Z0-9_-]+)[_.].*/);
          if (authorMatch && (!meta.metadata || !meta.metadata.authorId)) {
            await file.setMetadata({
              metadata: {
                ...(meta.metadata || {}),
                authorId: authorMatch[1],
              },
            });
            stats.statusesBackfilled++;
          }
        }
      }
    }

    // 2. Process legacy attachments
    const [attachFiles] = await bucket.getFiles({ prefix: 'attachments/' });
    for (const file of attachFiles) {
      const parts = file.name.split('/');
      // Legacy format: attachments/{fileName} (depth == 2)
      if (parts.length === 2 && parts[1]) {
        stats.legacyAttachmentsScanned++;
        const [meta] = await file.getMetadata();
        const fileName = parts[1];
        const senderMatch = fileName.match(/^([a-zA-Z0-9_-]+)[_.].*/);
        if (senderMatch && (!meta.metadata || !meta.metadata.senderId)) {
          await file.setMetadata({
            metadata: {
              ...(meta.metadata || {}),
              senderId: senderMatch[1],
            },
          });
          stats.attachmentsBackfilled++;
        }
      }
    }

    res.json({ success: true, stats });
  } catch (err) {
    console.error('Storage cleanup error:', err.message);
    res.status(500).json({ error: 'Failed to process legacy storage cleanup', details: err.message });
  }
});

/**
 * POST /api/admin/migrate-user-payment-pii
 * Authenticated admin endpoint to scrub legacy payment addresses from all /users documents
 * and migrate them into users/{userId}/wallet/payment_settings.
 * Eliminates PII leaks and prevents rules update violations for legacy users.
 */
app.post('/api/admin/migrate-user-payment-pii', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });

  const PAYMENT_FIELDS = [
    'binancePayId',
    'cryptoUsdtTrc20',
    'cryptoUsdtBep20',
    'bkashNumber',
    'nagadNumber',
  ];

  try {
    const usersSnapshot = await firestoreDb.collection('users').get();
    let scannedUsers = 0;
    let migratedUsers = 0;
    let scrubbedUsers = 0;

    for (const userDoc of usersSnapshot.docs) {
      scannedUsers++;
      const userData = userDoc.data();
      const paymentUpdates = {};
      const deleteUpdates = {};
      let hasLegacyPayment = false;

      for (const field of PAYMENT_FIELDS) {
        if (field in userData) {
          hasLegacyPayment = true;
          const val = userData[field];
          if (typeof val === 'string' && val.trim().length > 0) {
            paymentUpdates[field] = val.trim();
          }
          deleteUpdates[field] = FieldValue.delete();
        }
      }

      if (hasLegacyPayment) {
        const batch = firestoreDb.batch();
        if (Object.keys(paymentUpdates).length > 0) {
          const settingsRef = userDoc.ref.collection('wallet').doc('payment_settings');
          paymentUpdates.updatedAt = new Date().toISOString();
          paymentUpdates.migratedFromUserDoc = true;
          batch.set(settingsRef, paymentUpdates, { merge: true });
          migratedUsers++;
        }
        batch.update(userDoc.ref, deleteUpdates);
        await batch.commit();
        scrubbedUsers++;
      }
    }

    try {
      await firestoreDb.collection('_system_migrations').doc('payment_pii_isolation').set({
        completed: true,
        completedAt: new Date().toISOString(),
        scannedUsers,
        migratedUsers,
        scrubbedUsers,
        triggeredBy: 'admin_api',
      }, { merge: true });
    } catch (saveErr) {
      console.warn('[AdminMigratePaymentPII] Could not save migration status doc:', saveErr.message);
    }

    return res.json({
      success: true,
      scannedUsers,
      migratedUsers,
      scrubbedUsers,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[AdminMigratePaymentPII] Error:', err.message);
    return res.status(500).json({ error: 'Failed to migrate user payment fields', details: err.message });
  }
});

/**
 * Authoritative background sweeper to purge expired disappearing messages across all chats.
 * Compares Firestore Timestamps accurately without cross-type serialization flaws.
 */
async function purgeExpiredMessagesCore() {
  if (!firestoreDb) return 0;
  const nowTimestamp = Timestamp.now();
  let deletedCount = 0;
  let lastChatDoc = null;
  let hasMore = true;

  while (hasMore) {
    let query = firestoreDb.collection('chats').limit(100);
    if (lastChatDoc) {
      query = query.startAfter(lastChatDoc);
    }
    const chatsSnap = await query.get();
    if (chatsSnap.empty) {
      hasMore = false;
      break;
    }
    lastChatDoc = chatsSnap.docs[chatsSnap.docs.length - 1];
    if (chatsSnap.docs.length < 100) {
      hasMore = false;
    }

    for (const chatDoc of chatsSnap.docs) {
      const msgsSnap = await chatDoc.ref.collection('messages')
        .where('expiresAt', '<=', nowTimestamp)
        .limit(100)
        .get();

      if (msgsSnap.empty) continue;

      const purgedIds = [];
      for (const mDoc of msgsSnap.docs) {
        try {
          const msgData = mDoc.data() || {};
          const senderUid = String(msgData.senderId || '');
          const url = String(msgData.attachment?.url || '');
          if (
            url &&
            senderUid &&
            (await isMediaOwnedByUid({
              firestore: firestoreDb,
              uid: senderUid,
              url,
            }))
          ) {
            await deleteMediaUrl(url);
          }
        } catch (mediaErr) {
          console.warn(
            `[DisappearingMessages] media cleanup ${mDoc.id}:`,
            mediaErr?.message || mediaErr
          );
        }
        await mDoc.ref.delete();
        purgedIds.push(mDoc.id);
        deletedCount++;
      }

      // Notify recipient device with high-priority silent FCM push to purge local Isar storage immediately!
      const recipientUid = chatDoc.id;
      if (purgedIds.length > 0) {
        try {
          await sendPushToUser(recipientUid, {
            data: {
              type: 'PURGE_EXPIRED',
              messageId: purgedIds[0],
              messageIds: JSON.stringify(purgedIds),
            },
            android: { priority: 'high' },
          });
        } catch (pushErr) {
          console.warn(`[PurgePush] FCM send failed for ${recipientUid}:`, pushErr.message);
        }
      }
    }
  }
  return deletedCount;
}

// Scheduled server-side cleanup task: runs every 10 minutes to guarantee cloud disappearing message deletion
setInterval(async () => {
  try {
    const count = await purgeExpiredMessagesCore();
    if (count > 0) {
      console.log(`[DisappearingMessages] Scheduled server purge deleted ${count} expired message(s)`);
    }
  } catch (err) {
    console.warn('[DisappearingMessages] Scheduled server purge note:', err.message);
  }
}, 10 * 60 * 1000);

/**
 * Deletes status stories older than 24 hours together with their Cloudinary
 * image. Firestore expiry alone left the public asset online forever.
 */
async function purgeExpiredStatusesCore() {
  if (!firestoreDb) return 0;
  const cutoff = Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000);
  let deleted = 0;
  try {
    const snap = await firestoreDb
      .collection('statuses')
      .where('timestamp', '<', cutoff)
      .limit(200)
      .get();
    for (const doc of snap.docs) {
      const statusData = doc.data() || {};
      const ownerUid = String(statusData.userId || '');
      const mediaUrl = statusData.mediaUrl;
      try {
        if (
          mediaUrl &&
          ownerUid &&
          (await isMediaOwnedByUid({
            firestore: firestoreDb,
            uid: ownerUid,
            url: mediaUrl,
          }))
        ) {
          await deleteMediaUrl(mediaUrl);
        }
        await doc.ref.delete();
        deleted++;
      } catch (err) {
        console.warn(
          `[StatusCleanup] Could not delete status ${doc.id}:`,
          err?.message || err
        );
      }
    }
  } catch (err) {
    console.warn('[StatusCleanup] query failed:', err.message);
  }
  return deleted;
}

setInterval(async () => {
  try {
    const count = await purgeExpiredStatusesCore();
    if (count > 0) {
      console.log(`[StatusCleanup] Purged ${count} expired status update(s)`);
    }
  } catch (err) {
    console.warn('[StatusCleanup] scheduled note:', err.message);
  }
}, 15 * 60 * 1000);
setTimeout(() => {
  void purgeExpiredStatusesCore();
}, 60 * 1000).unref?.();

/**
 * POST /api/admin/purge-expired-messages
 * Authenticated admin endpoint to safely purge expired disappearing messages using Firestore Timestamps.
 * Strictly protected by authenticateAdmin middleware and uses Timestamp comparison to avoid cross-type bugs.
 */
app.post('/api/admin/purge-expired-messages', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });
  try {
    const deletedCount = await purgeExpiredMessagesCore();
    return res.json({
      success: true,
      purgedCount: deletedCount,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[AdminPurgeMessages] Error purging expired messages:', err.message);
    return res.status(500).json({ error: 'Failed to purge expired messages' });
  }
});

/**
 * GET /api/admin/feedback
 * In-app support messages surfaced in the admin inbox.
 */
app.get('/api/admin/feedback', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });
  try {
    const snap = await firestoreDb.collection('feedback').limit(200).get();
    const feedback = snap.docs
      .map((doc) => {
        const data = doc.data() || {};
        const phone = String(data.phoneNumber || '');
        return {
          id: doc.id,
          userId: data.userId || '',
          phoneMasked: phone.length >= 4 ? `••••${phone.slice(-4)}` : '',
          message: data.message || '',
          platform: data.platform || '',
          appVersion: data.appVersion || '',
          status: data.status || 'open',
          createdAt:
            data.createdAt?.toDate?.().toISOString?.() ||
            (typeof data.createdAt === 'string' ? data.createdAt : ''),
        };
      })
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
    return res.json({ count: feedback.length, feedback });
  } catch (err) {
    console.error('[AdminFeedback] list error:', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

/**
 * GET /api/admin/reports
 * Authenticated admin endpoint to review abuse and contact reports.
 * Protected by authenticateAdmin middleware.
 */
app.get('/api/admin/reports', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const snap = await firestoreDb.collection('reports')
      .orderBy('timestamp', 'desc')
      .limit(limit)
      .get();

    const reports = snap.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
      timestamp: doc.data().timestamp?.toDate ? doc.data().timestamp.toDate().toISOString() : null,
    }));

    return res.json({
      success: true,
      count: reports.length,
      reports,
    });
  } catch (err) {
    console.error('[AdminReports] Error fetching reports:', err.message);
    return res.status(500).json({ error: 'Failed to fetch reports' });
  }
});

/**
 * POST /api/admin/reports/:id/action
 * Authenticated admin endpoint to update review status of a report.
 */
app.post('/api/admin/reports/:id/action', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore service unavailable' });
  try {
    const { id } = req.params;
    const { status, adminNotes } = req.body;
    if (!status || !['pending_review', 'resolved', 'dismissed', 'action_taken'].includes(status)) {
      return res.status(400).json({ error: 'Invalid report status' });
    }

    const reportRef = firestoreDb.collection('reports').doc(id);
    const doc = await reportRef.get();
    if (!doc.exists) {
      return res.status(404).json({ error: 'Report not found' });
    }

    await reportRef.update({
      status,
      adminNotes: adminNotes || null,
      reviewedAt: new Date().toISOString(),
    });

    return res.json({ success: true, id, status });
  } catch (err) {
    console.error('[AdminReports] Error updating report:', err.message);
    return res.status(500).json({ error: 'Failed to update report status' });
  }
});

/**
 * GET /api/admin/whoami
 * Lets the dashboard detect an existing session cookie without asking for the
 * secret again.
 */
app.get('/api/admin/whoami', authenticateAdmin, (req, res) => {
  res.json({ ok: true });
});

/**
 * GET /api/admin/health-detail
 * Full relay health detail for the signed-in admin dashboard. Reuses the same
 * builder as the deploy-key ops monitor so the browser never needs
 * RULES_DEPLOY_SECRET.
 */
app.get('/api/admin/health-detail', authenticateAdmin, async (req, res) => {
  try {
    return res.json(await buildHealthDetail());
  } catch (err) {
    console.error('[AdminHealth] detail failed:', err.message);
    return res.status(503).json({ error: 'health_detail_failed' });
  }
});

/**
 * GET /api/admin/users?q=&limit=
 * Admin user directory. The public client can never list users; this endpoint
 * exists only behind the admin secret and masks phone numbers.
 */
app.get('/api/admin/users', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore unavailable' });
  const q = String(req.query.q || '').trim().toLowerCase();
  const limit = Math.min(parseInt(req.query.limit || '40', 10) || 40, 200);

  try {
    const snap = await firestoreDb.collection('users').limit(500).get();

    // The shared users/{uid} document deliberately omits the phone number.
    // Resolve it from Firebase Auth in batches for the admin view.
    const authPhones = new Map();
    if (authService) {
      const uids = snap.docs.map((doc) => doc.id);
      for (let i = 0; i < uids.length; i += 100) {
        try {
          const result = await authService.getUsers(
            uids.slice(i, i + 100).map((uid) => ({ uid }))
          );
          for (const user of result.users || []) {
            if (user.phoneNumber) authPhones.set(user.uid, user.phoneNumber);
          }
        } catch (err) {
          console.warn('[AdminUsers] phone lookup failed:', err.message);
        }
      }
    }

    const rows = [];
    for (const doc of snap.docs) {
      const d = doc.data() || {};
      const rawPhone = (typeof d.phone === 'string'
        ? d.phone
        : (d.phone && typeof d.phone === 'object' ? `${d.phone.code || ''}${d.phone.number || ''}` : ''))
        || authPhones.get(doc.id)
        || '';
      const name = String(d.name || '');
      const haystack = `${name} ${rawPhone} ${doc.id}`.toLowerCase();
      if (q && !haystack.includes(q)) continue;
      rows.push({
        id: doc.id,
        name,
        avatarUrl: d.avatarUrl || '',
        activityStatus: d.activityStatus || 'offline',
        spokenLanguage: d.spokenLanguage || '',
        phoneMasked: rawPhone ? `••••${rawPhone.slice(-4)}` : '',
      });
    }
    res.json({ users: rows.slice(0, limit), total: rows.length });
  } catch (err) {
    console.error('[AdminUsers] list error:', err.message);
    res.status(500).json({ error: 'Failed to list users' });
  }
});

/**
 * GET /api/admin/users/:uid
 * One-screen profile for support: wallet, recent calls, billing rows.
 */
app.get('/api/admin/users/:uid', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore unavailable' });
  const uid = String(req.params.uid || '').trim();
  if (!uid || uid.length > 128) return res.status(400).json({ error: 'Invalid uid' });

  try {
    const userSnap = await firestoreDb.collection('users').doc(uid).get();
    if (!userSnap.exists) return res.status(404).json({ error: 'User not found' });

    const d = userSnap.data() || {};
    let authPhone = '';
    if (authService) {
      try {
        const authUser = await authService.getUser(uid);
        authPhone = authUser.phoneNumber || '';
      } catch (_) {}
    }
    const [walletSnap, outgoing, incoming, billingOut, billingIn] = await Promise.all([
      firestoreDb.collection('users').doc(uid).collection('wallet').doc('current').get(),
      firestoreDb.collection('calls').where('callerId', '==', uid).limit(20).get(),
      firestoreDb.collection('calls').where('calleeId', '==', uid).limit(20).get(),
      firestoreDb.collection('call_billing_records').where('callerId', '==', uid).limit(20).get().catch(() => null),
      firestoreDb.collection('call_billing_records').where('calleeId', '==', uid).limit(20).get().catch(() => null),
    ]);

    const calls = [];
    for (const doc of [...outgoing.docs, ...incoming.docs]) {
      const c = doc.data() || {};
      calls.push({
        id: doc.id,
        callerId: c.callerId || '',
        calleeId: c.calleeId || '',
        status: c.status || '',
        durationSeconds: c.durationSeconds || 0,
        createdAt: c.createdAt || null,
      });
    }
    calls.sort((a, b) => dateValue(b.createdAt) - dateValue(a.createdAt));

    // Resolve the other party's display name for the admin call list.
    const peerIds = [
      ...new Set(
        calls
          .map((call) =>
            call.callerId === uid ? call.calleeId : call.callerId
          )
          .filter(Boolean)
      ),
    ].slice(0, 20);
    const peerNames = new Map();
    await Promise.all(
      peerIds.map(async (peerId) => {
        try {
          const peerSnap = await firestoreDb
            .collection('users')
            .doc(peerId)
            .get();
          if (peerSnap.exists) {
            peerNames.set(peerId, peerSnap.data()?.name || '');
          }
        } catch (_) {}
      })
    );
    for (const call of calls) {
      const peerId =
        call.callerId === uid ? call.calleeId : call.callerId;
      call.peerId = peerId;
      call.peerName = peerNames.get(peerId) || '';
    }

    const ledgerDocs = [...(billingOut?.docs || []), ...(billingIn?.docs || [])];
    const seenLedgerIds = new Set();
    const ledger = ledgerDocs
      .filter((doc) => {
        if (seenLedgerIds.has(doc.id)) return false;
        seenLedgerIds.add(doc.id);
        return true;
      })
      .map((doc) => {
        const b = doc.data() || {};
        const translationProvider = normalizeProviderId(
          b.translationProvider || 'gemini'
        );
        const providerCostUsd = resolveLedgerProviderCost(
          b,
          translationProvider
        );
        return {
          id: doc.id,
          callId: b.callId || '',
          minuteIndex: b.minuteIndex || 0,
          minutes: 1,
          revenueBdt: b.retailBdt ?? b.retailRateBdt ?? 0,
          cost: providerCostUsd,
          translationProvider,
          providerCostUsd,
          at: b.timestamp || b.createdAt || null,
        };
      })
      .sort((a, b) => dateValue(b.at) - dateValue(a.at))
      .slice(0, 20);

    res.json({
      user: {
        id: uid,
        name: d.name || '',
        avatarUrl: d.avatarUrl || '',
        activityStatus: d.activityStatus || 'offline',
        spokenLanguage: d.spokenLanguage || '',
        defaultDisappearingTimer: d.defaultDisappearingTimer || 'Off',
        phoneMasked: authPhone ? `••••${authPhone.slice(-4)}` : '',
      },
      wallet: walletSnap.exists ? walletSnap.data() : null,
      calls: calls.slice(0, 20),
      ledger: ledger.slice(0, 20),
    });
  } catch (err) {
    console.error('[AdminUsers] detail error:', err.message);
    res.status(500).json({ error: 'Failed to load user' });
  }
});

/**
 * GET /api/admin/users/:uid/phone
 * Full phone reveal for support. Every reveal is written to admin_audit.
 */
app.get('/api/admin/users/:uid/phone', authenticateAdmin, async (req, res) => {
  if (!authService) return res.status(503).json({ error: 'auth_unavailable' });
  const uid = String(req.params.uid || '').trim();
  if (!uid || uid.length > 128) {
    return res.status(400).json({ error: 'invalid_uid' });
  }
  try {
    const user = await authService.getUser(uid);
    if (!user.phoneNumber) {
      return res.status(404).json({ error: 'no_phone' });
    }
    if (firestoreDb) {
      await firestoreDb
        .collection('admin_audit')
        .add({
          method: 'GET',
          path: `/api/admin/users/${uid}/phone`,
          action: 'reveal_phone',
          targetUid: uid,
          admin: req.adminUser?.uid || 'admin',
          ip: req.ip || '',
          at: new Date().toISOString(),
          atMs: Date.now(),
          ua: String(req.headers['user-agent'] || '').slice(0, 180),
        })
        .catch(() => {});
    }
    return res.json({ phone: user.phoneNumber });
  } catch (err) {
    console.error('[AdminUsers] phone reveal failed:', err.message);
    return res.status(404).json({ error: 'user_not_found' });
  }
});

/**
 * GET /api/admin/export/:type?days=
 * CSV exports for the financial tables and the user directory.
 */
app.get('/api/admin/export/:type', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore unavailable' });
  const type = String(req.params.type || '').replace(/\.csv$/i, '');
  if (!['recharges', 'ledger', 'p2p', 'payments', 'users'].includes(type)) {
    return res.status(404).json({ error: 'unknown_export' });
  }
  try {
    const result = await buildExport({
      firestore: firestoreDb,
      auth: authService,
      type,
      days: req.query.days,
    });
    if (!result) return res.status(404).json({ error: 'unknown_export' });
    firestoreDb
      .collection('admin_audit')
      .add({
        action: 'export_csv',
        type,
        rows: result.rowCount,
        days: Number(req.query.days) || 0,
        admin: req.adminUser?.uid || 'admin',
        ip: req.ip || '',
        at: new Date().toISOString(),
        atMs: Date.now(),
        ua: String(req.headers['user-agent'] || '').slice(0, 180),
      })
      .catch(() => {});
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`
    );
    res.setHeader('Cache-Control', 'no-store');
    return res.send(result.csv);
  } catch (err) {
    console.error('[Admin] CSV export failed:', err.message);
    return res.status(500).json({ error: 'export_failed' });
  }
});

/**
 * GET /api/admin/audit
 * Recent privileged actions (written by authenticateAdmin).
 */
app.get('/api/admin/otp/status', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore unavailable' });
  try {
    const status = await otpDebugStatus(
      firestoreDb,
      String(req.query.phone || '')
    );
    return res.json({ ok: true, status });
  } catch (err) {
    return res.status(500).json({ error: 'lookup_failed', message: err.message });
  }
});

app.get('/api/admin/audit', authenticateAdmin, async (req, res) => {
  if (!firestoreDb) return res.status(503).json({ error: 'Firestore unavailable' });
  const limit = Math.min(parseInt(req.query.limit || '100', 10) || 100, 300);
  try {
    const snap = await firestoreDb
      .collection('admin_audit')
      .orderBy('atMs', 'desc')
      .limit(limit)
      .get();
    const entries = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
    res.json({ entries });
  } catch (err) {
    console.error('[AdminAudit] list error:', err.message);
    res.json({ entries: [] });
  }
});


app.post(
  '/api/contacts/match',
  apiLimiter,
  authenticateRequest,
  contactsLimiter,
  validateBody(MatchContactsSchema),
  async (req, res) => {
    try {
      const { phoneNumbers } = req.body;

      if (!firestoreDb) {
        return res.status(503).json({ error: 'Firestore database service is currently unavailable' });
      }

      const requested = phoneNumbers.slice(0, 500);
      const hashCandidates = new Set();
      const digitsCandidates = new Set();
      const e164Candidates = new Set();
      for (const raw of requested) {
        const text = String(raw || '').trim();
        const hashMatch = /^sha256:([a-f0-9]{64})$/i.exec(text);
        if (hashMatch) {
          hashCandidates.add(hashMatch[1].toLowerCase());
          continue;
        }
        const digits = text.replace(/\D/g, '');
        if (digits.length < 6 || digits.length > 15) continue;
        digitsCandidates.add(digits);
        if (text.startsWith('+')) {
          e164Candidates.add(`+${digits}`);
        } else if (digits.startsWith('880')) {
          e164Candidates.add(`+${digits}`);
        } else if (digits.startsWith('0')) {
          e164Candidates.add(`+880${digits.slice(1)}`);
        } else {
          e164Candidates.add(`+880${digits}`);
          e164Candidates.add(`+${digits}`);
        }
      }

      const matches = [];
      const seenIds = new Set();

      // Hashed lookup path: clients send only SHA-256(phone digits) values,
      // never the plaintext address book.
      if (hashCandidates.size > 0) {
        const hashToUid = new Map();
        const hashList = [...hashCandidates];
        for (let i = 0; i < hashList.length; i += 10) {
          const chunk = hashList.slice(i, i + 10);
          const snap = await firestoreDb
            .collection('phone_index')
            .where('sha256', 'in', chunk)
            .get();
          snap.docs.forEach((doc) => {
            const data = doc.data() || {};
            const uid = String(data.uid || '');
            const hash = String(data.sha256 || '').toLowerCase();
            if (uid && hash) hashToUid.set(hash, uid);
          });
        }
        if (hashToUid.size > 0) {
          const uidToHashes = new Map();
          for (const [hash, uid] of hashToUid.entries()) {
            if (!uidToHashes.has(uid)) uidToHashes.set(uid, []);
            uidToHashes.get(uid).push(hash);
          }
          const uidEntries = [...uidToHashes.entries()];
          for (let i = 0; i < uidEntries.length; i += 100) {
            const chunk = uidEntries.slice(i, i + 100);
            const docs = await Promise.all(
              chunk.map(([uid]) =>
                firestoreDb.collection('users').doc(uid).get()
              )
            );
            chunk.forEach(([uid, hashes], index) => {
              const doc = docs[index];
              const data = doc.exists ? doc.data() || {} : {};
              for (const hash of hashes) {
                matches.push({
                  id: uid,
                  name: data.name || '',
                  avatarUrl: data.avatarUrl || '',
                  sha256: hash,
                  activityStatus: data.activityStatus || 'offline',
                });
              }
            });
          }
        }
      }

      // 0. Private hashed phone index. This is the fast path: one Firestore
      // getAll batch for the whole contact sync instead of Auth lookups.
      const indexed = await lookupPhoneIndexes({
        firestore: firestoreDb,
        phones: [...e164Candidates],
      });
      const indexedByUid = new Map();
      for (const e164 of e164Candidates) {
        const uid = indexed.get(phoneIndexKey(e164));
        if (uid) indexedByUid.set(uid, e164);
      }
      if (indexedByUid.size > 0) {
        const entries = [...indexedByUid.entries()];
        for (let i = 0; i < entries.length; i += 100) {
          const chunk = entries.slice(i, i + 100);
          const docs = await Promise.all(
            chunk.map(([uid]) =>
              firestoreDb.collection('users').doc(uid).get()
            )
          );
          chunk.forEach(([uid, e164], index) => {
            if (seenIds.has(uid)) return;
            seenIds.add(uid);
            const doc = docs[index];
            const data = doc.exists ? doc.data() || {} : {};
            matches.push({
              id: uid,
              name: data.name || '',
              avatarUrl: data.avatarUrl || '',
              phone: {
                code: '+880',
                number: e164.startsWith('+880') ? e164.slice(4) : e164,
                formattedNumber: e164,
                rawNumber: e164,
              },
              sha256: phoneSha256(e164),
              activityStatus: data.activityStatus || 'offline',
            });
          });
        }
      }

      // Numbers not in the index still need the Auth/legacy fallback (old
      // accounts created before the index existed).
      const unindexedE164 = [...e164Candidates].filter(
        (e164) => !indexed.has(phoneIndexKey(e164))
      );

      // 1. Firebase Auth is the source of truth for phone numbers (the public
      // users doc intentionally omits them for privacy). getUsers accepts up
      // to 100 identifiers per call, so 500 requested numbers cost 5 calls
      // instead of 500 sequential lookups.
      if (authService && unindexedE164.length > 0) {
        const e164List = unindexedE164;
        const recordsByPhone = new Map();
        for (let i = 0; i < e164List.length; i += 100) {
          const chunk = e164List.slice(i, i + 100);
          try {
            const result = await authService.getUsers(
              chunk.map((phoneNumber) => ({ phoneNumber }))
            );
            for (const record of result.users) {
              if (record.phoneNumber) {
                recordsByPhone.set(record.phoneNumber, record);
              }
            }
          } catch (err) {
            console.warn(
              '[Contacts] Auth getUsers batch failed:',
              err.message
            );
          }
        }

        const records = [...recordsByPhone.values()];
        for (let i = 0; i < records.length; i += 100) {
          const chunk = records.slice(i, i + 100);
          const docs = await Promise.all(
            chunk.map((record) =>
              firestoreDb.collection('users').doc(record.uid).get()
            )
          );
          chunk.forEach((record, index) => {
            if (seenIds.has(record.uid)) return;
            seenIds.add(record.uid);
            const e164 = record.phoneNumber || '';
            if (e164) {
              void upsertPhoneIndex({
                firestore: firestoreDb,
                phone: e164,
                uid: record.uid,
              });
            }
            const doc = docs[index];
            const data = doc.exists ? doc.data() || {} : {};
            matches.push({
              id: record.uid,
              name: data.name || record.displayName || '',
              avatarUrl: data.avatarUrl || '',
              phone: {
                code: '+880',
                number: e164.startsWith('+880') ? e164.slice(4) : e164,
                formattedNumber: e164,
                rawNumber: e164,
              },
              activityStatus: data.activityStatus || 'offline',
            });
          });
        }
      }

      // 2. Legacy fallback for documents written before the privacy change.
      // Query only numbers that the index and Auth could not resolve.
      const remainingDigits = new Set();
      for (const e164 of unindexedE164) {
        remainingDigits.add(e164.replace(/\D/g, ''));
      }
      const queryValues = [
        ...new Set([...remainingDigits, ...unindexedE164]),
      ];
      for (let i = 0; i < queryValues.length; i += 30) {
        const chunk = queryValues.slice(i, i + 30);
        const [snap1, snap2, snap3] = await Promise.all([
          firestoreDb
            .collection('users')
            .where('phone.rawNumber', 'in', chunk)
            .get(),
          firestoreDb
            .collection('users')
            .where('phone.number', 'in', chunk)
            .get(),
          firestoreDb
            .collection('users')
            .where('phone.formattedNumber', 'in', chunk)
            .get(),
        ]);

        [...snap1.docs, ...snap2.docs, ...snap3.docs].forEach((doc) => {
          if (seenIds.has(doc.id)) return;
          seenIds.add(doc.id);
          const data = doc.data();
          const phone =
            data.phone?.formattedNumber ||
            data.phone?.rawNumber ||
            data.phone?.number ||
            '';
          if (phone) {
            void upsertPhoneIndex({
              firestore: firestoreDb,
              phone,
              uid: data.id || doc.id,
            });
          }
          matches.push({
            id: data.id || doc.id,
            name: data.name || '',
            avatarUrl: data.avatarUrl || '',
            phone: data.phone,
            activityStatus: data.activityStatus || 'offline',
          });
        });
      }

      res.json({ matches });
    } catch (err) {
      console.error('[Contacts] Error matching contacts:', err);
      res.status(500).json({ error: 'Internal error matching contacts' });
    }
  }
);

/**
 * POST /api/translate
 * Real-time text translation using Gemini REST API with Zod validation.
 */
app.post(
  '/api/translate',
  apiLimiter,
  authenticateRequest,
  translateLimiter,
  validateBody(TranslateSchema),
  async (req, res) => {
    const { text, sourceLang, targetLang } = req.body;

    if (!GEMINI_API_KEY) {
      return res.status(503).json({ error: 'Gemini API key is not configured on the relay server' });
    }

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${TEXT_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
      const prompt = `Translate the following text from ${sourceLang || 'auto'} to ${targetLang}. Output strictly the direct translated text only, without quotes, notes, or preamble:\n\n${text}`;

      const apiRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: prompt }]
            }
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 500,
          }
        })
      });

      if (!apiRes.ok) {
        console.error('[Translate] Gemini API HTTP status:', apiRes.status);
        return res.status(502).json({ error: 'Upstream translation provider error' });
      }

      const data = await apiRes.json();
      const candidate = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
      res.json({ translatedText: candidate });
    } catch (err) {
      console.error('[Translate] API error:', err);
      res.status(500).json({ error: 'Translation request failed' });
    }
  }
);

/**
 * Normalizes the model's JSON (or a code-fenced variant) into the public
 * summary shape. Returns null when the payload cannot be trusted.
 */
function normalizeCallSummary(value) {
  if (!value || typeof value !== 'object') return null;
  const asText = (v) => (typeof v === 'string' ? v.trim() : '');
  const asList = (v, max = 5) =>
    Array.isArray(v) ? v.map(asText).filter(Boolean).slice(0, max) : [];
  const summaryText = asText(value.summary);
  if (!summaryText) return null;

  const actionItems = Array.isArray(value.actionItems)
    ? value.actionItems
        .map((item) => {
          if (typeof item === 'string') return { text: item.trim(), owner: 'me' };
          if (!item || typeof item !== 'object') return null;
          const text = asText(item.text);
          if (!text) return null;
          return { text, owner: item.owner === 'client' ? 'client' : 'me' };
        })
        .filter(Boolean)
        .slice(0, 5)
    : [];

  return {
    summary: summaryText,
    decisions: asList(value.decisions),
    actionItems,
    clientHints: asText(value.clientHints),
  };
}

function parseCallSummaryJson(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return normalizeCallSummary(JSON.parse(cleaned.slice(start, end + 1)));
  } catch (_) {
    return null;
  }
}

/**
 * Extractive fallback when Gemini is unavailable: no guessing, only lines that
 * were actually said.
 */
function buildFallbackCallSummary(transcript) {
  const lines = transcript.map(
    (item) => `${item.speaker === 'me' ? 'Me' : 'Client'}: ${item.text}`
  );
  const summary = lines.slice(0, 4).join(' ').slice(0, 600);
  const actionPattern =
    /\b(will|shall|send|share|prepare|confirm|pay|deliver|deadline|tomorrow|next week)\b|করব|পাঠাবো|দেব|শেষ করব/i;
  const actionItems = transcript
    .filter((item) => actionPattern.test(item.text))
    .slice(0, 3)
    .map((item) => ({
      text: item.text.slice(0, 300),
      owner: item.speaker === 'me' ? 'me' : 'client',
    }));
  return { summary, decisions: [], actionItems, clientHints: '' };
}

/**
 * POST /api/call/summary
 * Turns a translated call transcript into a bilingual summary with decisions
 * and action items. The raw transcript is used for this request only and is
 * never stored; only the resulting summary is kept at
 * calls/{callId}/summary/latest.
 */
app.post(
  '/api/call/summary',
  apiLimiter,
  authenticateRequest,
  translateLimiter,
  validateBody(CallSummarySchema),
  async (req, res) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });

    const { callId, durationSeconds, transcript } = req.body;
    const langPair = {
      a: req.body.langPair?.a || 'auto',
      b: req.body.langPair?.b || 'en',
    };

    // Participant guard: fail closed when the call document is absent.
    try {
      let partyIds = [];
      const callSnap = await firestoreDb.collection('calls').doc(callId).get();
      if (callSnap.exists) {
        const call = callSnap.data() || {};
        partyIds = [call.callerId, call.calleeId].filter(Boolean).map(String);
      } else {
        const summarySnap = await firestoreDb
          .collection('call_summaries')
          .doc(callId)
          .get();
        if (!summarySnap.exists) {
          return res.status(403).json({ error: 'forbidden' });
        }
        const summaryMeta = summarySnap.data() || {};
        partyIds = [summaryMeta.callerId, summaryMeta.calleeId]
          .filter(Boolean)
          .map(String);
      }
      const phone = req.user?.phone_number || '';
      const isParty =
        partyIds.includes(uid) ||
        (phone &&
          (partyIds.includes(`phone_${phone}`) || partyIds.includes(phone)));
      if (!isParty) return res.status(403).json({ error: 'forbidden' });
    } catch (err) {
      console.error('[CallSummary] participant check failed:', err.message);
      return res.status(500).json({ error: 'failed' });
    }

    const transcriptText = transcript
      .map((item) => `${item.speaker === 'me' ? 'Me' : 'Client'}: ${item.text}`)
      .join('\n')
      .slice(0, 12000);

    const prompt = [
      'You are a meeting summarizer for a translated business call between a freelancer ("Me") and a client ("Client").',
      'Return ONLY JSON with this exact shape:',
      '{"summary":"3 concise sentences","decisions":["..."],"actionItems":[{"text":"...","owner":"me|client"}],"clientHints":"budget, timeline and scope hints"}',
      'Write summary, decisions, action items and clientHints bilingually: the English sentence followed by its Bangla translation separated by " / ".',
      'At most 5 decisions and 5 action items. Use empty arrays and an empty string when the transcript has no such content.',
      'Never invent facts that are not in the transcript.',
      '',
      'Transcript:',
      transcriptText,
    ].join('\n');

    let summary = null;
    let source = 'fallback';

    if (GEMINI_API_KEY) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${TEXT_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
        const apiRes = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 900,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(25000),
        });
        if (apiRes.ok) {
          const data = await apiRes.json();
          const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
          summary = parseCallSummaryJson(raw);
          if (summary) source = 'gemini';
        } else {
          console.error('[CallSummary] Gemini HTTP status:', apiRes.status);
        }
      } catch (err) {
        console.error('[CallSummary] Gemini error:', err.message);
      }
    }

    if (!summary) summary = buildFallbackCallSummary(transcript);

    const stored = {
      summary: summary.summary,
      decisions: summary.decisions,
      actionItems: summary.actionItems,
      clientHints: summary.clientHints,
      langPair,
      durationSeconds,
      createdBy: uid,
      createdAt: FieldValue.serverTimestamp(),
    };

    try {
      await firestoreDb
        .collection('calls')
        .doc(callId)
        .collection('summary')
        .doc('latest')
        .set(stored);
    } catch (err) {
      console.error('[CallSummary] save failed:', err.message);
    }

    return res.json({
      summary: {
        summary: summary.summary,
        decisions: summary.decisions,
        actionItems: summary.actionItems,
        clientHints: summary.clientHints,
      },
      source,
    });
  }
);

const ReviewSchema = z.object({
  callId: z.string().min(1, 'callId is required').max(128),
  targetUid: z.string().min(1, 'targetUid is required').max(128),
  rating: z.number().int().min(1, 'rating must be 1-5').max(5),
  comment: z.string().max(500).optional(),
});

const ProposalSchema = z.object({
  displayName: z.string().max(80).optional(),
  headline: z.string().max(160).optional(),
  skills: z.array(z.string().max(40)).max(20).optional(),
  clientName: z.string().max(80).optional(),
  brief: z.string().max(1200).optional(),
  hints: z.string().max(800).optional(),
  rate: z
    .object({
      amount: z.number().min(0).max(1000000),
      currency: z.string().max(8),
      basis: z.string().max(16),
    })
    .optional(),
});

const SummarySchema = z.object({
  displayName: z.string().max(80).optional(),
  headline: z.string().max(160).optional(),
  skills: z.array(z.string().max(40)).max(20).optional(),
  experience: z
    .array(
      z.object({
        role: z.string().max(80).optional(),
        company: z.string().max(80).optional(),
        start: z.string().max(16).optional(),
        end: z.string().max(16).optional(),
        summary: z.string().max(400).optional(),
      })
    )
    .max(8)
    .optional(),
  education: z
    .array(
      z.object({
        school: z.string().max(120).optional(),
        degree: z.string().max(120).optional(),
      })
    )
    .max(5)
    .optional(),
  services: z.array(z.string().max(120)).max(8).optional(),
  languages: z.array(z.string().max(40)).max(8).optional(),
  yearsExperience: z.number().int().min(0).max(60).optional(),
  rate: z
    .object({
      amount: z.number().min(0).max(1000000),
      currency: z.string().max(8),
      basis: z.string().max(16),
    })
    .optional(),
  tone: z.enum(['professional', 'concise', 'friendly']).optional(),
});

function fallbackProposal(input) {
  const skills = (input.skills || []).slice(0, 6).join(', ') || 'your project';
  const price = input.rate && input.rate.amount > 0
    ? `${input.rate.currency} ${input.rate.amount} per ${input.rate.basis === 'project' ? 'project' : 'hour'}`
    : 'To be agreed';
  const brief = (input.brief || '').trim();
  const bangla = /[\u0980-\u09FF]/.test(brief);

  if (bangla) {
    return {
      headline: `প্রস্তাব: ${brief ? brief.slice(0, 60) : 'আপনার প্রজেক্ট'}`,
      scope: `কাজের সারসংক্ষেপ: ${brief || 'আপনার প্রজেক্ট'}। আমি ${skills} দেখব। ডেলিভারেবল ও মাইলস্টোন শুরুর আগে লিখিতভাবে ঠিক হবে।`,
      timeline: '৩ কর্মদিবসে প্রথম ড্রাফট, রিভিশনসহ।',
      price: price.includes('project') ? `${price} (প্রজেক্ট অনুযায়ী)` : `${price} (ঘণ্টা অনুযায়ী)`,
      terms: '৫০% অগ্রিম, বাকিটা ডেলিভারির সময়। দুই রাউন্ড রিভিশন অন্তর্ভুক্ত।',
    };
  }

  return {
    headline: `Proposal: ${brief ? brief.slice(0, 60) : 'your project'}`,
    scope: `Scope: ${brief || 'your project'}. I will handle ${skills}. Deliverables and milestones are agreed in writing before the start.`,
    timeline: 'First draft within 3 working days, revisions included.',
    price,
    terms: '50% advance, balance on delivery. Two revision rounds included.',
  };
}
/**
 * POST /api/ai/proposal
 * Drafts a bilingual client proposal from the freelancer's profile data.
 * Nothing is stored server-side.
 */
app.post(
  '/api/ai/proposal',
  apiLimiter,
  authenticateRequest,
  translateLimiter,
  validateBody(ProposalSchema),
  async (req, res) => {
    const input = req.body || {};
    const skills = Array.isArray(input.skills) ? input.skills.slice(0, 20) : [];
    const rate = input.rate && input.rate.amount > 0 ? input.rate : null;

    const prompt = [
      'You are a senior freelancer writing a short, client-ready proposal.',
      'Return ONLY JSON with this exact shape:',
      '{"headline":"...","scope":"...","timeline":"...","price":"...","terms":"..."}',
      'Write every field in ONE language only: use the language of the Job brief (Bangla if the brief is Bangla, otherwise English). Never mix two languages.',
      'Scope: 3-5 short sentences. Timeline: concrete days/weeks. Price: use the given rate when present, otherwise ask for scope. Terms: 2 sentences (payment + revisions).',
      'Never invent certifications, clients, years of experience or skills that are not in the profile.',
      '',
      `Freelancer: ${input.displayName || 'Freelancer'}`,
      `Headline: ${input.headline || ''}`,
      `Skills: ${skills.join(', ')}`,
      `Client: ${input.clientName || 'Client'}`,
      `Rate: ${rate ? `${rate.currency} ${rate.amount} per ${rate.basis}` : 'not set'}`,
      `Job brief: ${(input.brief || '').slice(0, 1200)}`,
      `Extra context: ${(input.hints || '').slice(0, 800)}`,
    ].join('\n');

    let proposal = null;
    let source = 'fallback';
    let reason = '';

    if (OPENROUTER_API_KEY) {
      const models = [OPENROUTER_MODEL, OPENROUTER_FALLBACK_MODEL].filter(
        (model, index, list) => model && list.indexOf(model) === index
      );
      for (const model of models) {
        try {
          const apiRes = await fetch(
            'https://openrouter.ai/api/v1/chat/completions',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${OPENROUTER_API_KEY}`,
                'HTTP-Referer': PUBLIC_BASE_URL || 'https://livocal.app',
                'X-Title': 'Livocal',
              },
              signal: AbortSignal.timeout(45000),
              body: JSON.stringify({
                model,
                temperature: 0.5,
                max_tokens: 900,
                messages: [
                  {
                    role: 'system',
                    content:
                      'You are a senior freelancer writing a short, client-ready proposal. Output JSON only.',
                  },
                  { role: 'user', content: prompt },
                ],
              }),
            }
          );
          if (apiRes.ok) {
            const data = await apiRes.json();
            const raw = data.choices?.[0]?.message?.content || '';
            proposal = parseProposalJson(raw);
            if (proposal) {
              source = 'openrouter';
              break;
            }
            reason = 'openrouter_parse';
          } else {
            reason = 'openrouter_http_' + apiRes.status;
            console.error('[Proposal] OpenRouter', model, 'HTTP', apiRes.status);
            if (apiRes.status === 401 || apiRes.status === 402) break;
          }
        } catch (err) {
          reason = 'openrouter_error';
          console.error('[Proposal] OpenRouter error:', err.message);
        }
      }
    }
    if (!proposal && GEMINI_API_KEY) {
      const geminiModels = [TEXT_MODEL, GEMINI_FALLBACK_TEXT_MODEL].filter(
        (model, index, list) => model && list.indexOf(model) === index
      );
      for (const model of geminiModels) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;
          const apiRes = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.5,
                maxOutputTokens: 900,
                responseMimeType: 'application/json',
              },
            }),
          });
          if (apiRes.ok) {
            const data = await apiRes.json();
            const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
            proposal = parseProposalJson(raw);
            if (proposal) {
              source = 'gemini';
              break;
            }
            reason = 'gemini_parse';
          } else {
            reason = 'gemini_http_' + apiRes.status;
            console.error('[Proposal] Gemini', model, 'HTTP', apiRes.status);
          }
        } catch (err) {
          reason = 'gemini_error';
          console.error('[Proposal] Gemini error:', err.message);
        }
      }
    }
    if (!proposal) {
      if (!reason) reason = 'ai_not_configured';
      proposal = fallbackProposal({ ...input, skills, rate });
    }
    return res.json({ proposal, source, reason });
  }
);

function parseProposalJson(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const value = JSON.parse(cleaned.slice(start, end + 1));
    const fields = ['headline', 'scope', 'timeline', 'price', 'terms'];
    const proposal = {};
    for (const field of fields) {
      const text = typeof value[field] === 'string' ? value[field].trim() : '';
      if (!text) return null;
      proposal[field] = text.slice(0, 2000);
    }
    return proposal;
  } catch (_) {
    return null;
  }
}

/**
 * POST /api/ai/summary
 * Writes a short English profile summary from real profile data only.
 * Nothing is stored server-side.
 */
app.post(
  '/api/ai/summary',
  apiLimiter,
  authenticateRequest,
  translateLimiter,
  validateBody(SummarySchema),
  async (req, res) => {
    const input = req.body || {};
    const skills = Array.isArray(input.skills) ? input.skills.slice(0, 20) : [];
    const experience = Array.isArray(input.experience)
      ? input.experience.slice(0, 8)
      : [];
    const services = Array.isArray(input.services)
      ? input.services.slice(0, 8)
      : [];
    const languages = Array.isArray(input.languages)
      ? input.languages.slice(0, 8)
      : [];
    const tone = input.tone || 'professional';

    const prompt = [
      'You write the SUMMARY section of a freelancer CV.',
      'Return ONLY the summary text: no quotes, no markdown, no headings.',
      'English only. First person. 2-3 sentences, at most 55 words.',
      `Tone: ${tone}.`,
      'Use only the facts below. Never invent clients, projects, metrics, degrees, certifications or years of experience.',
      'Mention the main stack, the kind of work, and availability or rate only when it is given.',
      '',
      `Name: ${input.displayName || 'Freelancer'}`,
      `Headline: ${input.headline || ''}`,
      `Skills: ${skills.join(', ')}`,
      `Years of experience: ${Number(input.yearsExperience) > 0 ? input.yearsExperience : 'not stated'}`,
      `Experience: ${experience
        .map((item) =>
          [item.role, item.company, item.start, item.end]
            .filter(Boolean)
            .join(' · ')
        )
        .join(' | ')}`,
      `Education: ${(Array.isArray(input.education) ? input.education : [])
        .map((item) => [item.school, item.degree].filter(Boolean).join(' · '))
        .join(' | ')}`,
      `Services: ${services.join(', ')}`,
      `Languages: ${languages.join(', ')}`,
      `Rate: ${
        input.rate && input.rate.amount > 0
          ? `${input.rate.currency} ${input.rate.amount} per ${input.rate.basis}`
          : 'not stated'
      }`,
    ].join('\n');

    let text = '';
    let source = 'fallback';
    let reason = '';

    // Paid OpenRouter model first (DeepSeek); Gemini is the fallback.
    if (!text && OPENROUTER_API_KEY) {
      const models = [SUMMARY_MODEL, OPENROUTER_FALLBACK_MODEL].filter(
        (model, index, list) => model && list.indexOf(model) === index
      );
      for (const model of models) {
        try {
          const apiRes = await fetch(
            'https://openrouter.ai/api/v1/chat/completions',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${OPENROUTER_API_KEY}`,
                'HTTP-Referer': PUBLIC_BASE_URL || 'https://livocal.app',
                'X-Title': 'Livocal',
              },
              signal: AbortSignal.timeout(12000),
              body: JSON.stringify({
                model,
                temperature: 0.6,
                max_tokens: 500,
                messages: [
                  {
                    role: 'system',
                    content:
                      'You write a short English freelancer CV summary. Output plain text only.',
                  },
                  { role: 'user', content: prompt },
                ],
              }),
            }
          );
          if (apiRes.ok) {
            const data = await apiRes.json();
            text = cleanSummary(data.choices?.[0]?.message?.content || '');
            if (text) {
              source = 'openrouter';
              break;
            }
            reason = 'openrouter_parse';
          } else {
            reason = 'openrouter_http_' + apiRes.status;
            console.error('[Summary] OpenRouter', model, 'HTTP', apiRes.status);
            if ([401, 402, 429].includes(apiRes.status)) break;
          }
        } catch (err) {
          reason = 'openrouter_error:' + String(err.message || '').slice(0, 100);
          console.error('[Summary] OpenRouter error:', err.message);
        }
      }
    }

    if (text && !isCompleteSummary(text)) {
      reason = [reason, 'openrouter_truncated'].filter(Boolean).join('; ');
      text = '';
    }

    const openrouterReason = reason;
    reason = '';

    if (!text && GEMINI_API_KEY) {
      const geminiModels = [TEXT_MODEL, GEMINI_FALLBACK_TEXT_MODEL].filter(
        (model, index, list) => model && list.indexOf(model) === index
      );
      for (const model of geminiModels) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;
          const apiRes = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(10000),
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.6, maxOutputTokens: 500 },
            }),
          });
          if (apiRes.ok) {
            const data = await apiRes.json();
            text = cleanSummary(
              data.candidates?.[0]?.content?.parts?.[0]?.text || ''
            );
            if (text) {
              source = 'gemini';
              break;
            }
            reason = 'gemini_parse';
          } else {
            reason = 'gemini_http_' + apiRes.status;
            console.error('[Summary] Gemini', model, 'HTTP', apiRes.status);
          }
        } catch (err) {
          reason = 'gemini_error:' + String(err.message || '').slice(0, 100);
          console.error('[Summary] Gemini error:', err.message);
        }
      }
    }

    if (text && !isCompleteSummary(text)) {
      text = '';
      reason = 'gemini_truncated';
    }

    const geminiReason = reason;

    const providerReasons = [openrouterReason, geminiReason]
      .filter(Boolean)
      .join('; ');
    if (!text) {
      if (!providerReasons) reason = 'ai_not_configured';
      text = fallbackSummary({ ...input, skills, tone });
    }
    return res.json({ text, source, reason: providerReasons || reason });
  }
);

function isCompleteSummary(value) {
  const text = String(value || '').trim();
  return text.length >= 20 && /[.!?]["')\]]?$/.test(text);
}

function cleanSummary(raw) {  if (!raw) return '';
  let text = String(raw)
    .replace(/```[a-z]*/gi, '')
    .replace(/```/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  text = text.replace(/^["'“”]+|["'“”]+$/g, '').trim();
  if (text.length > 420) text = text.slice(0, 420).trim();
  return text;
}

function fallbackSummary(input) {
  const skills = (input.skills || []).slice(0, 5);
  const role =
    input.headline ||
    (skills.length
      ? `${skills.slice(0, 2).join(' & ')} freelancer`
      : 'Freelance professional');
  const years =
    Number(input.yearsExperience) > 0
      ? ` with ${input.yearsExperience} years of experience`
      : '';
  const stack = skills.length
    ? ` I work mainly with ${skills.join(', ')}.`
    : '';
  const rate =
    input.rate && input.rate.amount > 0
      ? ` My rate is ${input.rate.currency} ${input.rate.amount} per ${input.rate.basis === 'project' ? 'project' : 'hour'}.`
      : '';
  const base = `${role}${years}.${stack}${rate} I focus on clear communication and on-time delivery.`;
  return base.replace(/\s+/g, ' ').trim();
}

/**
 * POST /api/media/image?folder=profiles|cover|portfolio|cases
 * Body: raw image bytes. Auth required. The relay signs the Cloudinary upload
 * so the API secret never ships in the app.
 */
app.post(
  '/api/media/image',
  authenticateRequest,
  uploadQuotaGuard,
  express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
    limit: '6mb',
  }),
  async (req, res) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'unauthorized' });
    if (!CLOUDINARY_READY) {
      return res.status(503).json({ error: 'storage_not_configured' });
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'empty_image' });
    }

    const requested = String(req.query.folder || '');
    const folder = MEDIA_FOLDERS.has(requested) ? requested : 'profiles';
    const cloudFolder = `livocal/${folder}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = crypto
      .createHash('sha1')
      .update(
        `folder=${cloudFolder}&timestamp=${timestamp}${CLOUDINARY_API_SECRET}`
      )
      .digest('hex');

    const form = new FormData();
    const mime = String(req.headers['content-type'] || 'image/jpeg');
    form.append('file', new Blob([req.body], { type: mime }), 'upload');
    form.append('api_key', CLOUDINARY_API_KEY);
    form.append('timestamp', String(timestamp));
    form.append('folder', cloudFolder);
    form.append('signature', signature);

    try {
      const apiRes = await fetch(
        `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
        {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(60000),
        }
      );
      const data = await apiRes.json().catch(() => ({}));
      if (!apiRes.ok || !data.secure_url) {
        console.error(
          '[Media] Cloudinary',
          apiRes.status,
          data?.error?.message || ''
        );
        return res.status(502).json({ error: 'upload_failed' });
      }
      await recordMediaAsset({
        firestore: firestoreDb,
        uid,
        url: data.secure_url,
        kind: folder,
      });
      return res.json({
        ok: true,
        url: data.secure_url,
        publicId: data.public_id || '',
      });
    } catch (err) {
      console.error('[Media] upload error:', err.message);
      return res.status(502).json({ error: 'upload_failed' });
    }
  }
);

/**
 * POST /api/media/file?ext=pdf&name=sample.pdf&folder=chat
 * Body: raw file bytes (max 25 MB). Auth required. Cloudinary stores the
 * public asset as a raw upload and the relay signs the request.
 */
app.post(
  '/api/media/file',
  authenticateRequest,
  uploadQuotaGuard,
  express.raw({ type: () => true, limit: '25mb' }),
  async (req, res) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'unauthorized' });
    if (!CLOUDINARY_READY) {
      return res.status(503).json({ error: 'storage_not_configured' });
    }
    const ext = String(req.query.ext || '').toLowerCase().replace('.', '');
    if (!DOC_EXTENSIONS.has(ext)) {
      return res.status(400).json({ error: 'unsupported_type' });
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'empty_file' });
    }

    const requestedFolder = String(req.query.folder || '');
    const folder = MEDIA_FOLDERS.has(requestedFolder)
      ? requestedFolder
      : 'samples';
    const displayName =
      String(req.query.name || `sample.${ext}`)
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '')
        .trim()
        .slice(0, 80) || `sample.${ext}`;
    const publicId = `livocal/${folder}/${crypto.randomUUID()}.${ext}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = crypto
      .createHash('sha1')
      .update(`public_id=${publicId}&timestamp=${timestamp}${CLOUDINARY_API_SECRET}`)
      .digest('hex');

    const form = new FormData();
    form.append(
      'file',
      new Blob([req.body], {
        type: DOC_MIME[ext] || 'application/octet-stream',
      }),
      displayName
    );
    form.append('api_key', CLOUDINARY_API_KEY);
    form.append('timestamp', String(timestamp));
    form.append('public_id', publicId);
    form.append('signature', signature);

    try {
      const apiRes = await fetch(
        `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/raw/upload`,
        {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(90000),
        }
      );
      const data = await apiRes.json().catch(() => ({}));
      if (!apiRes.ok || !data.secure_url) {
        console.error(
          '[Media] Cloudinary raw',
          apiRes.status,
          data?.error?.message || ''
        );
        return res.status(502).json({ error: 'upload_failed' });
      }
      await recordMediaAsset({
        firestore: firestoreDb,
        uid,
        url: data.secure_url,
        kind: folder,
      });
      return res.json({
        ok: true,
        url: data.secure_url,
        name: displayName,
        ext,
        bytes: req.body.length,
      });
    } catch (err) {
      console.error('[Media] document upload error:', err.message);
      return res.status(502).json({ error: 'upload_failed' });
    }
  }
);

/**
 * POST /api/status/media?ext=jpg
 * Private status image → Supabase Storage. The returned URL is served only to
 * the author and the status's allowedUserIds through the relay proxy.
 */
app.post(
  '/api/status/media',
  authenticateRequest,
  uploadQuotaGuard,
  express.raw({ type: () => true, limit: '6mb' }),
  async (req, res) => {
    if (!SUPABASE_READY) {
      return res.status(503).json({ error: 'private_storage_not_configured' });
    }
    if (!(await ensureSupabaseBucket())) {
      return res.status(502).json({ error: 'private_storage_unavailable' });
    }
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    const ext = String(req.query.ext || 'jpg')
      .toLowerCase()
      .replace('.', '');
    const mime = STATUS_MIME[ext];
    if (!mime) return res.status(400).json({ error: 'unsupported_type' });
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'empty_image' });
    }
    const objectPath = `status/${uid}/${crypto.randomUUID()}.${ext}`;
    try {
      const upload = await fetch(
        `${SUPABASE_URL}/storage/v1/object/${SUPABASE_CHAT_BUCKET}/${objectPath}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            'Content-Type': mime,
            'x-upsert': 'false',
          },
          body: req.body,
          signal: AbortSignal.timeout(60000),
        }
      );
      if (!upload.ok) {
        const detail = await upload.text().catch(() => '');
        console.error(
          '[StatusMedia] upload',
          upload.status,
          detail.slice(0, 200)
        );
        return res.status(502).json({ error: 'upload_failed' });
      }
      const base = (CANONICAL_ORIGIN || PUBLIC_BASE_URL || 'https://livocal.app')
        .replace(/\/$/, '');
      return res.json({
        ok: true,
        path: objectPath,
        url: `${base}/api/files/private/${objectPath}`,
      });
    } catch (err) {
      console.error('[StatusMedia] upload error:', err.message);
      return res.status(502).json({ error: 'upload_failed' });
    }
  }
);

/**
 * POST /api/files/upload?ext=jpg&peerId=UID&name=photo.jpg
 * Private chat attachment → Supabase Storage private bucket. The app receives
 * an authenticated proxy URL, never a public object URL.
 */
app.post(
  '/api/files/upload',
  authenticateRequest,
  uploadQuotaGuard,
  express.raw({ type: () => true, limit: '25mb' }),
  async (req, res) => {
    if (!SUPABASE_READY) {
      return res.status(503).json({ error: 'private_storage_not_configured' });
    }
    if (!(await ensureSupabaseBucket())) {
      return res.status(502).json({ error: 'private_storage_unavailable' });
    }
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });

    const ext = String(req.query.ext || '').toLowerCase().replace('.', '');
    if (!CHAT_EXTENSIONS.has(ext)) {
      return res.status(400).json({ error: 'unsupported_type' });
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'empty_file' });
    }
    const peerId = String(req.query.peerId || '')
      .replace(/[^A-Za-z0-9_-]/g, '')
      .slice(0, 128);
    if (!peerId) return res.status(400).json({ error: 'peer_required' });

    const displayName =
      String(req.query.name || `file.${ext}`)
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '')
        .trim()
        .slice(0, 80) || `file.${ext}`;
    const objectPath = `chat/${uid}/${peerId}/${crypto.randomUUID()}.${ext}`;
    const objectUrl = `${SUPABASE_URL}/storage/v1/object/${SUPABASE_CHAT_BUCKET}/${objectPath}`;

    try {
      const upload = await fetch(objectUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': DOC_MIME[ext] || 'application/octet-stream',
          'x-upsert': 'false',
        },
        body: req.body,
        signal: AbortSignal.timeout(90000),
      });
      if (!upload.ok) {
        const detail = await upload.text().catch(() => '');
        console.error(
          '[PrivateFiles] upload',
          upload.status,
          detail.slice(0, 200)
        );
        return res.status(502).json({ error: 'upload_failed' });
      }

      const base = (CANONICAL_ORIGIN || PUBLIC_BASE_URL || 'https://livocal.app')
        .replace(/\/$/, '');
      return res.json({
        ok: true,
        path: objectPath,
        name: displayName,
        ext,
        url: `${base}/api/files/private/${objectPath}`,
      });
    } catch (err) {
      console.error('[PrivateFiles] upload error:', err.message);
      return res.status(502).json({ error: 'upload_failed' });
    }
  }
);

/**
 * GET /api/files/private/status/<uid>/<file>  (author + allowed viewers)
 * GET /api/files/private/chat/<sender>/<receiver>/<file>  (participants)
 * Auth check, then stream the private object from Supabase.
 */
app.get(
  /^\/api\/files\/private\/(.+)$/,
  authenticateRequest,
  async (req, res) => {
    if (!SUPABASE_READY) return res.status(503).end();
    const uid = req.user?.uid;
    if (!uid) return res.status(401).end();

    const rawPath = decodeURIComponent(String(req.params[0] || ''));
    if (rawPath.includes('..') || rawPath.includes('\\')) {
      return res.status(400).end();
    }
    const ext = rawPath.split('.').pop().toLowerCase();
    if (!INLINE_MEDIA_EXTENSIONS.has(ext)) {
      res.setHeader('Content-Disposition', 'attachment');
    }
    const parts = rawPath.split('/');

    if (parts[0] === 'status') {
      if (parts.length < 3) return res.status(404).end();
      if (!firestoreDb) return res.status(503).end();
      const statusOwner = parts[1];
      const base = (CANONICAL_ORIGIN || PUBLIC_BASE_URL || 'https://livocal.app')
        .replace(/\/$/, '');
      const fullUrl = `${base}/api/files/private/${rawPath}`;
      const snap = await firestoreDb
        .collection('statuses')
        .where('mediaUrl', '==', fullUrl)
        .limit(1)
        .get();
      if (snap.empty) return res.status(404).end();
      const data = snap.docs[0].data() || {};
      const rawTs = data.timestamp;
      const ts = rawTs?.toMillis
        ? rawTs.toMillis()
        : typeof rawTs === 'number'
          ? rawTs
          : Date.parse(String(rawTs || ''));
      const nowMs = Date.now();
      const fresh =
        Number.isFinite(ts) &&
        ts > nowMs - 24 * 60 * 60 * 1000 &&
        ts <= nowMs + 60 * 60 * 1000;
      if (!fresh || String(data.userId || '') !== statusOwner) {
        return res.status(403).end();
      }
      const allowed =
        data.userId === uid ||
        (Array.isArray(data.allowedUserIds) &&
          data.allowedUserIds.includes(uid));
      if (!allowed) return res.status(403).end();
    } else if (parts[0] === 'chat') {
      if (parts.length < 4) return res.status(404).end();
      const [, senderId, receiverId] = parts;
      if (uid !== senderId && uid !== receiverId) {
        return res.status(403).end();
      }
    } else {
      return res.status(404).end();
    }

    const objectUrl = `${SUPABASE_URL}/storage/v1/object/${SUPABASE_CHAT_BUCKET}/${rawPath}`;
    try {
      const upstream = await fetch(objectUrl, {
        headers: { Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
        signal: AbortSignal.timeout(60000),
      });
      if (!upstream.ok) {
        return res.status(upstream.status === 404 ? 404 : 502).end();
      }
      res.setHeader(
        'Content-Type',
        upstream.headers.get('content-type') || 'application/octet-stream'
      );
      res.setHeader('Cache-Control', 'private, max-age=300');
      const length = upstream.headers.get('content-length');
      if (length) res.setHeader('Content-Length', length);
      if (upstream.body) {
        Readable.fromWeb(upstream.body).pipe(res);
      } else {
        res.end(Buffer.from(await upstream.arrayBuffer()));
      }
    } catch (err) {
      console.error('[PrivateFiles] download error:', err.message);
      if (!res.headersSent) res.status(502).end();
    }
  }
);

/**
 * POST /api/call/review
 * One rating per participant per call. Aggregates live on profiles/{uid} so
 * the public page can show them without exposing individual reviews.
 */
app.post(
  '/api/call/review',
  apiLimiter,
  authenticateRequest,
  validateBody(ReviewSchema),
  async (req, res) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    if (!firestoreDb) return res.status(503).json({ error: 'unavailable' });

    const { callId, targetUid, rating } = req.body;
    const comment = String(req.body.comment || '').trim().slice(0, 500);
    if (targetUid === uid) return res.status(400).json({ error: 'invalid_target' });

    try {
      const summarySnap = await firestoreDb
        .collection('call_summaries')
        .doc(callId)
        .get();
      const summary = summarySnap.exists ? summarySnap.data() || {} : null;
      if (!canReviewCompletedCall({ summary, reviewerUid: uid, targetUid })) {
        return res.status(403).json({ error: 'forbidden' });
      }

      const reviewId = `${callId}_${uid}`;
      const reviewRef = firestoreDb.collection('reviews').doc(reviewId);
      const profileRef = firestoreDb.collection('profiles').doc(targetUid);
      let duplicate = false;

      await firestoreDb.runTransaction(async (transaction) => {
        const existing = await transaction.get(reviewRef);
        if (existing.exists) {
          duplicate = true;
          return;
        }
        const profileSnap = await transaction.get(profileRef);
        const profile = profileSnap.exists ? profileSnap.data() || {} : {};
        const count = Number(profile.ratingCount || 0) + 1;
        const sum = Number(profile.ratingSum || 0) + rating;

        transaction.set(reviewRef, {
          callId,
          raterUid: uid,
          targetUid,
          rating,
          comment,
          createdAt: new Date().toISOString(),
        });
        if (profileSnap.exists) {
          transaction.update(profileRef, {
            ratingCount: count,
            ratingSum: sum,
            ratingAvg: Math.round((sum / count) * 100) / 100,
            updatedAt: new Date().toISOString(),
          });
        }
      });

      if (duplicate) return res.status(409).json({ error: 'already_reviewed' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[Review] error:', err.message);
      return res.status(500).json({ error: 'failed' });
    }
  }
);

/**
 * POST /api/account/delete
 * Full self-service account erasure. Deletes owned Storage objects, Firestore
 * documents/subcollections and finally the Firebase Auth record.
 *
 * Order is deliberate: destructive data cleanup runs first, Auth deletion is
 * last (point of no return). If any owned-data step fails we keep the Auth
 * user so the client can safely retry.
 */
async function filterOwnedMediaUrls(uid, urls) {
  const owned = [];
  for (const url of urls) {
    if (
      await isMediaOwnedByUid({
        firestore: firestoreDb,
        uid,
        url,
      })
    ) {
      owned.push(url);
    }
  }
  return owned;
}

app.post(
  '/api/account/delete',
  apiLimiter,
  authenticateRequest,
  accountSecurityLimiter,
  async (req, res) => {
    const uid = req.user?.uid;
    if (!uid) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // Explicit confirmation guards against accidental destructive calls.
    if (req.body?.confirm !== 'DELETE') {
      return res.status(400).json({ error: 'CONFIRMATION_REQUIRED' });
    }

    const reauth = await requireAccountReauth(uid, req.body);
    if (!reauth.ok) {
      return res.status(reauth.status || 401).json({ error: reauth.error });
    }

    if (!firestoreDb || !authService) {
      return res.status(503).json({ error: 'Account service unavailable' });
    }

    const errors = [];
    const deleted = {
      calls: 0,
      statuses: 0,
      profiles: 0,
      bookings: 0,
      publicShares: 0,
      reviews: 0,
      feedback: 0,
      storageObjects: 0,
      cloudinaryAssets: 0,
      supabaseObjects: 0,
    };
    const mediaUrls = new Set();

    function collectMedia(value) {
      if (typeof value === 'string') {
        if (
          value.includes('res.cloudinary.com') ||
          value.includes('/api/files/private/')
        ) {
          mediaUrls.add(value);
        }
        return;
      }
      if (Array.isArray(value)) {
        value.forEach(collectMedia);
        return;
      }
      if (value && typeof value === 'object') {
        Object.values(value).forEach(collectMedia);
      }
    }

    async function deleteStoragePrefix(prefix, filter) {
      if (!storageService) return 0;
      let count = 0;
      try {
        const bucket = storageService.bucket();
        let pageToken;
        do {
          const [files, nextQuery] = await bucket.getFiles({
            prefix,
            maxResults: 200,
            pageToken,
          });
          for (const file of files) {
            if (filter && !filter(file.name)) continue;
            await file.delete({ ignoreNotFound: true });
            count++;
          }
          pageToken = nextQuery?.pageToken;
        } while (pageToken);
      } catch (err) {
        console.error(
          `[AccountDelete] Storage prefix '${prefix}' failed for ${uid}:`,
          err?.message || err
        );
        errors.push(`storage:${prefix}`);
      }
      return count;
    }

    // 0. Collect every media URL owned by this user BEFORE deleting any
    //    Firestore row. Storage cleanup runs first: if it fails, the account
    //    and its URLs are still intact and the user can safely retry.
    try {
      const ownedStatuses = await firestoreDb
        .collection('statuses')
        .where('userId', '==', uid)
        .get();
      ownedStatuses.forEach((doc) => collectMedia(doc.data()?.mediaUrl));

      const profileSnap = await firestoreDb
        .collection('profiles')
        .doc(uid)
        .get();
      if (profileSnap.exists) collectMedia(profileSnap.data());

      const userSnap = await firestoreDb.collection('users').doc(uid).get();
      if (userSnap.exists) collectMedia(userSnap.data());

      for (const collectionName of ['public_invoices', 'public_proposals']) {
        const shares = await firestoreDb
          .collection(collectionName)
          .where('ownerUid', '==', uid)
          .get();
        shares.forEach((doc) => collectMedia(doc.data()));
      }
    } catch (err) {
      console.error(
        `[AccountDelete] Media pre-scan failed for ${uid}:`,
        err?.message || err
      );
      return res.status(500).json({
        error: 'ACCOUNT_DELETE_PRECHECK_FAILED',
        message:
          'We could not enumerate your media files. Your account was not changed; please retry.',
      });
    }

    try {
      const ownedCloudinaryUrls = await filterOwnedMediaUrls(uid, [
        ...mediaUrls,
      ]);
      deleted.cloudinaryAssets +=
        await deleteCloudinaryUrls(ownedCloudinaryUrls);
    } catch (err) {
      console.error(
        `[AccountDelete] Cloudinary cleanup failed for ${uid}:`,
        err?.message || err
      );
      errors.push('cloudinary');
    }

    try {
      deleted.supabaseObjects += await deleteSupabasePrefix(`chat/${uid}`);
      deleted.supabaseObjects += await deleteSupabasePrefix(`status/${uid}`);
    } catch (err) {
      console.error(
        `[AccountDelete] Supabase cleanup failed for ${uid}:`,
        err?.message || err
      );
      errors.push('supabase');
    }

    if (errors.length > 0) {
      return res.status(500).json({
        error: 'ACCOUNT_DELETE_STORAGE_FAILED',
        message:
          'Some media files could not be deleted. Your account data is intact; please retry.',
        failed: errors,
      });
    }

    // 1. Owned Cloud Storage objects (avatars, statuses, sent attachments,
    //    and attachments received from other users).
    deleted.storageObjects += await deleteStoragePrefix(`userAvatars/${uid}/`);
    deleted.storageObjects += await deleteStoragePrefix(`avatars/${uid}.`);
    deleted.storageObjects += await deleteStoragePrefix(`statuses/${uid}/`);
    deleted.storageObjects += await deleteStoragePrefix(`attachments/${uid}/`);
    // Deprecated legacy root objects are named `${uid}.<ext>`.
    deleted.storageObjects += await deleteStoragePrefix('attachments/', (name) => {
      const rest = name.slice('attachments/'.length);
      return !rest.includes('/') && rest.startsWith(`${uid}.`);
    });
    deleted.storageObjects += await deleteStoragePrefix('statuses/', (name) => {
      const rest = name.slice('statuses/'.length);
      return !rest.includes('/') && rest.startsWith(`${uid}.`);
    });

    // 2. Calls (includes transcripts and ICE candidate subcollections).
    try {
      for (const field of ['callerId', 'calleeId']) {
        const snap = await firestoreDb
          .collection('calls')
          .where(field, '==', uid)
          .get();
        for (const doc of snap.docs) {
          await firestoreDb.recursiveDelete(doc.ref);
          deleted.calls++;
        }
      }
    } catch (err) {
      console.error(`[AccountDelete] Calls cleanup failed for ${uid}:`, err?.message || err);
      errors.push('calls');
    }

    // 3. Status updates authored by the user.
    try {
      const snap = await firestoreDb
        .collection('statuses')
        .where('userId', '==', uid)
        .get();
      for (const doc of snap.docs) {
        await firestoreDb.recursiveDelete(doc.ref);
        deleted.statuses++;
      }
    } catch (err) {
      console.error(`[AccountDelete] Statuses cleanup failed for ${uid}:`, err?.message || err);
      errors.push('statuses');
    }

    // 3b. Public freelancer profile and every slug claim it may own (including
    // stale claims whose profile document was already deleted).
    try {
      const profileRef = firestoreDb.collection('profiles').doc(uid);
      const profileSnap = await profileRef.get();
      const slug = String(profileSnap.data()?.slug || '').trim().toLowerCase();
      if (profileSnap.exists) {
        await profileRef.delete();
        deleted.profiles++;
      }
      if (slug) {
        const claimRef = firestoreDb.collection('profiles_slug').doc(slug);
        const claimSnap = await claimRef.get();
        if (!claimSnap.exists || claimSnap.data()?.uid === uid) {
          await claimRef.delete();
        }
      }
      const staleClaims = await firestoreDb
        .collection('profiles_slug')
        .where('uid', '==', uid)
        .get();
      for (const claim of staleClaims.docs) {
        await claim.ref.delete();
      }
    } catch (err) {
      console.error(
        `[AccountDelete] Public profile cleanup failed for ${uid}:`,
        err?.message || err
      );
      errors.push('profiles');
    }

    // 3c. Published invoice/proposal snapshots.
    for (const collectionName of ['public_invoices', 'public_proposals']) {
      try {
        const snap = await firestoreDb
          .collection(collectionName)
          .where('ownerUid', '==', uid)
          .get();
        for (const doc of snap.docs) {
          await doc.ref.delete();
          deleted.publicShares++;
        }
      } catch (err) {
        console.error(
          `[AccountDelete] ${collectionName} cleanup failed for ${uid}:`,
          err?.message || err
        );
        errors.push(collectionName);
      }
    }

    // 3d. Bookings hosted by or addressed to this user.
    try {
      const bookingRefs = new Map();
      for (const field of ['hostUid', 'buyerUid']) {
        const snap = await firestoreDb
          .collection('bookings')
          .where(field, '==', uid)
          .get();
        snap.forEach((doc) => bookingRefs.set(doc.ref.path, doc.ref));
      }
      for (const ref of bookingRefs.values()) {
        await ref.delete();
        deleted.bookings++;
      }
    } catch (err) {
      console.error(
        `[AccountDelete] Bookings cleanup failed for ${uid}:`,
        err?.message || err
      );
      errors.push('bookings');
    }

    // 3e. Reviews written by or about this user.
    try {
      const reviewRefs = new Map();
      for (const field of ['raterUid', 'targetUid']) {
        const snap = await firestoreDb
          .collection('reviews')
          .where(field, '==', uid)
          .get();
        snap.forEach((doc) => reviewRefs.set(doc.ref.path, doc.ref));
      }
      for (const ref of reviewRefs.values()) {
        await ref.delete();
        deleted.reviews++;
      }
    } catch (err) {
      console.error(
        `[AccountDelete] Reviews cleanup failed for ${uid}:`,
        err?.message || err
      );
      errors.push('reviews');
    }

    // 3f. Support feedback tied to this account.
    try {
      const snap = await firestoreDb
        .collection('feedback')
        .where('userId', '==', uid)
        .get();
      for (const doc of snap.docs) {
        await doc.ref.delete();
        deleted.feedback++;
      }
    } catch (err) {
      console.error(
        `[AccountDelete] Feedback cleanup failed for ${uid}:`,
        err?.message || err
      );
      errors.push('feedback');
    }

    // 3g. Buyer support threads opened by this account.
    try {
      const snap = await firestoreDb
        .collection('support_threads')
        .where('buyerUid', '==', uid)
        .get();
      for (const doc of snap.docs) {
        await firestoreDb.recursiveDelete(doc.ref);
      }
    } catch (err) {
      console.error(
        `[AccountDelete] Support threads cleanup failed for ${uid}:`,
        err?.message || err
      );
      errors.push('support_threads');
    }

    // 4. Own chat inbox. Messages already delivered to other users' inboxes
    //    remain with the recipient (same behaviour as mainstream messengers).
    try {
      await firestoreDb
        .recursiveDelete(firestoreDb.collection('chats').doc(uid));
    } catch (err) {
      console.error(`[AccountDelete] Inbox cleanup failed for ${uid}:`, err?.message || err);
      errors.push('chats');
    }

    // 5. Push token and 2FA security records.
    try {
      await firestoreDb.collection('fcmTokens').doc(uid).delete();
    } catch (err) {
      console.error(`[AccountDelete] FCM token cleanup failed for ${uid}:`, err?.message || err);
      errors.push('fcmTokens');
    }
    try {
      await firestoreDb.collection('account_security').doc(uid).delete();
      const challengeSnap = await firestoreDb
        .collection('twofa_challenges')
        .where('uid', '==', uid)
        .get();
      for (const doc of challengeSnap.docs) {
        await doc.ref.delete();
      }
    } catch (err) {
      console.error(`[AccountDelete] 2FA cleanup failed for ${uid}:`, err?.message || err);
      errors.push('account_security');
    }

    // 5b. Per-chat settings documents that reference this participant.
    try {
      const snap = await firestoreDb
        .collection('chat_settings')
        .where('participants', 'array-contains', uid)
        .get();
      for (const doc of snap.docs) {
        await doc.ref.delete();
      }
    } catch (err) {
      console.error(`[AccountDelete] chat_settings cleanup failed for ${uid}:`, err?.message || err);
      errors.push('chat_settings');
    }

    // 6. Profile + private subcollections (wallet/payment PII, blocks, mutes,
    //    linked devices). Recursive delete is required because Firestore does
    //    not cascade deletes automatically.
    try {
      await firestoreDb.recursiveDelete(
        firestoreDb.collection('users').doc(uid)
      );
    } catch (err) {
      console.error(`[AccountDelete] Profile cleanup failed for ${uid}:`, err?.message || err);
      errors.push('users');
    }

    // 6b. Buyer-side records, indexes, summaries, device fingerprints and
    //     direct PII in retained financial ledgers.
    const extraCleanup = await purgeAccountRecords({
      firestore: firestoreDb,
      uid,
      fieldDelete: FieldValue.delete,
    });
    errors.push(...extraCleanup.errors);
    Object.assign(deleted, extraCleanup.counts);

    // Financial ledgers (call_billing_records, p2p_transfers, p2p_payments)
    // and abuse reports are retained for accounting/legal obligations.

    if (errors.length > 0) {
      return res.status(500).json({
        error: 'ACCOUNT_DELETE_PARTIAL',
        message:
          'Some account data could not be deleted. Please try again or contact support.',
        failed: errors,
      });
    }

    // 7. Point of no return: remove the sign-in record last.
    try {
      await authService.deleteUser(uid);
    } catch (err) {
      console.error(`[AccountDelete] Auth deletion failed for ${uid}:`, err?.message || err);
      return res.status(500).json({
        error: 'ACCOUNT_DELETE_AUTH_FAILED',
        message:
          'Profile data was erased but the sign-in record could not be removed. Please contact support.',
      });
    }

    console.log(`[AccountDelete] Completed for ${uid}:`, deleted);
    return res.json({ success: true, deleted });
  }
);

// Branded 404 for browsers, JSON for API clients.
app.use((req, res) => {
  const accept = String(req.headers.accept || '');
  res.status(404);
  res.setHeader('Cache-Control', 'no-store');
  setPublicCsp(res);
  if (accept.includes('text/html')) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(
      renderErrorPage({
        status: 404,
        title: 'Page not found',
        message: 'The page you are looking for does not exist or has moved.',
      })
    );
  }
  return res.json({ error: 'not_found' });
});

// Final Express error boundary: log, alert the owner webhook, return a safe 500.
// Client body-parser failures (malformed JSON, oversized body, bad charset) are
// 4xx responses, never 500s and never paged to the owner webhook.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const rawStatus = Number(err?.status || err?.statusCode || 500);
  const status =
    Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599
      ? rawStatus
      : 500;
  res.setHeader('Cache-Control', 'no-store');
  setPublicCsp(res);
  if (status >= 400 && status < 500) {
    const code =
      err?.type === 'entity.too.large'
        ? 'payload_too_large'
        : err?.type === 'entity.parse.failed' || err instanceof SyntaxError
          ? 'invalid_json'
          : 'bad_request';
    if (String(req.headers.accept || '').includes('text/html')) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res
        .status(status)
        .send(
          renderErrorPage({
            status,
            title: 'Bad request',
            message: 'The request could not be processed.',
          })
        );
    }
    return res.status(status).json({ error: code });
  }
  console.error('[Express] unhandled error:', err?.message || err);
  reportError({ source: 'express', error: err, request: req });
  if (String(req.headers.accept || '').includes('text/html')) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res
      .status(500)
      .send(
        renderErrorPage({
          status: 500,
          title: 'Something went wrong',
          message: 'We could not complete that request. Please try again.',
        })
      );
  }
  return res.status(500).json({ error: 'internal_error' });
});

const server = http.createServer(app);
const LIVE_WS_MAX_PAYLOAD = 256 * 1024;
const ROOM_WS_MAX_PAYLOAD = 64 * 1024;
const MAX_WS_BUFFERED_BYTES = 1024 * 1024;
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: LIVE_WS_MAX_PAYLOAD,
});

/**
 * Wakes the freelancer's phone when a browser buyer joins their guest room.
 * This is a data-only, high-priority push so the background isolate can show
 * CallKit even when the app is backgrounded or killed.
 */
async function sendRoomIncomingCallPush(room) {
  if (!firestoreDb || !messagingService || !room?.hostUid) return;
  try {
    const hostToken = signJoinToken(room.roomId, 'host');
    const guestToken = signJoinToken(room.roomId, 'guest');
    const slug = encodeURIComponent(room.slug || '');
    const roomUrl = slug
      ? `${CANONICAL_ORIGIN}/room/${slug}?t=${encodeURIComponent(hostToken)}`
      : '';
    const guestUrl = `${CANONICAL_ORIGIN}/join/${guestToken}`;
    await sendPushToUser(room.hostUid, {
      data: {
        type: 'ROOM_INCOMING_CALL',
        callId: `room_${room.roomId}`,
        roomId: String(room.roomId),
        roomUrl,
        guestUrl,
        hostName: String(room.hostName || 'Livocal'),
        guestName: String(room.buyerName || 'Browser guest'),
        timestamp: String(Date.now()),
      },
      android: {
        priority: 'high',
        ttl: 45000,
      },
    });
    console.log(`[GuestRoom] rang host ${room.hostUid} for room ${room.roomId}`);
  } catch (err) {
    console.warn('[GuestRoom] host ring failed:', err.message);
  }
}

// Browser guest-room signaling (F7.1)
const roomWss = new WebSocketServer({
  noServer: true,
  maxPayload: ROOM_WS_MAX_PAYLOAD,
});
attachWsUpgradeRouter(server, {
  '/ws/live-call': wss,
  '/ws/room': roomWss,
});
roomWss.on('connection', async (socket, request) => {
  try {
    const url = new URL(request.url || '', 'http://localhost');
    const token = url.searchParams.get('token');
    const info = verifyJoinToken(token);
    if (!info) {
      socket.close(4001, 'invalid');
      return;
    }
    const room = await loadJoinRoom(info.roomId);
    if (!room) {
      socket.send(JSON.stringify({ type: 'expired' }));
      socket.close(4004, 'expired');
      return;
    }
    const role = info.role;
    if (room[role]) {
      socket.send(JSON.stringify({ type: 'full' }));
      socket.close(4009, 'full');
      return;
    }
    room[role] = socket;

    let closed = false;
    const targetFor = () => (role === 'host' ? room.guest : room.host);

    // Attach listeners before any await so messages sent immediately after the
    // socket opens are queued by the server instead of being lost while room
    // metadata or buyer links are loaded.
    socket.on('message', (data) => {
      const target = targetFor();
      if (target && target.readyState === WebSocket.OPEN) {
        target.send(data.toString());
      }
    });

    socket.on('close', () => {
      closed = true;
      if (room[role] === socket) room[role] = null;
      if (role === 'guest' && room.buyerCallId) {
        const callId = room.buyerCallId;
        room.buyerCallId = null;
        endBuyerCall({ firestore: firestoreDb, callId });
      }
      const target = role === 'host' ? room.guest : room.host;
      if (target && target.readyState === WebSocket.OPEN) {
        target.send(JSON.stringify({ type: 'peer-left' }));
      }
      if (!room.host && !room.guest) joinRooms.delete(info.roomId);
    });

    if (role === 'guest') {
      room.buyerUid = '';
      room.buyerName = '';
      room.buyerCallId = null;
      try {
        const buyerLink = await takeBuyerForGuestToken({
          firestore: firestoreDb,
          token,
        });
        if (buyerLink?.buyerUid) {
          const buyerCallId = await startBuyerCall({
            firestore: firestoreDb,
            buyerUid: buyerLink.buyerUid,
            buyerName: buyerLink.buyerName,
            hostUid: room.hostUid,
            hostName: room.hostName,
            roomId: room.roomId,
          });
          if (closed) {
            if (buyerCallId) {
              endBuyerCall({ firestore: firestoreDb, callId: buyerCallId });
            }
          } else {
            room.buyerUid = buyerLink.buyerUid;
            room.buyerName = buyerLink.buyerName || '';
            room.buyerCallId = buyerCallId;
          }
        }
      } catch (buyerErr) {
        console.warn('[GuestRoom] buyer call link failed:', buyerErr.message);
      }
    }

    // Tell each side when the other is already present. The guest waits for
    // host-ready before making its offer, so an offer is never sent while no
    // host socket exists (and the host's ICE/answer cannot race the offer).
    const other = role === 'host' ? room.guest : room.host;
    if (other && other.readyState === WebSocket.OPEN) {
      if (role === 'guest') {
        other.send(JSON.stringify({ type: 'peer-joined' }));
        socket.send(JSON.stringify({ type: 'host-ready' }));
      } else {
        other.send(JSON.stringify({ type: 'host-ready' }));
        socket.send(JSON.stringify({ type: 'peer-joined' }));
      }
    }

    // Buyer joined: ring the freelancer's phone like a normal incoming call.
    // Ring even when the host WebView still holds a socket in the background,
    // otherwise a backgrounded app would never alert the freelancer.
    if (role === 'guest') {
      sendRoomIncomingCallPush(room).catch(() => {});
    }
  } catch (err) {
    console.error('[GuestRoom] ws error:', err.message);
    socket.close(1011, 'error');
  }
});

let activeSessionsCount = 0;

// Global Map of Active Call Billing Sessions keyed by callId (or uid if standalone)
// Preserves billing cadence and prevents double-billing across WebSocket reconnects
const callBillingSessions = new Map();
// Callees can finish Gemini setup before the caller's async billing session is
// registered. Hold their socket + translation start callback until the caller's
// persistent session exists.
const pendingCalleeSockets = new Map();
// A callee that is already linked to a live session. Kept separately so a
// caller reconnect can re-adopt the still-connected callee.
const linkedCalleeSockets = new Map();

function closeAssociatedCalleeSockets(key, reason = 'caller_session_ended') {
  const pending = pendingCalleeSockets.get(key);
  pendingCalleeSockets.delete(key);
  const linked = linkedCalleeSockets.get(key);
  linkedCalleeSockets.delete(key);
  const sockets = new Set();
  if (pending) sockets.add(pending.ws || pending);
  if (linked) sockets.add(linked);
  for (const ws of sockets) {
    if (!ws || ws.readyState !== WebSocket.OPEN) continue;
    try {
      ws.send(JSON.stringify({ type: 'call_ended', reason }));
    } catch (_) {}
    try {
      ws.close(1000, 'Call ended');
    } catch (_) {}
  }
}

function finalizeBillingSession(key) {
  if (!key) return;
  clearCallProviderPin(key);
  void clearSharedCallProviderPin(firestoreDb, key);
  closeAssociatedCalleeSockets(key);
  const session = callBillingSessions.get(key);
  if (!session || session.finalized) return;
  session.finalized = true;
  session.finalizedAtMs = Date.now();
  if (session.disconnectTimer) {
    clearTimeout(session.disconnectTimer);
    session.disconnectTimer = null;
  }
  if (session.meteringInterval) {
    clearInterval(session.meteringInterval);
    session.meteringInterval = null;
  }
  callBillingSessions.delete(key);
  console.log(`[Billing] Session finalized and cleaned up for: ${key}`);

  // Reconcile from server truth on every finalization path, queued behind any
  // in-flight metering transaction so a close near a tick cannot double-charge.
  if (firestoreDb && session.callId && session.callerUid) {
    const prior = Promise.resolve(session.billingInFlight).catch(() => {});
    prior
      .then(() =>
        finalizeCallBilling({
          firestore: firestoreDb,
          callId: session.callId,
          callerUid: session.callerUid,
          nowMs: Date.now(),
        })
      )
      .then((result) => {
        if (result && result.status !== 200) {
          console.warn(
            `[Billing] Finalize reconciliation for ${key} returned ${result.status}`
          );
        }
      })
      .catch((reconcileErr) => {
        console.error(
          `[Billing] Finalize reconciliation failed for ${key}:`,
          reconcileErr.message
        );
      });
  }
}

const SAFE_LANG_CODE_REGEX = /^[a-zA-Z]{2,4}(-[a-zA-Z0-9]{2,4})?$/;
const SAFE_NAME_REGEX = /^[a-zA-Z0-9\s()/\-]{2,40}$/;

function resolveLedgerProviderCost(record, providerId = normalizeProviderId(record?.translationProvider || 'gemini')) {
  return resolveProviderCostUsd(
    record?.providerCostUsd ?? record?.geminiCostUsd,
    providerId
  );
}

const DEFAULT_LANG_A = { code: 'bn', englishName: 'Bengali', nativeName: 'বাংলা', speechStyleHint: 'spoken conversational Bengali' };
const DEFAULT_LANG_B = { code: 'en', englishName: 'English', nativeName: 'English', speechStyleHint: 'clear conversational English' };

/**
 * Sanitizes language descriptors to prevent prompt injection and prototype pollution.
 */
function sanitizeLanguage(lang, fallback) {
  if (!lang) return fallback;
  if (typeof lang === 'string') {
    const code = lang.trim();
    if (SAFE_LANG_CODE_REGEX.test(code)) {
      return { code, englishName: code, nativeName: code, speechStyleHint: '' };
    }
    return fallback;
  }
  if (typeof lang === 'object' && lang !== null) {
    const code = (typeof lang.code === 'string' && SAFE_LANG_CODE_REGEX.test(lang.code.trim()))
      ? lang.code.trim()
      : fallback.code;
    const rawEnglish = (typeof lang.englishName === 'string') ? lang.englishName.trim() : (typeof lang.name === 'string' ? lang.name.trim() : '');
    const englishName = (rawEnglish.length > 0 && SAFE_NAME_REGEX.test(rawEnglish))
      ? rawEnglish
      : fallback.englishName;
    const rawNative = typeof lang.nativeName === 'string' ? lang.nativeName.replace(/[\r\n\t]/g, ' ').trim() : '';
    const nativeName = (rawNative.length > 0 && rawNative.length <= 40 && !/[{}[\]<>]/.test(rawNative))
      ? rawNative
      : fallback.nativeName;
    const rawHint = typeof lang.speechStyleHint === 'string' ? lang.speechStyleHint.replace(/[\r\n\t]/g, ' ').trim() : '';
    const speechStyleHint = (rawHint.length > 0 && rawHint.length <= 80 && /^[a-zA-Z0-9\s()/\-]+$/.test(rawHint))
      ? rawHint
      : (fallback.speechStyleHint || '');

    return { code, englishName, nativeName, speechStyleHint };
  }
  return fallback;
}

wss.on('connection', (clientWs, req) => {
  const clientIp = requestClientIp(req) || req.socket.remoteAddress || 'unknown';

  // Per-IP Connection Limiting (Pre-auth socket flood protection)
  const currentIpCount = ipWsConnections.get(clientIp) || 0;
  if (currentIpCount >= MAX_WS_PER_IP) {
    console.warn(`[WSS] Connection rejected: IP ${clientIp} exceeded max WebSocket connections (${currentIpCount}/${MAX_WS_PER_IP})`);
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          code: 'IP_CONCURRENT_LIMIT_EXCEEDED',
          message: 'Too many concurrent WebSocket connections from this IP address.',
        })
      );
      clientWs.close(4429, 'Rate limit: Too many connections from IP');
    }
    return;
  }
  ipWsConnections.set(clientIp, currentIpCount + 1);

  activeSessionsCount++;
  const clientId = `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  console.log(`[${clientId}] Client connected from ${clientIp}`);

  let translationSession = null;
  let activeTranslationProviderId = null;
  let translationInitGeneration = 0;
  let isTranslationReady = false;
  let isClosing = false;
  let sessionConfig = {
    langA: { ...DEFAULT_LANG_A },
    langB: { ...DEFAULT_LANG_B },
    voice: DEFAULT_VOICE,
    model: DEFAULT_MODEL,
    autoDetect: true,
  };

  const heartbeatInterval = setInterval(() => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.ping();
    }
  }, 20000);

  let authenticatedUid = null;
  let audioChunkCount = 0;
  let lastAudioSecond = Date.now();
  const MAX_AUDIO_CHUNKS_PER_SEC = 50;

  // Server-side minute metering interval, call tracking, and billing role
  let minuteMeteringInterval = null;
  let billedMinutes = 0;
  let activeCallId = null;
  let sessionKey = null;
  let isCallee = false;
  let isCaller = false;
  let isSetupInProgress = false;
  let isSetupComplete = false;
  let isVerifiedParticipant = false;
  // Latency instrumentation: time from first mic chunk to first translated PCM.
  let firstAudioChunkAt = 0;
  let firstTranslatedAt = 0;

  // Pre-auth Handshake Timeout: Stalled unauthenticated connections killed after 15 seconds
  const preAuthTimeout = setTimeout(() => {
    if (!authenticatedUid && !isClosing) {
      console.warn(`[${clientId}] Pre-auth setup handshake timeout (15s) from ${clientIp}. Terminating.`);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            code: 'AUTH_TIMEOUT',
            message: 'Setup authentication handshake was not received within 15 seconds.',
          })
        );
        clientWs.close(4408, 'Pre-auth handshake timeout');
      }
      cleanup();
    }
  }, 15000);

  // Maximum call session duration limit: 60 minutes
  const sessionLimitTimer = setTimeout(() => {
    console.log(`[${clientId}] Session reached maximum 60 minute duration. Closing.`);
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          code: 'SESSION_TIMEOUT',
          message: 'Live translation session reached maximum 60 minute duration limit.',
        })
      );
      clientWs.close(4408, 'Duration limit reached');
    }
  }, 60 * 60 * 1000);

  function cleanup(code) {
    if (isClosing) return;
    isClosing = true;
    translationInitGeneration += 1;
    clearTimeout(preAuthTimeout);
    clearInterval(heartbeatInterval);
    clearTimeout(sessionLimitTimer);

    if (translationSession) {
      try {
        translationSession.stop();
      } catch (_) {}
      translationSession = null;
    }
    isTranslationReady = false;
    activeTranslationProviderId = null;

    if (minuteMeteringInterval) {
      clearInterval(minuteMeteringInterval);
      minuteMeteringInterval = null;
    }

    // Mid-call disconnect handling for call billing sessions:
    // Strictly restrict billing teardown to verified participants whose setup has fully completed
    if (isSetupComplete && isVerifiedParticipant && sessionKey && callBillingSessions.has(sessionKey)) {
      if (code === 1000) {
        // Normal closure (call hang up) by verified participant -> finalize billing
        finalizeBillingSession(sessionKey);
      } else {
        const session = callBillingSessions.get(sessionKey);
        if (session) {
          if (session.clientWs === clientWs) {
            session.clientWs = null;
            if (session.calleeWs && session.calleeWs.readyState === WebSocket.OPEN) {
              session.calleeWs.send(
                JSON.stringify({
                  type: 'error',
                  code: 'PEER_TRANSLATION_PAUSED',
                  message: 'The other participant paused live translation. Call continues with direct voice.',
                })
              );
            }
            if (!session.disconnectTimer) {
              console.log(`[${clientId}] Caller disconnected mid-call for ${sessionKey}. Starting 45s reconnect grace timer.`);
              session.disconnectTimer = setTimeout(() => {
                console.log(`[Billing] Call ${sessionKey} disconnect grace period expired. Cleaning up billing session.`);
                finalizeBillingSession(sessionKey);
              }, 45000);
            }
          } else if (session.calleeWs === clientWs) {
            session.calleeWs = null;
            if (session.clientWs && session.clientWs.readyState === WebSocket.OPEN) {
              session.clientWs.send(
                JSON.stringify({
                  type: 'error',
                  code: 'PEER_DISCONNECTED',
                  message: 'The other participant disconnected. Call continues with direct voice.',
                })
              );
            }
            console.log(`[${clientId}] Callee disconnected for ${sessionKey}. Caller billing session unaffected.`);
          }
        }
      }
      if (pendingCalleeSockets.get(sessionKey) === clientWs ||
          pendingCalleeSockets.get(sessionKey)?.ws === clientWs) {
        pendingCalleeSockets.delete(sessionKey);
      }
      if (linkedCalleeSockets.get(sessionKey) === clientWs) {
        linkedCalleeSockets.delete(sessionKey);
      }
    }

    const ipCount = ipWsConnections.get(clientIp) || 1;
    if (ipCount <= 1) {
      ipWsConnections.delete(clientIp);
    } else {
      ipWsConnections.set(clientIp, ipCount - 1);
    }

    if (authenticatedUid && activeUserSessions.has(authenticatedUid)) {
      const userSessions = activeUserSessions.get(authenticatedUid);
      userSessions.delete(clientWs);
      if (userSessions.size === 0) {
        activeUserSessions.delete(authenticatedUid);
      }
    }

    activeSessionsCount = Math.max(0, activeSessionsCount - 1);
    console.log(`[${clientId}] Session cleaned up. Active sessions: ${activeSessionsCount}`);
  }

  clientWs.on('close', (code, reason) => {
    console.log(`[${clientId}] Client disconnected (code: ${code}, reason: ${reason || 'none'})`);
    cleanup(code);
  });

  clientWs.on('error', (err) => {
    console.error(`[${clientId}] Client WS error:`, err);
    cleanup();
  });

  clientWs.on('message', async (data, isBinary) => {
    try {
      // 1. STRICT AUTHENTICATION & SETUP VERIFICATION GUARD:
      // The socket MUST complete the 'setup' handshake and pass all Firestore participant authorization checks
      // before ANY other messages (audio, language swap, call_ended, hangup) can be processed.
      // Drops pipelined messages sent during in-progress setup to eliminate race conditions.
      if (!isSetupComplete) {
        if (isBinary) {
          console.warn(`[${clientId}] Unauthenticated binary packet rejected before setup completion. Closing connection.`);
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                type: 'error',
                code: 'UNAUTHORIZED',
                message: 'Authentication required. Please complete setup handshake first.',
              })
            );
            clientWs.close(4401, 'Unauthorized');
          }
          return;
        }

        let msg;
        try {
          msg = JSON.parse(data.toString('utf8'));
        } catch (jsonErr) {
          console.warn('[Gemini Live Relay] Malformed JSON payload received:', jsonErr.message);
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                type: 'error',
                code: 'INVALID_JSON',
                message: 'Malformed JSON payload.',
              })
            );
            clientWs.close(4400, 'Invalid JSON');
          }
          return;
        }

        if (msg.type !== 'setup' || isSetupInProgress) {
          console.warn(`[${clientId}] Unauthorized message type '${msg.type}' (or pipelined during in-progress setup) before verification. Closing.`);
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                type: 'error',
                code: 'UNAUTHORIZED',
                message: 'Authentication required. Setup handshake and verification must complete first.',
              })
            );
            clientWs.close(4401, 'Unauthorized');
          }
          return;
        }

        isSetupInProgress = true;

        // REDACT TOKEN IN LOGS (Prevents credential leakage in server console)
        const sanitizedMsg = {
          ...msg,
          token: msg.token ? '[REDACTED]' : undefined,
          appCheckToken: msg.appCheckToken ? '[REDACTED]' : undefined,
        };
        console.log(`[${clientId}] Received setup handshake:`, sanitizedMsg);

        // Authenticate strictly via Firebase ID Token (Bearer header or msg.token)
        const clientToken = (msg.token && typeof msg.token === 'string')
            ? msg.token.trim()
            : (req.headers['authorization']?.startsWith('Bearer ')
                ? req.headers['authorization'].substring(7).trim()
                : null);

        if (!clientToken) {
          console.warn(`[${clientId}] Unauthorized WebSocket client: No Firebase ID token provided.`);
          clientWs.send(
            JSON.stringify({
              type: 'error',
              code: 'UNAUTHORIZED',
              message: 'Authentication required. Please provide a valid Firebase ID token.',
            })
          );
          clientWs.close(4401, 'Unauthorized');
          return;
        }

        if (!authService) {
          console.error(`[${clientId}] Firebase Auth service is unavailable on the server.`);
          clientWs.send(
            JSON.stringify({
              type: 'error',
              code: 'SERVER_ERROR',
              message: 'Authentication service unavailable.',
            })
          );
          clientWs.close(4500, 'Server Auth Unavailable');
          return;
        }

        let decodedUser = null;
        try {
          decodedUser = await authService.verifyIdToken(clientToken);
          console.log(`[${clientId}] Authenticated WebSocket Firebase user: ${decodedUser.uid}`);
        } catch (tokenErr) {
          console.warn(`[${clientId}] WebSocket ID Token verification failed: ${tokenErr.message}`);
        }

        if (!decodedUser) {
          console.warn(`[${clientId}] Unauthorized WebSocket client: Invalid ID token. Closing.`);
          clientWs.send(
            JSON.stringify({
              type: 'error',
              code: 'UNAUTHORIZED',
              message: 'Invalid or expired Firebase ID token.',
            })
          );
          clientWs.close(4401, 'Unauthorized');
          return;
        }

        if (APP_CHECK_ENFORCE) {
          const appCheckResult = await verifyAppCheckToken(msg.appCheckToken);
          if (!appCheckResult.ok) {
            console.warn(
              `[${clientId}] App Check verification failed: ${appCheckResult.reason}`,
            );
            clientWs.send(
              JSON.stringify({
                type: 'error',
                code: 'APP_CHECK_REQUIRED',
                message: 'App Check verification failed. Update the app.',
              }),
            );
            clientWs.close(4403, 'APP_CHECK_REQUIRED');
            return;
          }
        }

        // Rate Limiter: Max 2 concurrent sessions per authenticated user
        authenticatedUid = decodedUser.uid;
        clearTimeout(preAuthTimeout);
        const userSessions = activeUserSessions.get(authenticatedUid) || new Set();

        // One live translated call per account: close any earlier verified
        // session so the latest device wins (reconnects are not blocked because
        // pre-handshake sockets are ignored).
        for (const existingWs of [...userSessions]) {
          if (existingWs === clientWs) continue;
          const stillOpen = existingWs.readyState === WebSocket.OPEN;
          if (stillOpen && existingWs._livocalLiveVerified === true) {
            console.warn(
              `[${clientId}] Closing previous live session for ${authenticatedUid} (one active call per account).`,
            );
            try {
              existingWs.send(
                JSON.stringify({
                  type: 'error',
                  code: 'ANOTHER_SESSION_ACTIVE',
                  message:
                    'Another live translation session started on this account.',
                }),
              );
              existingWs.close(4409, 'ANOTHER_SESSION_ACTIVE');
            } catch (closeErr) {
              console.warn(`[${clientId}] Could not close previous session:`, closeErr.message);
            }
            userSessions.delete(existingWs);
          }
        }
        if (userSessions.size >= 2) {
          console.warn(`[${clientId}] Rate limit: User ${authenticatedUid} reached max concurrent sessions (${userSessions.size}).`);
          clientWs.send(
            JSON.stringify({
              type: 'error',
              code: 'CONCURRENT_LIMIT_EXCEEDED',
              message: 'Maximum concurrent live translation sessions reached (limit: 2).',
            })
          );
          clientWs.close(4429, 'Rate limit: Too many concurrent sessions');
          return;
        }
        userSessions.add(clientWs);
        activeUserSessions.set(authenticatedUid, userSessions);

        // Security: Lock model to DEFAULT_MODEL on server. Client CANNOT override model.
        // Validate voice against Gemini Live whitelist with upstream compatibility aliases.
        const voiceAliases = { Sularis: 'Autonoe', Perseus: 'Umbriel' };
        const rawVoice = (msg.voice && ALLOWED_VOICES.has(msg.voice))
          ? msg.voice
          : (sessionConfig.voice || DEFAULT_VOICE);
        const validVoice = voiceAliases[rawVoice] || rawVoice;

        sessionConfig = {
          langA: sanitizeLanguage(msg.langA, sessionConfig.langA),
          langB: sanitizeLanguage(msg.langB, sessionConfig.langB),
          voice: validVoice,
          model: DEFAULT_MODEL, // Strictly locked to server DEFAULT_MODEL
          autoDetect: msg.autoDetect !== false,
        };

        // Determine Call Role (Caller vs Callee) via Firestore call record:
        // CRITICAL RACE FIX (B-3): sessionKey is NEVER assigned before Firestore participant verification succeeds!
        const candidateCallId = typeof msg.callId === 'string' && msg.callId.trim().length > 0 ? msg.callId.trim() : null;
        let localIsCallee = false;
        let localIsCaller = true;

        // `standalone_` keys are server-generated for interpreter demos. A
        // client must never be able to create a call document with that prefix
        // and hijack a standalone session.
        if (candidateCallId && candidateCallId.startsWith('standalone_')) {
          console.warn(`[${clientId}] Rejected reserved callId prefix from user ${authenticatedUid}`);
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                type: 'error',
                code: 'INVALID_CALL_ID',
                message: 'No active call session found for the provided callId.',
              })
            );
            clientWs.close(4404, 'INVALID_CALL_ID');
          }
          isSetupInProgress = false;
          return;
        }

        if (candidateCallId) {
          if (!firestoreDb) {
            console.error(`[${clientId}] Cannot verify callId ${candidateCallId} because Firestore is unavailable.`);
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'error',
                  code: 'DATABASE_UNAVAILABLE',
                  message: 'Call verification service unavailable. Please try again.',
                })
              );
              clientWs.close(4503, 'DATABASE_UNAVAILABLE');
            }
            isSetupInProgress = false;
            return;
          }

          try {
            const callDoc = await firestoreDb.collection('calls').doc(candidateCallId).get();
            if (!callDoc.exists) {
              console.warn(`[${clientId}] Security rejection: No active call record found for callId ${candidateCallId} (user: ${authenticatedUid}).`);
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(
                  JSON.stringify({
                    type: 'error',
                    code: 'INVALID_CALL_ID',
                    message: 'No active call session found for the provided callId.',
                  })
                );
                clientWs.close(4404, 'INVALID_CALL_ID');
              }
              isSetupInProgress = false;
              return;
            }

            const callData = callDoc.data() || {};
            if (callData.callerId && callData.callerId !== authenticatedUid && callData.calleeId === authenticatedUid) {
              // Authenticated user is the CALLEE!
              localIsCallee = true;
              localIsCaller = false;
              console.log(`[${clientId}] User ${authenticatedUid} verified as CALLEE for call ${candidateCallId}. Translation granted free under telecom caller-pays policy.`);
            } else if (callData.callerId === authenticatedUid) {
              // Authenticated user is the CALLER!
              localIsCaller = true;
              localIsCallee = false;
              console.log(`[${clientId}] User ${authenticatedUid} verified as CALLER for call ${candidateCallId}. Relay minute metering active.`);
            } else {
              // Security: User is neither caller nor callee for this callId!
              console.warn(`[${clientId}] Security rejection: User ${authenticatedUid} attempted to access call ${candidateCallId} without being caller (${callData.callerId}) or callee (${callData.calleeId}).`);
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(
                  JSON.stringify({
                    type: 'error',
                    code: 'UNAUTHORIZED_CALL_SESSION',
                    message: 'You are not an authorized participant in this call session.',
                  })
                );
                clientWs.close(4403, 'UNAUTHORIZED_CALL_SESSION');
              }
              isSetupInProgress = false;
              return;
            }
          } catch (callLookupErr) {
            console.error(`[${clientId}] Failed to verify call session for ${candidateCallId}:`, callLookupErr.message);
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'error',
                  code: 'CALL_VERIFICATION_FAILED',
                  message: 'Could not verify call session authorization.',
                })
              );
              clientWs.close(4500, 'CALL_VERIFICATION_FAILED');
            }
            isSetupInProgress = false;
            return;
          }
        }

        // Authoritative state assignment: ONLY executed AFTER Firestore verification passes!
        activeCallId = candidateCallId;
        sessionKey = candidateCallId || `standalone_${authenticatedUid}`;
        isCallee = localIsCallee;
        isCaller = localIsCaller;
        isVerifiedParticipant = true;
        isSetupComplete = true;
        isSetupInProgress = false;
        clientWs._livocalLiveVerified = true;

        // Reconnect session linking (Role-Guarded):
        // Only the paying caller whose UID matches existingSession.callerUid may claim the billing socket!
        if (callBillingSessions.has(sessionKey)) {
          const existingSession = callBillingSessions.get(sessionKey);
          if (existingSession) {
            if (isCaller && !isCallee && existingSession.callerUid === authenticatedUid) {
              if (existingSession.disconnectTimer) {
                clearTimeout(existingSession.disconnectTimer);
                existingSession.disconnectTimer = null;
                console.log(`[${clientId}] Cancelled disconnect grace timer for reconnected caller on ${sessionKey}`);
              }
              existingSession.clientWs = clientWs;
              billedMinutes = existingSession.billedMinutes;
              console.log(`[${clientId}] Linked caller ${authenticatedUid} to active billing session for ${sessionKey}. Billed so far: ${billedMinutes}m`);
            } else if (isCallee) {
              console.log(`[${clientId}] Callee ${authenticatedUid} joined call session ${sessionKey}. Caller billing socket preserved.`);
              existingSession.calleeWs = clientWs;
            } else {
              console.warn(`[${clientId}] Blocked unauthorized socket overwrite attempt on session ${sessionKey} by user ${authenticatedUid} (expected caller ${existingSession.callerUid}).`);
            }
          }
        }

        // 1.5. SERVER-SIDE PRE-CALL MINUTE & WALLET METERING GUARD:
        // Callees are exempt from billing under telecom caller-pays model.
        // For Callers / Standalone interpreters: Verify sufficient prepaid / trial balance before opening a translation session.
        if (!isCallee && firestoreDb) {
          try {
            const walletRef = firestoreDb.collection('users').doc(authenticatedUid).collection('wallet').doc('current');
            let walletSnap = null;
            try {
              walletSnap = await walletRef.get();
            } catch (transientErr) {
              console.warn(`[${clientId}] Transient wallet check error for ${authenticatedUid}, retrying in 300ms:`, transientErr.message);
              await new Promise((resolve) => setTimeout(resolve, 300));
              walletSnap = await walletRef.get();
            }

            if (!walletSnap || !walletSnap.exists) {
              console.warn(`[${clientId}] User ${authenticatedUid} has no wallet record in Firestore. Rejecting live session.`);
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(
                  JSON.stringify({
                    type: 'error',
                    code: 'INSUFFICIENT_BALANCE',
                    message: 'No wallet found. Please initialize your wallet or recharge.',
                  })
                );
                clientWs.close(4402, 'INSUFFICIENT_BALANCE');
              }
              cleanup();
              return;
            }

            const wData = walletSnap.data() || {};
            const now = new Date();
            const trialActive = wData.trialActive && (!wData.trialExpiresAt || new Date(wData.trialExpiresAt) > now);
            const usableTrial = trialActive ? (wData.trialMinutes || 0) : 0;
            const usableBalance = wData.balanceMinutes || 0;
            const totalEffectiveMinutes = usableTrial + usableBalance;

            if (totalEffectiveMinutes <= 0) {
              console.warn(`[${clientId}] Quota rejection: Caller ${authenticatedUid} has 0 minutes. Connection rejected.`);
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(
                  JSON.stringify({
                    type: 'error',
                    code: 'INSUFFICIENT_BALANCE',
                    message: 'Your translation minute balance is 0. Please recharge to use live translation.',
                  })
                );
                clientWs.close(4402, 'INSUFFICIENT_BALANCE');
              }
              cleanup();
              return;
            }

            console.log(`[${clientId}] Caller ${authenticatedUid} authorized for live translation. Usable balance: ${totalEffectiveMinutes} min(s).`);
          } catch (walletCheckErr) {
            console.error(`[${clientId}] Fail-Closed: Error validating wallet balance for ${authenticatedUid}:`, walletCheckErr.message);
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'error',
                  code: 'WALLET_CHECK_UNAVAILABLE',
                  message: 'Unable to verify translation minutes. Please check your connection and retry.',
                })
              );
              clientWs.close(4402, 'INSUFFICIENT_BALANCE');
            }
            cleanup();
            return;
          }
        }

        if (isCallee) {
          const liveBillingSession = sessionKey
            ? callBillingSessions.get(sessionKey)
            : null;
          if (!liveBillingSession || liveBillingSession.finalized) {
            pendingCalleeSockets.set(sessionKey, {
              ws: clientWs,
              start: () => {
                if (isClosing || isTranslationReady || translationSession) return;
                void initTranslationSession();
              },
            });
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'status',
                  state: 'waiting_caller_billing',
                  message: 'Waiting for caller billing session...',
                })
              );
            }
            console.log(
              `[${clientId}] Callee ${authenticatedUid} waiting for caller billing session ${sessionKey}.`
            );
            return;
          }
          linkedCalleeSockets.set(sessionKey, clientWs);
          liveBillingSession.calleeWs = clientWs;
        }

        await initTranslationSession();
        return;
      }

      // 2. AUTHENTICATED USER SESSIONS ONLY:
      if (isBinary) {
        // Audio chunk rate limiter
        const now = Date.now();
        if (now - lastAudioSecond > 1000) {
          audioChunkCount = 0;
          lastAudioSecond = now;
        }
        audioChunkCount++;
        if (audioChunkCount > MAX_AUDIO_CHUNKS_PER_SEC) {
          return; // Drop excessive audio chunks to protect quota
        }

        if (isTranslationReady && translationSession) {
          if (!firstAudioChunkAt) firstAudioChunkAt = Date.now();
          translationSession.sendAudio(Buffer.from(data));
        }
        return;
      }

      const text = data.toString('utf8');
      const msg = JSON.parse(text);

      if (msg.type === 'audio_base64') {
        // Base64 audio rate limiter
        const now = Date.now();
        if (now - lastAudioSecond > 1000) {
          audioChunkCount = 0;
          lastAudioSecond = now;
        }
        audioChunkCount++;
        if (audioChunkCount > MAX_AUDIO_CHUNKS_PER_SEC) {
          return; // Drop excessive audio chunks
        }

        if (isTranslationReady && translationSession && msg.data) {
          if (!firstAudioChunkAt) firstAudioChunkAt = Date.now();
          translationSession.sendAudio(Buffer.from(msg.data, 'base64'));
        }
      } else if (msg.type === 'swap_languages') {
        const temp = sessionConfig.langA;
        sessionConfig.langA = sanitizeLanguage(sessionConfig.langB, DEFAULT_LANG_A);
        sessionConfig.langB = sanitizeLanguage(temp, DEFAULT_LANG_B);
        console.log(
          `[${clientId}] Swapped languages: ${sessionConfig.langA.englishName} <-> ${sessionConfig.langB.englishName}`
        );
        // Re-initialize upstream session with updated roles
        await initTranslationSession();
      } else if (msg.type === 'ping') {
        // Client heartbeat: keeps Render/Cloudflare from closing an idle
        // live-call socket during long pauses in speech.
        return;
      } else if (msg.type === 'call_ended' || msg.type === 'hangup') {
        if (!isSetupComplete || !isVerifiedParticipant || !sessionKey || (!isCaller && !isCallee)) {
          console.warn(`[${clientId}] Blocked unverified call_ended signal for ${sessionKey || 'unassigned'}`);
          return;
        }
        console.log(`[${clientId}] Call ended signal received from verified participant (${isCaller ? 'caller' : 'callee'}) for ${sessionKey}`);
        // Forward the hang-up to the other participant over the already-open
        // relay socket. Firestore can be slow/offline; the call must still end
        // on both phones.
        const endedSession = callBillingSessions.get(sessionKey);
        const peerWs = endedSession
          ? (endedSession.clientWs === clientWs
              ? endedSession.calleeWs
              : endedSession.clientWs)
          : null;
        if (peerWs && peerWs.readyState === WebSocket.OPEN) {
          peerWs.send(
            JSON.stringify({ type: 'call_ended', reason: 'peer_hangup' })
          );
          console.log(`[${clientId}] Forwarded call_ended to peer on ${sessionKey}`);
        }
        clearCallProviderPin(activeCallId || sessionKey);
        void clearSharedCallProviderPin(
          firestoreDb,
          activeCallId || sessionKey
        );
        finalizeBillingSession(sessionKey);
        cleanup(1000);
        try {
          clientWs.close(1000, 'Call ended');
        } catch (_) {}
        return;
      }
    } catch (e) {
      console.error(`[${clientId}] Error processing client message:`, e);
    }
  });

  /** Runs once the upstream translator is ready: starts metering and
   *  tells the client the session is live. Shared by every provider. */
  async function handleUpstreamReady() {
  console.log(`[${clientId}] Translation upstream ready`);
  const providerId = normalizeProviderId(activeTranslationProviderId || 'gemini');

  // Server-authoritative start of a billable translated session. Clients may
  // write connectedAt for WebRTC, but only the relay writes these fields.
  if (activeCallId && firestoreDb) {
    try {
      await firestoreDb.collection('calls').doc(activeCallId).set(
        {
          translationStartedAt: FieldValue.serverTimestamp(),
          translationProvider: providerId,
          translationEnabled: true,
          isTranslatedCall: true,
        },
        { merge: true }
      );
    } catch (markerErr) {
      console.warn(
        `[${clientId}] Could not record translationStartedAt for ${activeCallId}:`,
        markerErr.message
      );
    }
  }

  // CallId-keyed Session Metering:
  // Check if this call session already has an active billing session in callBillingSessions
  const existingBillingSession = sessionKey ? callBillingSessions.get(sessionKey) : null;

  if (!isCallee && firestoreDb && authenticatedUid) {
    if (existingBillingSession && existingBillingSession.billedMinutes > 0) {
      // MID-CALL RECONNECT PATH:
      // User was ALREADY billed upfront minute 1 (or more) and metering cadence is active.
      // DO NOT deduct upfront minute 1 again!
      if (existingBillingSession.callerUid === authenticatedUid) {
        existingBillingSession.clientWs = clientWs;
        if (existingBillingSession.disconnectTimer) {
          clearTimeout(existingBillingSession.disconnectTimer);
          existingBillingSession.disconnectTimer = null;
        }
        billedMinutes = existingBillingSession.billedMinutes;
        console.log(`[${clientId}] [SaaS Relay Metering] Mid-call reconnect confirmed for caller ${authenticatedUid} on ${sessionKey}. Preserving existing billed count (${existingBillingSession.billedMinutes}m) with 0 extra upfront charge.`);

        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.send(
            JSON.stringify({
              type: 'billing_update',
              billedMinutes: existingBillingSession.billedMinutes,
              remainingMinutes: existingBillingSession.remainingMinutes,
              lowBalanceWarning: existingBillingSession.remainingMinutes <= 2,
              role: 'caller',
              reconnected: true,
            })
          );
        }
      } else {
        console.warn(`[${clientId}] [SaaS Relay Metering] Blocked unauthorized mid-call reconnect for ${sessionKey} by ${authenticatedUid} (expected caller ${existingBillingSession.callerUid}).`);
      }
    } else {
      // INITIAL CALL CONNECTION PATH:
      // Immediately deduct minute 1 upfront for CALLER only (Standard Telecom model: 0s-59s billed on connect)
      const sessionStartedAtMs = Date.now();
      (async () => {
        let persistentSession = null;
        try {
          const walletRef = firestoreDb.collection('users').doc(authenticatedUid).collection('wallet').doc('current');
          const billingRates = billingRatesFromPacks(await getBillingPacks(), providerId);
          const deductionResult = await firestoreDb.runTransaction(async (t) => {
            const snap = await t.get(walletRef);
            if (!snap.exists) {
              return { success: false, exhausted: true, remainingMinutes: 0 };
            }
            const data = snap.data() || {};
            const now = new Date();
            const trialActive = data.trialActive && (!data.trialExpiresAt || new Date(data.trialExpiresAt) > now);
            const usableTrial = trialActive ? (data.trialMinutes || 0) : 0;
            const usableBalance = data.balanceMinutes || 0;
            const totalEffective = usableTrial + usableBalance;

            if (totalEffective <= 0) {
              return { success: false, exhausted: true, remainingMinutes: 0 };
            }

            let newTrial = data.trialMinutes || 0;
            let newBalance = data.balanceMinutes || 0;
            if (trialActive && newTrial > 0) {
              newTrial -= 1;
            } else if (newBalance > 0) {
              newBalance -= 1;
            }

            const newTotalUsed = (data.totalMinutesUsed || 0) + 1;
            const remainingMinutes = (trialActive ? newTrial : 0) + newBalance;

            t.update(walletRef, {
              trialMinutes: newTrial,
              balanceMinutes: newBalance,
              totalMinutesUsed: newTotalUsed,
              updatedAt: now.toISOString(),
            });

            // Audit ledger record in call_billing_records
            const billingRef = firestoreDb.collection('call_billing_records').doc();
            const translationProvider = billingRates.translationProvider;
            const providerCostUsd = billingRates.providerCostUsd;
            const retailBdt = billingRates.bdtPerMinute;
            const usdToBdt = billingRates.exchangeRate;
            const costBdt = providerCostUsd * usdToBdt;
            const netProfitBdt = retailBdt - costBdt;

            t.set(billingRef, {
              recordId: billingRef.id,
              callId: activeCallId || `ws_live_${authenticatedUid.substring(0, 6)}_${Date.now()}`,
              callerId: authenticatedUid,
              isTranslatedCall: true,
              durationSeconds: 60,
              minuteIndex: 1,
              translationProvider,
              providerCostUsd,
              geminiCostUsd: providerCostUsd,
              retailBdt,
              retailBdtPerMinute: retailBdt,
              retailUsdtPerMinute: billingRates.usdtPerMinute,
              exchangeRate: usdToBdt,
              costBdt,
              netProfitBdt,
              remainingMinutesAfter: remainingMinutes,
              timestamp: now.toISOString(),
            });

            return {
              success: true,
              deducted: 1,
              exhausted: remainingMinutes <= 0,
              remainingMinutes,
            };
          });

          if (!deductionResult || deductionResult.success !== true) {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'error',
                  code: 'INSUFFICIENT_BALANCE',
                  message: 'Your translation minute balance is 0. Please recharge to use live translation.',
                })
              );
              clientWs.close(4402, 'INSUFFICIENT_BALANCE');
            }
            closeAssociatedCalleeSockets(sessionKey);
            cleanup();
            return;
          }

          billedMinutes = 1;
          console.log(`[${clientId}] [SaaS Relay Metering] Upfront minute 1 deducted from caller ${authenticatedUid}. Remaining: ${deductionResult.remainingMinutes}`);

          // Initialize persistent billing session
          persistentSession = {
            callId: activeCallId,
            sessionKey,
            callerUid: authenticatedUid,
            clientWs,
            calleeWs: existingBillingSession?.calleeWs || null,
            billedMinutes: 1,
            remainingMinutes: deductionResult.remainingMinutes,
            isCallee: false,
            createdAt: Date.now(),
            startedAtMs: sessionStartedAtMs,
            finalized: false,
            billingInFlight: null,
            rates: billingRates,
            disconnectTimer: null,
            meteringInterval: null,
          };

          // Server-Side time-anchored minute metering interval anchored to callId
          persistentSession.meteringInterval = setInterval(() => {
            const run = (async () => {
              const session = callBillingSessions.get(sessionKey);
              if (!session || session !== persistentSession || session.finalized) {
                return;
              }
              const dueMinutes = minutesDueForSession(session, Date.now());
              if (dueMinutes <= 0) return;

              const walletDocRef = firestoreDb
                .collection('users')
                .doc(session.callerUid)
                .collection('wallet')
                .doc('current');
              const rates =
                session.rates ||
                billingRatesFromPacks(
                  await getBillingPacks(),
                  activeTranslationProviderId || 'gemini'
                );
              const result = await firestoreDb.runTransaction(async (t) => {
                const snap = await t.get(walletDocRef);
                if (!snap.exists) {
                  return { success: false, deducted: 0, exhausted: true, remainingMinutes: 0 };
                }
                const data = snap.data() || {};
                const now = new Date();
                const trialActive = data.trialActive && (!data.trialExpiresAt || new Date(data.trialExpiresAt) > now);
                const usableTrial = trialActive ? (data.trialMinutes || 0) : 0;
                const usableBalance = data.balanceMinutes || 0;
                const totalEffective = usableTrial + usableBalance;
                if (totalEffective <= 0) {
                  return { success: false, deducted: 0, exhausted: true, remainingMinutes: 0 };
                }

                const toDeduct = Math.min(dueMinutes, totalEffective);
                let newTrial = data.trialMinutes || 0;
                let newBalance = data.balanceMinutes || 0;
                let leftToDeduct = toDeduct;
                if (trialActive && newTrial > 0) {
                  const fromTrial = Math.min(newTrial, leftToDeduct);
                  newTrial -= fromTrial;
                  leftToDeduct -= fromTrial;
                }
                if (leftToDeduct > 0 && newBalance > 0) {
                  const fromBalance = Math.min(newBalance, leftToDeduct);
                  newBalance -= fromBalance;
                  leftToDeduct -= fromBalance;
                }
                const remainingMinutes = (trialActive ? newTrial : 0) + newBalance;
                const newTotalUsed = (data.totalMinutesUsed || 0) + toDeduct;

                t.update(walletDocRef, {
                  trialMinutes: newTrial,
                  balanceMinutes: newBalance,
                  totalMinutesUsed: newTotalUsed,
                  updatedAt: now.toISOString(),
                });

                const translationProvider = normalizeProviderId(
                  rates.translationProvider || activeTranslationProviderId || 'gemini'
                );
                const rawProviderCost = rates.providerCostUsd ?? rates.geminiCostUsd;
                const parsedProviderCost =
                  rawProviderCost === null ||
                  rawProviderCost === undefined ||
                  rawProviderCost === ''
                    ? Number.NaN
                    : Number(rawProviderCost);
                const providerCostUsd =
                  Number.isFinite(parsedProviderCost) && parsedProviderCost >= 0
                    ? parsedProviderCost
                    : providerMinuteCostUsd(translationProvider);
                const retailBdt = rates.bdtPerMinute;
                const usdToBdt = rates.exchangeRate;
                const costBdt = providerCostUsd * usdToBdt;
                const netProfitBdt = retailBdt - costBdt;

                for (let i = 0; i < toDeduct; i += 1) {
                  const billingRef = firestoreDb.collection('call_billing_records').doc();
                  t.set(billingRef, {
                    recordId: billingRef.id,
                    callId: session.callId || `ws_live_${session.callerUid.substring(0, 6)}_${Date.now()}`,
                    callerId: session.callerUid,
                    isTranslatedCall: true,
                    durationSeconds: 60,
                    minuteIndex: session.billedMinutes + i + 1,
                    translationProvider,
                    providerCostUsd,
                    geminiCostUsd: providerCostUsd,
                    retailBdt,
                    retailBdtPerMinute: retailBdt,
                    retailUsdtPerMinute: rates.usdtPerMinute,
                    exchangeRate: usdToBdt,
                    costBdt,
                    netProfitBdt,
                    remainingMinutesAfter: remainingMinutes,
                    timestamp: now.toISOString(),
                  });
                }

                return {
                  success: true,
                  deducted: toDeduct,
                  exhausted: remainingMinutes <= 0 || toDeduct < dueMinutes,
                  remainingMinutes,
                };
              });

              if (session.finalized || callBillingSessions.get(sessionKey) !== session) {
                return;
              }
              if (!result || result.success !== true || result.deducted <= 0) {
                console.warn(`[${session.sessionKey}] Minute quota exhausted for caller ${session.callerUid}. Terminating session.`);
                if (session.clientWs && session.clientWs.readyState === WebSocket.OPEN) {
                  session.clientWs.send(
                    JSON.stringify({
                      type: 'error',
                      code: 'MINUTES_EXHAUSTED',
                      message: 'Translation minutes exhausted. Session ended.',
                    })
                  );
                  session.clientWs.close(4402, 'MINUTES_EXHAUSTED');
                }
                if (session.calleeWs && session.calleeWs.readyState === WebSocket.OPEN) {
                  session.calleeWs.send(
                    JSON.stringify({
                      type: 'error',
                      code: 'MINUTES_EXHAUSTED',
                      message: 'Caller translation minutes exhausted. Session ended.',
                    })
                  );
                  session.calleeWs.close(4402, 'MINUTES_EXHAUSTED');
                }
                finalizeBillingSession(session.sessionKey);
                return;
              }

              session.billedMinutes += result.deducted;
              session.remainingMinutes = result.remainingMinutes;
              session.consecutiveFailures = 0;
              console.log(`[${session.sessionKey}] [SaaS Relay Metering] Deducted ${result.deducted} min from caller ${session.callerUid} (minute ${session.billedMinutes}). Remaining: ${result.remainingMinutes}`);

              if (session.clientWs && session.clientWs.readyState === WebSocket.OPEN) {
                session.clientWs.send(
                  JSON.stringify({
                    type: 'billing_update',
                    billedMinutes: session.billedMinutes,
                    remainingMinutes: result.remainingMinutes,
                    lowBalanceWarning: result.remainingMinutes <= 2,
                    role: 'caller',
                  })
                );
              }

              if (result.exhausted) {
                console.warn(`[${session.sessionKey}] Minute quota exhausted for caller ${session.callerUid}. Terminating session.`);
                if (session.clientWs && session.clientWs.readyState === WebSocket.OPEN) {
                  session.clientWs.send(
                    JSON.stringify({
                      type: 'error',
                      code: 'MINUTES_EXHAUSTED',
                      message: 'Translation minutes exhausted. Session ended.',
                    })
                  );
                  session.clientWs.close(4402, 'MINUTES_EXHAUSTED');
                }
                if (session.calleeWs && session.calleeWs.readyState === WebSocket.OPEN) {
                  session.calleeWs.send(
                    JSON.stringify({
                      type: 'error',
                      code: 'MINUTES_EXHAUSTED',
                      message: 'Caller translation minutes exhausted. Session ended.',
                    })
                  );
                  session.calleeWs.close(4402, 'MINUTES_EXHAUSTED');
                }
                finalizeBillingSession(session.sessionKey);
              }
            })();
            persistentSession.billingInFlight = run;
            run
              .catch((periodicErr) => {
                if (persistentSession.finalized) return;
                console.error(`[${persistentSession.sessionKey}] Periodic minute deduction error (strict 1-strike fail-closed):`, periodicErr.message);
                if (persistentSession.clientWs && persistentSession.clientWs.readyState === WebSocket.OPEN) {
                  persistentSession.clientWs.send(
                    JSON.stringify({
                      type: 'error',
                      code: 'METERING_ERROR',
                      message: 'Billing verification failed. Session ended.',
                    })
                  );
                  persistentSession.clientWs.close(4402, 'METERING_ERROR');
                }
                if (persistentSession.calleeWs && persistentSession.calleeWs.readyState === WebSocket.OPEN) {
                  persistentSession.calleeWs.send(
                    JSON.stringify({
                      type: 'error',
                      code: 'METERING_ERROR',
                      message: 'Caller billing verification failed. Session ended.',
                    })
                  );
                  persistentSession.calleeWs.close(4402, 'METERING_ERROR');
                }
                finalizeBillingSession(persistentSession.sessionKey);
              })
              .finally(() => {
                if (persistentSession.billingInFlight === run) {
                  persistentSession.billingInFlight = null;
                }
              });
          }, 60000);

          callBillingSessions.set(sessionKey, persistentSession);
          const pending = pendingCalleeSockets.get(sessionKey);
          pendingCalleeSockets.delete(sessionKey);
          const pendingCallee = pending?.ws || pending;
          if (pendingCallee && pendingCallee.readyState === WebSocket.OPEN) {
            persistentSession.calleeWs = pendingCallee;
            linkedCalleeSockets.set(sessionKey, pendingCallee);
            console.log(`[${clientId}] Linked waiting callee to billing session ${sessionKey}`);
            if (pending && typeof pending.start === 'function') {
              try {
                pending.start();
              } catch (startErr) {
                console.warn(`[${clientId}] Failed to start waiting callee translation:`, startErr.message);
              }
            }
          }
          const linkedCallee = linkedCalleeSockets.get(sessionKey);
          if (linkedCallee && linkedCallee.readyState === WebSocket.OPEN) {
            persistentSession.calleeWs = linkedCallee;
          }
          if (persistentSession.clientWs.readyState !== WebSocket.OPEN) {
            console.warn(
              `[${clientId}] Caller closed during billing init; finalizing ${sessionKey}`
            );
            finalizeBillingSession(sessionKey);
            return;
          }

          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                type: 'billing_update',
                billedMinutes,
                remainingMinutes: deductionResult.remainingMinutes,
                lowBalanceWarning: deductionResult.remainingMinutes <= 2,
                role: 'caller',
              })
            );
          }

          if (deductionResult.exhausted) {
            console.warn(`[${clientId}] Minute quota exhausted for caller ${authenticatedUid} on connect. Terminating.`);
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'error',
                  code: 'MINUTES_EXHAUSTED',
                  message: 'Translation minutes exhausted. Session ended.',
                })
              );
              clientWs.close(4402, 'MINUTES_EXHAUSTED');
            }
            if (persistentSession.calleeWs && persistentSession.calleeWs.readyState === WebSocket.OPEN) {
              persistentSession.calleeWs.send(
                JSON.stringify({
                  type: 'error',
                  code: 'MINUTES_EXHAUSTED',
                  message: 'Caller translation minutes exhausted. Session ended.',
                })
              );
              persistentSession.calleeWs.close(4402, 'MINUTES_EXHAUSTED');
            }
            finalizeBillingSession(sessionKey);
            cleanup();
          }
        } catch (initialMeterErr) {
          console.error(`[${clientId}] Initial minute deduction error (fail-closed):`, initialMeterErr.message);
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                type: 'error',
                code: 'METERING_ERROR',
                message: 'Unable to verify minute balance. Session ended.',
              })
            );
            clientWs.close(4402, 'METERING_ERROR');
          }
          const failedCallee = persistentSession?.calleeWs;
          if (failedCallee && failedCallee.readyState === WebSocket.OPEN) {
            failedCallee.send(
              JSON.stringify({
                type: 'error',
                code: 'METERING_ERROR',
                message: 'Caller billing verification failed. Session ended.',
              })
            );
            failedCallee.close(4402, 'METERING_ERROR');
          }
          finalizeBillingSession(sessionKey);
          cleanup();
          return;
        }
      })();
    }
  } else if (isCallee) {
    const liveBillingSession = sessionKey
      ? callBillingSessions.get(sessionKey)
      : null;
    if (!liveBillingSession || liveBillingSession.finalized) {
      console.warn(
        `[${clientId}] Callee ${authenticatedUid} upstream became ready without a live caller billing session for ${sessionKey}; ending translation.`
      );
      if (clientWs.readyState === WebSocket.OPEN) {
        try {
          clientWs.send(JSON.stringify({ type: 'call_ended', reason: 'caller_session_ended' }));
          clientWs.close(1000, 'Call ended');
        } catch (_) {}
      }
      cleanup(1000);
      return;
    }
    linkedCalleeSockets.set(sessionKey, clientWs);
    liveBillingSession.calleeWs = clientWs;
    console.log(`[${clientId}] [SaaS Relay Metering] Callee ${authenticatedUid} linked to active call session ${sessionKey}.`);
  }

  clientWs.send(
    JSON.stringify({
      type: 'ready',
      state: 'ready',
      voice: sessionConfig.voice,
      languages: `${sessionConfig.langA.englishName} ⇄ ${sessionConfig.langB.englishName}`,
      role: isCallee ? 'callee' : 'caller',
      isBilled: !isCallee,
    })
  );
  return;
  }

  /** Sends playback frames to the listener, never back to the speaker. */
  function sendTranslationFrame(payload) {
    const session = sessionKey ? callBillingSessions.get(sessionKey) : null;
    const target = selectTranslationTarget({
      session,
      clientWs,
      activeCallId,
      isOpen: (ws) => ws.readyState === WebSocket.OPEN,
    });
    if (!target) return false;
    if (target.bufferedAmount > MAX_WS_BUFFERED_BYTES) {
      console.warn(`[${clientId}] Dropping translation frame: peer backpressure too high.`);
      return false;
    }
    try {
      target.send(JSON.stringify(payload));
      return true;
    } catch (err) {
      console.warn(`[${clientId}] translation peer send error:`, err.message);
      return false;
    }
  }

  async function initTranslationSession() {
    const initGeneration = ++translationInitGeneration;
    if (translationSession) {
      try {
        translationSession.stop();
      } catch (_) {}
      translationSession = null;
    }
    isTranslationReady = false;
    activeTranslationProviderId = null;

    if (isSameLanguageFamily(sessionConfig.langA.code, sessionConfig.langB.code)) {
      console.log(
        `[${clientId}] Same-language pair ${sessionConfig.langA.code} ⇄ ${sessionConfig.langB.code}; using direct voice`
      );
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            code: 'LANG_UNSUPPORTED',
            message: SAME_LANGUAGE_DIRECT_MESSAGE,
          })
        );
      }
      return;
    }

    let provider = null;
    let providerSource = null;
    const localPinnedId = activeCallId
      ? getCallProviderPin(activeCallId)
      : null;
    const validLocalPinId =
      localPinnedId && getProvider(localPinnedId) ? localPinnedId : null;
    const isRegisteredProvider = (id) => Boolean(getProvider(id));
    if (localPinnedId && !validLocalPinId && activeCallId) {
      clearCallProviderPin(activeCallId);
    }
    if (validLocalPinId) {
      let effectivePinId = validLocalPinId;
      if (activeCallId && firestoreDb) {
        // Local cache may lag a pin already written by another instance;
        // first writer wins in Firestore so every instance converges.
        const sharedPinId = await reserveSharedCallProviderPin(
          firestoreDb,
          activeCallId,
          validLocalPinId,
          Date.now(),
          isRegisteredProvider
        );
        if (
          initGeneration !== translationInitGeneration ||
          isClosing ||
          clientWs.readyState !== WebSocket.OPEN
        ) {
          return;
        }
        if (sharedPinId) effectivePinId = sharedPinId;
        clearCallProviderPin(activeCallId);
        pinCallProvider(activeCallId, effectivePinId);
      }
      const pinnedProvider = getProvider(effectivePinId);
      if (pinnedProvider) {
        provider = pinnedProvider;
        providerSource = 'pinned';
      }
    } else if (activeCallId && firestoreDb) {
      // No local cache yet (other instance or restart): read the shared pin.
      const sharedPinId = await getSharedCallProviderPin(
        firestoreDb,
        activeCallId
      );
      if (
        initGeneration !== translationInitGeneration ||
        isClosing ||
        clientWs.readyState !== WebSocket.OPEN
      ) {
        return;
      }
      if (sharedPinId) {
        const sharedProvider = getProvider(sharedPinId);
        if (sharedProvider) {
          pinCallProvider(activeCallId, sharedProvider.id);
          provider = sharedProvider;
          providerSource = 'pinned';
        }
      }
    }
    if (!provider) {
      const resolved = await resolveActiveProvider({ db: firestoreDb });
      if (
        initGeneration !== translationInitGeneration ||
        isClosing ||
        clientWs.readyState !== WebSocket.OPEN
      ) {
        return;
      }
      provider = resolved.provider;
      providerSource = resolved.source;
      if (activeCallId && provider) {
        // Concurrent first setups for the same call can resolve different
        // providers while an admin switch lands. Reserve the shared pin and
        // honor the winning provider so every leg and instance agrees.
        if (firestoreDb) {
          const effectiveId = await reserveSharedCallProviderPin(
            firestoreDb,
            activeCallId,
            provider.id,
            Date.now(),
            isRegisteredProvider
          );
          if (
            initGeneration !== translationInitGeneration ||
            isClosing ||
            clientWs.readyState !== WebSocket.OPEN
          ) {
            return;
          }
          if (effectiveId) {
            clearCallProviderPin(activeCallId);
            pinCallProvider(activeCallId, effectiveId);
          }
          const effectiveProvider = getProvider(effectiveId);
          if (effectiveProvider) {
            if (effectiveProvider.id !== provider.id) {
              providerSource = 'pinned';
            }
            provider = effectiveProvider;
          }
        } else {
          const effectiveId = pinCallProvider(activeCallId, provider.id);
          const effectiveProvider = getProvider(effectiveId);
          if (effectiveProvider) {
            if (effectiveProvider.id !== provider.id) {
              providerSource = 'pinned';
            }
            provider = effectiveProvider;
          }
        }
      }
    }

    if (
      initGeneration !== translationInitGeneration ||
      isClosing ||
      clientWs.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    if (!provider) {
      console.warn(
        `[${clientId}] No translation provider is configured; using direct voice`
      );
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            code: 'TRANSLATION_UNAVAILABLE',
            message:
              'Translation is not available right now. Call continues with direct voice.',
          })
        );
      }
      return;
    }

    const pairProvider = providerForPair(
      provider,
      sessionConfig.langA.code,
      sessionConfig.langB.code
    );
    if (!pairProvider) {
      console.warn(
        `[${clientId}] ${provider.id} cannot translate ${sessionConfig.langA.code} -> ${sessionConfig.langB.code}; using direct voice`
      );
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            code: 'LANG_UNSUPPORTED',
            message: `Translation is not available for ${sessionConfig.langA.englishName} ⇄ ${sessionConfig.langB.englishName}. Call continues with direct voice.`,
          })
        );
      }
      return;
    }

    activeTranslationProviderId = normalizeProviderId(provider.id);
    console.log(
      `[${clientId}] Connecting upstream translation: ${provider.id} (${providerSource})`
    );
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(
        JSON.stringify({
          type: 'status',
          state: 'connecting',
          message: 'Connecting to live translation...',
        })
      );
    }

    const sendProviderError = (err) => {
      if (initGeneration !== translationInitGeneration || isClosing) return;
      const code = normalizeProviderErrorCode(err?.code);
      const message = String(
        err?.message || 'Translation error occurred. Please try again.'
      )
        .replace(/key=[^&\s]+/gi, 'key=[redacted]')
        .replace(/token=[^&\s]+/gi, 'token=[redacted]')
        .slice(0, 200);
      console.warn(
        `[${clientId}] Translation provider error (${provider.id}):`,
        code,
        message
      );
      if (clientWs.readyState === WebSocket.OPEN) {
        try {
          clientWs.send(JSON.stringify({ type: 'error', code, message }));
          clientWs.close(4502, 'Translation provider error');
        } catch (_) {}
      }
      cleanup();
    };

    try {
      const session = provider.createSession({
        fromLang: sessionConfig.langA,
        toLang: sessionConfig.langB,
        voice: sessionConfig.voice,
        model: sessionConfig.model,
        callbacks: {
          onReady: () => {
            if (translationSession !== session || initGeneration !== translationInitGeneration) return;
            isTranslationReady = true;
            handleUpstreamReady();
          },
          onAudio: (buffer) => {
            if (translationSession !== session || initGeneration !== translationInitGeneration) return;
            if (!firstTranslatedAt && firstAudioChunkAt) {
              firstTranslatedAt = Date.now();
              console.log(
                `[${clientId}] First translated audio after ${firstTranslatedAt - firstAudioChunkAt}ms`
              );
            }
            sendTranslationFrame({
              type: 'audio_out',
              mimeType: 'audio/pcm;rate=24000',
              data: buffer.toString('base64'),
            });
          },
          onTranscript: (text) => {
            if (translationSession !== session || initGeneration !== translationInitGeneration) return;
            sendTranslationFrame({
              type: 'transcript',
              speaker: 'ai_translated',
              text,
            });
          },
          onPartial: () => {},
          onSourceTranscript: (text) => {
            if (translationSession !== session || initGeneration !== translationInitGeneration) return;
            // Two-phone calls only forward the translated line to the listener;
            // the speaker's own input transcript stays local to standalone demos.
            if (!activeCallId && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'transcript',
                  speaker: 'input',
                  text,
                })
              );
            }
          },
          onInterrupted: () => {
            if (translationSession !== session || initGeneration !== translationInitGeneration) return;
            sendTranslationFrame({ type: 'interrupted' });
          },
          onError: (err) => {
            if (translationSession !== session || initGeneration !== translationInitGeneration) return;
            sendProviderError(err);
          },
          onClosed: (info) => {
            if (translationSession !== session || initGeneration !== translationInitGeneration) return;
            const wasReady = isTranslationReady;
            isTranslationReady = false;
            const code = Number(info?.code) || null;
            const reason = String(info?.reason || 'normal')
              .replace(/key=[^&\s]+/gi, 'key=[redacted]')
              .replace(/token=[^&\s]+/gi, 'token=[redacted]')
              .slice(0, 160);
            console.log(
              `[${clientId}] Translation provider closed (${provider.id} ${code ?? 'unknown'}: ${reason})`
            );
            if (clientWs.readyState === WebSocket.OPEN) {
              try {
                if (!wasReady) {
                  clientWs.send(
                    JSON.stringify({
                      type: 'error',
                      code: 'TRANSLATION_PROVIDER_ERROR',
                      message:
                        'Translation service closed before the session was ready. Call continues with direct voice.',
                    })
                  );
                  clientWs.close(4502, 'Translation provider closed');
                } else {
                  clientWs.send(
                    JSON.stringify({
                      type: 'status',
                      state: 'disconnected',
                      message: `Translation upstream closed (${code ?? 'unknown'}: ${reason})`,
                    })
                  );
                  clientWs.close(1011, 'Translation upstream closed');
                }
              } catch (_) {}
            }
            cleanup();
          },
        },
      });
      if (
        initGeneration !== translationInitGeneration ||
        isClosing ||
        clientWs.readyState !== WebSocket.OPEN
      ) {
        try {
          session.stop();
        } catch (_) {}
        return;
      }
      translationSession = session;
      await session.start();
      if (
        initGeneration !== translationInitGeneration ||
        isClosing ||
        clientWs.readyState !== WebSocket.OPEN
      ) {
        if (translationSession === session) {
          try {
            session.stop();
          } catch (_) {}
          translationSession = null;
          isTranslationReady = false;
          activeTranslationProviderId = null;
        }
        return;
      }
    } catch (err) {
      if (initGeneration !== translationInitGeneration || isClosing) return;
      sendProviderError({
        code: err?.code || 'TRANSLATION_PROVIDER_ERROR',
        message: err?.message || 'Translation start failed',
      });
    }
  }
});

/**
 * Automatically checks and runs one-time User Payment PII Isolation Migration on server boot.
 * Scans all /users documents, moves any legacy financial addresses to
 * users/{userId}/wallet/payment_settings, and scrubs them from the parent user doc.
 * Tracks completion state in _system_migrations/payment_pii_isolation.
 */
async function autoRunPaymentPiiMigrationOnBoot() {
  if (!firestoreDb) return;

  const PAYMENT_FIELDS = [
    'binancePayId',
    'cryptoUsdtTrc20',
    'cryptoUsdtBep20',
    'bkashNumber',
    'nagadNumber',
  ];

  try {
    const migrationRef = firestoreDb.collection('_system_migrations').doc('payment_pii_isolation');
    const doc = await migrationRef.get();
    if (doc.exists && doc.data() && doc.data().completed) {
      console.log(`[Migration] User Payment PII isolation already completed on ${doc.data().completedAt}`);
      return;
    }

    console.log('[Migration] Checking and running one-time User Payment PII Isolation Migration on boot...');
    const usersSnapshot = await firestoreDb.collection('users').get();
    let scannedUsers = 0;
    let migratedUsers = 0;
    let scrubbedUsers = 0;

    for (const userDoc of usersSnapshot.docs) {
      scannedUsers++;
      const userData = userDoc.data();
      const paymentUpdates = {};
      const deleteUpdates = {};
      let hasLegacyPayment = false;

      for (const field of PAYMENT_FIELDS) {
        if (field in userData) {
          hasLegacyPayment = true;
          const val = userData[field];
          if (typeof val === 'string' && val.trim().length > 0) {
            paymentUpdates[field] = val.trim();
          }
          deleteUpdates[field] = FieldValue.delete();
        }
      }

      if (hasLegacyPayment) {
        const batch = firestoreDb.batch();
        if (Object.keys(paymentUpdates).length > 0) {
          const settingsRef = userDoc.ref.collection('wallet').doc('payment_settings');
          paymentUpdates.updatedAt = new Date().toISOString();
          paymentUpdates.migratedFromUserDoc = true;
          batch.set(settingsRef, paymentUpdates, { merge: true });
          migratedUsers++;
        }
        batch.update(userDoc.ref, deleteUpdates);
        await batch.commit();
        scrubbedUsers++;
      }
    }

    await migrationRef.set({
      completed: true,
      completedAt: new Date().toISOString(),
      scannedUsers,
      migratedUsers,
      scrubbedUsers,
      triggeredBy: 'server_boot',
    }, { merge: true });

    console.log(`[Migration] Boot migration complete. Scanned: ${scannedUsers}, Migrated: ${migratedUsers}, Scrubbed: ${scrubbedUsers}`);
  } catch (err) {
    console.warn('[Migration] Note: Payment PII migration boot check skipped or error:', err.message);
  }
}

// Housekeeping: OTP documents expire after 5 minutes and are deleted on use,
// but a periodic sweep keeps abandoned requests from accumulating.
setInterval(() => {
  cleanupExpiredOtps(firestoreDb).catch(() => {});
  cleanupExpiredBuyerLinks(firestoreDb).catch(() => {});
}, 10 * 60 * 1000).unref();

// Drop expired per-call provider pins left behind by abandoned ringing calls.
setInterval(() => {
  sweepCallProviderPins();
  if (firestoreDb) {
    void sweepSharedCallProviderPins(firestoreDb);
  }
}, 10 * 60 * 1000).unref?.();

async function runBookingReminderJob() {
  if (!firestoreDb || !emailConfigured()) return;
  const now = Date.now();
  const horizon = now + 24 * 60 * 60 * 1000;
  try {
    const snap = await firestoreDb
      .collection('bookings')
      .where('status', '==', 'confirmed')
      .limit(500)
      .get();
    for (const doc of snap.docs) {
      const row = doc.data() || {};
      const start = Date.parse(row.startAt);
      if (!Number.isFinite(start) || start <= now || start > horizon) continue;
      let to = isEmail(row.guestContact) ? row.guestContact : '';
      let locale = row.locale || 'en';
      if (!to && row.buyerUid) {
        const contact = await buyerContact(firestoreDb, row.buyerUid);
        to = contact.email;
        locale = contact.locale || locale;
      }
      if (!to) continue;
      const template = bookingReminderEmail({
        hostName: row.hostName || 'Freelancer',
        startAt: row.startAt,
        link: publicUrl(`/buyer/bookings/${encodeURIComponent(doc.id)}`),
        locale,
      });
      await sendEmailOnce({
        firestore: firestoreDb,
        dedupeKey: `booking_reminder_${doc.id}_${new Date(start).toISOString().slice(0, 10)}`,
        to,
        subject: template.subject,
        html: template.html,
        text: template.text,
        tag: template.tag,
      }).catch(() => {});
    }
  } catch (err) {
    console.warn('[Email] booking reminder job failed:', err.message);
  }
}

async function runTranslationProbe() {
  const now = () => new Date().toISOString();
  const generation = ++translationProbeGeneration;
  translationProbe = {
    provider: translationProbe?.provider ?? null,
    state: 'running',
    at: now(),
  };
  try {
    const active = await resolveActiveProvider({
      db: firestoreDb,
      fresh: true,
    });
    if (generation !== translationProbeGeneration) return null;
    const provider = active.provider;

    if (!provider) {
      translationProbe = { provider: null, state: 'no_key', at: now() };
      return translationProbe;
    }

    if (typeof provider.probe === 'function') {
      const result =
        (await provider.probe({ model: DEFAULT_MODEL, env: process.env })) || {};
      if (generation !== translationProbeGeneration) return null;
      translationProbe = {
        provider: provider.id,
        ...result,
        at: result.at || now(),
      };
      return translationProbe;
    }

    translationProbe = {
      provider: provider.id,
      state: 'configured',
      at: now(),
    };
    return translationProbe;
  } catch (err) {
    if (generation !== translationProbeGeneration) return null;
    const message = String(err?.message || 'probe failed')
      .replace(/key=[^&\s]+/gi, 'key=[redacted]')
      .replace(/token=[^&\s]+/gi, 'token=[redacted]')
      .slice(0, 160);
    console.warn('[TranslationProbe] failed:', message);
    translationProbe = { provider: null, state: 'error', at: now() };
    return translationProbe;
  }
}

const startupErrors = [];
if (!firebaseApp) {
  startupErrors.push(
    'Firebase Admin is not initialized: set FIREBASE_SERVICE_ACCOUNT or serviceAccountKey.json'
  );
}
if (!ADMIN_TOTP_CONFIG_VALID) {
  startupErrors.push('ADMIN_TOTP_SECRET is not valid base32');
}
if (startupErrors.length > 0) {
  for (const message of startupErrors) {
    console.error(`[Startup] FAIL-CLOSED: ${message}`);
  }
  if (
    process.env.NODE_ENV !== 'test' &&
    process.env.ALLOW_UNCONFIGURED_STARTUP !== 'true'
  ) {
    process.exit(1);
  }
}

server.listen(PORT, '0.0.0.0', () => {
  console.log('===============================================================');
  console.log(`🚀 Livocal Live Relay Gateway running on port ${PORT}`);
  console.log(`🌐 HTTP Health Check: http://0.0.0.0:${PORT}/health`);
  console.log(`⚡ WebSocket URL: ws://0.0.0.0:${PORT}/ws/live-call`);
  console.log(`🎙️ Default Voice Profile: ${DEFAULT_VOICE}`);
  console.log(`🧠 Default Model: ${DEFAULT_MODEL}`);
  console.log('===============================================================');

  // Provider-agnostic boot smoke test: probe the active translation provider.
  setTimeout(() => { void runTranslationProbe(); }, 3000).unref?.();

  // Trigger one-time legacy user payment PII scrub and isolation
  autoRunPaymentPiiMigrationOnBoot();

  // Booking reminders for confirmed bookings starting within 24h.
  setTimeout(() => { void runBookingReminderJob(); }, 60 * 1000).unref?.();
  setInterval(() => { void runBookingReminderJob(); }, 30 * 60 * 1000).unref?.();

  // Auto-enforce and verify live Firestore Rules & TTL deployment on boot
  if (serviceAccount) {
    import('./scripts/deploy_firestore_config.cjs')
      .then(({ deployFirestoreConfig }) => {
        deployFirestoreConfig().catch(err => {
          console.warn('[Server Boot] Auto-deploy rules notice:', err.message);
        });
      })
      .catch(err => {
        console.warn('[Server Boot] Could not load deploy_firestore_config:', err.message);
      });
  }
});

