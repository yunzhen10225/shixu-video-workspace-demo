const services = ['stage', 'score', 'frame', 'hypit'];
const statuses = new Set(['ok', 'error', 'reserved', 'cancelled', 'unknown']);
const shanghai = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit'
});

function timestamp(at) {
  if (typeof at !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(at)) return NaN;
  // Date.parse 会将 2 月 30 日折算到下个月。先核对原始日期，再按实际时区换算。
  const day = at.slice(0, 10);
  const utc = Date.parse(day + 'T00:00:00Z');
  if (!Number.isFinite(utc) || !new Date(utc).toISOString().startsWith(day)) return NaN;
  return Date.parse(at);
}

function summarize(rows) {
  const result = {
    total: 0, ok: 0, error: 0, reserved: 0, cancelled: 0, unknown: 0,
    priced: 0, costFen: null, tokens: null, points: null, avgMs: null
  };
  let elapsed = 0, timed = 0;
  for (const row of rows) {
    result.total++;
    result[statuses.has(row.status) ? row.status : 'unknown']++;
    for (const key of ['costFen', 'tokens', 'points']) {
      const value = row[key];
      if (!Number.isSafeInteger(value) || value < 0) continue;
      result[key] = (result[key] ?? 0) + value;
      if (key === 'costFen') result.priced++;
    }
    if (Number.isFinite(row.elapsedMs) && row.elapsedMs >= 0) {
      elapsed += row.elapsedMs;
      timed++;
    }
  }
  if (timed) result.avgMs = elapsed / timed;
  return result;
}

// 调用方先按账号与权限筛选记录。scope 不能作为授权依据。
export function usageSummary(entries, {month = shanghai.format(Date.now()), scope = 'browser'} = {}) {
  if (typeof month !== 'string' || !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month))
    throw new RangeError('月份请使用 YYYY-MM 格式，例如 2026-12。');

  const latest = new Map();
  for (const row of Array.isArray(entries) ? entries : []) {
    if (!row || !services.includes(row.service)) continue;
    const id = typeof row.id === 'string' ? row.id.trim() : row.id;
    if (typeof id === 'string' ? !id : !Number.isSafeInteger(id) || id < 0) continue;
    const time = timestamp(row.at);
    if (!Number.isFinite(time) || latest.get(id)?.time > time) continue;
    latest.set(id, {time, row});
  }
  const rows = [];
  for (const {time, row} of latest.values()) {
    if (shanghai.format(time) === month) rows.push(row);
  }
  return {
    month, totals: summarize(rows),
    services: Object.fromEntries(services.map(name => [name, summarize(rows.filter(r => r.service === name))]))
  };
}
