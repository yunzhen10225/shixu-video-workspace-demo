import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createProductFlow,stagePayload} from '../companion/product-workflow.mjs';
import {productEndpoint} from '../companion/product-endpoint.mjs';
import {stagePrompt} from '../companion/product-stage.mjs';

const request={via:'feishu',text:'新品：折叠犬碗，面向美国 TikTok，调研后写15秒脚本',requestId:'msg-123',actor:'private-owner',thread:'private-thread'};
const needs={report:'资料原文',structured:{kind:'needs',pains:[{tag:'占地方',summary_zh:'携带不便'}],real_scenes:[{scene_name:'公园喂水'}]}};
const script={report:'分镜',structured:{kind:'script',shots:[{time_range:'0–3s',visual:'拿出水碗',voiceover:'Taking the big bowl?'}]}};
function fixture(route=kind=>kind==='needs'?needs:script){
 const data=new Map(),calls=[];
 const ops={
   get:(kind,id)=>structuredClone(data.get(kind+id)),
   save(kind,item){data.set(kind+item.id,structuredClone(item));return item},
   all(kind){return [...data].filter(([k])=>k.startsWith(kind)).map(([k,x])=>structuredClone(x))},
   work:id=>ops.get('work',id),results:id=>ops.all('result').filter(r=>r.workId===id),
   createWork(input){return ops.save('work',{id:'work-'+data.size,revision:1,...input})},
   audit(){}
 };
 const flow=createProductFlow(ops,{stage:async input=>{
    calls.push(input);return route(input.work.module,calls.length);
 }});
 return {ops,flow,calls};
}
test('飞书和网页都以同一作品的调研为脚本依据，不能提前放行到制作',async()=>{
 const {ops,flow,calls}=fixture();
 const job=flow.begin(request);
 assert.equal(flow.begin(request).duplicate,true);
 const item=await job.done;
 assert.deepEqual(calls.map(c=>c.work.module),['needs','script']);
 assert.equal(calls[1].work.id,item.id);
 assert.equal(calls[1].previous_results[0].id,item.research.id);
 assert.match(stagePrompt(calls[1],{text:'方法'}),/公园喂水/);
 assert.equal(item.drafts[0].workId,item.id);
 assert.deepEqual(item.drafts[0].basis,[item.research.id]);
 assert.equal(item.drafts[0].exploratory,true);
 assert.equal(ops.work(item.id).module,'needs');
 assert.equal(ops.results(item.id).length,1);
 assert.equal(flow.list().length,1);
 assert.doesNotMatch(JSON.stringify(item),/private-|requestKey|actorKey|msg-123/);
 const action={id:item.id,requestId:'msg-234',via:'workbench',version:1,change:'改短首句'};
 const updated=await flow.revise(action).done;
 assert.equal(updated.drafts.length,2);
 assert.equal(updated.research.id,item.research.id);
 assert.equal(calls.length,3);
 assert.match(calls[2].work.brief,/改短首句/);
 assert.deepEqual(calls[2].work.prior_draft,script.structured);
 assert.equal(updated.events.filter(e=>e.label==='修改脚本要求').at(-1).who,'工作台');
 assert.throws(()=>flow.revise({...action,requestId:'msg-345'}),/状态已变化/);
 assert.throws(()=>stagePayload({...item,id:'work-other'},'script'),/缺少本作品/);
});
test('卡片提交与发卡共用消息号，首次继续可执行，重复提交只记一次',async()=>{
 const {flow,calls}=fixture((kind,n)=>n===1?null:kind==='needs'?needs:script);
 const item=await flow.begin(request,async phase=>'outbound-'+phase).done;
 assert.equal(item.phase,'error');
 assert.equal(item.research,null);
 assert.equal(calls.length,1);
 const action={via:'feishu',id:item.id,requestId:'outbound-result',version:0};
 const resume=flow.revise(action);
 assert.equal(resume.duplicate,false);
 assert.equal(flow.revise(action).duplicate,true);
 assert.equal((await resume.done).phase,'done');
 assert.equal(flow.revise(action).duplicate,true);
 assert.deepEqual(calls.map(c=>c.work.module),['needs','needs','script']);
 assert.equal(flow.list().length,1);
});
test('写稿失败沿用原调研，不重复调研，原作品变更后拒绝旧卡片',async()=>{
 const {flow,calls,ops}=fixture((kind,n)=>n===2?{}:kind==='needs'?needs:script);
 const item=await flow.begin(request).done;
 assert.equal(item.phase,'error');
 const action={via:'feishu',id:item.id,requestId:'old-card',version:0};
 const finished=await flow.revise(action).done;
 assert.equal(finished.research.id,item.research.id);
 assert.deepEqual(calls.map(c=>c.work.module),['needs','script','script']);
 ops.save('work',{...ops.work(item.id),revision:2});
 assert.equal(flow.get(item.id).stale,true);
 assert.throws(()=>flow.revise({...action,version:1,change:'换个开头'}),/作品或调研已更新/);
});
test('仅授权的工作台可读取新品，写入需要明确确认，其他来源不开放',async()=>{
 const {flow}=fixture();
 const origin='http://127.0.0.1:8765';
 const visit=(from,method='GET',extra={},input={})=>{
   const req={headers:{origin:from,...extra},method};
   const res={setHeader(){},writeHead(){},end(){}};
   return productEndpoint({req,res,products:flow,url:new URL('http://127.0.0.1:8765/api/agent-products'),body:()=>input,json:(_,data,status=200)=>status});
 };
 const header={'x-video-ops':'1'};
 assert.equal(await visit('https://unrelated.example','GET',header),403);
 assert.equal(await visit('https://shixu-demo-live.vercel.app','GET',header),403);
 assert.equal(await visit(origin),403);
 assert.equal(await visit(origin,'GET',header),200);
 assert.equal(await visit(origin,'POST',header,request),400);
 assert.equal(await visit(origin,'POST',header,{...request,confirmed:true}),202);
 assert.equal(flow.list()[0].via,'workbench');
});

test('公开版通过本机确认页交接，正文不放进查询参数',async()=>{
 const previous=globalThis.location;
 try{
   globalThis.location=new URL('https://shixu-demo-live.vercel.app/?view=assistant');
   const {personalPlan}=await import('../public/product-agent.js');
   const text=request.text+'\nhttps://example.com/?ref=a&x=2';
   const url=new URL(personalPlan(text));
   assert.equal(url.origin,'http://127.0.0.1:8765');
   assert.equal(url.search,'?view=assistant');
   assert.equal(new URLSearchParams(url.hash.slice(1)).get('brief'),text);
 }finally{if(previous===undefined)delete globalThis.location;else globalThis.location=previous}
});
