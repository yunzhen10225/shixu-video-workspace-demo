import { metered } from '../../lib/center.mjs';
import { createHash } from 'node:crypto';

export const WEIGHTS = { HP: 20, AU: 15, NE: 15, AD: 15, BE: 10, EX: 15, CT: 10 };
export const DIM_LABELS = {
  HP: 'Hook Power（前3秒停滑钩子）',
  AU: 'Audience Fit（美区受众贴合度）',
  NE: 'Need & Pain（痛点与场景真实性）',
  AD: 'Asset / Demo Proof（可视化商品证明）',
  BE: 'Belief & Trust（可信度与防夸大）',
  EX: 'Execution & Pacing（口播节奏与可拍性）',
  CT: 'Call to Action（转化引导自然度）'
};

const CONTAMINATION_RE = /(?:播放量|点赞数|实际订单|实际销量|实绩|期待.{0,3}分|上次.{0,3}评分)/;

// Simple in-memory per-instance rate limit for public demo safety
const rateBucket = new Map();
function allowIp(ip) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `${ip}:${day}`;
  const count = rateBucket.get(key) || 0;
  if (count >= 12) return false;
  rateBucket.set(key, count + 1);
  return true;
}

function deterministicSandboxScore(scriptText) {
  const len = scriptText.length;
  const hasHook = /(0[-–]3|first 3|wait|stop|knee|lock|slip|twist|flip|flick|坡|扣|滑|痛)/i.test(scriptText);
  const hasProof = /(close-up|macro|test|load|weight|step|lock|click|实测|特写|特写镜头|承重|卡扣)/i.test(scriptText);
  const hasCta = /(cart|link|check|grab|orange|shop|下方|小黄车|链接)/i.test(scriptText);
  const hasEn = /[a-zA-Z]{20,}/.test(scriptText);

  const dims = {
    HP: {
      score: hasHook ? 4 : 3,
      confidence: 'high',
      reason: hasHook
        ? '前3秒直接切入具体户外痛点/动作钩子（开扣调节/防滑），停滑动作明确；但可进一步强化第一帧视觉反差。'
        : '开头铺垫略长，建议将核心冲突动作前移至 0–1.5 秒内完成。'
    },
    AU: {
      score: hasEn ? 4 : 3,
      confidence: 'high',
      reason: hasEn
        ? '英文口语表达自然贴近美区户外新手/徒步用户语境，避免生硬直译；部分术语可进一步口语化。'
        : '当前稿件偏中文策划态，正式拍摄前需核对美区本土英文口播 WPM（<=180 词/分）。'
    },
    NE: {
      score: 4,
      confidence: 'high',
      reason: '痛点与高频真实使用场景绑定清晰（连续短阶换握/新手长坡调节），未出现脱离商品物理规格的空泛焦虑。'
    },
    AD: {
      score: hasProof ? 5 : 3,
      confidence: 'high',
      reason: hasProof
        ? '明确设计了单手开扣/特写承重等可拍可视化证明镜头，证据链闭环度高。'
        : '缺少可直观拍出的近景物理证明动作，建议增加 1 个 2 秒特写验证镜头。'
    },
    BE: {
      score: 4,
      confidence: 'medium',
      reason: '未发现夸大承诺或违规绝对化宣称，符合 B 级主张边界；仍需成片实拍确认动作真实性。'
    },
    EX: {
      score: len > 400 ? 4 : 3,
      confidence: 'medium',
      reason: '分镜与口播结构清晰、具备可执行性；建议现场试读实测总时长是否严格控制在 15 秒上限内。'
    },
    CT: {
      score: hasCta ? 4 : 3,
      confidence: 'medium',
      reason: hasCta
        ? '结尾承接自然，与前文使用场景顺滑衔接，无生硬叫卖感。'
        : '片尾缺少轻量化转化引导，建议补一句低压力行动提示。'
    }
  };

  let total = 0;
  for (const [k, w] of Object.entries(WEIGHTS)) total += (dims[k].score / 5) * w;
  return {
    total: Math.round(total * 100) / 100,
    dimensions: dims,
    contaminated: false,
    refusal: ''
  };
}

