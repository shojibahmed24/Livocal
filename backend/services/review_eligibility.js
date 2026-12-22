/** Only a server-written summary of a completed billable translation call is reviewable. */
export function canReviewCompletedCall({ summary, reviewerUid, targetUid }) {
  if (!summary || typeof summary !== 'object') return false;
  const reviewer = String(reviewerUid || '');
  const target = String(targetUid || '');
  if (!reviewer || !target || reviewer === target) return false;
  const caller = String(summary.callerId || '');
  const callee = String(summary.calleeId || '');
  if (new Set([caller, callee]).size !== 2) return false;
  if (![caller, callee].includes(reviewer) || ![caller, callee].includes(target)) {
    return false;
  }
  if (summary.isTranslatedCall !== true) return false;
  if (!(Number(summary.totalMinutesBilled) >= 1)) return false;
  if (!(Number(summary.totalDurationSeconds) > 0)) return false;
  if (!summary.endedAt) return false;
  return true;
}
