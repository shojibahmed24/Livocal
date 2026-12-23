/** Detailed ops/admin health payload builder. */

export function createHealthDetailBuilder({
  getFirestore,
  checkSupabaseBucket,
  resolveActiveProvider,
  describeProviders,
  getTranslationProbe,
  meteredApiKey,
  getEnv = () => process.env,
  textModel,
  openRouterApiKey,
  geminiApiKey,
  openRouterModel,
  openRouterFallbackModel,
  summaryModel,
  cloudinaryReady,
  supabaseReady,
  joinSecretEnv,
  otpStatus,
  emailStatus,
  adminTotpEnabled,
  adminSessionConfigured,
  buyerPortalEnabled,
  buyerSessionConfigured,
  playBillingEnabled,
  playBillingConfigured,
  appCheckEnforce,
  canonicalOrigin,
  androidCertSha256,
  errorReportingConfigured,
  uptime = () => process.uptime(),
  now = () => new Date(),
} = {}) {
  async function buildHealthDetail() {
    const env = getEnv() || {};
    const supabaseBucket = await checkSupabaseBucket();
    const active = await resolveActiveProvider({ db: getFirestore() });
    return {
      status: 'ok',
      service: 'Livocal Live Relay Gateway',
      uptime: Math.round(uptime()),
      translation: {
        active: active.provider?.id || null,
        source: active.source,
        probe: getTranslationProbe(),
        providers: describeProviders().map((provider) => ({
          id: provider.id,
          configured: provider.configured,
          supportedCount: provider.supportedCount,
          notes: provider.notes,
        })),
      },
      hasTurn: Boolean(
        meteredApiKey ||
          (env.TURN_URL &&
            (env.TURN_SECRET ||
              (env.TURN_USERNAME && env.TURN_CREDENTIAL)))
      ),
      turnProvider: meteredApiKey ? 'metered' : 'static',
      textModel,
      proposalProvider: openRouterApiKey
        ? 'openrouter'
        : (geminiApiKey ? 'gemini' : 'fallback'),
      openrouterModel: openRouterModel,
      openrouterFallbackModel: openRouterFallbackModel || null,
      openrouterModelIsFree: /:free$/i.test(openRouterModel),
      summaryModel,
      imageUploadProvider: cloudinaryReady ? 'cloudinary' : 'none',
      imageUploadConfigured: cloudinaryReady,
      privateFilesProvider: supabaseReady ? 'supabase' : 'none',
      privateFilesConfigured: supabaseReady,
      supabaseBucket,
      joinSecretConfigured: Boolean(joinSecretEnv),
      joinSecretMode: joinSecretEnv ? 'env' : 'ephemeral',
      otp: otpStatus(),
      email: emailStatus(),
      adminTotpEnabled,
      adminSessionConfigured,
      buyerPortalEnabled,
      buyerSessionConfigured,
      playBillingEnabled: playBillingEnabled(),
      playBillingConfigured: playBillingConfigured(),
      appCheckEnforced: appCheckEnforce,
      publicBaseUrl: canonicalOrigin,
      androidAppLinksConfigured: androidCertSha256.length > 0,
      digestConfigured: Boolean(env.DIGEST_SECRET?.trim()),
      supportEmailConfigured: Boolean(env.SUPPORT_EMAIL?.trim()),
      errorReportingConfigured: errorReportingConfigured(),
      privacyRoute: true,
      timestamp: now().toISOString(),
    };
  }

  return { buildHealthDetail };
}
