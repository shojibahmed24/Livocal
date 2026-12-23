/** Admin support-feedback filtering helpers. */

export function filterAdminFeedback(feedback, { query = '', status = 'all' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return (feedback || []).filter((item) => {
    const itemStatus = String(item.status || 'open').toLowerCase();
    if (status !== 'all' && itemStatus !== status) return false;
    if (!q) return true;
    return [item.message, item.userId, item.phoneMasked, item.platform, item.appVersion, item.id]
      .some((value) => String(value || '').toLowerCase().includes(q));
  });
}
