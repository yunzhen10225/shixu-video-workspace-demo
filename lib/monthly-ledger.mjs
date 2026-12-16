// Settings apply to future reservations. Each task keeps its own price hold and point charge.
const services = ['stage', 'score', 'frame'];
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const shanghai = new Intl.DateTimeFormat('sv-SE', {year:'numeric', month:'2-digit', timeZone:'Asia/Shanghai'});
const integer = n => Number.isSafeInteger(n) && n >= 0;
const nullable = n => n === null || integer(n);
const special = id => id === 'admin' || id === 'guest';
const memberId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id) && !Object.hasOwn(Object.prototype, id);
const text = s => typeof s === 'string' && s.trim() && s.length <= 256 && !/[\x00-\x1f]/.test(s);
const error = (status, message) => Object.assign(new Error(message), {status});
const conflict = () => error(409, '账本已更新，请重新加载后核对本次操作。');
const unavailable = () => error(503, '暂时无法读取或保存平台账本，请核对服务连接和最新记录。');
function check(valid, message = '请核对账单参数和金额。') {
  if (!valid) throw error(400, message);
}
function initial() {
  const settings = {budgetFen:null, members:{}, services:{}};
  for (const service of services) settings.services[service] = {enabled:true, holdFen:null, points:0};
  return {settings, months:{}};
}

export function balances({budgetFen, entries}) {
  let paidFen = 0, heldFen = 0;
  const pointsUsed = {};
  for (const entry of entries) {
    if (entry.status === 'cancelled') continue;
    const {member, points, costFen, holdFen} = entry;
    if (!memberId(member) || !integer(points) || !nullable(costFen) || !nullable(holdFen)) throw unavailable();
    if (costFen === null) heldFen += holdFen ?? 0;
    else paidFen += costFen;
    if (!special(member)) {
      pointsUsed[member] = (pointsUsed[member] ?? 0) + points;
      if (!integer(pointsUsed[member])) throw unavailable();
    }
  }
  if (!nullable(budgetFen) || !integer(paidFen + heldFen)) throw unavailable();
  return {paidFen, heldFen, remainingFen:budgetFen === null ? null : budgetFen - paidFen - heldFen, pointsUsed};
}

function update(doc, change) {
  const {kind, service, holdFen, points, enabled, budgetFen, member, limit, id, costFen, previous} = change ?? {};
  const shape = keys => check(Object.keys(change).every(key => key === 'kind' || keys.includes(key)));
  switch (kind) {
    case 'budget': {
      shape(['budgetFen']);
      const {heldFen, paidFen} = balances(doc);
      check(nullable(budgetFen) && (budgetFen === null || budgetFen >= heldFen + paidFen),
        '月度预算不能低于本月已登记费用和待结算预留金额之和。');
      doc.budgetFen = budgetFen;
      break;
    }
    case 'service':
      shape(['service', 'enabled', 'holdFen', 'points']);
      check(services.includes(service) && typeof enabled === 'boolean' && nullable(holdFen) && integer(points),
        '请核对服务、预留金额和点数。');
      doc.services[service] = {enabled, holdFen, points};
      break;
    case 'member':
      shape(['member', 'limit']);
      check(memberId(member) && !special(member) && integer(limit), '请核对成员编号和月度额度。');
      check(limit >= (balances(doc).pointsUsed[member] ?? 0), '成员额度不能低于当月已使用及预留的点数。');
      doc.members[member] = limit;
      break;
    case 'bill': {
      shape(['id', 'costFen', 'previous']);
      check(text(id) && integer(costFen) && nullable(previous));
      const entry = doc.entries.find(e => e.id === id);
      if (!entry || entry.costFen !== previous) throw conflict();
      if (entry.status === 'reserved') throw error(409, '任务进行中，请等任务结束后再登记实付金额。');
      if (entry.status === 'cancelled' && costFen) throw error(409, '已取消且未调用模型的任务无实付费用。');
      entry.costFen = costFen;
      if (entry.status === 'error' || entry.status === 'unknown') {
        // A later correction must restore the original charge, not the service's current rate.
        entry.originalPoints ??= entry.points;
        entry.points = costFen === 0 ? 0 : entry.originalPoints;
      }
      break;
    }
    default: throw error(400, '不支持此账本操作。');
  }
}

