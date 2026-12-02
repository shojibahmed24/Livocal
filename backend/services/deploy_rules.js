import { GoogleAuth } from 'google-auth-library';

/**
 * Compile and release the repo's Firestore rules using the same Firebase
 * service account the relay already uses. The Rules API compiles first, so a
 * syntax error returns without changing the active release.
 */
export async function deployFirestoreRules({
  serviceAccount,
  rulesContent,
  projectId = '',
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
        files: [{ name: 'firestore.rules', content }],
      },
    },
  });
  const rulesetName = create.data?.name;
  if (!rulesetName) throw new Error('RULESET_CREATE_FAILED');

  const release = await client.request({
    url: `https://firebaserules.googleapis.com/v1/projects/${project}/releases/cloud.firestore`,
    method: 'PATCH',
    data: {
      release: {
        name: `projects/${project}/releases/cloud.firestore`,
        rulesetName,
      },
    },
  });

  return {
    project,
    rulesetName,
    updateTime: release.data?.updateTime || new Date().toISOString(),
  };
}
