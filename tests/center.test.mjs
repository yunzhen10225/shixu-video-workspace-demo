import test from 'node:test';
import assert from 'node:assert/strict';
import center from '../api/demo/center.js';
import {metered} from '../lib/center.mjs';

const admin = 'test-only-admin-credential-00001';
const a = 'test-only-alice-credential-00002';
const b = 'test-only-bobby-credential-00003';
const redis = 'test-only-database-credential';
const api = 'test-only-provider-credential';
const bot = 'test-only-feishu-credential';
const connection = {
  SHIXU_ADMIN_TOKEN:admin, SHIXU_REDIS_URL:'https://example.invalid', SHIXU_REDIS_TOKEN:redis,
  SHIXU_MEMBER_TOKENS:JSON.stringify({alice:a, bobby:b}),
  SHIXU_FEISHU_MEMBERS:JSON.stringify({ou_testOnly:'alice'}),
  FEISHU_APP_ID:'cli_testOnly', FEISHU_APP_SECRET:bot, FEISHU_VERIFICATION_TOKEN:'verification-private',
  FEISHU_ENCRYPT_KEY:'encryption-private', FEISHU_TENANT_KEY:'tenant-private'
};
const stage = {kind:'service', service:'stage', enabled:true, points:3, holdFen:25};
const budget = {kind:'budget', budgetFen:50};
const member = {kind:'member', member:'alice', limit:3};
const complete = (req,res) => res.status(200).json({model:'test-model',usage:{totalTokenCount:127}});

function setup(t, team = true) {
  const old = process.env;
  process.env = {GEMINI_API_KEY:api, ...(team ? connection : {})};
  t.after(() => { process.env = old; });
  const db = new Map();
  const calls = [];
  const faults = {offline:false};
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url);
    if (faults.offline) throw Error(redis);
    assert.equal(url, connection.SHIXU_REDIS_URL);
    assert.equal(options.headers.Authorization, 'Bearer ' + redis);
    const [op, arg, count, key, previous, next] = JSON.parse(options.body);
    let result;
    if (op === 'GET') result = db.get(arg) ?? null;
    else {
      assert.equal(op, 'EVAL');
      assert.equal(count, '1');
      result = (db.get(key) ?? '') === previous ? 1 : 0;
      if (result) db.set(key, next);
    }
    return {ok:true, json:async () => ({result})};
  });
  return {calls, db, faults};
}

async function send(handler, {token, method='GET', body, query={}, headers={}} = {}) {
  const req = {method, body, query, headers:{...headers, ...(token && {authorization:'Bearer ' + token})}};
  const res = {
    headers:{}, code:200,
    setHeader(key,value){this.headers[key.toLowerCase()] = value},
    status(code){this.code = code; return this},
    json(value){this.data = JSON.parse(JSON.stringify(value)); return this}
  };
  await handler(req,res);
  const response = JSON.stringify(res);
  for (const secret of [admin,a,b,redis,api,bot,'ou_testOnly','verification-private','encryption-private',
    'tenant-private',connection.SHIXU_REDIS_URL]) {
    assert(!response.includes(secret), '响应包含身份标识、密钥或内部服务地址');
  }
  return res;
}
const get = token => send(center,{token});
const edit = (body, token=admin, query={}) => send(center,{token, method:'POST', body, query});
const submit = (token, handler=complete, body={}) => send(metered('stage',handler),{token, method:'POST', body});
async function configure() {
  for (const change of [budget,stage,member,{...member,member:'bobby'}]) {
    assert.equal((await edit(change)).code,200);
  }
}

