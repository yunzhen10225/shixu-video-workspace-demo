import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMetrics, localMinute} from '../public/metric-input.js';
import {snapshot} from '../public/flow.js';

const sample = {video_id:' 00123456789012345678 ', captured_at:'2026-12-16T08:00+08:00'};
function rejects(field, value) {
  assert.throws(() => parseMetrics({...sample, [field]:value}),
    e => e instanceof Error && e.field === field && /[\u4e00-\u9fff]/.test(e.message));
}

test('表单按字段读取千位数和百分数，零与空白单独保留', () => {
  const fields = {...sample, account:' @test ', views:'1,234,567', retention_3s:' 45.25 % ',
    completion_rate:' 0％', orders:'0', product_clicks:' ', gmv:'23,400.10', ad_cost:null};
  const m = parseMetrics(Object.freeze(fields));
  assert.deepEqual(m, {
    video_id:'00123456789012345678', account:'@test', source:'manual', traffic_source:'未知',
    captured_at:'2026-12-16T00:00:00.000Z', published_at:null, result_id:'',
    views:1234567, retention_3s:45.25, completion_rate:0, orders:0, product_clicks:null,
    gmv:23400.10, ad_cost:null, avg_watch_seconds:null, blind_score_v0:null
  });
});

test('保留已有报表中的数字、发布版本和时区，快照按实际时差计算', () => {
  const data = parseMetrics({...sample, result_id:'v-003', source:'video_export',
    traffic_source:'自然', published_at:'2026-12-12T19:00:00.250-05:00',
    captured_at:'2026-12-16T00:00:00.250Z', avg_watch_seconds:4.8,
    views:100, orders:0, completion_rate:0.5, blind_score_v0:86.5});
  assert.equal(data.published_at, '2026-12-13T00:00:00.250Z');
  assert.equal(data.avg_watch_seconds, 4.8);
  assert.equal(data.completion_rate, 0.5);
  assert.equal(data.blind_score_v0, 86.5);
  assert.equal(data.source, 'video_export');
  assert.equal(data.traffic_source, '自然');
  const record = snapshot({snapshots:[],results:[{module:'script',id:'v-003',workId:'w'}]},data);
  assert.equal(record.window_hours, 72);
  assert.equal(record.result_id, 'v-003');
  assert.equal(record.work_id, 'w');
});

test('本地时间按设备时区转换，日期时间输入可直接回填', () => {
  const d = new Date(2024,1,29,3,5);
  assert.equal(localMinute(d), '2024-02-29T03:05');
  assert.equal(parseMetrics({...sample,captured_at:localMinute(d)}).captured_at,d.toISOString());
  assert.equal(parseMetrics({...sample,published_at:'  '}).published_at,null);
  assert.match(localMinute(), /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
});

test('拒绝缺失或无法准确保留的编号以及不存在的日期时间', () => {
  for (const v of [' ',null,{},false,9007199254740992]) rejects('video_id',v);
  for (const v of ['',null,0,'2026-01-01','2026-02-29T00:00','2025-11-31T00:00:00Z',
    '2026-07-28T24:00','2026-01-01T03:65','2026-01-01T23:00+25:00']) rejects('captured_at',v);
  rejects('published_at','2024-01-32T09:01');
  rejects('result_id',34);
  assert.throws(()=>parseMetrics({...sample,published_at:'2026-12-16T02:00:00+01:00'}),
    e=>e.field==='captured_at');
  assert.throws(()=>parseMetrics([]),e=>e.field==='snapshot');
});

test('拒绝错误分组、百分数越界、分数带百分号和小数计数', () => {
  for (const v of [true,Infinity,['9'],{},'12,34','1234,567','1,,000','1e2','0xFF','12%',
    '10.1',-1,'9007199254740992']) rejects('views',v);
  for (const v of ['1.5',4.2]) rejects('orders',v);
  for (const v of ['%','3%%','-1%','100.01％',120]) rejects('retention_3s',v);
  rejects('blind_score_v0','45%');
  rejects('blind_score_v0',101);
  rejects('ad_cost',-0.1);
  rejects('product_clicks',0.3);
  assert.equal(parseMetrics({...sample,completion_rate:'100%'}).completion_rate,100);
});
