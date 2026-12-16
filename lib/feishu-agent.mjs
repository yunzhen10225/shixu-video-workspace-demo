import {createHash} from 'node:crypto';
import {handler as stageHandler} from '../api/demo/run-stage.js';
import {parseBrief, tasks, excerpt, intent} from '../public/brief.js';
import {catalog, database, invoke, monthNow, validMember} from './center.mjs';
import {botSettings} from './feishu-settings.mjs';
import {deliverCard} from './feishu-transport.mjs';
import {balances, makeLedger} from './monthly-ledger.mjs';

const digest = (...args) => createHash('sha256').update(JSON.stringify(args)).digest('hex');
const valid = s => typeof s === 'string' && s.trim().length > 0;
const plain = content => ({tag:'plain_text', content});
const div = content => ({tag:'div', text:plain(content)});
const ttl = 30 * 60;
function intentForMessage(text){
  try{return intent(text)}catch{return null}
}

// Keep briefs separate from the billing ledger. Redis expiry applies even if the user never replies.
function tickets({url, token}, fetcher) {
  const prefix = 'shixu:v1:feishu:';
  async function command(args) {
    try {
      const target = new URL(url);
      if (target.protocol !== 'https:' || target.username || target.password || !valid(token)) throw Error();
      const res = await fetcher(url, {
        method:'POST', cache:'no-store', redirect:'error', signal:AbortSignal.timeout(6000),
        headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'},
        body:JSON.stringify(args)
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (data.error || !Object.hasOwn(data,'result')) throw Error();
      return data.result;
    } catch {
      throw Error('暂时无法核对飞书任务。');
    }
  }
  return {
    async get(ticket) {
      const raw = await command(['GET', prefix + 'draft:' + ticket]);
      try {return raw === null ? null : JSON.parse(raw)}
      catch {throw Error('无法读取飞书确认卡。')}
    },
    async once(key, value = '1', seconds = ttl) {
      const result = await command(['SET', prefix + key, value, 'NX', 'EX', seconds]);
      if (result !== null && result !== 'OK') throw Error('暂时无法保存飞书任务。');
      return result === 'OK';
    }
  };
}

function form(op, ticket) {
  const run = op === 'run';
  return {tag:'form', name:'brief', elements:[
    {tag:'input', name:'extra', placeholder:plain(run ? '可选。填写补充要求后，先重新核对' : '补充要求后重新预览')},
    {tag:'action', actions:[{
      tag:'button', type:'primary', name:'submit', action_type:'form_submit',
      text:plain(run ? '确认任务' : '重新预览'), value:{op, ticket}
    }]}
  ]};
}

function quote(doc, member, month, model) {
  const rule = doc.services.stage;
  const {remainingFen, pointsUsed} = balances(doc);
  const limit = doc.members[member];
  const available = limit - (pointsUsed[member] ?? 0);
  if (!Number.isSafeInteger(limit) || available <= 0 || available < rule.points) return null;
  if (!model || !rule.enabled || (remainingFen !== null && (!rule.holdFen || remainingFen < rule.holdFen)))
    return null;
  return {month, points:rule.points, holdFen:rule.holdFen, model};
}

function resultText(module, payload) {
  if (module !== 'script') return excerpt(payload);
  const {shots, hook_line, cta_line, hook_ab_variants} = payload.structured ?? {};
  if (!Array.isArray(shots) || !shots.length) return payload.report || payload.summary;
  const parts = shots.map((s, i) => [
    ['镜头 ' + (i + 1), s.time_range].filter(Boolean).join(' · '),
    s.visual, s.voiceover && '口播　' + s.voiceover, s.visible_result && '展示　' + s.visible_result,
    s.sfx && '声音　' + s.sfx, s.objection && '回应　' + s.objection
  ].filter(Boolean).join('\n'));
  if (valid(hook_line) && hook_line !== shots[0].voiceover) parts.unshift('开头　' + hook_line);
  if (valid(cta_line) && cta_line !== shots.at(-1).voiceover) parts.push('结尾　' + cta_line);
  if (Array.isArray(hook_ab_variants)) {
    for (const v of hook_ab_variants) {
      if (valid(v?.hook_line)) parts.push((v.label || '备选开头') + '　' + v.hook_line);
    }
  }
  return parts.join('\n\n');
}

function textBlocks(text) {
  const blocks = [];
  let block = '';
  for (const part of text.split('\n\n')) {
    if (block && block.length + 2 + part.length > 900) {
      blocks.push(div(block));
      block = '';
    }
    if (part.length > 900) {
      const chars = Array.from(part);
      for (let i = 0; i < chars.length; i += 900) blocks.push(div(chars.slice(i, i + 900).join('')));
    } else block = block ? block + '\n\n' + part : part;
  }
  if (block) blocks.push(div(block));
  return blocks;
}

export async function handleFeishu(event, {
  env = process.env, send = deliverCard, fetcher = fetch, handler = stageHandler
} = {}) {
  const {config, members, ready} = botSettings(env);
  if (!ready || !event || !['message','action'].includes(event.kind) ||
      !valid(event.eventId) || !/^ou_[\w-]+$/.test(event.openId) ||
      event.tenantKey !== env.FEISHU_TENANT_KEY || !Object.hasOwn(members, event.openId)) return null;
  const {openId, messageId, eventId} = event;
  const member = members[openId];
  if (!validMember(member)) return null;

  const db = database(env);
  const store = makeLedger({...db, fetcher});
  const cache = tickets(db, fetcher);
  const actor = digest(config.appId, event.tenantKey, openId, member);
  const incoming = event.kind === 'message';
  let source, draft;
  if (incoming) {
    source = digest(actor, 'message', messageId || eventId);
    if (!valid(event.text) || !await cache.once('message:' + source, '1', 86400)) return null;
  } else {
    const {op, ticket} = event.action ?? {};
    if (!valid(messageId) || !['run','revise'].includes(op) || typeof ticket !== 'string' ||
        !/^[a-f0-9]{64}$/.test(ticket)) return null;
    draft = await cache.get(ticket);
    // The caller must own the exact card, not just know a ticket or share the member's quota.
    if (!draft || draft.actor !== actor || draft.messageId !== messageId || draft.op !== op ||
        !Object.hasOwn(tasks, draft.module) || !draft.quote || !valid(draft.brief)) return null;
    if (!await cache.once('used:' + ticket)) return null;
    source = ticket;
  }
  const thread=draft?.thread||source.slice(0,12);
  const round=(draft?.round||1)+(draft?.op==='revise'?1:0);
  const month = monthNow();
  if(incoming&&event.text.trim().length>=4&&intentForMessage(event.text)==='lookup')
    return reply('查询作品记录','飞书当前读不到浏览器里的作品和发布数据。请在保存作品的浏览器打开拾序助手，查询到期视频或选择作品。也可以直接发「复盘」加空格和数据，确认后再分析。\nhttps://shixu-demo-live.vercel.app/?view=assistant');
  const expected = quote(await store.read(month), member, month, catalog(env).stage.model);
  if (!expected) {
    return reply('任务未提交', '本月额度不足或服务尚未开放。请联系工作区管理员核对额度。本次没有调用模型。');
  }

  // Model output and user input are plain text. The button carries only an action and opaque ticket.
  async function reply(title, text, op, work, previous=draft?.previous) {
    const ticket = digest(actor, source, op, title);
    const elements = textBlocks(text);
    // Five blocks fit under the 30 KB card limit even with JSON control-character escaping.
    const pages = Math.ceil(elements.length / 5);
    let sent;
    for (let i = 0; i < pages; i++) {
      const blocks = elements.slice(i * 5, i * 5 + 5);
      if (op && i === pages - 1) blocks.push(form(op, ticket));
      const page = pages > 1 ? ' · ' + (i + 1) + '/' + pages : '';
      const card = {config:{wide_screen_mode:true}, header:{title:plain(title + ' · 第 '+round+' 轮' + page)}, elements:blocks};
      sent = await send({config, openId, card, uuid:digest(ticket, i).slice(0, 40), fetcher});
      if (!valid(sent)) throw Error('飞书未返回消息编号。');
    }
    if (op) {
      const record = {actor, messageId:sent, op, module:work.module, brief:work.brief, quote:expected,thread,round,previous};
      if (!await cache.once('draft:' + ticket, JSON.stringify(record))) throw Error('飞书确认卡已登记。');
    }
    return sent;
  }

  const extra = event.form?.extra ?? '';
  let work;
  try {
    if (typeof extra !== 'string') throw Error();
    work = incoming ? parseBrief(event.text,intentForMessage(event.text)) : parseBrief(tasks[draft.module] + ' ' + draft.brief +
      (extra.trim() ? '\n补充要求：' + extra.trim() : ''));
  } catch {
    return reply('请调整任务要求', '请用 4–1800 字说明要求，补充内容也计入总长度。例如「脚本 美区登山杖 15 秒开场」。本次没有调用模型。');
  }
  const name = tasks[work.module];
  const changed = draft && Object.keys(expected).some(k => expected[k] !== draft.quote[k]);
  if (incoming || changed || draft.op === 'revise' || extra.trim()) {
    const summary = [changed && '计费月份、模型或报价有变化，请重新确认。', work.brief,
      '本次占用 ' + expected.points + ' 点，确认后调用文字模型，30 分钟内有效。',
      '直接确认即运行。补充要求后会先发新卡核对。'].filter(Boolean).join('\n\n');
    return reply(name + ' · 待确认', summary, 'run', work);
  }

  let status = 200, payload;
  if(draft.previous)work.prior_draft=draft.previous;
  const req = {method:'POST', headers:{'x-forwarded-for':'feishu-' + actor}, body:{work}};
  const res = {setHeader(){}, status(n){status = n; return this}, json(data){payload = data}};
  try {
    // invoke performs a second check of the quote as part of the atomic points reservation.
    await invoke({store, member, service:'stage', handler, req, res, id:'fs-' + source, env, expected,feishu:{thread,round}});
  } catch (error) {
    if (error?.status === 409 || error?.status === 429)
      return reply(name + ' · 未提交', '额度或任务记录已变化，请核对本月用量后重新发起。');
    throw error;
  }
  if (status >= 400 || !payload)
    return reply(name + ' · 未完成', '没有取得可用结果，请先核对本月用量，避免重复提交。');
  const text = resultText(work.module, payload);
  if (!valid(text)) return reply(name + ' · 未完成', '结果为空，请核对用量后再决定是否重新发起。');
  const notice = payload.billingWarning ? '\n\n本次用量待核对，请勿重复提交。' : '';
  return reply(name + ' · 结果', text + notice + '\n\n记录号 '+thread+' · 30 分钟内可补充要求，重新预览不会调用模型。', 'revise', work,text.slice(0,6000));
}
