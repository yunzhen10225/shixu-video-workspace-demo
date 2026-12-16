import test from 'node:test';
import assert from 'node:assert/strict';
import score from '../api/demo/score.js';
import endpoint from '../api/feishu/events.js';
import {parseBrief,excerpt} from '../public/brief.js';

test('同一次评分只调用一个模型，配置模型异常时不生成演示分数，超过每日限额不扣费',async t=>{
  const initial=process.env;
  process.env={GEMINI_API_KEY:'example-google',LLM_API_KEY:'example-other'};
  t.after(()=>{process.env=initial});
  let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({error:'private upstream'},{status:500})});
  for(let i=0;i<13;i++){
    let status;
    const result=await score({method:'POST',headers:{'x-forwarded-for':'test-score'},body:{script:'Show the folded chair and open it on a level surface.'}},
      {setHeader(){},status(code){status=code;return this},json(data){return data}});
    assert.equal(status,i===12?429:502);
    assert.equal(result.usageReceipt.status,i===12?'cancelled':'error');
    assert.equal(result.total,undefined);
    assert.doesNotMatch(JSON.stringify(result),/private upstream|example-google|example-other/);
  }
  assert.equal(calls,12);
});

test('未配置或未通过校验的飞书请求不得执行任务或发送消息',async t=>{
  const initial=process.env;
  process.env={};
  t.after(()=>{process.env=initial});
  const network=t.mock.method(globalThis,'fetch',()=>assert.fail('不应访问网络'));
  const req=()=>new Request('https://example.invalid/api/feishu/events',{method:'POST',body:'{"challenge":"forged"}'});
  assert.equal((await endpoint.fetch(req())).status,503);
  process.env={FEISHU_APP_ID:'cli_test',FEISHU_VERIFICATION_TOKEN:'example-verify',FEISHU_ENCRYPT_KEY:'example-key'};
  assert.equal((await endpoint.fetch(req())).status,401);
  assert.equal(network.mock.callCount(),0);
});

test('网页对话和飞书共享指令、产品需求和镜头摘要',()=>{
  const w=parseBrief('脚本 给日本用户展示 20 秒的登山杖握法','needs');
  assert.equal(w.module,'script');
  assert.equal(w.market,'日本');
  assert.equal(w.creative_requirements.max_duration_seconds,20);
  assert.equal(parseBrief('调研 美国宠物背包的需求').module,'needs');
  assert.equal(parseBrief('拆解 视频里先给细节再展示完整产品').module,'breakdown');
  assert.equal(parseBrief('复盘 两条商品视频的数据').module,'review');
  assert.throws(()=>parseBrief('脚本'));
  assert.match(excerpt({structured:{shots:[{visual:'收起手柄',voiceover:'Hold here'}]}}),/收起手柄.*Hold here/);
});
