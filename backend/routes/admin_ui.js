/** Admin HTML/UI routes: login, security recovery, support inbox, feedback and reports. */

import express from 'express';
import { csvCell } from '../services/admin/csv.js';
import { filterAdminFeedback } from '../services/admin/feedback.js';
import { createAdminLoaders } from '../services/admin/loaders.js';
import { ADMIN_LOGIN_WINDOW_MS } from '../services/admin/login_guard.js';
import {
  consumeRecoveryCode,
  generateRecoveryCodes,
  storeRecoveryCodes,
} from '../services/admin/recovery.js';
import { createBuyerNotification } from '../services/buyer/notifications.js';
import {
  buyerContact,
  publicUrl,
  sendEmailOnce,
  supportReplyEmail,
} from '../services/email/index.js';
import { renderAdminSupport } from '../pages/admin_support.js';

export function registerAdminUiRoutes(
  app,
  {
    firestoreDb,
    ADMIN_TOTP_ENABLED,
    ADMIN_TOTP_SECRET,
    currentAdminSession,
    logAdminAuthEvent,
    loginCsrf,
    requireAdminCsrf,
    verifyCsrf,
    adminLoginBlocked,
    clearAdminLoginFailures,
    recordAdminLoginFailure,
    setAdminSessionCookie,
    clearAdminSessionCookie,
    createAdminSession,
    safeCompareSecrets,
    verifyTotpCode,
    sendAdminLoginPage,
    sendAdminSecurityPage,
  } = {}
) {
  const { loadAdminFeedback, loadAdminReports } = createAdminLoaders({
    getFirestore: () => firestoreDb,
  });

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
}
