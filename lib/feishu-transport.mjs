import {createDecipheriv, createHash, timingSafeEqual} from 'node:crypto';

const TOKEN_URL = 'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal';
const MESSAGE_URL = 'https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=open_id';
const utf8 = new TextDecoder('utf-8', {fatal:true});
const sha256 = value => createHash('sha256').update(value).digest();
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const plain = value => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
const userId = id => typeof id === 'string' && /^ou_[a-zA-Z0-9_-]+$/.test(id);
const string = value => typeof value === 'string' ? value : '';

function requireValid(condition) {
  if (!condition) throw new Error('飞书请求验证失败。');
}

function decrypt(encrypt, key) {
  requireValid(nonempty(encrypt));
  const bytes = Buffer.from(encrypt, 'base64');
  requireValid(bytes.length >= 32 && bytes.length % 16 === 0 && bytes.toString('base64') === encrypt);
  const cipher = createDecipheriv('aes-256-cbc', sha256(key), bytes.subarray(0, 16));
  const data = Buffer.concat([cipher.update(bytes.subarray(16)), cipher.final()]);
  return JSON.parse(utf8.decode(data));
}

function verifySignature(raw, headers, key, now) {
  const time = headers['x-lark-request-timestamp'];
  const nonce = headers['x-lark-request-nonce'];
  const signature = headers['x-lark-signature'];
  requireValid(typeof time === 'string' && /^\d{10}$/.test(time) &&
    Number.isFinite(now) && Math.abs(now - Number(time) * 1000) <= 300_000);
  requireValid(nonempty(nonce) && typeof signature === 'string' && /^[a-fA-F0-9]{64}$/.test(signature));
  // 验签必须使用未经 JSON 重编码的原始字节。
  const expected = createHash('sha256').update(time + nonce + key).update(raw).digest();
  requireValid(timingSafeEqual(expected, Buffer.from(signature, 'hex')));
}

function normalize({header, event}) {
  if (!['im.message.receive_v1', 'card.action.trigger'].includes(header.event_type)) return null;
  requireValid(plain(event) && nonempty(header.event_id));
  const actor = header.event_type === 'im.message.receive_v1' ? event.sender : event.operator;
  const result = {eventId:header.event_id, tenantKey:string(header.tenant_key) || string(actor?.tenant_key)};
  if (header.event_type === 'im.message.receive_v1') {
    const {message, sender} = event;
    if (sender?.sender_type !== 'user' || message?.chat_type !== 'p2p' ||
        message.message_type !== 'text' || !nonempty(message.content)) return null;
    const openId = sender.sender_id?.open_id;
    requireValid(userId(openId));
    const text = JSON.parse(message.content)?.text;
    if (!nonempty(text)) return null;
    return {...result, kind:'message', openId, messageId:string(message.message_id), text, action:{}, form:{}};
  }
  const {operator, context, action} = event;
  if (context?.chat_type && context.chat_type !== 'p2p') return null;
  if (operator?.operator_type && operator.operator_type !== 'user') return null;
  const openId = operator?.open_id;
  requireValid(userId(openId));
  if (!plain(action?.value)) return null;
  return {...result, kind:'action', openId, messageId:string(context?.open_message_id), text:'',
    action:action.value, form:plain(action.form_value) ? action.form_value : {}};
}

// 5 分钟内的重复推送仍使用相同的 eventId，业务层需据此去重。
export function verifyEnvelope({raw, headers = {}, config, now = Date.now()} = {}) {
  try {
    requireValid((typeof raw === 'string' || Buffer.isBuffer(raw)) && nonempty(config?.appId) &&
      nonempty(config.encryptKey) && nonempty(config.verificationToken));
    const signed = headers['x-lark-signature'] !== undefined;
    if (signed) verifySignature(raw, headers, config.encryptKey, now);
    const envelope = JSON.parse(typeof raw === 'string' ? raw : utf8.decode(raw));
    const body = decrypt(envelope.encrypt, config.encryptKey);
    requireValid(plain(body));
    const challenge = body.type === 'url_verification';
    const token = challenge ? body.token : body.header?.token;
    requireValid(nonempty(token) && timingSafeEqual(sha256(token), sha256(config.verificationToken)));
    // 飞书验证回调地址时没有事件头，只返回解密并核验过的 challenge。
    if (challenge) {
      requireValid(nonempty(body.challenge) && body.event === undefined && body.header === undefined &&
        (body.app_id === undefined || body.app_id === config.appId));
      return {challenge:body.challenge};
    }
    requireValid(signed && body.header.app_id === config.appId);
    return body.schema === '2.0' ? normalize(body) : null;
  } catch {
    // 解析和解密异常有可能带出原始内容。
    throw new Error('飞书请求验证失败。');
  }
}

export async function deliverCard({config, openId, card, uuid, fetcher = fetch} = {}) {
  if (!nonempty(config?.appId) || !nonempty(config.secret) || !userId(openId) ||
      !plain(card) || !nonempty(uuid) || uuid.length > 50)
    throw new Error('请核对飞书应用配置、接收人、卡片和消息编号。');
  const signal = AbortSignal.timeout(12000);
  async function post(url, body, token) {
    const headers = {'Content-Type':'application/json; charset=utf-8'};
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetcher(url, {method:'POST', headers, body:JSON.stringify(body), signal, redirect:'manual'});
    requireValid(response.ok);
    const data = await response.json();
    requireValid(data?.code === 0);
    return data;
  }
  try {
    const content = JSON.stringify(card);
    requireValid(nonempty(content) && Buffer.byteLength(content) <= 30 * 1024);
    const auth = await post(TOKEN_URL, {app_id:config.appId, app_secret:config.secret});
    requireValid(nonempty(auth.tenant_access_token));
    const sent = await post(MESSAGE_URL, {receive_id:openId, msg_type:'interactive', content, uuid},
      auth.tenant_access_token);
    requireValid(nonempty(sent.data?.message_id));
    return sent.data.message_id;
  } catch {
    throw new Error('未取得飞书消息回执，请先核对投递记录。');
  }
}