test('团队中心仅凭服务端验证过的身份开放管理，访客不能伪造角色，响应禁止缓存', async t => {
  const {db} = setup(t);
  const spoof = {role:'admin',member:'admin',token:admin,...budget};
  const guest = await send(center,{body:spoof, query:spoof, headers:{'x-role':'admin','x-member':'admin'}});
  assert.equal(guest.data.role,'guest');
  assert.equal(guest.data.team,true);
  assert.equal(guest.data.guestAllowed,false);
  assert.equal(guest.data.feishu.configured,true);
  assert.match(guest.data.feishu.url,/^https:\/\/applink\.feishu\.cn\/client\/bot\/open\?appId=cli_testOnly$/);
  assert.match(guest.headers['cache-control'],/no-store/);
  assert.equal((await send(center,{method:'POST',body:spoof,query:spoof})).code,403);
  assert.equal((await edit(spoof,a)).code,403);
  assert.equal((await submit(undefined,complete,spoof)).code,403);
  assert.equal((await get('malformed')).code,401);
  assert.equal((await get('x'.repeat(30))).code,401);
  assert.equal((await get(admin)).data.role,'admin');
  assert.equal((await get(a)).data.role,'member');
  assert.equal((await edit('{"kind":')).code,400);
  assert.equal((await edit({...member, member:'unbound'})).code,400);
  assert.equal((await edit(budget,admin,{month:'2000-01'})).code,400);
  assert.equal((await send(center,{token:admin,query:{month:'9999-12'}})).code,400);
  assert.equal((await send(center,{token:admin,method:'DELETE'})).code,405);
  assert.equal(db.size,0);
});

test('重复凭据不能让成员冒充管理员或读取另一个成员的账单', async t => {
  const {calls} = setup(t);
  process.env.SHIXU_MEMBER_TOKENS = JSON.stringify({alice:admin});
  assert.equal((await edit(budget,admin)).code,503);
  process.env.SHIXU_MEMBER_TOKENS = JSON.stringify({alice:a,bobby:a});
  assert.equal((await get(a)).code,503);
  assert.deepEqual(calls,[]);
});

test('成员仅能看到本人的回执和点数，平台实付与其他账号记录不出现在访客或成员视图', async t => {
  const {db} = setup(t);
  await configure();
  const task = await submit(a,complete,{id:'forged',member:'bobby',role:'admin',points:0,costFen:0,prompt:'private-prompt'});
  assert.equal(task.code,200);
  const receipt = task.data.usageReceipt;
  assert.notEqual(receipt.id,'forged');
  assert.equal(receipt.tokens,127);
  assert.equal(receipt.status,'ok');
  assert.equal((await edit({kind:'bill',id:receipt.id,previous:null,costFen:17})).code,200);
  const adminView = (await get(admin)).data;
  assert.equal(adminView.balances.paidFen,17);
  assert.equal(adminView.entries[0].member,'alice');
  assert.equal(adminView.entries[0].points,3);
  assert.equal(adminView.entries[0].costFen,17);
  assert(![...db.values()].join('').includes('private-prompt'));
  const first = (await get(a)).data, second = (await get(b)).data, guest = (await get()).data;
  assert.equal(first.entries[0].id,receipt.id);
  assert.equal(first.summary.totals.costFen,null);
  assert.equal(first.used,3);
  assert.equal(first.limit,3);
  assert.equal(second.used,0);
  assert.deepEqual(second.entries,[]);
  assert(!JSON.stringify(second).includes(receipt.id));
  assert(!JSON.stringify(first).includes('bobby'));
  assert(!JSON.stringify(second).includes('alice'));
  for (const view of [first,second,guest]) {
    for (const field of ['balances','members','budgetFen']) assert(!Object.hasOwn(view,field));
    assert(!Object.hasOwn(view.rules.stage,'holdFen'));
  }
  for (const field of ['member','costFen','holdFen']) assert(!Object.hasOwn(first.entries[0],field));
  assert(!Object.hasOwn(guest,'entries'));
});

test('调用前先预留，超过个人限额或平台预算、暂停服务时均不调用模型', async t => {
  setup(t);
  await configure();
  let calls = 0, pending;
  const model = async (req,res) => {
    calls++;
    pending = (await get(admin)).data;
    return complete(req,res);
  };
  assert.equal((await submit(a,model)).code,200);
  assert.equal(pending.entries[0].status,'reserved');
  assert.equal(pending.balances.heldFen,25);
  assert.equal((await submit(a,model)).code,429);
  assert.equal((await edit({...stage,enabled:false})).code,200);
  assert.equal((await submit(b,model)).code,429);
  assert.equal((await edit(stage)).code,200);
  assert.equal((await submit(b,model)).code,200);
  assert.equal((await submit(admin,model)).code,429);
  assert.equal(calls,2);
  const result = (await get(admin)).data;
  assert.equal(result.balances.remainingFen,0);
  assert.equal(result.entries.length,2);
});

