import assert from 'node:assert/strict';
import { createHealthDetailBuilder } from '../services/health/detail.js';

const fixedDate = new Date('2026-01-02T03:04:05.000Z');
const db = { name: 'db' };
const baseDeps = {
  getFirestore: () => db,
  checkSupabaseBucket: async () => 'private',
  resolveActiveProvider: async (options) => {
    assert.deepEqual(options, { db });
    return { provider: { id: 'gemini' }, source: 'env' };
  },
  describeProviders: () => [
    {
      id: 'gemini',
      configured: true,
      supportedCount: 2,
      notes: 'ready',
    },
  ],
  getTranslationProbe: () => ({ state: 'ok', provider: 'gemini' }),
  meteredApiKey: 'metered-key',
  getEnv: () => ({ TURN_URL: 'turn:turn.example' }),
  textModel: 'text-model',
  openRouterApiKey: '',
  geminiApiKey: 'gemini-key',
  openRouterModel: 'deepseek/paid:free',
  openRouterFallbackModel: '',
  summaryModel: 'summary-model',
  cloudinaryReady: true,
  supabaseReady: true,
  joinSecretEnv: 'env-secret',
  otpStatus: () => ({ provider: 'test' }),
  emailStatus: () => ({ configured: false }),
  adminTotpEnabled: true,
  adminSessionConfigured: true,
  buyerPortalEnabled: true,
  buyerSessionConfigured: true,
  playBillingEnabled: () => true,
  playBillingConfigured: () => false,
  appCheckEnforce: true,
  canonicalOrigin: 'https://livocal.app',
  androidCertSha256: ['AB'],
  errorReportingConfigured: () => true,
  uptime: () => 123.4,
  now: () => fixedDate,
};

{
  const { buildHealthDetail } = createHealthDetailBuilder(baseDeps);
  const detail = await buildHealthDetail();
  assert.deepEqual(detail, {
    status: 'ok',
    service: 'Livocal Live Relay Gateway',
    uptime: 123,
    translation: {
      active: 'gemini',
      source: 'env',
      probe: { state: 'ok', provider: 'gemini' },
      providers: [
        {
          id: 'gemini',
          configured: true,
          supportedCount: 2,
          notes: 'ready',
        },
      ],
    },
    hasTurn: true,
    turnProvider: 'metered',
    textModel: 'text-model',
    proposalProvider: 'gemini',
    openrouterModel: 'deepseek/paid:free',
    openrouterFallbackModel: null,
    openrouterModelIsFree: true,
    summaryModel: 'summary-model',
    imageUploadProvider: 'cloudinary',
    imageUploadConfigured: true,
    privateFilesProvider: 'supabase',
    privateFilesConfigured: true,
    supabaseBucket: 'private',
    joinSecretConfigured: true,
    joinSecretMode: 'env',
    otp: { provider: 'test' },
    email: { configured: false },
    adminTotpEnabled: true,
    adminSessionConfigured: true,
    buyerPortalEnabled: true,
    buyerSessionConfigured: true,
    playBillingEnabled: true,
    playBillingConfigured: false,
    appCheckEnforced: true,
    publicBaseUrl: 'https://livocal.app',
    androidAppLinksConfigured: true,
    digestConfigured: false,
    supportEmailConfigured: false,
    errorReportingConfigured: true,
    privacyRoute: true,
    timestamp: '2026-01-02T03:04:05.000Z',
  });
}

{
  const { buildHealthDetail } = createHealthDetailBuilder({
    ...baseDeps,
    resolveActiveProvider: async () => ({ provider: null, source: 'default' }),
    meteredApiKey: '',
    getEnv: () => ({
      TURN_URL: 'turn:turn.example',
      TURN_USERNAME: 'user',
      TURN_CREDENTIAL: 'pass',
      DIGEST_SECRET: 'digest',
      SUPPORT_EMAIL: 'support@example.com',
    }),
    openRouterApiKey: 'or-key',
    openRouterFallbackModel: 'fallback-model',
    cloudinaryReady: false,
    supabaseReady: false,
    joinSecretEnv: '',
    androidCertSha256: [],
    now: () => fixedDate,
  });
  const detail = await buildHealthDetail();
  assert.equal(detail.translation.active, null);
  assert.equal(detail.hasTurn, true);
  assert.equal(detail.turnProvider, 'static');
  assert.equal(detail.proposalProvider, 'openrouter');
  assert.equal(detail.openrouterModelIsFree, true);
  assert.equal(detail.openrouterFallbackModel, 'fallback-model');
  assert.equal(detail.imageUploadProvider, 'none');
  assert.equal(detail.privateFilesProvider, 'none');
  assert.equal(detail.joinSecretMode, 'ephemeral');
  assert.equal(detail.androidAppLinksConfigured, false);
  assert.equal(detail.digestConfigured, true);
  assert.equal(detail.supportEmailConfigured, true);
}

console.log('health detail builder checks passed');
