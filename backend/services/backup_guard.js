/**
 * Prevents a stale "running" marker from a crashed/restarted instance from
 * suppressing Firestore backups forever. A run is only considered in progress
 * while its startedAt is recent.
 */
export function backupSkipReason(status, now = Date.now()) {
  if (!status || typeof status !== 'object') return '';
  const startedMs = Date.parse(status.startedAt || '') || 0;
  const freshStarted = startedMs > 0 && now - startedMs < 20 * 60 * 60 * 1000;
  if (status.status === 'running' && freshStarted) return 'already_running';
  if (status.status === 'completed' && freshStarted) return 'recent_backup';
  return '';
}
