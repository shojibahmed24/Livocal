/** Express body-validation middleware factory for Zod schemas. */

export function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: parsed.error.issues.map(
          (i) => `${i.path.join('.')}: ${i.message}`
        ),
      });
    }
    req.body = parsed.data;
    next();
  };
}
