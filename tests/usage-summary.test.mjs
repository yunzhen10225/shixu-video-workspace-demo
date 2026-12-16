import test from 'node:test';
import assert from 'node:assert/strict';
import {usageSummary} from '../public/usage-summary.js';

const empty = {
  total: 0, ok: 0, error: 0, reserved: 0, cancelled: 0, unknown: 0,
  priced: 0, costFen: null, tokens: null, points: null, avgMs: null
};
const sample = {at: '2026-12-05T00:20:10.000Z', service: 'stage', status: 'ok'};
const month = '2026-12';
const summary = entries => usageSummary(entries, {month});

test('空记录仍保留四项模型服务，未登记费用、用量和平均耗时不填零', () => {
  const expected = {month, totals: empty, services: {stage: empty, score: empty, frame: empty, hypit: empty}};
  for (const entries of [[], null, {}, undefined]) assert.deepEqual(summary(entries), expected);
  assert.match(usageSummary([]).month, /^\d{4}-\d{2}$/);
  assert.throws(() => usageSummary([], {month: '2026-13'}), /YYYY-MM/);
});

test('按上海月份处理月初、月末和跨年，先按时间去重，再筛月份', () => {
  const entries = [
    {...sample, id: 'a', at: '2026-11-30T15:59:59.999Z'},
    {...sample, id: 'b', at: '2026-11-30T16:00:00Z'},
    {...sample, id: 'c', at: '2026-12-31T15:59:59.999Z'},
    {...sample, id: 'd', at: '2026-12-31T16:00:00Z', costFen: 50},
    {...sample, id: 'd', at: '2026-12-31T23:59:00+08:00', status: 'reserved'},
    {...sample, id: 'e', at: '2026-12-31T23:59:00+08:00', status: 'cancelled'}
  ];
  assert.deepEqual(summary(entries).totals, {...empty, total: 3, ok: 2, cancelled: 1});
  assert.deepEqual(usageSummary(entries, {month: '2027-01'}).totals,
    {...empty, total: 1, ok: 1, priced: 1, costFen: 50});
});

test('实付、点数、token 和耗时独立统计，忽略预估金额，保留已知零值', () => {
  const entries = [
    {...sample, id: '1', service: 'frame', costFen: 0, elapsedMs: 0, points: 0},
    {...sample, id: '2', service: 'hypit', status: 'reserved', estimatedCostFen: 800, points: 8},
    {...sample, id: '3', service: 'score', status: 'error', elapsedMs: 121, tokens: 0},
    {...sample, id: '4', status: 'unknown', tokens: 17, costFen: null},
    {...sample, id: '5', costFen: 25, tokens: 23, points: 1}
  ];
  const {totals, services} = summary(entries);
  assert.deepEqual(totals, {...empty, total: 5, ok: 2, error: 1, reserved: 1, unknown: 1,
    priced: 2, costFen: 25, tokens: 40, points: 9, avgMs: 60.5});
  assert.deepEqual(services.frame, {...empty, total: 1, ok: 1, priced: 1, costFen: 0, points: 0, avgMs: 0});
  assert.deepEqual(services.hypit, {...empty, total: 1, reserved: 1, points: 8});
  assert.deepEqual(services.score, {...empty, total: 1, error: 1, tokens: 0, avgMs: 121});
});

test('无效日期、未知服务、畸形编号与数值不会冒充有效用量', () => {
  const rows = [null, false, {}, {...sample, id: ' '}, {...sample, id: {}}, {...sample, id: false},
    {...sample, id: 'bad', service: '__proto__'}, {...sample, id: 'bad', at: '2026-11-31T16:00:00Z'},
    {...sample, id: 'bad', at: '2026-12-06T00:00:00'}, {...sample, id: 'bad', at: '2026-12-01T24:00:00Z'},
    {...sample, id: 'valid', status: 'constructor', elapsedMs: Infinity, costFen: -1, tokens: '60', points: 2.5},
    {...sample, id: 'valid-2', elapsedMs: -1, costFen: '0', tokens: NaN, points: Number.MAX_SAFE_INTEGER+1}];
  assert.deepEqual(summary(rows).totals, {...empty, total: 2, ok: 1, unknown: 1});
});

test('同一时刻只取最后一次状态，结果可直接序列化且不包含任务信息', () => {
  const row = Object.freeze({...sample, id: 'private-id', model: 'private-model', user: 'private-owner', costFen: 17});
  const entries = Object.freeze([{...row, status: 'reserved', costFen: null}, row]);
  const result = usageSummary(entries, {month, scope: 'account'});
  assert.deepEqual(result.totals, {...empty, total: 1, ok: 1, priced: 1, costFen: 17});
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  assert.doesNotMatch(JSON.stringify(result), /private-/);
});
