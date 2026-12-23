/** Convert Firestore Dates/values into JSON-safe primitives with bounded depth. */
export function jsonSafe(value, depth = 0) {
  if (depth > 8) return null;
  if (value == null) return value;
  if (typeof value?.toDate === 'function') {
    try {
      return value.toDate().toISOString();
    } catch (_) {
      return null;
    }
  }
  if (Array.isArray(value)) return value.map((v) => jsonSafe(v, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      out[key] = jsonSafe(val, depth + 1);
    }
    return out;
  }
  return value;
}
