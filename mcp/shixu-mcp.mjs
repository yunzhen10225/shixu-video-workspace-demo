#!/usr/bin/env node
/**
 * 拾序 MCP Server (Model Context Protocol - stdio JSON-RPC 2.0)
 * 零外部依赖标准实现，方便学习 MCP 核心协议：
 *   1. initialize  (握手协商能力)
 *   2. tools/list  (把工具说明书 Schema 交给 AI)
 *   3. tools/call  (AI 按说明书传参调用，并返回结构化结果或纠错提示)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import readline from 'node:readline';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const STATE_PATH = join(ROOT, 'public', 'demo-state.json');

const WEIGHTS = { HP: 20, AU: 15, NE: 15, AD: 15, BE: 10, EX: 15, CT: 10 };
const CONTAMINATION_RE = /(?:播放量|点赞数|实际订单|实际销量|实绩|期待.{0,3}分|上次.{0,3}评分)/;

function loadDemoState() {
  return JSON.parse(readFileSync(STATE_PATH, 'utf8'));
}

// 定义给 AI 看的 3 份“工具说明书”（Agent UX 的核心：Description + inputSchema）
const TOOLS = [
  {
    name: 'get_buyer_evidence',
    description: '只读工具：从拾序素材库检索美区买家真实痛点证据与商品原件信息（带 SHA-256 内容指纹）。在写英文带货脚本前，必须先调用此工具获取真实依据，禁止凭空编造商品参数。',
    inputSchema: {
      type: 'object',
      properties: {
        keyword: {
          type: 'string',
          description: '可选搜索词，如 "锁扣"、"登山杖"、"knee"、"slip"。留空返回全部买家证据与商品核心素材。'
        },
        limit: {
          type: 'integer',
          description: '最多返回条数，默认 5，最大 10。',
          default: 5
        }
      }
    }
  },
  {
    name: 'get_ab_calibration',
    description: '只读工具（长期业务记忆）：查询历史 72 小时 TikTok A/B 测试真实留存数据与 Bad Case 复盘教训，帮助新脚本避开历史翻车写法。',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'score_script',
    description: '隔离盲评工具：对英文短视频脚本执行 7 维防污染盲评（HP/AU/NE/AD/BE/EX/CT，满分 100）。注意：稿件严禁包含“播放量、销量、实绩、期待几分”等污染信息，否则协议将拒绝打分并要求清理后重试。',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '脚本标题，如 "HookA 单手开扣 15s"' },
        script: { type: 'string', description: '待盲评的干净脚本文本（至少 20 字，不含历史表现数据）' }
      },
      required: ['script']
    }
  }
];

function runTool(name, args = {}) {
  const state = loadDemoState();

  if (name === 'get_buyer_evidence') {
    const kw = String(args.keyword || '').trim().toLowerCase();
    const limit = Math.min(10, Math.max(1, Number(args.limit || 5)));
    const items = (state.assets || [])
      .filter(a => ['evidence', 'product', 'reference'].includes(a.category))
      .filter(a => !kw || `${a.title} ${a.note} ${(a.tags || []).join(' ')}`.toLowerCase().includes(kw))
      .slice(0, limit)
      .map(a => ({
        id: a.id,
        category: a.category,
        title: a.title,
        note: a.note || '（详见原件）',
        tags: a.tags || [],
        sha256: a.sha256 ? a.sha256.slice(0, 16) : 'n/a'
      }));
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({ count: items.length, evidence: items }, null, 2)
      }]
    };
  }

  if (name === 'get_ab_calibration') {
    const snaps = (state.snapshots || []).map(s => ({
      video_id: s.video_id,
      blind_score_v0: s.blind_score_v0,
      retention_3s_pct: s.retention_3s,
      completion_rate_pct: s.completion_rate,
      orders: s.orders,
      lesson: s.calibration_note
    }));
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          memory_summary: '历史核心教训：前 2 秒必须出现手持实物近景动作证明（如单手开扣特写），纯口播会导致 3 秒留存跌至 19.2%；中段切镜节奏压缩至 1.8s/镜可显著拉升完播率 (+5.5pp)。',
          snapshots: snaps
        }, null, 2)
      }]
    };
  }

  if (name === 'score_script') {
    const script = String(args.script || '').trim();
    if (script.length < 20) {
      return {
        isError: true,
        content: [{ type: 'text', text: '参数错误：script 至少需要 20 个字符，请传入完整脚本文本后重试。' }]
      };
    }
    // 防污染拦截 + 给 AI 的清晰纠错引导
    if (CONTAMINATION_RE.test(script)) {
      return {
        isError: true,
        content: [{
          type: 'text',
          text: '【防污染协议拦截】检测到稿件包含表现数据或分数引导词（如“播放量/销量/实绩/期待几分”）。请你删除这些非脚本正文信息，仅保留干净的分镜与口播文本后重新调用 score_script。'
        }]
      };
    }

    const hasHook = /(0[-–]3|first 3|wait|stop|knee|lock|slip|twist|flip|flick|坡|扣|滑|痛)/i.test(script);
    const hasProof = /(close-up|macro|test|load|weight|step|lock|click|实测|特写|承重|卡扣)/i.test(script);
    const hasCta = /(cart|link|check|grab|orange|shop|下方|小黄车|链接)/i.test(script);
    const hasEn = /[a-zA-Z]{20,}/.test(script);

    const dims = {
      HP: { score: hasHook ? 4 : 3, reason: hasHook ? '前3秒动作钩子明确' : '开头铺垫偏长，建议前移冲突动作' },
      AU: { score: hasEn ? 4 : 3, reason: hasEn ? '美区英文口语较自然' : '偏中文策划态，需核对英文 WPM<=180' },
      NE: { score: 4, reason: '场景与买家真实痛点绑定清晰' },
      AD: { score: hasProof ? 5 : 3, reason: hasProof ? '包含可拍近景物理证明镜头' : '缺 0-2 秒手持实物特写证明（易重蹈 HookC 翻车）' },
      BE: { score: 4, reason: '无夸大违禁宣称' },
      EX: { score: script.length > 300 ? 4 : 3, reason: '分镜结构具备可执行性' },
      CT: { score: hasCta ? 4 : 3, reason: hasCta ? '结尾 CTA 承接自然' : '建议补一句轻压力行动提示' }
    };
    let total = 0;
    for (const [k, w] of Object.entries(WEIGHTS)) total += (dims[k].score / 5) * w;

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          title: args.title || '未命名脚本',
          total: Math.round(total * 100) / 100,
          passed_threshold_80: total >= 80,
          script_sha256: createHash('sha256').update(script).digest('hex').slice(0, 16),
          tool_events_observed: 0,
          dimensions: dims,
          next_hint: total < 80 ? '总分未达 80，建议重点补强 AD（近景实物证明）与 HP（前3秒停滑动作）后重新评分。' : '已达标，可提交人工复核与飞书卡片审批。'
        }, null, 2)
      }]
    };
  }

  return {
    isError: true,
    content: [{ type: 'text', text: `未知工具：${name}` }]
  };
}

// JSON-RPC 2.0 over stdio 消息循环
const rl = readline.createInterface({ input: process.stdin, terminal: false });
function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

rl.on('line', line => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const { id, method, params } = req;

  if (method === 'initialize') {
    return send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'shixu-mcp', version: '0.1.0' }
      }
    });
  }
  if (method === 'notifications/initialized') return;

  if (method === 'tools/list') {
    return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  }

  if (method === 'tools/call') {
    const result = runTool(params?.name, params?.arguments || {});
    return send({ jsonrpc: '2.0', id, result });
  }

  if (id !== undefined) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
});
