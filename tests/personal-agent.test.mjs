import test from 'node:test';
import assert from 'node:assert/strict';
import {openPersonalLedger} from '../companion/personal-ledger.mjs';
import {createPersonalAgent,runPersonalModel} from '../companion/personal-agent.mjs';

const owner='ou_fixture';
function buttonValue(card){
  const last=card.body.elements.at(-1);
  return (last.tag==='form'?last.elements.at(-1):last).behaviors[0].value;
}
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
    action_value:JSON.stringify(buttonValue(cards[idx-1]))});
  return {...agent,cards,calls,ledger,press,expire:()=>{now=31*60*1000}};
}

test('个人卡片只接受本人在原消息上的一次表单提交，追问延续原线程',async t=>{
  const f=fixture(t);
  const first=await f.welcome();
  const raw=f.press(1,'推荐有多少？');
  assert.equal(f.cards[0].body.elements.at(-1).elements[0].required,true);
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
  await f.handle(f.press(1));
  assert.equal(f.calls[0].module,'script');
  assert.match(f.calls[0].brief,/咖啡杯脚本/);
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

test('复用本机卡片连接，查作品不调用模型，工作台内容不混入下一轮模型对话',async t=>{
  const {connectPersonal,personalApp}=await import('../companion/feishu-session.mjs');
  const cards=[];
  let text,stopped=false;
  const ledger=openPersonalLedger(':memory:');
  const session=await connectPersonal({owner,open:()=>ledger,onError:assert.fail,
    readWorks:()=>[{id:'w',title:'本机测试作品',status:'draft'},{system_check:true,title:'排除系统任务'}],
    client:{status:async()=>({appId:personalApp,brand:'feishu',identities:{user:{openId:owner},bot:{available:true}}}),
      preflight:async key=>({status:key==='im.message.receive_v1'?'ready':'blocked'}),
      listen:async(key,fn)=>{assert.equal(key,'im.message.receive_v1');text=fn;return ()=>{stopped=true}},
      send:async data=>{cards.push(data.card);return 'm'+cards.length}}
  });
  await text({...message,content:'查看任务'});
  const token=buttonValue(cards[0]);
  await session.card({type:'card.action.trigger',operator_id:owner,message_id:'m1',action_tag:'button',action_value:token,form_value:{}});
  assert.equal(cards.length,2);
  assert.match(JSON.stringify(cards[1]),/本机测试作品/);
  assert.doesNotMatch(JSON.stringify(cards[1]),/排除系统任务/);
  assert.deepEqual(session.status(),{cards:true,text:true});
  session.close();assert.ok(stopped);
});

test('卡片独立按钮可查询本机，禁止伪造指令，输入框和按钮共用一次机会',async t=>{
 const f=fixture(t);
 await f.welcome();
 const card=f.cards[0];
 assert.equal(card.schema,'2.0');
 assert.ok(card.body.elements.at(-1).elements[0].max_length<=1000,'飞书表单输入上限为 1000 字，超过时整张表单可能不显示。');
 const choice=card.body.elements.at(-2).columns[0].elements[0].behaviors[0].value;
 const press={...f.press(1),action_name:'',form_value:undefined};
 assert.equal(await f.handle({...press,action_value:{...choice,shortcut:'删除任务'}}),null);
 await f.handle({...press,action_value:choice});
 assert.equal(f.calls[0].brief,'查看任务');
 assert.equal(await f.handle(f.press(1,'另一问')),null);
});
