import crypto from 'node:crypto';
import { GoogleAuth } from 'google-auth-library';

const ANDROID_PUBLISHER_BASE =
  'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';

// Consumable in-app products. Minutes and pack ids are the server's source of
// truth; the packs module keeps them aligned with the manual payment packs.
import { PLAY_PRODUCTS } from './packs.js';
export { PLAY_PRODUCTS };

export function playProductFor(productId, packs = null) {
  const base = PLAY_PRODUCTS[String(productId || '')] || null;
  if (!base) return null;
  const pack = packs && packs[base.packId] ? packs[base.packId] : null;
  return {
    ...base,
    minutes: Number(pack?.baseMinutes) || base.minutes,
    priceUsdt: Number(pack?.priceUsdt) || base.priceUsdt,
  };
}

export function playBillingEnabled() {
  return process.env.PLAY_BILLING_ENABLED === 'true';
}

export function playBillingConfig() {
  return {
    enabled: playBillingEnabled(),
    packageName: (process.env.GOOGLE_PLAY_PACKAGE_NAME || 'com.livocal.app').trim(),
    serviceAccountJson: process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON || '',
  };
}

// Accept either raw JSON or base64-encoded JSON so the value is easy to paste
// into a hosting dashboard without multiline escaping.
function parseServiceAccount(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {}
  try {
    return JSON.parse(Buffer.from(text, 'base64').toString('utf8'));
  } catch (_) {}
  return null;
}

export function playBillingConfigured() {
  const config = playBillingConfig();
  const credentials = parseServiceAccount(config.serviceAccountJson);
  return Boolean(
    config.enabled &&
      config.packageName &&
      credentials?.type === 'service_account' &&
      credentials?.client_email &&
      credentials?.private_key
  );
}

// The token is long and may contain characters that are unsafe in a document
// id, so the Firestore record uses a stable hash instead.
export function purchaseDocId(purchaseToken) {
  return crypto
    .createHash('sha256')
    .update(String(purchaseToken || ''))
    .digest('hex');
}

let cachedAuthClient = null;

async function getPlayAccessToken() {
  if (!cachedAuthClient) {
    const config = playBillingConfig();
    const credentials = parseServiceAccount(config.serviceAccountJson);
    if (!credentials) throw new Error('PLAY_SERVICE_ACCOUNT_INVALID');
    const auth = new GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/androidpublisher'],
    });
    cachedAuthClient = await auth.getClient();
  }
  const token = await cachedAuthClient.getAccessToken();
  if (!token?.token) throw new Error('PLAY_ACCESS_TOKEN_MISSING');
  return token.token;
}

function productUrl(config, productId, purchaseToken) {
  const pkg = encodeURIComponent(config.packageName);
  const product = encodeURIComponent(productId);
  const token = encodeURIComponent(purchaseToken);
  return `${ANDROID_PUBLISHER_BASE}/${pkg}/purchases/products/${product}/tokens/${token}`;
}

/**
 * Verify a Play consumable purchase. `fetchImpl` and `accessTokenProvider` are
 * injectable so tests never touch Google or the network.
 */
export async function verifyPlayProductPurchase({
  productId,
  purchaseToken,
  expectedAccountId = '',
  packs = null,
  fetchImpl = fetch,
  accessTokenProvider = getPlayAccessToken,
  config = playBillingConfig(),
} = {}) {
  const product = playProductFor(productId, packs);
  if (!product) return { ok: false, reason: 'unknown_product' };
  if (!config.enabled) return { ok: false, reason: 'not_enabled' };
  if (!config.serviceAccountJson) return { ok: false, reason: 'not_configured' };
  if (!purchaseToken) return { ok: false, reason: 'missing_token' };

  let accessToken;
  try {
    accessToken = await accessTokenProvider();
  } catch (_) {
    return { ok: false, reason: 'auth_error' };
  }

  let res;
  try {
    res = await fetchImpl(productUrl(config, productId, purchaseToken), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch (_) {
    return { ok: false, reason: 'network_error' };
  }
  if (!res.ok) return { ok: false, reason: `google_${res.status}` };

  let data = null;
  try {
    data = await res.json();
  } catch (_) {
    data = null;
  }
  if (!data) return { ok: false, reason: 'invalid_response' };
  if (data.productId && data.productId !== productId) {
    return { ok: false, reason: 'product_mismatch' };
  }
  if (expectedAccountId) {
    const providedAccount = String(data.obfuscatedExternalAccountId || '');
    if (providedAccount !== expectedAccountId) {
      return { ok: false, reason: 'account_mismatch' };
    }
  }
  if (Number(data.purchaseState) !== 0) {
    return { ok: false, reason: 'not_purchased' };
  }
  if (Number(data.consumptionState) === 1) {
    return { ok: false, reason: 'already_consumed' };
  }

  return {
    ok: true,
    packId: product.packId,
    minutes: product.minutes,
    orderId: String(data.orderId || ''),
  };
}

/** Consume a verified purchase so Play does not auto-refund it. */
export async function consumePlayProduct({
  productId,
  purchaseToken,
  fetchImpl = fetch,
  accessTokenProvider = getPlayAccessToken,
  config = playBillingConfig(),
} = {}) {
  if (!playProductFor(productId) || !purchaseToken) return false;
  if (!config.serviceAccountJson) return false;
  let accessToken;
  try {
    accessToken = await accessTokenProvider();
  } catch (_) {
    return false;
  }
  try {
    const res = await fetchImpl(
      `${productUrl(config, productId, purchaseToken)}:consume`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    return Boolean(res.ok);
  } catch (_) {
    return false;
  }
}
