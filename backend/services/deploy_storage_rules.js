import { GoogleAuth } from 'google-auth-library';

/** Compile and release Firebase Storage rules for the project bucket. */
export async function deployStorageRules({
  serviceAccount,
  rulesContent,
  projectId = '',
  bucket = '',
} = {}) {
  if (!serviceAccount || !serviceAccount.client_email || !serviceAccount.private_key) {
    throw new Error('FIREBASE_CREDENTIALS_MISSING');
  }
  const content = String(rulesContent || '');
  if (!content.includes("rules_version = '2'")) {
    throw new Error('INVALID_RULES_CONTENT');
  }
  if (Buffer.byteLength(content, 'utf8') > 256 * 1024) {
    throw new Error('RULES_TOO_LARGE');
  }

  const project = String(
    projectId || serviceAccount.project_id || 'livocal24'
  ).trim();
  const targetBucket = String(
    bucket || process.env.FIREBASE_STORAGE_BUCKET || 'livocal24.firebasestorage.app'
  ).trim();

  const auth = new GoogleAuth({
    credentials: serviceAccount,
    scopes: [
      'https://www.googleapis.com/auth/firebase',
      'https://www.googleapis.com/auth/cloud-platform',
    ],
  });
  const client = await auth.getClient();

  const create = await client.request({
    url: `https://firebaserules.googleapis.com/v1/projects/${project}/rulesets`,
    method: 'POST',
    data: {
      source: {
        files: [{ name: 'storage.rules', content }],
      },
    },
  });
  const rulesetName = create.data?.name;
  if (!rulesetName) throw new Error('RULESET_CREATE_FAILED');

  const releaseName = `projects/${project}/releases/firebase.storage/${targetBucket}`;
  let release;
  try {
    release = await client.request({
      url: `https://firebaserules.googleapis.com/v1/${releaseName}`,
      method: 'PATCH',
      data: {
        release: { name: releaseName, rulesetName },
      },
    });
  } catch (err) {
    // A project that has never had Storage rules deployed has no release yet.
    if (err?.response?.status === 404) {
      release = await client.request({
        url: `https://firebaserules.googleapis.com/v1/projects/${project}/releases`,
        method: 'POST',
        data: {
          name: releaseName,
          rulesetName,
        },
      });
    } else {
      throw err;
    }
  }

  return {
    project,
    bucket: targetBucket,
    rulesetName,
    updateTime: release.data?.updateTime || new Date().toISOString(),
  };
}
