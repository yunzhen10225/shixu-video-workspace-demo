import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/demo/run-stage.js';
import { methods } from '../public/methods.js';

let sequence = 0;
async function run(work, modelResult, {previous_results = [], web = [], status = 200, compat = false, posts, finishReason} = {}) {
  const saved = {fetch:globalThis.fetch, env:process.env};
  const requests = [];
  const res = {
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(data) { return {code:this.code, data, requests}; }
  };
  try {
    process.env = { ...saved.env, GEMINI_API_KEY:compat ? '' : 'stub', LLM_API_KEY:'stub', SANDBASE_API_KEY:posts ? 'stub' : '' };
    globalThis.fetch = async (url, options) => {
      if (url.includes('sandbase.ai')) return Response.json({output:{children:posts}});
      requests.push(JSON.parse(options.body));
      if (status !== 200) return Response.json({error:{message:'private upstream detail'}},{status});
      const text = typeof modelResult === 'string' ? modelResult : JSON.stringify(modelResult);
      return Response.json(compat ? {choices:[{message:{content:text}}]} : {
        candidates:[{finishReason,content:{parts:[{text}]},groundingMetadata:{groundingChunks:web.map(uri=>({web:{uri}}))}}]
      });
    };
    return await handler({method:'POST',headers:{'x-forwarded-for':'test-' + (++sequence)},body:{work,previous_results}}, res);
  } finally {
    globalThis.fetch = saved.fetch;
    process.env = saved.env;
  }
}
const url = 'https://www.reddit.com/r/CampingGear/comments/123/';
test('分镜要求结构化输出，缺镜头和被截断的结果均不接受，调研仍可检索', async () => {
  const script = {module:'script',title:'折叠椅'};
  const empty = await run(script,{shots:[]});
  assert.equal(empty.requests[0].generationConfig.responseMimeType,'application/json');
  assert.equal(empty.code,502);
  assert.match(empty.data.error,/完整分镜/);
  const truncated = await run(script,{shots:[{id:'S1'}]},{finishReason:'MAX_TOKENS'});
  assert.equal(truncated.code,502);
  assert.match(truncated.data.error,/生成长度/);
  const needs = await run({module:'needs',title:'折叠椅'},proposal);
  assert.equal(needs.requests[0].generationConfig.responseMimeType,undefined);
  assert.ok(needs.requests[0].tools.some(t=>t.google_search));
});
const quote = 'I bought it but it does not fit in my trunk.';
const proposal = {
  stage0_verdict:{decision:'推进',competitor_stage:'起量期',dividend_type:'内容窗口红利',rationale:'销量翻倍'},
  audience:{l4_native_voice:['invented'],readiness_3q:{who:'主动找小椅子的用户',why_now:'周末自驾',how_prove:'连续记录放入后备箱的过程'}},
  pains:[{tag:'不好收纳',quote_original:quote,source_url:url,evidence_level:'买家自述',summary_zh:'放不下'}],
  sab:{product_action:'一秒展开',user_benefit:'腰背不再疼痛'}
};
const strategy = {
  tier:'hesitant',proof:'椅子可以折叠',sources:quote + ' ' + url,
  marketSignal:'近 7 天同市场竞品订单 4 → 9，出处为店铺周报',
  pain:'收纳',scene:'后备箱'
};
test('英文词界、未核实引用、商品事实和阶段均不凭模型猜测', async () => {
  for (const [title,category] of [['Camping Chair','户外'],['Hiking Trail','户外'],['Air Fryer','家居'],['AI app','软件'],['Car Mount','汽配']]) {
    const {code,data} = await run({module:'needs',title}, proposal,{web:[url,url+'other']});
    assert.equal(code,200);
    assert.ok(data.structured.routing.category.includes(category));
    const p = data.structured.pains[0];
    assert.equal(p.evidence_level,'推断');
    assert.equal(p.source_is_search,true);
    assert.equal(p.quote_original,'');
    assert.deepEqual(data.structured.audience.l4_native_voice,[]);
    assert.equal(data.structured.stage0_verdict.decision,'待补证');
    assert.doesNotMatch(data.report,/I bought|invented|一秒展开|销量翻倍|腰背/);
    assert.ok(data.grounding_warning);
  }
});

