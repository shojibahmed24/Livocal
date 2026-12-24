/** Tokenized public invoice and proposal pages. */

import { setNonceCsp } from '../services/http/csp.js';
import { renderInvoicePage } from '../pages/invoice_page.js';
import { renderProposalPage } from '../pages/proposal_page.js';

export function registerPublicTokenPageRoutes(app, { firestoreDb } = {}) {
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
      return res.send(renderInvoicePage({ inv, status, due, items, subtotal, money, esc, nonce }));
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
      return res.send(renderProposalPage({ p, esc, section, nonce }));
    } catch (err) {
      console.error('[Proposal] page error:', err.message);
      return res.status(500).send('error');
    }
  });
}
