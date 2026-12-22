import {
  clampConnectedAtMs,
  expectedBilledMinutes,
  finalBillingRecordId,
  shouldReconcile,
  sumBilledMinutes,
} from './reconcile.js';
import { normalizeProviderId } from './provider_costs.js';
import { normalizePacks } from './packs.js';
import { billingRatesFromPacks } from './rates.js';

function parseMs(value) {
  if (value == null) return 0;
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const asNumber = Number(value);
  return Number.isFinite(asNumber) ? asNumber : 0;
}

/**
 * Finalizes a call from server truth. The route supplies the authenticated
 * caller; this function owns participant checks, ledger reconciliation and the
 * summary so it can be exercised against the Firestore emulator.
 */
export async function finalizeCallBilling({
  firestore,
  callId,
  callerUid,
  nowMs = Date.now(),
}) {
  if (!firestore) {
    return { status: 503, body: { error: 'unavailable' } };
  }

  let callData = null;
  let fromSummary = false;
  try {
    const callSnap = await firestore.collection('calls').doc(callId).get();
    if (callSnap.exists) {
      callData = callSnap.data() || {};
      if (callData.callerId !== callerUid && callData.calleeId !== callerUid) {
        return {
          status: 403,
          body: { error: 'Forbidden: You are not a participant in this call session' },
        };
      }
    } else {
      const summarySnap = await firestore
        .collection('call_summaries')
        .doc(callId)
        .get();
      if (!summarySnap.exists) {
        return { status: 404, body: { error: 'Call session not found' } };
      }
      const sumData = summarySnap.data() || {};
      if (sumData.callerId !== callerUid && sumData.calleeId !== callerUid) {
        return {
          status: 403,
          body: { error: 'Forbidden: Cannot overwrite call summary of another user' },
        };
      }
      callData = sumData;
      fromSummary = true;
    }
  } catch (err) {
    console.error('[Call-End Auth] Participant verification error:', err.message);
    return { status: 500, body: { error: 'Internal error verifying call session' } };
  }

  if (fromSummary) {
    return {
      status: 200,
      body: {
        success: true,
        finalBilledMinutes: Number(callData?.totalMinutesBilled) || 0,
        alreadyFinalized: true,
      },
    };
  }

  try {
    const summaryRef = firestore.collection('call_summaries').doc(callId);
    const translationStartedAtMs = parseMs(callData?.translationStartedAt);
    const connectedAtMs = clampConnectedAtMs({
      connectedAtMs: translationStartedAtMs,
      createdAtMs: 0,
      nowMs,
    });
    const durationSeconds =
      connectedAtMs > 0
        ? Math.min(
            24 * 60 * 60,
            Math.max(0, Math.floor((nowMs - connectedAtMs) / 1000))
          )
        : 0;
    const translatedCall =
      Boolean(callData?.translationStartedAt) &&
      (callData?.translationEnabled === true ||
        callData?.isTranslatedCall === true);
    const billCallerId = String(callData?.callerId || callerUid);
    const callerOwnsBilling = String(callData?.callerId || '') === callerUid;

    const billedSnap = await firestore
      .collection('call_billing_records')
      .where('callId', '==', callId)
      .get();
    const billedRows = billedSnap.docs.map((doc) => doc.data() || {});
    const alreadyBilled = sumBilledMinutes(billedRows);
    let finalBilledMinutes = alreadyBilled;

    // Provider identity is server-derived: prefer the call doc stamped by the
    // relay, then fall back to the first ledger row that recorded a provider.
    // The client-writable call document must never override cost accounting.
    const firstLedgerRowWithTranslationProvider = billedRows.find(
      (row) => row?.translationProvider
    )?.translationProvider;
    const translationProvider = normalizeProviderId(
      callData?.translationProvider ||
        firstLedgerRowWithTranslationProvider ||
        'gemini'
    );

    let rates = null;
    if (translatedCall) {
      let packs = null;
      try {
        const packsSnap = await firestore
          .collection('system_config')
          .doc('minute_packs')
          .get();
        const packsData = packsSnap?.exists ? packsSnap.data() : null;
        packs = normalizePacks(packsData?.packs ?? null);
      } catch (_) {
        packs = null;
      }
      rates = billingRatesFromPacks(packs, translationProvider);
    }

    if (
      shouldReconcile({
        translatedCall,
        callerOwnsBilling,
        alreadyBilled,
        connectedAtMs,
        durationSeconds,
      })
    ) {
      const expectedMinutes = expectedBilledMinutes(durationSeconds);
      const unbilled = Math.max(0, expectedMinutes - alreadyBilled);
      if (unbilled > 0) {
        const walletRef = firestore
          .collection('users')
          .doc(billCallerId)
          .collection('wallet')
          .doc('current');
        try {
          const billedNow = await firestore.runTransaction(async (t) => {
            const snap = await t.get(walletRef);
            if (!snap.exists) return 0;
            const data = snap.data() || {};
            const now = new Date();
            const trialActive =
              data.trialActive &&
              (!data.trialExpiresAt ||
                new Date(data.trialExpiresAt) > now);
            let newTrial = data.trialMinutes || 0;
            let newBalance = data.balanceMinutes || 0;

            let toDeduct = unbilled;
            if (trialActive && newTrial > 0) {
              const fromTrial = Math.min(newTrial, toDeduct);
              newTrial -= fromTrial;
              toDeduct -= fromTrial;
            }
            if (toDeduct > 0 && newBalance > 0) {
              const fromBal = Math.min(newBalance, toDeduct);
              newBalance -= fromBal;
              toDeduct -= fromBal;
            }
            const deducted = unbilled - toDeduct;
            if (deducted <= 0) return 0;
            const endProviderCostUsd = deducted * rates.providerCostUsd;
            const endRetailBdt = deducted * rates.bdtPerMinute;
            const endCostBdt =
              deducted * rates.providerCostUsd * rates.exchangeRate;
            const endNetProfitBdt = endRetailBdt - endCostBdt;

            t.update(walletRef, {
              trialMinutes: newTrial,
              balanceMinutes: newBalance,
              totalMinutesUsed: (data.totalMinutesUsed || 0) + deducted,
              updatedAt: now.toISOString(),
            });

            const billingRef = firestore
              .collection('call_billing_records')
              .doc(finalBillingRecordId(callId));
            t.create(billingRef, {
              recordId: billingRef.id,
              callId,
              callerId: billCallerId,
              isTranslatedCall: true,
              durationSeconds,
              minuteIndex: alreadyBilled + 1,
              deductedAtEnd: deducted,
              translationProvider,
              providerCostUsd: endProviderCostUsd,
              geminiCostUsd: endProviderCostUsd,
              retailBdt: endRetailBdt,
              costBdt: endCostBdt,
              netProfitBdt: endNetProfitBdt,
              timestamp: now.toISOString(),
            });
            return deducted;
          });
          finalBilledMinutes = alreadyBilled + billedNow;
          if (billedNow > 0) {
            console.log(
              `[SaaS Billing] Reconciled and deducted ${billedNow} minute(s) for ${billCallerId}`
            );
          }
        } catch (recErr) {
          const alreadyFinalized =
            recErr?.code === 6 ||
            /ALREADY_EXISTS/.test(recErr?.message || '');
          if (!alreadyFinalized) {
            console.error(
              '[SaaS Billing] Error during call-end reconciliation:',
              recErr.message
            );
          }
        }
      }
    }

    if (!callerOwnsBilling) {
      return {
        status: 200,
        body: {
          success: true,
          finalBilledMinutes,
          billedByPeer: true,
        },
      };
    }

    const providerCostUsd = translatedCall
      ? finalBilledMinutes * rates.providerCostUsd
      : 0;
    const retailBdt = translatedCall
      ? finalBilledMinutes * rates.bdtPerMinute
      : 0;
    const netProfitBdt = translatedCall
      ? retailBdt - providerCostUsd * rates.exchangeRate
      : 0;

    await summaryRef.set(
      {
        callId,
        callerId: billCallerId,
        calleeId: callData?.calleeId || '',
        totalDurationSeconds: durationSeconds,
        totalMinutesBilled: finalBilledMinutes,
        isTranslatedCall: translatedCall,
        translationProvider,
        providerCostUsd,
        geminiCostUsd: providerCostUsd,
        retailBdt,
        netProfitBdt,
        endedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    return { status: 200, body: { success: true, finalBilledMinutes } };
  } catch (err) {
    console.warn('[SaaS Billing] Error saving call summary:', err.message);
    return { status: 200, body: { success: false, error: err.message } };
  }
}
