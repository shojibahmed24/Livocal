export const DEFAULT_BUYER_TIMEZONE = 'Asia/Dhaka';

function makeFormatter(timeZone) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      hourCycle: 'h23',
    });
  } catch (_) {
    return null;
  }
}

/** Resolve an IANA zone, falling back to Asia/Dhaka for bad input. */
export function safeTimeZone(tz) {
  const zone = String(tz || '').trim() || DEFAULT_BUYER_TIMEZONE;
  return makeFormatter(zone) ? zone : DEFAULT_BUYER_TIMEZONE;
}

function partsToUtcMs(parts) {
  const get = (type) =>
    Number(parts.find((part) => part.type === type)?.value || 0);
  const hour = get('hour') === 24 ? 0 : get('hour');
  return Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    hour,
    get('minute'),
    get('second')
  );
}

/**
 * Convert a wall-clock date (`YYYY-MM-DD`) and time (`HH:mm`) in an IANA
 * timezone to a UTC Date. Returns null for malformed input, an unknown zone,
 * or a wall time that does not exist because of a DST jump.
 */
export function zonedWallTimeToUtc(
  dateStr,
  timeStr,
  timeZone = DEFAULT_BUYER_TIMEZONE
) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
    String(dateStr || '').trim()
  );
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(String(timeStr || '').trim());
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59
  ) {
    return null;
  }

  const zone = String(timeZone || '').trim() || DEFAULT_BUYER_TIMEZONE;
  const formatter = makeFormatter(zone);
  if (!formatter) return null;

  // Treat the wall time as UTC, measure the zone offset at that instant, and
  // correct. A second pass handles the DST boundary.
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offsetAt = (ms) =>
    partsToUtcMs(formatter.formatToParts(new Date(ms))) - ms;
  let utc = guess - offsetAt(guess);
  utc = guess - offsetAt(utc);

  // Reject a wall time that the zone skips (spring-forward gap).
  const check = formatter.formatToParts(new Date(utc));
  const value = (type) =>
    Number(check.find((part) => part.type === type)?.value || 0);
  const checkHour = value('hour') === 24 ? 0 : value('hour');
  if (
    value('year') !== year ||
    value('month') !== month ||
    value('day') !== day ||
    checkHour !== hour ||
    value('minute') !== minute
  ) {
    return null;
  }

  return new Date(utc);
}
