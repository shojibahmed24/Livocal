/** Authenticated admin API routes: feedback, reports, users, exports, audit. */

export function registerAdminApiRoutes(
  app,
  {
    authenticateAdmin,
    firestoreDb,
    authService,
    purgeExpiredMessagesCore,
    buildHealthDetail,
    buildExport,
    normalizeProviderId,
    resolveLedgerProviderCost,
    dateValue,
    otpDebugStatus,
  } = {}
) {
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

}
