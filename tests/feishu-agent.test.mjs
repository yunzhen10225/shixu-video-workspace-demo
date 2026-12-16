import test from 'node:test';
import assert from 'node:assert/strict';
import {handleFeishu} from '../lib/feishu-agent.mjs';
import {monthNow} from '../lib/center.mjs';

const message = {
  kind:'message', eventId:'evt-private', openId:'ou_first', tenantKey:'tenant-private',
  messageId:'om_private', text:'脚本 美区登山杖 12 秒演示'
};
const active = {enabled:true, holdFen:30, points:4};
function sample() {
  const env = {
    FEISHU_APP_ID:'cli_example', FEISHU_APP_SECRET:'test-secret', FEISHU_VERIFICATION_TOKEN:'test-verify',
    FEISHU_ENCRYPT_KEY:'test-encrypt', FEISHU_TENANT_KEY:message.tenantKey,
    SHIXU_FEISHU_MEMBERS:JSON.stringify({ou_first:'staff', ou_other:'staff', ou_admin:'admin'}),
    SHIXU_REDIS_URL:'https://redis.example.invalid', SHIXU_REDIS_TOKEN:'test-redis',
    SHIXU_ADMIN_TOKEN:'admin-token-for-offline-test', GEMINI_API_KEY:'test-offline'
  };
  const entries = {settings:{members:{staff:12}, budgetFen:100, services:{
    stage:{...active}, frame:{...active}, score:{...active}
  }}, months:{}};
  const backend = new Map([['shixu:v1:ledger', JSON.stringify(entries)]]);
  const read = () => JSON.parse(backend.get('shixu:v1:ledger'));
  const edit = fn => {
    const ledger = read();
    fn(ledger.settings);
    backend.set('shixu:v1:ledger', JSON.stringify(ledger));
  };
  const cards = [], calls = [], requests = [];
  let beforeRead = () => {};
  const fetcher = async (url, init) => {
    assert.equal(url, env.SHIXU_REDIS_URL);
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.Authorization, 'Bearer ' + env.SHIXU_REDIS_TOKEN);
    assert(init.signal instanceof AbortSignal);
    const args = JSON.parse(init.body);
    requests.push(args);
    let result = null;
    if (args[0] === 'GET') {
      if (args[1] === 'shixu:v1:ledger') beforeRead();
      result = backend.get(args[1]) ?? null;
    } else if (args[0] === 'SET') {
      const [,key,value,nx,ex,seconds] = args;
      assert.equal(nx, 'NX');
      assert.equal(ex, 'EX');
      assert.equal(seconds, key.includes(':message:') ? 86400 : 1800);
      if (!backend.has(key)) {
        backend.set(key,value);
        result = 'OK';
      }
    } else {
      assert.equal(args[0], 'EVAL');
      const [,,,key,before,after] = args;
      result = backend.get(key) === before ? 1 : 0;
      if (result) backend.set(key, after);
    }
    return {ok:true, json:async () => ({result})};
  };
  const send = async ({openId, card, uuid, fetcher:passed}) => {
    assert.equal(openId, message.openId);
    assert.equal(passed, fetcher);
    assert(uuid.length <= 50);
    assert(!cards.some(c => c.uuid === uuid));
    const serialized = JSON.stringify(card);
    assert(Buffer.byteLength(serialized) <= 30 * 1024);
    assert(!/test-secret|test-verify|test-encrypt|test-redis|test-offline|ou_first|tenant-private|evt-private|om_private/.test(serialized));
    const id = 'om_card_' + (cards.length + 1);
    const texts = card.elements.filter(e => e.tag === 'div');
    assert(texts.every(e => e.text.tag === 'plain_text'));
    const form = card.elements.find(e => e.tag === 'form');
    const submit = form?.elements.find(e => e.tag === 'action').actions[0];
    if (form) {
      assert.equal(form.elements[0].name,'extra');
      assert.equal(submit.name,'submit');
      assert.equal(submit.action_type,'form_submit');
      assert.deepEqual(Object.keys(submit.value).sort(), ['op','ticket']);
      assert.match(submit.value.ticket,/^[0-9a-f]{64}$/);
    }
    cards.push({id, uuid, title:card.header.title.content, text:texts.map(e => e.text.content).join(''), action:submit?.value});
    return id;
  };
  const handler = async (req, res) => {
    calls.push(req.body.work);
    const shots = Array.from({length:9}, (_, i) => ({
      visual:'商品展示'.repeat(180), time_range:i+'s', voiceover:'台词第'+(i+1)+'段', visible_result:'可见证据'
    }));
    const structured = req.body.work.module === 'script' ? {
      shots, hook_line:'独立开场', cta_line:'独立结尾',
      hook_ab_variants:[{label:'开头 A', hook_line:'雨后容易滑？'}, {label:'开头 B', hook_line:'如何下坡？'}]
    } : {};
    res.status(200).json({structured, model:'offline', report:'调研结果', usage:{totalTokenCount:124}});
  };
  const handle = (event, overrides) => handleFeishu(event, {env, send, fetcher, handler, ...overrides});
  const action = (card = cards.at(-1), form = {}) => ({
    kind:'action', tenantKey:message.tenantKey, openId:message.openId, eventId:'cb-' + card.id,
    messageId:card.id, action:{...card.action}, form
  });
  return {env, backend, read, edit, handle, cards, calls, requests, action, onRead(fn){beforeRead = fn}};
}

