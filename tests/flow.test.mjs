import test from 'node:test';
import assert from 'node:assert/strict';
import {active,checks,editScript,experiments,matched,prepare,runIssue,snapshot,updateDesk} from '../public/flow.js';
import handler from '../api/demo/run-stage.js';

function setup(){
  const strategy={pain:'撤营时不好装回去',tier:'hesitant',scene:'停车场',priority:'收拢后装袋',sources:'实地观察记录',marketSignal:'现场同类产品演示记录',proof:'同款有提袋',decision:'推进',round:'1',methodIds:['M086']};
  const w={id:'one',title:'折叠椅',product_workflow:true,revision:1,research_approved:true,strategy,module:'script',status:'ready'};
  const script={id:'s1',module:'script',workId:w.id,revision:1,report:'Old hook',structured:{kind:'script',language:'en-US',duration_seconds:12,
    hook_line:'Old hook',shots:[{id:'S1',time_range:'0-3s',voiceover:'Old hook',visual:'露营椅和袋子'},{id:'S2',time_range:'3-12s',voiceover:'Put it in the bag.',visual:'椅子装入袋中',visible_result:'椅子进入袋子'}]}};
  const state={works:[w],results:[script],snapshots:[],assets:[]};
  return {state,w,script};
}
const captured={video_id:'post-1',published_at:'2026-01-01T00:00:00Z',captured_at:'2026-01-04T00:00:00Z',result_id:'s1',views:38};
test('换首句会归档制作单和复盘，保留正文、画面与各自的发布数据',()=>{
  const {state,w,script}=setup();
  const old=structuredClone(script.structured);
  state.results.unshift({id:'p1',workId:w.id,module:'production'},{id:'r1',workId:w.id,module:'review'});
  state.snapshots.push(snapshot(state,captured));
  w.strategy.reviewEvidence={footage:'第一版已核片'};
  const b=editScript(state,w,{hook_line:'See the bag?',result_id:script.id});
  assert.deepEqual(script.structured,old);
  assert.deepEqual(b.structured.shots[1],old.shots[1]);
  assert.equal(b.structured.shots[0].visual,old.shots[0].visual);
  assert.equal(b.structured.shots[0].voiceover,'See the bag?');
  assert.match(b.report,/See the bag/);
  assert.doesNotMatch(b.report,/Old hook/);
  assert.ok(!active(state,w,'production')&&!active(state,w,'review'));
  assert.ok(!w.strategy.reviewEvidence);
  assert.equal(matched(state,w,b).length,0);
  assert.equal(experiments(state,w,'opening-tests')[0].variants.A.snapshots.length,1);
  assert.throws(()=>editScript(state,w,{result_id:script.id,hook_line:'Wrong version'}));
  assert.throws(()=>snapshot(state,{...captured,result_id:b.id}),/其他版本/);
  w.module='production';
  assert.equal(prepare(state,w).previous_results.find(r=>r.module==='script').id,b.id);
});
test('同商品另开动机时保留商品事实，独立选择方法与证据，不能继承成绩',()=>{
  const {state,w,script}=setup();
  state.snapshots.push(snapshot(state,captured));
  const second=updateDesk(state,{action:'branch',id:w.id,strategy:{...w.strategy,pain:'长途携带',priority:'先看提袋',methodIds:['M012']}});
  assert.equal(second.product_id,w.id);
  assert.equal(active(state,w,'script'),script);
  assert.equal(active(state,second,'script'),undefined);
  assert.equal(matched(state,second,script).length,0);
  assert.equal(prepare(state,second).work.strategy.methodIds[0],'M012');
  assert.equal(prepare(state,w).work.strategy.methodIds[0],'M086');
  assert.throws(()=>updateDesk(state,{action:'branch',id:w.id,strategy:{...w.strategy,round:'3',feedback:'有订单',stableOrders:'未知'}}),/订单/);
});
test('待补证、暂缓、未知事实不可生成产品脚本，超速稿不可转入制作',()=>{
  const {state,w,script}=setup();
  for(const s of [{decision:'暂缓/排除'},{sources:'待补证'},{proof:'未知'},{marketSignal:''}]){
    assert.ok(runIssue(state,{...w,strategy:{...w.strategy,...s}},'script'));
  }
  assert.equal(runIssue(state,w,'script'),'');
  assert.equal(runIssue(state,w,'production'),'');
  script.structured.shots[1].voiceover='Too fast. '.repeat(30);
  assert.ok(runIssue(state,w,'production'));
  assert.equal(checks(state,w,'script').can_advance,false);
});
test('云端公开入口也校验产品立项与制作条件，拒绝请求时不调用模型',async()=>{
  const {w}=setup();
  const res={setHeader(){},status(code){this.code=code;return this;},json(body){return {code:this.code,body};}};
  for(const module of ['script','production']){
    const response=await handler({method:'POST',headers:{},body:{work:{...w,module,research_approved:false}}},res);
    assert.equal(response.code,409);
  }
});
test('发布时长只按实际时间计算，没填指标不能补零或从标题关联',()=>{
  const {state,w,script}=setup();
  state.snapshots.push(snapshot(state,{...captured,result_id:null,video_id:w.title}));
  assert.equal(matched(state,w,script).length,0);
  const snap=snapshot(state,captured);
  assert.equal(snap.window_hours,72);
  assert.equal(snap.product_clicks,null);
  assert.equal(snapshot(state,{...captured,published_at:null}).window_hours,null);
  assert.throws(()=>snapshot(state,{...captured,retention_3s:200}));
  assert.throws(()=>snapshot(state,{...captured,views:'许多'}));
});
test('复盘返修会带入当版的复盘结论，已停用素材不可复用',()=>{
  const {state,w}=setup();
  state.assets.push({id:'a',title:'有效卡'},{id:'b',use_status:'rejected',title:'停用卡'});
  w.asset_ids=['a','b'];
  state.results.unshift({id:'r1',workId:w.id,module:'review',report:'看清如何入袋'});
  const body=prepare(state,w);
  assert.deepEqual(body.work.references.map(a=>a.title),['有效卡']);
  assert.equal(body.previous_results.find(r=>r.module==='review').report,'看清如何入袋');
  assert.throws(()=>updateDesk(state,{id:w.id,action:'collect',kind:'lesson',title:'过早',when:'所有',text:'假设',source:'复盘',exception:'空'}));
});
