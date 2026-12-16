import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runStage,webSources} from '../cloud/stage.mjs';
import {stagePayload,productLink} from '../companion/product-workflow.mjs';
import {parseProductRequest} from '../public/product-brief.js';
import {readFileSync} from 'node:fs';

const brief='新品：折叠宠物碗，美国 TikTok，先调研再写 15 秒英文脚本。商品页：https://example.com/shop 品牌标注。买家评论：https://example.com/reviews 买家说 folding one side is awkward';
const item={id:'work-unit-test',...parseProductRequest(brief)};
const search={data:[{data:{data:{web:[{url:'https://example.com/reviews',title:'评测',description:'a search snippet'},{url:'javascript:alert(0)'}]}}}]};
const env={SANDBASE_API_KEY:'test-secret'};
const model=structured=>Response.json({id:'chat-1234',usage:{total_tokens:700},choices:[{message:{content:JSON.stringify(structured)}}]});
test('飞书卡片只链接正式站，云端作品入口无需访问本机',()=>{
 assert.equal(productLink(item.id),'https://shixu-demo-live.vercel.app/?view=assistant&product=work-unit-test');
 for(const file of ['public/product-agent.js','api/agent.js','cloud/worker.mjs','cloud/stage.mjs','companion/product-workflow.mjs']){
   assert.doesNotMatch(readFileSync(new URL('../'+file,import.meta.url),'utf8'),/localhost|127\.0\.0\.1|:8765|openLocal/);
 }
});
test('个人任务从网页线索到脚本仅用一次搜索，保留调研、修订依据与真实用量',async()=>{
 assert.equal(webSources(search).length,1);
 const calls=[];
 const first=await runStage(stagePayload(item,'needs'),env,async(url,opts)=>{
   assert.equal(opts.redirect,'manual');
   assert.ok(url.startsWith('https://api.sandbase.ai/v1/'));
   calls.push(JSON.parse(opts.body));
   if(url.endsWith('/run'))return Response.json(search);
   return model({pains:[{tag:'省空间',evidence_level:'买家自述',source_url:'https://example.com/reviews',quote_original:'a search snippet'},
       {tag:'折叠不顺手',evidence_level:'买家自述',source_url:'https://example.com/reviews',quote_original:'folding one side is awkward'}],
       real_scenes:[{scene_name:'外出途中'}]});
 });
 assert.equal(first.usageReceipt.tokens,700);
 assert.equal(first.usageReceipt.search.count,1);
 assert.equal(first.structured.pains[0].quote_original,'');
 assert.equal(first.structured.pains[1].quote_original,'folding one side is awkward');
 const revision=stagePayload({...item,research:{...first,workId:item.id,id:'previous'},drafts:[{structured:{shots:[{voiceover:'prior line'}]}}]},'script','换个开头');
 await runStage(revision,env,async(url,opts)=>{
   calls.push(JSON.parse(opts.body));assert.ok(url.endsWith('chat/completions'));
   return model({shots:[{time_range:'0–3s',visual:'拿出碗',voiceover:'New line'}]});
 });
 assert.equal(calls.length,3);
 assert.match(calls[2].messages[1].content,/prior line/);
 assert.match(calls[2].messages[1].content,/外出途中/);
 assert.doesNotMatch(JSON.stringify(first),/test-secret/);
});
test('没有检索结果及随附材料时，不生成无依据的调研或脚本',async()=>{
 let calls=0;
 await assert.rejects(runStage(stagePayload({...item,brief:'新品：宠物碗'},'needs'),env,async()=>{
    calls++;return Response.json({data:[]})
 }),e=>e.receipt.search.count===0&&e.reason.includes('检索'));
 assert.equal(calls,1);
});
