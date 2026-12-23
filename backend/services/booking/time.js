/** Booking availability/date helpers used by public booking and reschedule flows. */

export function parseHm(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || ''));
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function timeZoneOffsetMs(date, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(date)
      .reduce((acc, part) => {
        acc[part.type] = part.value;
        return acc;
      }, {});
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour) % 24,
      Number(parts.minute),
      Number(parts.second)
    );
    return asUtc - date.getTime();
  } catch (_) {
    return 0;
  }
}

export function zonedToUtc(dateStr, timeStr, timeZone) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = timeStr.split(':').map(Number);
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  let utc = naive - timeZoneOffsetMs(new Date(naive), timeZone);
  utc = naive - timeZoneOffsetMs(new Date(utc), timeZone);
  return new Date(utc);
}

export function fmtHm(minutes) {
  const h = Math.floor(minutes / 60).toString().padStart(2, '0');
  const m = (minutes % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

/** Expands availability windows into fixed 60-minute bookable slots. */
export function expandWindows(config, dateStr, timeZone, durationMinutes = 60) {
  const out = [];
  const windows = Array.isArray(config?.slots) ? config.slots : [];
  for (const window of windows) {
    const start = parseHm(window.start);
    const end = parseHm(window.end);
    if (start === null || end === null || start >= end) continue;
    for (let minute = start; minute + durationMinutes <= end; minute += durationMinutes) {
      const startHm = fmtHm(minute);
      const endHm = fmtHm(minute + durationMinutes);
      out.push({
        start: startHm,
        end: endHm,
        startAt: zonedToUtc(dateStr, startHm, timeZone),
        endAt: zonedToUtc(dateStr, endHm, timeZone),
      });
    }
  }
  return out;
}

export function hostDateString(date, timeZone) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch (_) {
    return ymd(date);
  }
}

export function bookingWeekday(date) {
  const day = date.getUTCDay();
  return day === 0 ? 7 : day;
}

export function ymd(date) {
  return date.toISOString().slice(0, 10);
}

export function hostTimeZone(availability) {
  for (const key of Object.keys(availability)) {
    const zone = availability[key]?.timezone;
    if (typeof zone === 'string' && zone.trim()) return zone.trim();
  }
  return 'UTC';
}

export function shortName(raw) {
  const parts = String(raw || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Client';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}
