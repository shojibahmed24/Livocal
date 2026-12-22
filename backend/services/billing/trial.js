const DEVICE_ID_RE = /^[A-Za-z0-9._:-]{8,128}$/;
const TRIAL_MINUTES = 20;
const TRIAL_DAYS = 14;

/**
 * Create the wallet atomically with one-time device/phone trial claims.
 * A device or verified phone can claim the free trial at most once.
 */
export async function ensureWalletWithTrial({
  firestore,
  userId,
  deviceId,
  verifiedPhone = '',
  phoneKey = '',
  nowMs = Date.now(),
}) {
  if (!firestore || !userId) throw new Error('firestore and userId are required');
  const walletRef = firestore
    .collection('users')
    .doc(userId)
    .collection('wallet')
    .doc('current');

  return firestore.runTransaction(async (t) => {
    const walletSnap = await t.get(walletRef);
    if (walletSnap.exists) {
      return { created: false, wallet: walletSnap.data() || {} };
    }

    const cleanDeviceId = String(deviceId || '').trim();
    const validDevice = DEVICE_ID_RE.test(cleanDeviceId);
    const deviceRef = validDevice
      ? firestore.collection('device_fingerprints').doc(cleanDeviceId)
      : null;
    const phoneRef = phoneKey
      ? firestore.collection('trial_phones').doc(String(phoneKey))
      : null;

    const deviceSnap = deviceRef ? await t.get(deviceRef) : null;
    const phoneSnap = phoneRef ? await t.get(phoneRef) : null;
    const grantTrial = Boolean(
      validDevice &&
        deviceSnap &&
        !deviceSnap.exists &&
        phoneRef &&
        phoneSnap &&
        !phoneSnap.exists
    );

    const now = new Date(nowMs);
    const expiresAt = new Date(now.getTime() + TRIAL_DAYS * 86400000);
    const newWallet = {
      balanceMinutes: 0,
      trialMinutes: grantTrial ? TRIAL_MINUTES : 0,
      trialActive: grantTrial,
      trialExpiresAt: expiresAt.toISOString(),
      totalMinutesUsed: 0,
      totalMinutesPurchased: 0,
      currency: 'BDT',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    t.set(walletRef, newWallet);

    if (grantTrial && deviceRef && phoneRef) {
      t.create(deviceRef, {
        firstUid: userId,
        firstPhone: String(verifiedPhone || ''),
        trialGrantedAt: now.toISOString(),
        isBlacklisted: false,
      });
      t.create(phoneRef, {
        uid: userId,
        grantedAt: now.toISOString(),
      });
    } else if (deviceRef && deviceSnap && !deviceSnap.exists) {
      // Record the denied attempt without ever overwriting the original owner.
      t.create(deviceRef, {
        firstUid: userId,
        firstPhone: String(verifiedPhone || ''),
        trialGrantedAt: null,
        trialDenied: true,
        reason: phoneRef ? 'phone_already_claimed_or_missing' : 'verified_phone_required',
      });
    }

    return { created: true, wallet: newWallet, grantTrial };
  });
}