test('未配置、未绑定、错租户与特殊账号在访问账本或发送卡片前停止', async () => {
  const s = sample();
  for (const key of ['FEISHU_ENCRYPT_KEY','FEISHU_APP_ID','FEISHU_APP_SECRET','SHIXU_REDIS_TOKEN','SHIXU_ADMIN_TOKEN'])
    await s.handle(message, {env:{...s.env,[key]:''}});
  for (const patch of [{openId:'ou_unknown'}, {openId:'ou_admin'}, {tenantKey:'wrong'}, {kind:'other'}, {eventId:''}])
    await s.handle({...message, ...patch});
  assert.equal(s.requests.length, 0);
  assert.equal(s.cards.length, 0);
  assert.equal(s.calls.length, 0);
});

test('未分配额度、点数不足、平台未开放时不发确认卡也不调用模型', async () => {
  for (const update of [
    doc=>delete doc.members.staff, doc=>doc.members.staff=3,
    doc=>doc.services.stage.enabled=false, doc=>doc.budgetFen=29
  ]) {
    const s = sample();
    s.edit(update);
    await s.handle(message);
    assert.equal(s.cards.length, 1);
    assert.match(JSON.stringify(s.cards[0]), /任务未提交/);
    assert.doesNotMatch(JSON.stringify(s.cards[0]), /form_submit/);
    assert.equal(s.calls.length, 0);
  }
});

test('原消息和确认并发投递一次，按账本扣点，完整脚本与补充入口回到本人私聊', async () => {
  const s = sample();
  await Promise.all([s.handle(message), s.handle({...message, eventId:'repeated'})]);
  assert.equal(s.cards.length, 1);
  assert.equal(s.calls.length, 0);
  assert.match(s.cards[0].text, /4 点/);
  assert.equal(s.cards[0].action.op,'run');
  const click = s.action();
  await Promise.all([s.handle(click), s.handle({...click, eventId:'repeated'})]);
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].module, 'script');
  assert.equal(s.calls[0].creative_requirements.max_duration_seconds, 12);
  const ledger = s.read();
  const rows = ledger.months[monthNow()];
  assert.equal(rows.length, 1);
  assert.equal(rows[0].member,'staff');
  assert.equal(rows[0].service,'stage');
  assert.equal(rows[0].status,'ok');
  assert.equal(rows[0].points,4);
  assert.equal(rows[0].tokens,124);
  assert(!JSON.stringify(ledger).includes('登山杖'));
  assert(s.cards.length > 2);
  const content = s.cards.slice(1).map(c => c.text).join('');
  for(let i=1;i<=9;i++) {
    assert(s.cards.some(c => c.text.includes('镜头 ' + i) && c.text.includes('台词第' + i + '段')));
  }
  assert.match(content,/独立开场[\s\S]*独立结尾[\s\S]*雨后容易滑？[\s\S]*如何下坡？/);
  assert.doesNotMatch(content,/网页查看|已同步/);
  assert.equal(s.cards.at(-1).action.op, 'revise');
  await s.handle(s.action(s.cards.at(-1),{extra:'加入雨天场景'}));
  assert.match(s.cards.at(-1).text,/加入雨天场景/);
  assert.equal(s.cards.at(-1).action.op,'run');
  assert.equal(s.calls.length, 1);
  await s.handle(s.action());
  assert.equal(s.calls.length,2);
  assert.match(s.calls[1].prior_draft,/独立开场/);
  const both=s.read().months[monthNow()];
  assert.equal(both[0].feishu.thread,both[1].feishu.thread);
  assert.deepEqual(both.map(row=>row.feishu.round),[1,2]);
  assert.doesNotMatch(JSON.stringify(both),/雨天场景|独立开场|ou_first/);
});

