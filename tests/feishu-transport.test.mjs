import test from 'node:test';
import assert from 'node:assert/strict';
import {createCipheriv, createHash} from 'node:crypto';
import {verifyEnvelope, deliverCard} from '../lib/feishu-transport.mjs';

const config = {appId:'cli_test', secret:'example-private', verificationToken:'example-verify', encryptKey:'example-key'};
const now = Date.parse('2026-12-16T00:00:00Z');
const timestamp = String(now / 1000);
const openId = 'ou_example';
const header = {
  event_type:'im.message.receive_v1', event_id:'event-1', tenant_key:'tenant-1',
  app_id:config.appId, token:config.verificationToken
};
const sender = {sender_type:'user', sender_id:{open_id:openId}};
const message = {
  chat_type:'p2p', message_type:'text', message_id:'om_message',
  content:JSON.stringify({text:'核对 🧾', other:'private'})
};
const incoming = {schema:'2.0', header, event:{message, sender}};
const click = {
  schema:'2.0', header:{...header, event_type:'card.action.trigger'},
  event:{operator:{open_id:openId}, context:{open_message_id:'om_card'},
    action:{value:{choice:'open'}, form_value:{memo:'请复核'}}}
};
const challenge = {type:'url_verification', token:config.verificationToken, challenge:'test-challenge'};

function sign(raw) {
  const nonce = 'test-nonce';
  const signature = createHash('sha256').update(Buffer.concat([
    Buffer.from(timestamp), Buffer.from(nonce), Buffer.from(config.encryptKey), Buffer.from(raw)
  ])).digest('hex');
  return {'x-lark-request-timestamp':timestamp, 'x-lark-request-nonce':nonce, 'x-lark-signature':signature};
}

function envelope(body) {
  const iv = Buffer.from('0123456789abcdef');
  const cipher = createCipheriv('aes-256-cbc', createHash('sha256').update(config.encryptKey).digest(), iv);
  const encrypt = Buffer.concat([iv, cipher.update(JSON.stringify(body)), cipher.final()]).toString('base64');
  const raw = Buffer.from(JSON.stringify({encrypt}, null, 2));
  return {raw, headers:sign(raw), config, now};
}
const reject = req => assert.throws(() => verifyEnvelope(req), {message:'飞书请求验证失败。'});

test('回调地址握手只回显已解密且口令核对成功的 challenge', () => {
  const input = envelope(challenge);
  assert.deepEqual(verifyEnvelope({...input, headers:{}}), {challenge:'test-challenge'});
  assert.deepEqual(verifyEnvelope(input), {challenge:'test-challenge'});
  reject({...input, raw:JSON.stringify(challenge), headers:{}});
  reject({...input, headers:{...input.headers, 'x-lark-signature':'bad'}});
  reject({...envelope({...challenge, token:'wrong'}), headers:{}});
  reject({...envelope({...challenge, app_id:'cli_other'}), headers:{}});
  reject({...envelope({...challenge, event:incoming.event}), headers:{}});
});

test('原始字节验签后读取单聊文本，只返回约定字段', () => {
  const req = envelope(incoming);
  const expected = {kind:'message', eventId:'event-1', openId, messageId:'om_message',
    tenantKey:'tenant-1', text:'核对 🧾', action:{}, form:{}};
  assert.deepEqual(verifyEnvelope(req), expected);
  assert.deepEqual(verifyEnvelope({...req, raw:req.raw.toString()}), expected);
  // 相同内容，重新序列化即使只改动空格也会破坏原签名。
  reject({...req, raw:JSON.stringify(JSON.parse(req.raw))});
  reject({...req, headers:{}});
  reject({...req, raw:JSON.stringify(incoming), headers:{}});
});

test('拒绝伪造、错应用、过期和未来时间戳，不回显原文或密钥', () => {
  const req = envelope(incoming);
  for (const [name, value] of Object.entries({
    'x-lark-signature':'0'.repeat(64), 'x-lark-request-nonce':'different', 'x-lark-request-timestamp':[timestamp]
  })) reject({...req, headers:{...req.headers, [name]:value}});
  for (const diff of [-300001, 300001, NaN]) reject({...req, now:now + diff});
  assert.equal(verifyEnvelope({...req, now:now + 300000}).eventId, header.event_id);
  for (const patch of [{app_id:'cli_other'}, {token:'wrong'}, {event_id:''}])
    reject(envelope({...incoming, header:{...header, ...patch}}));
  for (const patch of [{appId:''}, {encryptKey:''}, {verificationToken:undefined}])
    reject({...req, config:{...config, ...patch}});
  for (const raw of ['private', '{"encrypt":"bad"}', JSON.stringify(incoming), '{"encrypt":"'+ 'A'.repeat(64) +'"}'])
    reject({...req, raw, headers:sign(raw)});
});

