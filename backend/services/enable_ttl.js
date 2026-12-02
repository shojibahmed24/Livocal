import { GoogleAuth } from 'google-auth-library';

const DEFAULT_FIELDS = [
  { collection: 'messages', field: 'expiresAt' },
  { collection: 'transcripts', field: 'expiresAt' },
  { collection: 'twofa_challenges', field: 'expiresAt' },
];

/** Enable Firestore TTL on the expiry fields. Idempotent. */
export async function enableFirestoreTtl({
  serviceAccount,
  projectId = '',
  fields = DEFAULT_FIELDS,
} = {}) {
  if (!serviceAccount || !serviceAccount.client_email || !serviceAccount.private_key) {
    throw new Error('FIREBASE_CREDENTIALS_MISSING');
  }
  const project = String(
    projectId || serviceAccount.project_id || 'livocal24'
  ).trim();
  const auth = new GoogleAuth({
    credentials: serviceAccount,
    scopes: [
      'https://www.googleapis.com/auth/cloud-platform',
      'https://www.googleapis.com/auth/datastore',
    ],
  });
  const client = await auth.getClient();
  const results = [];

  for (const { collection, field } of fields) {
    const name = `${collection}.${field}`;
    try {
      const res = await client.request({
        url: `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/collectionGroups/${collection}/fields/${field}?updateMask=ttlConfig`,
        method: 'PATCH',
        data: { ttlConfig: {} },
      });
      results.push({
        field: name,
        ok: true,
        state: res.data?.ttlConfig?.state || 'CREATING',
      });
    } catch (err) {
      results.push({
        field: name,
        ok: false,
        status: err?.response?.status || 0,
        reason: String(err?.response?.data?.error?.message || err.message).slice(
          0,
          240
        ),
      });
    }
  }

  return { project, results };
}