function hold(doc, month, input) {
  const {id, at, service, member, model} = input ?? {};
  check(text(id) && memberId(member) && services.includes(service) && text(model), '请核对任务编号、账号和模型。');
  check(typeof at === 'string' && Number.isFinite(Date.parse(at)) && shanghai.format(Date.parse(at)) === month,
    '任务时间与记账月份不符。');
  const rule = doc.services[service];
  if (!rule.enabled) throw error(429, '该服务已暂停，暂不接受新任务。');
  const {remainingFen, pointsUsed} = balances(doc);
  if (remainingFen !== null) {
    if (!rule.holdFen) throw error(429, '请管理员先设置本服务每次调用的预留金额。');
    if (remainingFen < rule.holdFen) throw error(429, '平台本月剩余预算不足，未提交任务。');
  }
  const points = special(member) ? 0 : rule.points;
  if (!special(member) && (!Object.hasOwn(doc.members, member) ||
      doc.members[member] - (pointsUsed[member] ?? 0) < points))
    throw error(429, '当前账号可用点数不足，请联系管理员。');
  const entry = {id, at, service, member, model, status:'reserved', holdFen:rule.holdFen, points,
    costFen:null, elapsedMs:null, tokens:null};
  if(input.feishu){
    const {thread,round}=input.feishu;
    check(id.startsWith('fs-')&&/^[a-f0-9]{12}$/.test(thread)&&integer(round)&&round>0,'请核对飞书会话和轮次。');
    entry.feishu={thread,round};
  }
  doc.entries.push(entry);
  return entry;
}

function finishEntry(doc, id, patch) {
  const {status, elapsedMs = null, tokens = null, model} = patch ?? {};
  check(text(id) && ['ok','error','unknown','cancelled'].includes(status) &&
    (elapsedMs === null || (Number.isFinite(elapsedMs) && elapsedMs >= 0)) && nullable(tokens) &&
    (model === undefined || text(model)), '请核对任务状态、模型和用量。');
  const entry = doc.entries.find(e => e.id === id);
  if (entry?.status !== 'reserved') throw conflict();
  Object.assign(entry, {status, elapsedMs, tokens, model:model ?? entry.model});
  if (status === 'cancelled') Object.assign(entry, {holdFen:0, points:0});
  return entry;
}

// GET + compare-and-set across all months prevents a settings change racing a new reservation.
const compareAndSet = [
  "local old = redis.call('GET', KEYS[1]) or ''",
  "if old ~= ARGV[1] then return 0 end",
  "redis.call('SET', KEYS[1], ARGV[2])",
  "return 1"
].join('\n');

export function makeLedger({url, token, fetcher = fetch, namespace = 'shixu:v1'}) {
  const key = namespace + ':ledger';
  async function command(args) {
    try {
      const target = new URL(url);
      if (target.protocol !== 'https:' || target.username || target.password || !token?.trim()) throw unavailable();
      const response = await fetcher(url, {
        method:'POST', redirect:'error', cache:'no-store', signal:AbortSignal.timeout(6000),
        headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'}, body:JSON.stringify(args)
      });
      if (!response.ok) throw unavailable();
      const result = await response.json();
      if (result.error || !Object.hasOwn(result, 'result')) throw unavailable();
      return result.result;
    } catch {
      throw unavailable();
    }
  }
  async function access(month, mutate) {
    check(typeof month === 'string' && monthPattern.test(month), '请按 YYYY-MM 选择月份。');
    const raw = await command(['GET', key]);
    let all;
    try {
      all = raw === null ? initial() : JSON.parse(raw);
      if (!all.settings?.members || !all.months || Array.isArray(all.months) ||
          !services.every(s => typeof all.settings.services[s]?.enabled === 'boolean' &&
            nullable(all.settings.services[s].holdFen) && integer(all.settings.services[s].points))) throw unavailable();
    } catch { throw unavailable(); }
    const doc = {...all.settings, entries:all.months[month] ?? []};
    if (!Array.isArray(doc.entries)) throw unavailable();
    balances(doc);
    if (!mutate) return doc;
    const value = mutate(doc, all.months);
    balances(doc);
    const {entries, ...settings} = doc;
    all.settings = settings;
    all.months[month] = entries;
    const written = await command(['EVAL', compareAndSet, '1', key, raw ?? '', JSON.stringify(all)]);
    if (written === 0) throw conflict();
    if (written !== 1) throw unavailable();
    return value ?? doc;
  }
  return {
    read: month => access(month),
    edit: (month, change) => access(month, doc => update(doc, change)),
    reserve: (month, entry, expected) => access(month, (doc, months) => {
      const rule = doc.services[entry?.service];
      if (expected && (expected.month !== month || expected.points !== rule?.points ||
          expected.holdFen !== rule?.holdFen)) throw conflict();
      if (Object.values(months).some(entries => entries.some(e => e.id === entry?.id))) throw conflict();
      return hold(doc, month, entry);
    }),
    finish: (month, id, patch) => access(month, doc => finishEntry(doc, id, patch))
  };
}