test('忽略非 2.0、群聊、机器人及非文本消息', () => {
  const ignore = req => assert.equal(verifyEnvelope(envelope(req)), null);
  ignore({...incoming, schema:'1.0'});
  ignore({...incoming, header:{...header, event_type:'im.other'}});
  for (const patch of [{chat_type:'group'}, {message_type:'image'}, {content:'{"text":"  "}'}])
    ignore({...incoming, event:{sender, message:{...message, ...patch}}});
  ignore({...incoming, event:{sender:{...sender,sender_type:'app'}, message}});
  reject(envelope({...incoming, event:{sender:{sender_type:'user'}, message}}));
});

test('卡片回传取操作人、原消息和表单，忽略群操作及非对象参数', () => {
  const expected = {kind:'action', eventId:'event-1', openId, messageId:'om_card', text:'',
    tenantKey:'tenant-1', action:{choice:'open'}, form:{memo:'请复核'}};
  assert.deepEqual(verifyEnvelope(envelope(click)), expected);
  assert.deepEqual(verifyEnvelope(envelope({...click, header:{...click.header, tenant_key:undefined},
    event:{...click.event, operator:{open_id:openId, tenant_key:'tenant-1'}}})), expected);
  const action = fields => verifyEnvelope(envelope({...click, event:{...click.event, ...fields}}));
  assert.deepEqual(action({context:{}, action:{value:expected.action}}), {...expected, messageId:'', form:{}});
  assert.equal(action({context:{chat_type:'group'}}), null);
  assert.equal(action({action:{value:['bad']}}), null);
  assert.equal(action({operator:{operator_type:'bot', open_id:openId}}), null);
});

const card = {elements:[{tag:'markdown', content:'示例'}]};
const job = {config, openId, card, uuid:'test-receipt-1'};
const authorized = {code:0, tenant_access_token:'test-tenant-token'};
const ok = {code:0, data:{message_id:'om_reply'}};
const response = body => ({ok:true, json:async () => body});

test('仅通过两个官方地址向指定用户发送卡片，保留同一去重编号与总时限', async () => {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({url, ...init, body:JSON.parse(init.body)});
    return response(calls.length === 1 ? authorized : ok);
  };
  assert.equal(await deliverCard({...job, fetcher}), 'om_reply');
  assert.equal(calls.length, 2);
  const [auth, send] = calls;
  for (const call of calls) {
    assert.equal(call.method,'POST');
    assert.equal(call.redirect,'manual');
    assert(call.signal instanceof AbortSignal);
    assert.match(call.headers['Content-Type'], /^application\/json/);
  }
  assert.equal(send.signal, auth.signal);
  assert.equal(auth.url, 'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal');
  assert.deepEqual(auth.body, {app_id:config.appId, app_secret:config.secret});
  assert.equal(send.url, 'https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=open_id');
  assert.equal(send.headers.Authorization, 'Bearer test-tenant-token');
  assert.deepEqual(send.body, {receive_id:openId, msg_type:'interactive', content:JSON.stringify(card), uuid:job.uuid});
});

test('未取得令牌或消息回执时不重试，错误不泄露接口响应和凭据', async () => {
  for (const sequence of [
    [{ok:false}], [new Response(null,{status:307,headers:{Location:'https://unrelated.example'}})], [response({code:123, msg:'private'})], [response({code:0})],
    [response(authorized), response({code:0, data:{}})], [response(authorized), response({code:1, msg:'private'})],
    [response(authorized), new Error('private')]
  ]) {
    let count = 0;
    const fetcher = async () => {
      const answer = sequence[count++];
      if (answer instanceof Error) throw answer;
      return answer;
    };
    await assert.rejects(deliverCard({...job, fetcher}), {message:'未取得飞书消息回执，请先核对投递记录。'});
    assert.equal(count, sequence.length);
  }
  let count = 0;
  for (const patch of [{uuid:''}, {uuid:'a'.repeat(51)}, {openId:'oc_group'}, {card:null}, {card:{text:'x'.repeat(31000)}}])
    await assert.rejects(deliverCard({...job, ...patch, fetcher:async()=>{count++}}));
  assert.equal(count, 0);
});
