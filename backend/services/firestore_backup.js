import { GoogleAuth } from 'google-auth-library';

/**
 * Start a managed Firestore export into the project's private storage bucket.
 * The export itself is long-running; the caller polls the returned operation
 * and records the terminal state in system_config/firestore_backup.
 */
export async function startFirestoreExport({
  serviceAccount,
  projectId = '',
  bucket = '',
  timestamp = new Date().toISOString().replace(/[:.]/g, '-'),
} = {}) {
  if (!serviceAccount || !serviceAccount.client_email || !serviceAccount.private_key) {
    throw new Error('FIREBASE_CREDENTIALS_MISSING');
  }
  const project = String(
    projectId || serviceAccount.project_id || 'livocal24'
  ).trim();
  const targetBucket = String(bucket || 'livocal24.firebasestorage.app')
    .replace(/^gs:\/\//, '')
    .replace(/\/+$/, '');
  const prefix = `gs://${targetBucket}/firestore-backups/${timestamp}`;

  const auth = new GoogleAuth({
    credentials: serviceAccount,
    scopes: [
      'https://www.googleapis.com/auth/cloud-platform',
      'https://www.googleapis.com/auth/datastore',
    ],
  });
  const client = await auth.getClient();

  const start = await client.request({
    url: `https://firestore.googleapis.com/v1/projects/${project}/databases/(default):exportDocuments`,
    method: 'POST',
    data: { outputUriPrefix: prefix },
  });

  const operation = start.data?.name;
  if (!operation) throw new Error('EXPORT_START_FAILED');

  return { project, bucket: targetBucket, prefix, operation, client };
}

/** Poll a long-running Firestore operation until it finishes or times out. */
export async function waitForFirestoreExport({
  client,
  operation,
  timeoutMs = 8 * 60 * 1000,
  intervalMs = 10000,
} = {}) {
  if (!client || !operation) return { done: false, error: 'missing_operation' };
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await client.request({
      url: `https://firestore.googleapis.com/v1/${operation}`,
    });
    const data = res.data || {};
    if (data.done) {
      return {
        done: true,
        error: data.error ? String(data.error.message || 'export_failed') : '',
        response: data.response || null,
      };
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return { done: false, error: 'timeout' };
}
