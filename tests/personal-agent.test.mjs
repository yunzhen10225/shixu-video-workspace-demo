import test from 'node:test';
import assert from 'node:assert/strict';
import {openPersonalLedger} from '../companion/personal-ledger.mjs';
import {createPersonalAgent,runPersonalModel} from '../companion/personal-agent.mjs';

const owner='ou_fixture';
const message={type:'im.message.receive_v1',chat_type:'p2p',sender_type:'user',sender_id:owner,message_type:'text',content:'想写一条咖啡杯脚本',message_id:'im_a'};
function fixture(t,run){
  const ledger=openPersonalLedger(':memory:');
  t.after(()=>ledger.close());
  const cards=[],calls=[];
  let now=0;
  const agent=createPersonalAgent({ledger,owner,clock:()=>now,
    send:async data=>{assert.equal(data.owner,owner);cards.push(data.card);return 'msg_'+cards.length},
    run:async work=>{calls.push(work);return run?run(work):{model:'fixture',answer:'仅凭播放无法判断推荐。',receipt:'receipt_1'}}
  });
  const press=(idx,question='')=>({type:'card.action.trigger',operator_id:owner,host:'im_message',message_id:'msg_'+idx,
    action_tag:'button',action_name:'shixu_personal',form_value:JSON.stringify({question}),
    action_value:JSON.stringify(cards[idx-1].elements.at(-1).elements.at(-1).actions[0].value)});
  return {...agent,cards,calls,ledger,press,expire:()=>{now=31*60*1000}};
}

test('个人卡片只接受本人在原消息上的一次表单提交，追问延续原线程',async t=>{
  const f=fixture(t);
  const first=await f.welcome();
  const raw=f.press(1,'推荐有多少？');
  assert.equal(f.cards[0].elements.at(-1).elements[0].required,true);
  for(const changed of [{operator_id:'ou_other'},{host:'doc'},{action_value:'{}'},{message_id:'im_other'},{action_name:'other'},{form_value:'[]'}])
    assert.equal(await f.handle({...raw,...changed}),null);
  assert.equal(f.calls.length,0);
  const [second,repeat]=await Promise.all([f.handle(raw),f.handle(raw)]);
  assert.equal(repeat,null);
  assert.equal(second.thread,first.thread);
  assert.equal(second.round,2);
  assert.equal(f.calls[0].brief,'推荐有多少？');
  assert.match(JSON.stringify(f.cards[1]),/仅凭播放/);
  await f.handle(f.press(2,'接下来查什么？'));
  assert.deepEqual(f.calls[1].conversation,[{role:'user',text:'推荐有多少？'},{role:'assistant',text:'仅凭播放无法判断推荐。'}]);
  assert.equal(f.ledger.history(owner,first.thread).filter(x=>x.detail.receipt==='receipt_1').length,2);
  f.expire();
  assert.equal(await f.handle(f.press(3,'过期')),null);
  assert.equal(f.calls.length,2);
});

test('群聊、机器人和其他人均不触发，私聊需明确确认才生成脚本',async t=>{
  const f=fixture(t);
  for(const changes of [{chat_type:'group'},{sender_id:'ou_other'},{sender_type:'app'},{message_type:'file'}])
    assert.equal(await f.handle({...message,...changes}),null);
  await f.handle(message);
  assert.equal(await f.handle(message),null);
  assert.equal(f.calls.length,0);
  assert.equal(f.cards.length,1);
  await f.handle(f.press(1,'节奏慢一点'));
  assert.equal(f.calls[0].module,'script');
  assert.match(f.calls[0].brief,/咖啡杯脚本\n节奏慢一点/);
});

test('空表单不调用模型，额度不足不重试，失败记录不放入下轮',async t=>{
  const f=fixture(t,()=>{throw new Error('failed',{cause:{code:429}})});
  await f.welcome();
  await f.handle(f.press(1));
  assert.equal(f.calls.length,0);
  await f.handle(f.press(2,'帮我看看'));
  assert.equal(f.calls.length,1);
  assert.match(JSON.stringify(f.cards[2]),/额度不足/);
  await f.handle(f.press(3,'另一问'));
  assert.deepEqual(f.calls[1].conversation,[]);
});

test('发往模型的请求只包含已确认的问题和对话，回执与模型能追溯',async()=>{
  const work={module:'dialogue',brief:'怎么改？',conversation:[]};
  const result=await runPersonalModel(work,async(url,req)=>{
    assert.equal(url,'https://shixu-demo-live.vercel.app/api/demo/run-stage');
    assert.deepEqual(JSON.parse(req.body),{work});
    return Response.json({answer:'请补充开头。',model:'fixture',usageReceipt:{id:'receipt',tokens:4}});
  });
  assert.deepEqual(result,{answer:'请补充开头。',model:'fixture',tokens:4,receipt:'receipt'});
});