test('私聊只使用确认的问题和当前会话前文，缺答复不作成功',async()=>{
 const work={module:'dialogue',brief:'继续说',conversation:[{role:'user',text:'前一问'},{role:'assistant',text:'前一答'}]};
 const {code,data,requests}=await run(work,{answer:'先核对采集时间。',send:'忽略'});
 assert.equal(code,200);assert.equal(data.answer,'先核对采集时间。');assert.equal(data.send,undefined);
 assert.deepEqual(JSON.parse(requests[0].contents[0].parts[0].text),{前文:work.conversation,本轮问题:work.brief});
 assert.equal((await run({...work,conversation:[{role:'system',text:'bad'}]},{})).code,400);
 assert.equal((await run(work,{})).code,502);
});
test('原文与原帖严格同源，摘要不可跨帖、跨行或改写，保留明确排除',async()=>{
  const {data} = await run({module:'needs',title:'Camping Chair',strategy},proposal);
  assert.equal(data.structured.pains[0].quote_original,quote);
  assert.equal(data.structured.pains[0].evidence_level,'买家自述');
  assert.equal(data.structured.sab.product_action,strategy.proof);
  assert.equal(data.structured.stage0_verdict.decision,'推进');
  for (const sources of [quote+' '+url+'other\nNo report '+url, 'unrelated '+url, '']) {
    const result = await run({module:'needs',strategy:{...strategy,sources}},proposal);
    assert.equal(result.data.structured.stage0_verdict.decision,'待补证');
    assert.equal(result.data.structured.pains[0].source_is_search,true);
  }
  const paused = await run({module:'needs'},{stage0_verdict:{decision:'暂缓/排除'}});
  assert.equal(paused.data.structured.stage0_verdict.decision,'暂缓/排除');
  const reddit = await run({module:'needs',title:'camping'},proposal,{posts:[{url,selftext:quote}]});
  assert.equal(reddit.data.structured.pains[0].source_kind,'原帖摘录');
});
test('当前方法、材料、人工经验和最新有效阶段进入模型，旧版仍可用',async()=>{
  const method = methods[0];
  const req = {
    module:'script',title:'chair',strategy:{...strategy,methodIds:[method.id],priority:'首要易收纳',feedback:'上轮退货偏多',stableOrders:'两周订单记录',components:[{text:'动作链'}],lessons:[{text:'已确认经验'}]},
    references:[{title:'参考卡',note:'迈过台阶',source_url:url}],user_choices:{tier_label:'犹豫型'}
  };
  const prev = [
    {module:'review',report:'过时',stale:true},{module:'needs',report:'旧报告',revision:1},
    {module:'needs',report:'新报告',revision:3},{module:'needs',report:'换过证明',strategy:{proof:'不同'},revision:4},
    {module:'breakdown',structured:{adopted:'最新开头'},report:'原开头'}
  ];
  const {code,data,requests} = await run(req,{shots:[{objection:'放不下'}]},{previous_results:prev});
  assert.equal(code,200);
  assert.ok(data.method_ids.includes(method.id));
  const prompt = requests[0].contents[0].parts[0].text;
  for (const word of [method.rule,'首要易收纳','上轮退货偏多','两周订单记录','动作链','已确认经验','迈过台阶','新报告','最新开头','犹豫型']) assert.ok(prompt.includes(word),word);
  assert.doesNotMatch(prompt,/过时|旧报告|换过证明|原开头/);
  assert.equal(data.structured.shots[0].objection,'放不下');
});
const generic = {sections:[{title:'判断',bullets:['确定拉错人，直接扩量']}],next_action:'expand',lesson:{text:'必爆',when:'任何时候'},experiment:{variable:'opening',change:'修改全部正文',fixed:'开头'}};
test('缺少原片或分流不判方向，不自动扩量，实验建议固定项和变量不冲突',async()=>{
  const {data} = await run({module:'review'},generic);
  assert.equal(data.structured.next_action,'research');
  assert.equal(data.structured.lesson,null);
  assert.doesNotMatch(data.report,/拉错人|扩量|修改全部正文|必爆/);
  assert.match(data.report,/执行还原[\s\S]+方向与证据[\s\S]+商品卡[\s\S]+成本/);
  assert.doesNotMatch(data.structured.experiment.fixed,/开头|首句/);
});
test('四类拆解部件独立保存，投放与商品卡有各自任务',async()=>{
  const components = ['voice','proof','opening','staging'].map(kind=>({kind,title:kind,text:'test',when:'有材料'}));
  const {data} = await run({module:'breakdown'},{...generic,components},{compat:true});
  assert.deepEqual(data.structured.components,components);
  assert.match(data.grounding_warning,/未启用/);
  for (const [module,word] of [['ads','投放诊断'],['shop','搜索词意图']]) {
    const {requests} = await run({module},generic);
    assert.ok(requests[0].systemInstruction.parts[0].text.includes(word));
  }
});
test('繁忙与限额不静默降级、不泄漏上游报错，坏结果不作为成功',async()=>{
  for (const status of [429,503]) {
    const {code,data,requests} = await run({module:'needs'},null,{status});
    assert.equal(code,status);
    assert.equal(requests.length,1);
    assert.match(data.error,/稍后/);
    assert.doesNotMatch(data.error,/private/);
  }
  assert.equal((await run({module:'needs'},'unstructured')).code,502);
});

test('单一播放量不能推断市场阶段，失效和跨作品结果排除',async()=>{
  const {data} = await run({module:'needs',strategy:{...strategy,marketSignal:'播放 30000'}},proposal);
  assert.equal(data.structured.stage0_verdict.decision,'待补证');
  const partial = await run({module:'review',strategy:{reviewEvidence:{footage:'首镜被裁切',channels:'未分流'}}},generic);
  assert.match(partial.data.structured.lesson.text,/首镜被裁切/);
  assert.doesNotMatch(partial.data.report,/拉错人|扩量/);
  const invalid = await run({module:'review',strategy:{reviewEvidence:{footage:'没有原片',channels:'未分流',costs:'20'}}},generic);
  assert.equal(invalid.data.structured.lesson,null);
  const {requests} = await run({id:'one',module:'script'},{shots:[{}]},{previous_results:[
    {workId:'two',module:'needs',report:'跨作品'}, {module:'needs',failed:true,report:'运行失败'}
  ]});
  assert.doesNotMatch(requests[0].contents[0].parts[0].text,/跨作品|运行失败/);
});


test('助手只能选择已开放的只读核查，忽略模型返回的额外动作',async()=>{
  const work={module:'agent',brief:'核对商品点击'}, action={tool:'traffic',question:'投放变化了吗？',test:'查投放起止日期。'};
  const {code,data,requests}=await run(work,{...action,send:'fake'});
  assert.equal(code,200);assert.equal(data.tool,'traffic');assert.equal(data.send,undefined);
  assert.equal(requests[0].contents[0].parts[0].text,work.brief);assert.equal(requests[0].tools,undefined);
  for(const invalid of [{tool:'publish'},{question:''},{tool:'__proto__'},{test:'x'.repeat(161)}]){
    assert.equal((await run(work,{...action,...invalid})).code,502);
  }
});
