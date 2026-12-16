import test from 'node:test';
import assert from 'node:assert/strict';
import {editScript,experiments,matched,prepare,snapshot,updateDesk} from '../public/flow.js';
import {logDesk,timeline} from '../public/process-log.js';

function setup(){
  const strategy={pain:'撤营时不好装回去',tier:'hesitant',scene:'停车场',priority:'收拢后装袋',sources:'实地观察记录',marketSignal:'现场同类产品演示记录',proof:'同款有提袋',decision:'推进',round:'1',methodIds:['M086']};
  const w={id:'one',title:'折叠椅',product_workflow:true,revision:1,research_approved:true,strategy,module:'script',status:'ready'};
  const script={id:'s1',module:'script',workId:w.id,revision:1,report:'Old hook',structured:{kind:'script',language:'en-US',duration_seconds:12,
    hook_line:'Old hook',shots:[{id:'S1',time_range:'0-3s',voiceover:'Old hook',visual:'露营椅和袋子'},{id:'S2',time_range:'3-12s',voiceover:'Put it in the bag.',visual:'椅子装入袋中',visible_result:'椅子进入袋子'}]}};
  const state={works:[w],results:[script],snapshots:[],assets:[]};
  return {state,w,script};
}
const captured={video_id:'post-1',published_at:'2026-01-01T00:00:00Z',captured_at:'2026-01-04T00:00:00Z',result_id:'s1',views:38};

const withContext={...captured,account:'shop',traffic_source:'自然推荐',product_clicks:4};
test('对照记录锁定当时使用的两张快照，后续改稿或录入不得覆盖；反例随复用传递',()=>{
  const {state,w,script}=setup();w.platform='TikTok';
  const v2=editScript(state,w,{result_id:script.id,hook_line:'Tired of packing?',reason:'收纳问题有助于点击',metric:'商品点击率'});
  const a=snapshot(state,withContext),b=snapshot(state,{...withContext,video_id:'post-2',result_id:v2.id,product_clicks:0});
  state.snapshots.push(a,b);
  const action={action:'study',id:w.id,side:'B',result_id:v2.id,pair:[a.id,b.id].join('/'),
    text:'固定时间后再测',when:'同款椅子收纳',title:'开头对照',source:'核对两条开头口播',exception:'两版发布时间不同',verdict:'与预期相反'};
  assert.throws(()=>updateDesk(state,{...action,pair:'wrong'}),/变化/);
  const study=updateDesk(state,action);logDesk(state,action,study);
  assert.throws(()=>updateDesk(state,action),/已有/);
  const frozen=structuredClone(study);
  state.snapshots.unshift(snapshot(state,{...withContext,captured_at:'2026-01-08T00:00:00Z',product_clicks:20}));
  assert.match(study.observed,/0\.00%/);
  assert.equal(study.metric,'商品点击率');
  assert.deepEqual(study.snapshot_ids,[a.id,b.id]);
  const plan={id:w.id,action:'branch',strategy:{...w.strategy,pain:'清洁问题'},materialIds:[study.id]};
  const target=updateDesk(state,plan);logDesk(state,plan,target);
  assert.equal(target.product_id,w.id);
  assert.match(target.strategy.lessons[0].status,/与预期相反/);
  assert.equal(target.strategy.lessons[0].exception,'两版发布时间不同');
  assert.equal(target.strategy.reviewSnapshot,undefined);
  assert.equal(timeline(state,w).filter(e=>e.linked_work===target.id).length,2);
  assert.deepEqual(study,frozen);
});
test('多条发布数据复盘要按指定快照取数，不自动取最新，也不串到下一版',()=>{
  const {state,w,script}=setup();
  const other=snapshot(state,{...withContext,video_id:'post-3',product_clicks:8});
  const original=snapshot(state,withContext);
  state.snapshots=[other,original];w.module='review';
  assert.doesNotMatch(prepare(state,w).work.brief,/post-/);
  const payload={id:w.id,action:'feedback',result_id:script.id,snapshot_id:original.id,reviewEvidence:{footage:'有画面对照'}};
  assert.throws(()=>updateDesk(state,{...payload,snapshot_id:'unknown'}),/不符/);
  const result=updateDesk(state,payload);logDesk(state,payload,result);
  const brief=prepare(state,w).work.brief;
  assert.match(brief,/post-1/);assert.doesNotMatch(brief,/post-3/);
  assert.equal(state.process_events[0].snapshot_id,original.id);
  const later=editScript(state,w,{result_id:script.id,hook_line:'See it fold?'});
  assert.equal(w.strategy.reviewSnapshot,undefined);
  assert.equal(matched(state,w,later).length,0);
  assert.equal(timeline(state,w).filter(e=>e.output_id===later.id).length,1);
  assert(!JSON.stringify(prepare(state,w)).includes('process_events'));
});
test('人工观察只记一次，拒绝把对旧稿的观察错记到新版或提前归因',()=>{
  const {state,w,script}=setup();
  const input={id:w.id,action:'observe',result_id:script.id,fact:'顾客问收纳袋宽度',source:'第 3 条评论',next:'单独展示袋口'};
  logDesk(state,input,updateDesk(state,input));
  assert.equal(state.process_events.length,1);
  assert.match(state.process_events[0].notes.join(' '),/暂不归因/);
  assert.equal(state.materials.length,0);
  editScript(state,w,{result_id:script.id,hook_line:'Fold in one step?'});
  assert.throws(()=>updateDesk(state,input),/更新/);
  assert.doesNotMatch(JSON.stringify(prepare(state,w)),/第 3 条评论/);
});
test('旧数据仅展示已有记录，不虚构原始决策、人员或没有保存的时间',()=>{
  const {state,w}=setup();
  const old=timeline(state,w);
  assert.equal(old.length,1);assert.equal(old[0].actor,'历史记录');
  assert.equal(old[0].at,undefined);assert(!state.process_events);
});
test('同版多视频先选定来源，未记录改稿预期不能事后声称与预期一致',()=>{
  const {state,w,script}=setup();w.platform='TikTok';
  const b=editScript(state,w,{result_id:script.id,hook_line:'See it fold?'});
  for(const [id,video_id] of [[script.id,'post-a'],[script.id,'post-b'],[b.id,'post-c']]){
    state.snapshots.unshift(snapshot(state,{...withContext,result_id:id,video_id}));
  }
  const read=()=>experiments(state,w,'opening-tests')[0].comparisons.B;
  assert.equal(read().status,'mismatched_contexts');
  assert.throws(()=>updateDesk(state,{id:w.id,action:'pickVideo',result_id:script.id,video_id:'post-c'}));
  updateDesk(state,{id:w.id,action:'pickVideo',result_id:script.id,video_id:'post-a'});
  assert.equal(read().status,'matched_window');
  assert.equal(read().snapshot_ids[0],state.snapshots[2].id);
  const form={action:'study',id:w.id,side:'B',result_id:b.id,pair:read().snapshot_ids.join('/'),title:'改首句',when:'椅子',
    source:'核对原片前两秒',text:'保持发稿时段',exception:'人群不同',verdict:'与预期一致'};
  assert.throws(()=>updateDesk(state,form),/没有记录改稿预期/);
  assert.equal(updateDesk(state,{...form,verdict:'无法判断'}).verdict,'无法判断');
});