test('明确未提交时立即释放，供应商失败或状态未知时等待核账，实付为零后归还点数', async t => {
  setup(t);
  await configure();
  const local = await submit(a,(req,res) => res.status(429).json({error:'本机限流',localLimit:true}));
  assert.equal(local.data.usageReceipt.status,'cancelled');
  assert(!Object.hasOwn(local.data,'localLimit'));
  assert.equal((await get(a)).data.used,0);
  const failed = await submit(a,(req,res) => res.status(502).json({error:'服务商返回异常'}));
  const unknown = await submit(b,() => {throw Error(api)});
  assert.equal(failed.data.usageReceipt.status,'error');
  assert.equal(unknown.data.usageReceipt.status,'unknown');
  assert.equal(unknown.code,502);
  assert.equal((await get(admin)).data.balances.heldFen,50);
  const correction = {kind:'bill',id:failed.data.usageReceipt.id,previous:null,costFen:0};
  assert.equal((await edit(correction,a)).code,403);
  assert.equal((await edit(correction)).code,200);
  assert.equal((await edit(correction)).code,409);
  assert.equal((await get(a)).data.used,0);
  assert.equal((await get(b)).data.used,3);
  assert.equal((await get(admin)).data.balances.heldFen,25);
});

test('团队连接缺失时禁止调用，不把数据库错误当成免费访客模式', async t => {
  const {calls} = setup(t);
  delete process.env.SHIXU_REDIS_TOKEN;
  let invoked = false;
  assert.equal((await submit(a,() => {invoked=true})).code,503);
  assert.equal((await get(admin)).code,503);
  assert.equal(invoked,false);
  assert.deepEqual(calls,[]);
});

test('模型完成后记账暂时失败仍返回结果，明确提示不得重提，保留原预留并隐藏连接信息', async t => {
  const {db,faults} = setup(t);
  await configure();
  let count = 0;
  const result = await submit(a,(req,res) => {
    count++;
    faults.offline = true;
    return complete(req,res);
  });
  faults.offline = false;
  assert.equal(count,1);
  assert.equal(result.code,200);
  assert.equal(result.data.usageReceipt.status,'ok');
  assert.match(result.data.billingWarning,/核对/);
  assert.equal(db.size,1);
  const ledger = (await get(admin)).data;
  assert.equal(ledger.entries[0].status,'reserved');
  assert.equal(ledger.balances.heldFen,25);
});

test('未开通团队时访客获得单次回执，离线规则分数不计入真实模型 token', async t => {
  const {calls} = setup(t,false);
  const guest = (await get()).data;
  assert.equal(guest.team,false);
  assert.equal(guest.guestAllowed,true);
  assert.equal(guest.role,'guest');
  assert.equal(guest.feishu.configured,false);
  const result = await submit(undefined,(req,res)=>res.status(200).json({usage:{total_tokens:36}}));
  assert.equal(result.code,200);
  assert.equal(result.data.usageReceipt.tokens,36);
  assert.equal(result.data.usageReceipt.status,'ok');
  assert.equal(result.data.usageReceipt.service,'stage');
  assert(!Object.hasOwn(result.data.usageReceipt,'costFen'));
  delete process.env.GEMINI_API_KEY;
  const offline = await send(metered('score',(req,res)=>res.status(200).json({
    mode:'sandbox_deterministic',usage:{total_tokens:900}
  })),{method:'POST'});
  assert.equal(offline.data.usageReceipt.tokens,null);
  assert.equal(offline.data.usageReceipt.status,'cancelled');
  assert.equal((await send(center,{method:'POST',body:budget})).code,403);
  assert.deepEqual(calls,[]);
});
