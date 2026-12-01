/** CSV helpers for the admin exports. */

export function csvCell(value) {
  let text = value == null ? '' : String(value);
  // Spreadsheet formula injection defence. Numbers such as -12 stay numeric.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function csvFilename(type, now = new Date()) {
  const stamp = now.toISOString().slice(0, 10);
  return `livocal-${type}-${stamp}.csv`;
}

export function cutoffIso(days, now = Date.now()) {
  const value = Math.min(365, Math.max(0, Number(days) || 0));
  return value > 0 ? new Date(now - value * 86400000).toISOString() : '';
}
