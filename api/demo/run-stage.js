// Vercel Serverless Function: Real AI stage execution following Shixu SKILL.md rules
const rateBucket = new Map();
function allowIp(ip) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `${ip}:${day}`;
  const count = rateBucket.get(key) || 0;
  if (count >= 20) return false;
  rateBucket.set(key, count + 1);
  return true;
}

const STAGE_PROMPTS = {
  needs: `你是拾序工作台的「需求研究（video-ops-needs）」执行器。
严格遵守以下规则：
1. 若开启了联网搜索，请检索目标产品在美区/海外平台（Reddit、Amazon、TikTok、专业评测/论坛）的真实买家痛点、差评顾虑、不买原因与反证；不要编造不存在的链接或数据，未核实处如实标注“未知/推断”。
2. 明确区分【事实 / 买家自述 / 推断 / 未知】，不按泛泛热度定方向。
3. 选定 1 个最值得拍的主要购买判断，并向下一阶段（脚本创作）输出清晰的 SAB 交接：
   - S（具体处境/触发问题）
   - A（产品在同一事件中可拍出的物理作用/操作证明）
   - B（有边界的用户可感知利益，不夸大违规承诺）
4. 输出结构化 Markdown：## 1. 美区真实痛点与反证检索、## 2. 候选角度取舍与 SKU 边界、## 3. 交接给脚本的 SAB 因果链、## 4. 待补拍/待核查缺件。`,

  script: `你是拾序工作台的「脚本创作（video-ops-script）」执行器。
严格遵守以下规则：
1. 以 SAB（处境/问题 → 产品作用 → 用户利益）组织因果，但绝不要把三环生硬念成口号。
2. 对白语言默认 en-US 自然地道美式口语，语速 <= 180 词/分，严格控制总时长在任务要求上限内（通常 15–30 秒）。
3. 必须包含前 2.5 秒强可视化动作开头（避免纯口播铺垫），每个动作镜头给出观众能亲眼看到的物理结果。
4. 严格按以下五章输出最终执行稿（不使用多余星号堆砌）：
   - ## 1. 人物与状态
   - ## 2. 场景空间
   - ## 3. 参考素材与道具边界
   - ## 4. 逐镜执行（含起止秒数、画面动作、自然英文口播 VO、可见结果）
   - ## 5. 声音、节奏与执行约束（并在文末附一段精简 JSON 格式的 script_contract，含 buyer_task / hook / cta / sab）。`,

  breakdown: `你是拾序工作台的「海外视频拆解」执行器。拆解目标海外视频或品类的 0–3 秒停滑钩子、英文表达机制、镜头切点节奏、可迁移结构与不可迁移/尚未验证的边界，使用结构化 Markdown 输出。`,

  production: `你是拾序工作台的「制作准备（文字）」执行器。基于当前脚本输出可直接用于 Seedream（首帧图）/ Seedance（图生视频）与实拍的分镜提示词清单、连续性约束与人工核查清单。`,

  review: `你是拾序工作台的「内容复盘与诊断」执行器。严格遵循“缺失值保持未知、不得用平均观看时长推算 3 秒留存”的铁律，结合导入快照对比不同开头与节奏表现，定位 Bad Case 并给出下一轮最小控制变量复测方案。`
};

async function callGemini({ apiKey, model, systemPrompt, userPrompt, useSearch }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const payload = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: { temperature: 0.4, maxOutputTokens: 2800 }
  };
  if (useSearch) payload.tools = [{ google_search: {} }];

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error?.message || `Gemini API 错误 (${resp.status})`);
  }
  const cand = data.candidates?.[0];
  const text = (cand?.content?.parts || []).map(p => p.text || '').join('').trim();
  const chunks = cand?.groundingMetadata?.groundingChunks || [];
  const sources = chunks
    .map(c => c.web ? { title: c.web.title || c.web.uri, url: c.web.uri } : null)
    .filter(Boolean)
    .slice(0, 6);
  return { text, sources };
}

