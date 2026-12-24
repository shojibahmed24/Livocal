import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderAdminSupport } from '../pages/admin_support.js';

const html = renderAdminSupport({
  reports: [
    {
      id: 'rep_1',
      reporterId: 'user_a',
      reportedUserId: 'user_b',
      reportedUserName: 'Bad Actor',
      reason: 'Harassment',
      status: 'pending_review',
      timestamp: '2026-12-13T10:00:00.000Z',
      recentMessages: [{ content: 'hello' }],
    },
  ],
  csrf: 'csrf-token',
});
assert.ok(html.includes('Safety reports'));
assert.ok(html.includes('Harassment'));
assert.ok(html.includes('Bad Actor'));
assert.ok(html.includes('/admin/reports/rep_1/action'));
assert.ok(html.includes('name="csrf" value="csrf-token"'));

const adminUi = fs.readFileSync(
  new URL('../routes/admin_ui.js', import.meta.url),
  'utf8'
);
assert.match(adminUi, /collection\('reports'\)/);
assert.match(adminUi, /\/admin\/reports\/:id\/action/);

console.log('Admin reports checks: PASS');