test('确认前撤销成员额度或服务授权，原卡不得触发模型', async () => {
  for (const update of [doc=>delete doc.members.staff, doc=>doc.members.staff=0, doc=>doc.services.stage.enabled=false]) {
    const s = sample();
    await s.handle(message);
    s.edit(update);
    await s.handle(s.action());
    assert.equal(s.calls.length, 0);
    assert.equal(s.cards.length, 2);
    assert.match(JSON.stringify(s.cards[1]), /任务未提交/);
    assert.equal(s.read().months[monthNow()], undefined);
  }
});

test('票据绑定操作人、成员、原卡与动作，伪造或过期不能消费票据', async () => {
  const s = sample();
  await s.handle(message);
  const click = s.action();
  for (const patch of [
    {openId:'ou_other'}, {messageId:'om_another'}, {messageId:''}, {action:{...click.action, op:'revise'}},
    {action:{...click.action, op:'publish'}}, {action:{...click.action, ticket:'short'}}
  ]) await s.handle({...click, ...patch});
  await s.handle(click, {env:{...s.env,SHIXU_FEISHU_MEMBERS:JSON.stringify({ou_first:'reassigned'})}});
  assert.equal(s.calls.length,0);
  assert(![...s.backend.keys()].some(key=>key.includes(':used:')));
  for (const key of s.backend.keys()) if(key.includes(':draft:'))s.backend.delete(key);
  await s.handle(click);
  assert.equal(s.calls.length,0);
  assert.equal(s.cards.length,1);
});

test('补充要求和变更的点数、预留金额都需重新确认，旧票据失效', async () => {
  const s = sample();
  await s.handle({...message,text:'调研 露营桌的目标人群'});
  const click = s.action(s.cards[0], {extra:'只看英国市场'});
  await s.handle(click);
  assert.match(s.cards[1].text,/只看英国市场/);
  await s.handle({...click,form:{}});
  assert.equal(s.calls.length,0);
  s.edit(doc=>doc.services.stage.points=6);
  await s.handle(s.action());
  assert.match(s.cards[2].text,/6 点/);
  s.edit(doc=>doc.services.stage.holdFen=45);
  await s.handle(s.action());
  assert.match(s.cards[3].text,/重新确认/);
  assert.equal(s.calls.length,0);
  await s.handle(s.action());
  assert.equal(s.calls.length,1);
  assert.equal(s.calls[0].module,'needs');
  assert.equal(s.calls[0].market,'英国');
  assert.match(s.cards.at(-1).text,/调研结果/);
  assert.equal(s.read().months[monthNow()][0].points,6);
});

test('检查报价与实际预留之间管理员改价，原子预留拒绝旧报价', async () => {
  const s=sample();
  await s.handle(message);
  let n = 0;
  s.onRead(()=>{if(++n===2)s.edit(doc=>doc.services.stage.points=9)});
  await s.handle(s.action());
  assert.equal(s.calls.length,0);
  assert.equal(s.read().months[monthNow()],undefined);
  assert.match(s.cards.at(-1).title,/未提交/);
});

test('模型失败或回传失败后重复点击不能再次扣点或再次调用', async () => {
  const s=sample();
  await s.handle(message);
  const click=s.action();
  let n=0;
  const failed=async()=>{n++;throw Error('private')};
  await assert.rejects(s.handle(click,{handler:failed,send:async()=>{throw Error('delivery failed')}}), /delivery failed/);
  await s.handle(click,{handler:failed});
  assert.equal(n,1);
  assert.equal(s.read().months[monthNow()].length,1);
  assert.equal(s.read().months[monthNow()][0].status,'unknown');
});


test('飞书私聊查询浏览器作品时交代数据边界，不生成误导性脚本卡',async()=>{
  const s=sample();
  await s.handle({...message,text:'登山杖的视频为什么没出单？'});
  assert.equal(s.calls.length,0);assert.equal(s.cards.length,1);
  assert.match(s.cards[0].text,/读不到浏览器/);
  assert.equal(s.cards[0].action,undefined);
});
