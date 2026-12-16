const metrics = {
  views: ['播放量', 'count'],
  retention_3s: ['3 秒留存率', 'percent'],
  avg_watch_seconds: ['平均观看时长', 'number'],
  completion_rate: ['完播率', 'percent'],
  product_clicks: ['商品点击数', 'count'],
  orders: ['订单数', 'count'],
  gmv: ['成交额', 'number'],
  ad_cost: ['广告花费', 'number'],
  blind_score_v0: ['盲评分', 'score']
};

function invalid(field, message) {
  throw Object.assign(new Error(message), {field});
}

const pad = n => String(n).padStart(2, '0');

export function localMinute(date = new Date()) {
  return String(date.getFullYear()).padStart(4, '0') + '-' + pad(date.getMonth() + 1)
    + '-' + pad(date.getDate()) + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function readTime(field, value) {
  const raw = typeof value === 'string' ? value.trim() : value;
  if (raw == null || raw === '') {
    if (field === 'captured_at') invalid(field, '请填写这次查看数据的时间。');
    return null;
  }
  const label = field === 'published_at' ? '发布时间' : '采集时间';
  const match = typeof raw === 'string' && raw.match(/^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$/);
  const date = match && new Date(raw);
  // Date accepts nonexistent calendar dates and local times in daylight-saving gaps.
  if (!match || !Number.isFinite(date.getTime())
      || new Date(match[1] + 'T00:00:00Z').toISOString().slice(0, 10) !== match[1]
      || (!match[2] && localMinute(date) !== raw.slice(0, 16))) {
    invalid(field, '请检查' + label + '，例如 2026-12-16T14:30 或 2026-12-16T14:30+08:00。');
  }
  return date.toISOString();
}

function readMetric(field, value) {
  if (value == null) return null;
  const [label, kind] = metrics[field];
  let n = value;
  if (typeof n === 'string') {
    let raw = n.trim();
    if (!raw) return null;
    if (kind === 'percent') raw = raw.replace(/\s*[%％]$/, '');
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw)) {
      invalid(field, label + '格式有误，请填写数字，未知时留空。');
    }
    n = Number(raw.replaceAll(',', ''));
  }
  if (!Number.isFinite(n) || n < 0) invalid(field, label + '请填写大于或等于 0 的数字。');
  if (kind === 'count' && !Number.isSafeInteger(n)) invalid(field, label + '请填写有效的整数。');
  if ((kind === 'percent' || kind === 'score') && n > 100) invalid(field, label + '应在 0 到 100 之间。');
  return n;
}

function readText(fields, key, label) {
  const value = fields[key];
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (key === 'video_id' && Number.isSafeInteger(value) && value >= 0) return String(value);
  invalid(key, '请把' + label + '填写为文本，避免丢失内容。');
}

export function parseMetrics(fields) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
    invalid('snapshot', '请一次填写一条视频的数据。');
  }
  const video_id = readText(fields, 'video_id', '视频 ID');
  if (!video_id) invalid('video_id', '请填写已发布的视频 ID。');
  const published_at = readTime('published_at', fields.published_at);
  const captured_at = readTime('captured_at', fields.captured_at);
  if (published_at && Date.parse(published_at) > Date.parse(captured_at)) {
    invalid('captured_at', '采集时间早于发布时间，请检查这两个时间。');
  }
  if (fields.result_id != null && typeof fields.result_id !== 'string') {
    invalid('result_id', '请重新选择脚本版本。');
  }
  const data = {
    video_id, published_at, captured_at,
    result_id: fields.result_id ?? '',
    ...(fields.platform!=null&&{platform:readText(fields,'platform','发布平台')}),
    account: readText(fields, 'account', '账号'),
    source: readText(fields, 'source', '数据来源') || 'manual',
    traffic_source: readText(fields, 'traffic_source', '流量来源') || '未知'
  };
  for (const key of Object.keys(metrics)) data[key] = readMetric(key, fields[key]);
  return data;
}