async function callOpenAICompat({ apiKey, baseUrl, model, systemPrompt, userPrompt }) {
  const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error?.message || `LLM API 错误 (${resp.status})`);
  return { text: data.choices?.[0]?.message?.content?.trim() || '', sources: [] };
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'anon').split(',')[0].trim();
  if (!allowIp(ip)) {
    return res.status(429).json({ error: '今日体验次数已达上限（20次/天），请明天再试。' });
  }

  const startedAt = Date.now();
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const work = body.work || {};
  const moduleId = String(work.module || 'needs');
  const systemPrompt = STAGE_PROMPTS[moduleId] || STAGE_PROMPTS.needs;

  const prevText = Array.isArray(body.previous_results) && body.previous_results.length
    ? `\n\n【上一阶段已有产出】\n${body.previous_results.slice(0, 2).map(r => `### ${r.module} (v${r.revision})\n${String(r.report || '').slice(0, 2600)}`).join('\n\n')}`
    : '';

  const reqs = work.creative_requirements || {};
  const market = work.market || '美国 (US)';
  const platform = work.platform || 'TikTok';
  const lang = reqs.language || (market.includes('CN') ? 'zh-CN' : market.includes('JP') ? 'ja-JP' : market.includes('KR') ? 'ko-KR' : 'en-US');
  const userPrompt = [
    `当前任务名称：${work.title || '未命名新品'}`,
    `目标国家/市场：${market}`,
    `目标发布平台：${platform}`,
    `当前阶段：${moduleId}`,
    `目标与补充说明：${work.brief || `面向${market}的${platform}平台，先做真实买家痛点挖掘与本土化卖点提炼。`}`,
    `硬约束：最长时长 ${reqs.max_duration_seconds || 15} 秒 | 口播/文案目标语言 ${lang}（需符合${market}本土表达与${platform}平台生态） | 语速上限 ${reqs.max_wpm || 180} 词/分`,
    prevText
  ].join('\n');

  const geminiKey = process.env.GEMINI_API_KEY;
  const llmKey = process.env.LLM_API_KEY;

  if (!geminiKey && !llmKey) {
    return res.status(503).json({
      error: '尚未配置云端大模型 Key。请在 Vercel 项目 Settings → Environment Variables 中添加 GEMINI_API_KEY（或 LLM_API_KEY）并重新部署即可实时运行。'
    });
  }

  try {
    let out;
    let usedModel = '';
    const useSearch = ['needs', 'breakdown'].includes(moduleId);

    if (geminiKey) {
      usedModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
      try {
        out = await callGemini({ apiKey: geminiKey, model: usedModel, systemPrompt, userPrompt, useSearch });
      } catch (e) {
        // Fallback without search tool if grounding fails on specific key/region
        if (useSearch) {
          out = await callGemini({ apiKey: geminiKey, model: usedModel, systemPrompt, userPrompt, useSearch: false });
        } else {
          throw e;
        }
      }
    } else {
      usedModel = process.env.LLM_MODEL || 'deepseek-chat';
      const baseUrl = process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1';
      out = await callOpenAICompat({ apiKey: llmKey, baseUrl, model: usedModel, systemPrompt, userPrompt });
    }

    let report = out.text || '模型未返回正文，请重试。';
    if (out.sources?.length) {
      report += '\n\n---\n### 🌐 实时联网检索参考来源\n' + out.sources.map(s => `- ${s.title} (${s.url})`).join('\n');
    }

    const nextMap = {
      needs: '请审阅上述需求研究与 SAB 交接结论，点击右侧「阶段验收」通过后推进至「脚本创作」。',
      script: '英文执行稿已生成，可直接点击下方「🧪 送入 7 维盲评」检验质量，或点击右侧「阶段验收」推进。',
      breakdown: '爆款拆解完成，可结合拆解结构进入「需求研究」或「脚本创作」。',
      production: '文字制作准备完成，可交由 Cloudflare Seedream/Seedance 管线或实拍执行。',
      review: '复盘诊断完成，建议按上述最小变量开启下一轮开头 A/B 复测。'
    };

    return res.status(200).json({
      mode: 'live_ai',
      model: usedModel,
      grounded_count: out.sources?.length || 0,
      latency_ms: Date.now() - startedAt,
      summary: `${work.title || '新品'} · ${moduleId} 真实 AI 执行完成（${usedModel}${out.sources?.length ? ` · 联网引用 ${out.sources.length} 源` : ''}）`,
      report,
      next: nextMap[moduleId] || '请核查本轮产出并决定下一步流转。'
    });
  } catch (err) {
    return res.status(500).json({ error: `云端模型调用失败：${err.message}` });
  }
}
