/** Paid-only AI provider model policy. */

export const PAID_AI_MODEL = 'deepseek/deepseek-v4.1-flash-1017';

/**
 * A free OpenRouter endpoint must never process client text: free tiers can be
 * rate-limited and may use submitted content for model improvement.
 */
export function paidOpenRouterModel(value) {
  const model = String(value || '').trim();
  if (!model || /:free$/i.test(model)) return PAID_AI_MODEL;
  return model;
}