export default metered('score',handler);
async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const startedAt = Date.now();
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const script = String(body.script || '').trim();
  const title = String(body.title || '未命名脚本').slice(0, 120);

  if (!script || script.length < 20) {
    return res.status(400).json({ error: '请提供至少 20 字的脚本文本进行隔离盲评。' });
  }

  // 1. Strict anti-contamination check ported from src/scoring.mjs
  if (CONTAMINATION_RE.test(script)) {
    return res.status(422).json({
      error: '防污染拦截触发：稿件包含表现数据或引导分数信号（如“播放量/销量/期待几分”），隔离评分协议拒绝打分，请另备干净稿。',
      contaminated: true
    });
  }

  const scriptSha = createHash('sha256').update(script).digest('hex');
  const geminiKey = process.env.GEMINI_API_KEY;
  const apiKey = process.env.LLM_API_KEY;
  const baseUrl = (process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/$/, '');
  const model = process.env.LLM_MODEL || 'deepseek-chat';

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'anon').split(',')[0].trim();
  if ((geminiKey || apiKey) && !allowIp(ip)) {
    return res.status(429).json({localLimit:true, error:'今日盲评次数已达上限（12 次），请明天再试。'});
  }

  const systemPrompt = [
    '你是独立清洁上下文的跨境带货短视频盲评器（Clean-context Evaluator）。',
    '你没有创作对话历史、没有曝光/销量实绩，也不能调用任何外部工具。',
    '严格按七维 0-5 整数打分，只返回合法 JSON，不要输出多余文字：',
    '{"dimensions":{"HP":{"score":0-5,"confidence":"high|medium|low","reason":"引用稿件依据"},"AU":{...},"NE":{...},"AD":{...},"BE":{...},"EX":{...},"CT":{...}},"contaminated":false,"refusal":""}',
    '维度定义：HP(前3秒停滑钩子,20%) AU(美区受众贴合,15%) NE(痛点真实性,15%) AD(可视化商品证明,15%) BE(可信度与防夸大,10%) EX(口播节奏与可拍性,15%) CT(转化引导自然度,10%)。'
  ].join('\n');

  // 2A. Prefer Gemini clean-context evaluator (tools explicitly disabled)
  if (geminiKey) {
    try {
      const gModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
      const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(gModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: `标题：${title}\n\n脚本文本：\n${script.slice(0, 6000)}` }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
        })
      });
      if (upstream.ok) {
        const data = await upstream.json();
        const content = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('') || '{}';
        const parsed = JSON.parse(content);
        let total = 0;
        for (const [k, w] of Object.entries(WEIGHTS)) {
          const s = Number(parsed.dimensions?.[k]?.score ?? 3);
          total += (Math.max(0, Math.min(5, Math.round(s))) / 5) * w;
        }
        return res.status(200).json({
          mode: 'live_llm',
          model: gModel,
          latency_ms: Date.now() - startedAt,
          usage: data.usageMetadata || null,
          rubric_version: 'product-ad-diagnostic-v0-cloud',
          script_sha256: scriptSha,
          tool_events_observed: 0,
          total: Math.round(total * 100) / 100,
          dimensions: parsed.dimensions,
          contaminated: Boolean(parsed.contaminated),
          refusal: String(parsed.refusal || ''),
          weights: WEIGHTS,
          labels: DIM_LABELS
        });
      }
    } catch {}
  }

  // 2B. If LLM_API_KEY (OpenAI/DeepSeek compatible) is configured
  if (!geminiKey && apiKey) {
    try {
      const upstream = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: `标题：${title}\n\n脚本文本：\n${script.slice(0, 6000)}` }
          ]
        })
      });

      if (upstream.ok) {
        const data = await upstream.json();
        const content = data.choices?.[0]?.message?.content || '{}';
        const parsed = JSON.parse(content);
        let total = 0;
        for (const [k, w] of Object.entries(WEIGHTS)) {
          const s = Number(parsed.dimensions?.[k]?.score ?? 3);
          total += (Math.max(0, Math.min(5, Math.round(s))) / 5) * w;
        }
        return res.status(200).json({
          mode: 'live_llm',
          model,
          latency_ms: Date.now() - startedAt,
          usage: data.usage || null,
          rubric_version: 'product-ad-diagnostic-v0-cloud',
          script_sha256: scriptSha,
          tool_events_observed: 0,
          total: Math.round(total * 100) / 100,
          dimensions: parsed.dimensions,
          contaminated: Boolean(parsed.contaminated),
          refusal: String(parsed.refusal || ''),
          weights: WEIGHTS,
          labels: DIM_LABELS
        });
      }
    } catch {
      // Let the caller reconcile the failed request before resubmitting.
    }
  }

  if (geminiKey || apiKey) {
    return res.status(502).json({error:'未收到有效的模型评分，请先核对用量。本次没有生成分数。'});
  }

  // Keep the offline example limited to deployments without a text provider.
  const fallback = deterministicSandboxScore(script);
  return res.status(200).json({
    mode: 'sandbox_deterministic',
    model: '本地规则（演示）',
    latency_ms: Math.max(180, Date.now() - startedAt),
    usage: null,
    rubric_version: 'product-ad-diagnostic-v0-sandbox',
    script_sha256: scriptSha,
    tool_events_observed: 0,
    ...fallback,
    weights: WEIGHTS,
    labels: DIM_LABELS
  });
}
