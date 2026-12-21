import {
  clampConnectedAtMs,
  expectedBilledMinutes,
  finalBillingRecordId,
  shouldReconcile,
  sumBilledMinutes,
} from './reconcile.js';
import {
  normalizeProviderId,
  providerMinuteCostUsd,
} from './provider_costs.js';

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
    const createdAtMs = parseMs(callData?.createdAt);
    const connectedAtMs = clampConnectedAtMs({
      connectedAtMs: parseMs(
        callData?.translationStartedAt ?? callData?.connectedAt
      ),
      createdAtMs,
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
      callData?.translationEnabled === true ||
      callData?.isTranslatedCall === true;
    const billCallerId = String(callData?.callerId || callerUid);
    const callerOwnsBilling = String(callData?.callerId || '') === callerUid;
    const translationProvider = normalizeProviderId(
      callData?.translationProvider || 'gemini'
    );
    const rawCallProviderCost = callData?.providerCostUsd;
    const parsedCallProviderCost =
      rawCallProviderCost === null ||
      rawCallProviderCost === undefined ||
      rawCallProviderCost === ''
        ? Number.NaN
        : Number(rawCallProviderCost);
    const minuteCostUsd =
      Number.isFinite(parsedCallProviderCost) && parsedCallProviderCost >= 0
        ? parsedCallProviderCost
        : providerMinuteCostUsd(translationProvider);

    const billedSnap = await firestore
      .collection('call_billing_records')
      .where('callId', '==', callId)
      .get();
    const alreadyBilled = sumBilledMinutes(
      billedSnap.docs.map((doc) => doc.data() || {})
    );
    let finalBilledMinutes = alreadyBilled;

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
            const endProviderCostUsd = deducted * minuteCostUsd;
            const endRetailBdt = deducted * 20.0;
            const endCostBdt = endProviderCostUsd * 120.0;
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
      ? finalBilledMinutes * minuteCostUsd
      : 0;
    const retailBdt = translatedCall ? finalBilledMinutes * 20.0 : 0;
    const netProfitBdt = translatedCall
      ? retailBdt - providerCostUsd * 120.0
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
