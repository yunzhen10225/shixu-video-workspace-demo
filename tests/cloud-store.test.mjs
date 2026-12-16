import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {cloudStore} from '../cloud/store.mjs';
import {createProductFlow} from '../companion/product-workflow.mjs';
import {createPersonalAgent} from '../companion/personal-agent.mjs';

function memory(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const sql={exec:(query,...args)=>db.prepare(query).all(...args)};
  return {open:()=>cloudStore(sql),sql};
}
const owner='ou_fixture';
const request={via:'feishu',requestId:'msg-product-1',actor:owner,thread:'test-thread',
  text:'新品：折叠水碗，面向美国 TikTok，先调研再写 15 秒英文脚本'};
const research={report:'买家调研样例',structured:{kind:'needs',pains:[{tag:'收纳'}],real_scenes:[{scene_name:'遛狗'}]}};
const script={report:'脚本样例',structured:{kind:'script',shots:[{time_range:'0–3s',visual:'展开碗',voiceover:'Need a bowl?'}]}};

test('云端记录同名编号按类型区分，更新保持建档时间，按作品读取最新结果',t=>{
  const {open}=memory(t);
  const {ops}=open();
  const w=ops.createWork({title:'样例',status:'ready',revision:9,id:'untrusted'});
  assert.match(w.id,/^work-[0-9a-f-]{36}$/);
  assert.equal(w.status,'draft');
  assert.equal(w.revision,1);
  const date='2025-12-01T00:00:00Z';
  ops.save('result',{id:w.id,workId:w.id,created_at:date,report:'旧稿'});
  ops.save('result',{id:'other',workId:'work-other',report:'其他作品'});
  ops.save('result',{id:'second',workId:w.id,created_at:date,report:'新稿'});
  const updated=ops.save('result',{id:w.id,workId:w.id,report:'已核对'});
  assert.equal(updated.created_at,date);
  assert.ok(Number.isFinite(Date.parse(updated.updated_at)));
  updated.report='未保存改动';
  const next=open().ops;
  assert.deepEqual(next.work(w.id),w);
  assert.deepEqual(next.results(w.id).map(r=>r.report),['新稿','已核对']);
  assert.equal(next.all('result')[0].id,'other');
  assert.equal(next.get('result','missing'),null);
});

test('云端飞书回调按本人、原消息、有效期领取一次，重建实例仍可去重',t=>{
  const {open,sql}=memory(t);
  const card={owner,token:'opaque-fixture',messageId:'om_card',expiresAt:2000,context:{round:1,notes:[0,false,null]}};
  const a=open().ledger;
  a.issue(card);
  const b=open().ledger;
  assert.notEqual(sql.exec('SELECT token_digest FROM sx_agent_cards')[0].token_digest,card.token);
  assert.throws(()=>b.issue({...card,owner:'ou_other'}),/重复/);
  for(const bad of [{owner:'ou_other'},{messageId:'wrong'},{token:'wrong'},{now:NaN},{now:2000}])
    assert.equal(b.claim({...card,now:1000,...bad}),null);
  assert.deepEqual(a.claim({...card,now:1999}),card.context);
  assert.equal(b.claim({...card,now:1999}),null);
  assert.equal(a.acceptMessage(card),true);
  assert.equal(b.acceptMessage(card),false);
  assert.equal(b.acceptMessage({...card,owner:'ou_other'}),true);
  assert.equal(b.acceptMessage({...card,owner:''}),false);
  a.log({owner,thread:'a',step:'提交',detail:card.context});
  a.log({owner,thread:'b',step:'另一轮',detail:false});
  a.log({owner:'ou_other',thread:'a',step:'其他用户',detail:null});
  b.log({owner,thread:'a',step:'完成',detail:0});
  const c=open().ledger;
  assert.deepEqual(c.history(owner,'a').map(r=>[r.step,r.detail]),[['提交',card.context],['完成',0]]);
  assert.deepEqual(c.history(owner,'b').map(r=>r.detail),[false]);
  assert.deepEqual(c.history('ou_other','a').map(r=>r.detail),[null]);
});

test('飞书确认、云端调研与脚本、网页改稿共用一件作品，重放不新增调用',async t=>{
  const {open}=memory(t);
  const cards=[],calls=[];
  const stage=async input=>{
    calls.push(input);
    return input.work.module==='needs'?research:script;
  };
  const connect=()=>{
    const {ops,ledger}=open();
    const products=createProductFlow(ops,{stage});
    const agent=createPersonalAgent({owner,ledger,products,send:async({card})=>{
      cards.push(card);return 'msg-card-'+cards.length;
    },run:async()=>{throw Error('新品不应进入普通问答');}});
    return {products,agent,ops};
  };
  const first=connect();
  const msg={type:'im.message.receive_v1',chat_type:'p2p',sender_type:'user',sender_id:owner,
    message_type:'text',content:request.text,message_id:request.requestId};
  await first.agent.handle(msg);
  assert.equal(await connect().agent.handle(msg),null);
  assert.equal(cards.length,1);
  assert.equal(calls.length,0);
  const button=cards[0].body.elements.at(-1);
  const action={type:'card.action.trigger',operator_id:owner,host:'im_message',message_id:'msg-card-1',
    action_tag:'button',action_name:'shixu_personal',form_value:'{}',action_value:button.behaviors[0].value};
  await Promise.all([first.agent.handle(action),connect().agent.handle(action)]);
  const page=connect();
  const list=page.products.list();
  assert.equal(list.length,1);
  const id=list[0].id;
  const item=page.products.get(id);
  assert.equal(item.phase,'done');
  assert.deepEqual(item.drafts[0].basis,[item.research.id]);
  assert.equal(page.ops.results(id).length,1);
  assert.equal(page.ops.work(id).status,'ready');
  assert.doesNotMatch(JSON.stringify(item),/ou_fixture|msg-card-|actorKey|requestKey/);
  const edit={id,via:'workbench',requestId:'web-edit-1',version:1,change:'首句改短'};
  await page.products.revise(edit).done;
  const reopened=connect();
  assert.equal(reopened.products.revise(edit).duplicate,true);
  const final=reopened.products.get(id);
  assert.deepEqual(final.drafts.map(d=>d.version),[1,2]);
  assert.deepEqual(final.drafts[1].basis,[item.research.id]);
  assert.deepEqual(calls.map(c=>c.work.module),['needs','script','script']);
  assert.equal(calls[2].previous_results[0].id,item.research.id);
  assert.equal(reopened.ops.all('activity').length,final.events.length);
});

test('调研完成后进程中断，新实例恢复时保留原证据，仅在确认后继续写稿',async t=>{
  const {open}=memory(t);
  const {ops}=open();
  let entered;
  const waiting=new Promise(resolve=>{entered=resolve});
  const initial=createProductFlow(ops,{stage:async input=>{
    if(input.work.module==='needs')return research;
    entered();return new Promise(()=>{});
  }});
  const initialJob=initial.begin(request);
  await waiting;
  const id=initialJob.item.id;
  const before=initial.get(id);
  assert.equal(before.phase,'script');
  const calls=[];
  const flow=createProductFlow(open().ops,{stage:async input=>{calls.push(input);return script}});
  flow.recover();
  assert.equal(flow.get(id).phase,'error');
  assert.equal(flow.begin(request).duplicate,true);
  assert.equal(calls.length,0);
  const done=await flow.revise({id,via:'feishu',requestId:'msg-resume',version:0}).done;
  assert.deepEqual(calls.map(c=>c.work.module),['script']);
  assert.equal(done.phase,'done');
  assert.deepEqual(done.drafts[0].basis,[before.research.id]);
});
