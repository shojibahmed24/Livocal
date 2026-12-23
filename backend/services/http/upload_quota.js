/** Per-user daily upload quota guard. */

export function createUploadQuotaGuard({
  limit = 100,
  now = () => new Date(),
} = {}) {
  const usageMap = new Map();

  function uploadQuotaGuard(req, res, next) {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'unauthorized' });
    const day = now().toISOString().slice(0, 10);
    let usage = usageMap.get(uid);
    if (!usage || usage.day !== day) {
      usage = { day, count: 0 };
      usageMap.set(uid, usage);
    }
    if (usage.count >= limit) {
      return res.status(429).json({
        error: 'UPLOAD_QUOTA_EXCEEDED',
        message: 'Daily upload limit reached. Try again tomorrow.',
      });
    }
    usage.count += 1;
    return next();
  }

  return { uploadQuotaGuard, usageMap };
}
