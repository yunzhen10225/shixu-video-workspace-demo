import test from 'node:test';
import assert from 'node:assert/strict';
import {followups} from '../public/followup-data.js';

const start = Date.parse('2026-01-01T00:00:00Z');
const at = hours => start + hours * 3_600_000;
const time = hours => new Date(at(hours)).toISOString();
function snap(id, hours = 72, changes = {}) {
  return {id, work_id:'w', result_id:'r1', video_id:'17000000000000000001', account:'main',
    published_at:time(0), captured_at:time(hours), window_hours:999,
    traffic_source:'自然推荐', views:100, orders:null, ...changes};
}
function data(...snapshots) {
  return {works:[{id:'w',platform:'TikTok'}], results:[
    {id:'r2',workId:'w',module:'script'}, {id:'r1',workId:'w',module:'script',stale:true}
  ], snapshots};
}
const review = {id:'rr',workId:'w',module:'review',script_id:'r1',basis:{snapshot_id:'full'}};
const status = (state, hours = 100) => followups(state, at(hours)).map(row => row.status);

test('按每条视频最新的真实采集时刻判断，时钟过期不会把早期数据变成满期结果', () => {
  const state = data(snap('early',12), snap('newer',36,{published_at:'2026-01-01T08:00+08:00'}));
  const before = structuredClone(state);
  assert.deepEqual(status(state,71.999), ['waiting']);
  const [row] = followups(state,at(72));
  assert.deepEqual(row, {workId:'w',resultId:'r1',videoId:'17000000000000000001',platform:'TikTok',
    account:'main',snapshotId:'newer',dueAt:at(72),status:'due',reason:row.reason});
  assert.match(row.reason,/72/);
  assert.deepEqual(state,before);
  state.snapshots.push(snap('full'));
  assert.deepEqual(status(state,72),['ready']);
});

test('仅识别真实绑定的当前或归档脚本，排除演示、错误、未绑定与串作品快照', () => {
  const state = data(snap('snap-demo-04'),snap('snap-e2e-old'),snap('sim',72,{source:'模拟录入'}),
    snap('d',72,{demo:true}),snap('legacy',72,{source:'DEMO'}),snap('missing',72,{result_id:''}),
    snap('cross',72,{work_id:'other'}),snap('wrong',72,{result_id:'rr'}),snap('invalid',72,{result_id:'failed'}));
  state.works.push({id:'other'});
  state.results.push(review,{id:'failed',module:'script',workId:'w',failed:true});
  assert.deepEqual(followups(state,at(72)),[]);
  assert.deepEqual(followups({}),[]);
});

test('同版多条视频分别跟进，不合并不同账号、平台、发布时间或版本的冲突数据', () => {
  const state = data(snap('a'),snap('b',24,{video_id:'17000000000000000002'}));
  assert.deepEqual(status(state),['ready','due']);
  for (const change of [{account:'alt'},{platform:'Instagram'},{published_at:time(1)}]) {
    const [row] = followups(data(snap('old'),snap('new',90,change)), at(100));
    assert.equal(row.status,'check');
    assert.equal(row.snapshotId,'new');
  }
  assert.deepEqual(status(data(snap('a'),snap('b',72,{result_id:'r2'}))),['check','check']);
  assert.deepEqual(status(data(snap('a'),snap('a',72,{video_id:'different'}))),['check','check']);
});

test('不套用旧数据填空，未来、无效时间及未满足观察条件的记录不得进入复盘', () => {
  for (const change of [{published_at:null},{captured_at:time(120)},{captured_at:'2026-02-30T00:00:00Z'},
    {account:''},{traffic_source:'自然+付费'},{views:null},{views:0}]) {
    const [row] = followups(data(snap('old'),snap('new',84,change)),at(100));
    assert.equal(row.status,'check');
    assert.ok(row.reason);
    if (!change.published_at && 'published_at' in change) assert.equal(row.dueAt,null);
  }
});

test('复盘需明确引用本视频合格快照，其他视频、提前观察、错误或失效结果不算', () => {
  const state = data(snap('early',24),snap('full'),snap('latest',96),snap('other',72,{video_id:'other'}));
  for (const change of [{script_id:'r2'},{failed:true},{stale:true},{basis:{snapshot_id:'early'}},{workId:'different'}]) {
    state.results.push({...review,...change});
  }
  assert.deepEqual(status(state),['ready','ready']);
  state.results.push(review);
  assert.deepEqual(status(state),['reviewed','ready']);
  assert.equal(followups(state,at(100))[0].snapshotId,'latest');
});

test('已创建诊断任务不代表完成，独立诊断必须有匹配的原作和可用复盘结果', () => {
  const state = data(snap('full'));
  state.works.push({id:'child',parent_id:'w',source_snapshot:'full'});
  assert.deepEqual(status(state),['ready']);
  state.results.push({id:'r3',module:'review',workId:'child',status:'ready'});
  assert.deepEqual(status(state),['reviewed']);
  state.works[1].parent_id='wrong';
  assert.deepEqual(status(state),['ready']);
});

test('复测判断只覆盖对应的两条发布，不把整版其他视频一同标记复盘', () => {
  const state = data(snap('a'),snap('b',72,{video_id:'b',result_id:'r2'}),snap('c',72,{video_id:'c'}));
  state.materials=[{kind:'lesson',evidence:'comparison',verdict:'无法判断',work_id:'w',
    baseline_id:'r1', result_id:'r2',snapshot_ids:['a','b']}];
  assert.deepEqual(status(state),['reviewed','reviewed','ready']);
  state.materials[0].snapshot_ids.reverse();
  assert.deepEqual(status(state),['ready','ready','ready']);
});
