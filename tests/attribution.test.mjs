import test from 'node:test';
import assert from 'node:assert/strict';
import {compareOpenings, observation} from '../public/attribution.js';

function snap(id, hours=72, changes={}) {
  const start=Date.parse('2026-01-01T00:00:00Z');
  return {id:id+hours,work_id:'w',result_id:'r'+id,video_id:'post'+id,
    published_at:'2026-01-01T08:00:00+08:00',captured_at:new Date(start+hours*3600000).toISOString(),
    window_hours:999,account:'main',traffic_source:'自然推荐',views:500,product_clicks:0,...changes};
}
function variant(id, snapshots=[snap(id)]) {
  const hook='首句'+id;
  return {platform:'TikTok',work_id:'w',result_id:'r'+id,opening_segment:hook,snapshots,
    publication:{platform:'TikTok',video_id:'post'+id},
    script:{kind:'script',duration_seconds:15,hook_line:hook,hook_ab_variants:[id],shots:[
      {id:'S1',visual:'双手折椅',time_range:'0-3s',voiceover:hook,sfx:'现场声'},
      {id:'S2',visual:'装入袋中',time_range:'3-15s',voiceover:'共用正文'}]}};
}
function pair(b,a=[snap('A')]) {
  return compareOpenings({A:variant('A',a),B:variant('B',b)}).B;
}

test('单条观察依据实际时间，不要求内部 ID、商品点击或广告花费',()=>{
  const raw={published_at:'2026-01-01T08:00:00+08:00',captured_at:'2026-01-04T00:00:00Z',
    account:'demo-account',views:1,traffic_source:'广告'};
  assert.equal(observation(raw).ready,true);
  assert.equal(observation({...raw,traffic_source:'自然推荐'}).hours,72);
  assert.equal(observation(snap('A',71.99)).ready,false);
  for (const changes of [{demo:true},{source:'demo'},{account:' '},{account:'未知'},{views:0},
    {views:null},{views:'123'},{published_at:null},{published_at:'2026-02-30T00:00:00Z'},
    {captured_at:'2025-12-31T23:59:00Z'}]) {
    const result=observation({...raw,...changes});
    assert.equal(result.ready,false);
    assert.ok(result.reason);
  }
  for(const source of ['其他','未知','混合','自然和广告','自然+付费','自然推荐 / 搜索','广告，直播','mixed','organic & paid']) {
    assert.equal(observation({...raw,traffic_source:source}).ready,false,source);
  }
});

test('每版独立对照 A，优先满足条件且最接近 72 小时的历史整条记录',()=>{
  const A=variant('A',[snap('A',112),snap('A',90),snap('A',72,{orders:0,retention_3s:0})]);
  A.script.director_check_60={note:'旧版检查'};
  const B=variant('B',[snap('B',90),snap('B',72.5,{product_clicks:7}),snap('B',72,{product_clicks:null})]);
  const C=variant('C',[snap('C',112,{views:33})]);
  const result=compareOpenings({A,B,C});
  assert.deepEqual(Object.keys(result),['B','C']);
  assert.equal(result.B.status,'matched_window');
  assert.deepEqual(result.B.snapshot_ids,['A72','B72.5']);
  assert.equal(result.B.window_hours,72);
  assert.deepEqual(result.B.metrics.product_clicks,{A:0,B:7});
  assert.deepEqual(result.B.metrics.orders,{A:0,B:null});
  assert.deepEqual(result.B.metrics.retention_3s,{A:0,B:null});
  assert.deepEqual(result.B.metrics.completion_rate,{A:null,B:null});
  assert.deepEqual(result.C.snapshot_ids,['A112','C112']);
  assert.deepEqual(result.C.metrics.views,{A:500,B:33});
});

test('缺失版本、演示、串版、串账号、串视频及同版多视频不能混比',()=>{
  assert.equal(pair([]).status,'awaiting_snapshots');
  assert.equal(pair([snap('B',72,{demo:true})]).status,'awaiting_snapshots');
  for(const changes of [{work_id:'other'},{result_id:'rA'},{video_id:'postA'},{account:'another'},
    {traffic_source:'自然和付费'},{platform:'抖音'},{traffic_source:'广告'}]) {
    const result=pair([snap('B',72,changes)]);
    assert.equal(result.status,'mismatched_contexts');
    assert.deepEqual(result.metrics,{});
  }
  assert.match(pair([snap('B'),snap('B',80,{video_id:'later'})]).reason,/多条视频/);
  assert.equal(pair([snap('B'),snap('B',80,{video_id:'later',demo:true})]).status,'matched_window');
  assert.equal(pair([snap('B'),snap('B',80,{video_id:'later',result_id:'rX'})]).status,'matched_window');
});

test('两版均满 72 小时，实际时间差严格小于一小时，不补零、不跨窗口拼凑点击',()=>{
  assert.equal(pair([snap('B',71.99)]).status,'mismatched_windows');
  assert.equal(pair([snap('B',73.01)],[snap('A',72.01)]).status,'mismatched_windows');
  assert.equal(pair([snap('B',72.99)]).status,'matched_window');
  const incomplete=pair([snap('B',72,{product_clicks:null}),snap('B',75)]);
  assert.equal(incomplete.status,'missing_common_metrics');
  assert.deepEqual(incomplete.metrics,{});
  assert.equal(pair([snap('B',72,{views:0})]).status,'missing_common_metrics');
});

test('广告金额均已给出且金额相同才允许对照',()=>{
  const ad=(id,ad_cost)=>[snap(id,72,{traffic_source:'广告',ad_cost})];
  assert.equal(pair(ad('B',1),ad('A',1)).status,'matched_window');
  for(const cost of [null,undefined,2,-1]) assert.equal(pair(ad('B',cost),ad('A',1)).status,'mismatched_contexts');
  assert.equal(pair(ad('B',null),ad('A',null)).status,'mismatched_contexts');
});

test('仅首句可变化，改画面、时长、音效、共用口播均不可归为开头对照',()=>{
  for (const mutate of [
    b=>{b.shots[0].visual='不同画面';}, b=>{b.shots[0].sfx='不同声音';},
    b=>{b.shots[1].voiceover='改正文';}, b=>{b.shots[1].time_range='3-14s';},
    b=>{b.shots[0].voiceover='不同于开头';}, b=>{b.duration_seconds=16;}
  ]) {
    const B=variant('B');
    mutate(B.script);
    const result=compareOpenings({A:variant('A'),B}).B;
    assert.equal(result.status,'multiple_variables');
    assert.deepEqual(result.metrics,{});
  }
});
