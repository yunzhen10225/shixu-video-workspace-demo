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
  needs: `你是拾序工作台的「人群与需求深度调研（融合钟老师人群调研 SOP + SAB 卖点分级）」执行器。
核心铁律：调研不是写完整报告或囤爆款截图，而是为了**找红利、下判断、定内容策略**。顺序不可颠倒：**先判阶段与红利（敢于排除）→ 再做老外人群 5 层深度调研（L1–L5）→ 再定真实场景与卖点排序（SAB）**。
严格遵守以下规则：
1. 若已开启 Google Search 联网搜索工具，必须先检索目标产品/品类在目标海外市场（TikTok 评论区、Amazon/REI 差评、Reddit/垂类社区）的真实买家痛点、退货换购理由、替代土办法与反证；绝对不要编造不存在的帖子 URL 或虚构数据。
2. **阶段 0：市场与竞品阶段初筛（\`stage0_verdict\`）**：
   - 判断竞品当前所处阶段：\`起量期\`（学前置人群与卖点逻辑）/ \`放量期\`（学渠道结构与原生感执行）/ \`尾声期\`（模板过时，重点避坑）；
   - 判断是否存在三大红利之一：\`产品空间红利\` / \`人群未吃透红利\` / \`内容窗口红利\`；
   - 敢于下结论：\`推进\` 或 \`暂缓/排除\`，并给出防误导核查理由（不盲看 GMV 与纯围观播放）。
3. **阶段 1：老外人群 5 层深度调研（\`audience\`，拒绝泛泛年龄性别标签）**：
   - **L1 真实动机与触发瞬间（\`l1_trigger\`）**：在什么具体生活场景下、哪个瞬间让他突然想解决？不买会怎样？
   - **L2 认知与购买阶段分层（\`l2_tiers\`）**：明确区分 ① 强需求主动找品者（\`high_intent\`）；② 犹豫型买家（\`hesitant\`，卡在什么顾虑）；③ 无意识潜在人群（\`latent\`，天天嫌烦但压根没想到买这类品）；
   - **L3 购买顾虑与挑选标准（\`l3_objections\`）**：买前最担心的 2–3 个问题（注：疑虑直接决定后续镜头要拍什么实拍证据）；
   - **L4 观众原话与地道表达（\`l4_native_voice\`）**：老外吐槽麻烦或夸赞好处时的地道英文/当地原话 + 背后情绪（烦躁/惊讶/捡漏/避险），禁用中文直译腔；
   - **L5 原生感与审美约束（\`l5_native_aesthetics\`）**：真实使用环境与桌面道具长什么样？如何避免一眼像“商家硬广”？
   - **开拍准入 3 问检查（\`readiness_3q\`）**：① 明确卖给谁（哪一层人群、什么购买阶段）；② 为什么现在就会买；③ 用什么表达 + 可见实拍画面让老外停下来并信服。
4. **目标国家真实视觉场景调研（\`real_scenes\`，给后续 Seedream/Seedance 生图做依据）**：给出 2 个 100% 符合目标国家真实环境细节的使用场景 + 英文底图提示词（\`scene_prompt_en\`）。
5. 明确区分证据等级（仅限 "事实" | "买家自述" | "推断" 三选一），并严格按 **SAB（S 场景层不讲产品 → A 优势层引出产品 → B 利益层讲用户结果 + 合规边界）** 输出交接策略。
6. 请严格输出一个 \`\`\`json ... \`\`\` 代码块（不要输出多余解释文字），JSON 结构必须严格如下：
\`\`\`json
{
  "kind": "needs",
  "market": "目标市场",
  "platform": "目标平台",
  "stage0_verdict": {
    "decision": "推进 | 暂缓/排除",
    "competitor_stage": "起量期 | 放量期 | 尾声期",
    "dividend_type": "产品空间红利 | 人群未吃透红利 | 内容窗口红利",
    "rationale": "一句话立项或排除依据（含防误导提醒：区分围观播放与真实购买意图）"
  },
  "audience": {
    "core_persona": "核心精准人群（具体身份与高频刚需情境）",
    "l1_trigger": "L1 真实动机与触发瞬间：在什么具体生活场景下、哪个瞬间突然想买？不买会怎样？",
    "l2_tiers": {
      "high_intent": "强需求主动找品者：已在搜什么功能/比什么参数",
      "hesitant": "犹豫型买家：想要但卡在什么顾虑（怕难用/怕踩坑/怕买错）",
      "latent": "无意识潜在人群：生活里天天嫌烦，但压根没想过买此类产品"
    },
    "l3_objections": ["买前顾虑1（决定要拍什么实拍证据）", "买前顾虑2"],
    "l4_native_voice": ["老外地道原话1（标注情绪：如烦躁/避险/捡漏）", "原话2"],
    "l5_native_aesthetics": "L5 原生感与审美约束：真实环境、随手道具、打光与避免商家硬广感的要点",
    "active_channels": ["活跃本土社区/平台1", "社区2"],
    "avoid_persona": "不建议瞄准的伪需求或泛流量围观人群",
    "readiness_3q": {
      "who": "① 明确卖给谁（哪一层人群、什么购买阶段）",
      "why_now": "② 他为什么现在就会买（触发瞬间 + 核心购买理由）",
      "how_prove": "③ 用什么表达 + 可见实拍画面，老外才愿意停下来并信服"
    }
  },
  "real_scenes": [
    {
      "scene_name": "真实本土场景名（如：美区郊区皮卡早高峰主驾视角）",
      "usage_context": "真实使用场景需求与发生时机",
      "visual_details": "该国真实环境细节（建筑/内饰/材质/自然光/服饰，避免棚拍与国内元素）",
      "scene_prompt_en": "Photorealistic natural-light environment prompt in English for Seedream background generation",
      "visual_search_query": "用于在 Google Images 查该国真实参考图的英文关键词"
    }
  ],
  "pains": [
    {
      "tag": "痛点标签（4-8字）",
      "evidence_level": "事实 | 买家自述 | 推断",
      "source_platform": "Reddit / Amazon / TikTok / 评测站",
      "quote_original": "英文或目标市场当地原文短引文（25词以内，若为推断则写推断依据）",
      "summary_zh": "一句话中文直白总结",
      "source_url": "若联网搜到真实页面请填真实URL，否则留空字符串",
      "search_query": "用于在对应平台检索该痛点的3-6个目标语言精准关键词"
    }
  ],
  "counterexamples": ["不买/弃用原因或反证1", "反证2"],
  "sab": {
    "situation": "S：具体处境与触发问题（不讲产品）",
    "product_action": "A：产品可拍出的物理动作证明",
    "user_benefit": "B：有边界的用户可感知利益",
    "boundary": "严禁夸大的承诺边界"
  },
  "missing_materials": ["待补拍/待核查素材1", "素材2"]
}
\`\`\`
要求：pains 给 3-4 条高信息密度痛点，real_scenes 给 2 个典型本土实景，counterexamples 给 2-3 条，missing_materials 给 2-3 条。`,

  script: `你是拾序工作台的「初级分镜脚本（SAB 分层 + 人群交接 + 单变量 A/B 跑量开头）」执行器。
严格遵守以下规则：
1. **必须强绑定上一阶段的人群与场景调研结果**：
   - 0–3 秒 Hook 必须直接借用上一轮的 **L1 触发瞬间** 与 **L4 老外地道原话/情绪**，禁止写通用翻译腔或商家硬广开头；
   - 每镜的可见证明结果（\`visible_result\`）必须直接回应上一轮 **L3 购买顾虑**；
   - 画面场景（\`visual\`）必须落进上一轮调研出的 **目标国家真实场景与 L5 原生感置景约束**，避免棚拍感与国内元素。
2. 严格按 **S（Scene 场景层，只讲痛点处境、先不讲产品）→ A（Advantage 优势层，引出产品具体功能/设计解决麻烦）→ B（Benefit 利益层，讲用户得到的结果与情绪体验）** 顺序排列分镜，每镜必须标注 \`sab_layer\`（"S" | "A" | "B"）。
3. **单变量 A/B 跑量开头组（\`hook_ab_variants\`）**：按 GMV Max 高跑量开头与八大爆款开头方法论，**固定同一套正文画面与实拍证据不变，仅替换前 3 秒变量**，额外给出 2 个备选开头（从 \`风险控制提醒\` / \`退货否定反转\` / \`意外未说完的结果\` / \`反向吐槽高级夸\` / \`价格反差捡漏\` 中择优匹配），用于实测前 3 秒留存与扩人群。
4. 写完脚本后，输出 3 项脚本质量客观自检（\`director_check_60\`）：① 开头钩子能否留住目标人群；② 瞄准的人群准不准；③ 用户是否真的在意该痛点、广告感是否过重。
5. 请严格输出一个 \`\`\`json ... \`\`\` 代码块（不要输出多余解释文字），JSON 结构必须严格如下：
\`\`\`json
{
  "kind": "script",
  "hook_line": "主开头：前3秒核心目标语言口播钩子（S层场景切入，不急着推销产品）",
  "hook_ab_variants": [
    {
      "label": "备选开头 A",
      "mechanism": "风险控制提醒 | 退货否定反转 | 意外未说完的结果 | 反向吐槽高级夸 | 价格反差捡漏",
      "hook_line": "仅替换前3秒的地道目标语言口播（正文与实拍证据保持不变）",
      "target_shift": "这个开头圈的是哪类人群/抓住什么心理"
    },
    {
      "label": "备选开头 B",
      "mechanism": "退货否定反转",
      "hook_line": "仅替换前3秒的地道目标语言口播",
      "target_shift": "这个开头圈的是哪类人群/抓住什么心理"
    }
  ],
  "cta_line": "结尾行动引导（目标语言）",
  "duration_seconds": 15,
  "language": "en-US",
  "sab": {
    "situation": "S（场景层·不讲产品）：具体生活场景与痛点处境",
    "product_action": "A（优势层·引出产品）：产品什么设计/动作解决上述麻烦",
    "user_benefit": "B（利益层·讲用户结果）：用户获得的具体体验与情绪结果"
  },
  "shots": [
    {
      "id": "S1",
      "sab_layer": "S",
      "time_range": "0.0s - 2.8s",
      "visual": "简洁明确的动作画面（初级分镜，落进目标国家真实场景）",
      "voiceover": "自然地道目标语言口播",
      "visible_result": "观众亲眼看到的证明结果（直接回应L3顾虑）",
      "sfx": "音效/节奏提示"
    }
  ],
  "director_check_60": {
    "hook_verdict": "判断开头钩子第一句能不能留住目标人群",
    "audience_verdict": "判断瞄准的是不是高频刚需的精准人群",
    "pain_verdict": "判断用户是否真在意该痛点、是否存在过重广告感"
  },
  "constraints": ["执行约束1（如语速/道具/禁用夸大词）", "执行约束2"]
}
\`\`\`
要求：shots 输出 4-6 个连贯分镜，起止秒数严密衔接且总时长不超过任务上限。`,

  breakdown: `你是拾序工作台的「海外视频 5 层拆解与四件套沉淀」执行器。
核心原则：拆爆款要**盯来源不盯结果**（不是照抄脚本，而是拆出可跨品类迁移的部件）。若已开启 Google Search 联网搜索工具，请检索该品类在目标平台的典型爆款表现与评论区特征。
请严格输出一个 \`\`\`json ... \`\`\` 代码块（不要输出多余解释文字），JSON 结构必须严格如下：
\`\`\`json
{
  "kind": "breakdown",
  "sections": [
    { "title": "🔍 爆款 5 层底层拆解", "bullets": ["① 它在对谁说话（精准人群与购买阶段）...", "② 解决的是不是具体真实困扰...", "③ 卖点怎么自然嵌进内容而非硬塞...", "④ 靠什么留住老外看完（情绪/节奏/信息密度）...", "⑤ 模板所处阶段判断（新窗口 vs 已用烂尾声）..."] },
    { "title": "🧰 沉淀进素材库「四件套」", "bullets": ["老外情绪表达库（地道句式 + 情绪 + 语境）：...", "可视化画面逻辑库（可跨品类迁移的动作链，如移位→介入→复验）：...", "前3秒心理机制库（抓住了什么心理而非死抄原句）：...", "合理置景道具库（环境/随手道具/去广告感细节）：..."] },
    { "title": "⚠️ 可迁移结构与验证边界", "bullets": ["可直接迁移的部件：...", "不可盲目照抄或尚未验证的边界：..."] }
  ]
}
\`\`\``,

  production: `你是拾序工作台的「制作准备（AI与实拍分工 + 原生感 4 大硬标准 + 景别运镜）」执行器。
核心原则：
1. **AI 与实拍明确分工，不走极端纯 AI 抽卡**：
   - **AI 负责**：拿调研阶段搜到的**目标国家真实实景图作垫图/底图** + 产品图做自然融合，承担创意开头、高成本海外场景与卖点可视化补充；
   - **实拍负责**：真实手持体验、结构质感、物理性能对比与信任度关键镜头。
2. **原生感拍剪 4 大硬标准**（去精致广告风，让老外觉得“这就是我的生活”）：
   - 构图防抖：产品放九宫格中心，支架按录制后先稳 2–3 秒防起手晃；
   - 双层自然打光：大灯朝天花板打环境漫反射 + 小灯 45° 局部补光（防画面发暗、手发黑）；
   - 配音去 AI 感：核对抑扬顿挫，剪掉句间多余气口空拍防节奏拖沓；
   - 高画面密度：20 秒安排 15–17 个有效画面，动作交代完立即切镜，局部置景加入本土日常伴随道具。
请严格输出一个 \`\`\`json ... \`\`\` 代码块（不要输出多余解释文字），JSON 结构必须严格如下：
\`\`\`json
{
  "kind": "production",
  "sections": [
    { "title": "🎥 逐镜景别与运镜细化", "bullets": ["S1 [特写·手持稳2s] ...", "S2 [近景·快速切镜] ..."] },
    { "title": "🤖 AI 实景垫图融合 vs 📷 实拍分工清单", "bullets": ["[AI 实景底图融合] 镜号 + 使用哪张目标国实景底图 + 产品自然融入与微动指令...", "[必须实拍建立信任] 镜号 + 手持质感/物理证明动作要点..."] },
    { "title": "✨ 原生感拍剪 4 大硬标准与局部置景核查", "bullets": ["构图防抖与起手稳2秒：...", "双层自然光与局部置景道具（防棚拍感/国内感）：...", "配音去气口防 AI 腔与高画面密度（切镜节奏）：..."] }
  ]
}
\`\`\``,

  review: `你是拾序工作台的「内容排错复盘与 GMV Max 素材去留归因」执行器。
核心原则：拒绝只拉播放/点击/ROI 却不知下一条怎么改的“假复盘”，用**内容视角排错** + **GMV Max 素材去留铁律**：
- 缺失值保持未知，不得用平均观看时长推算 3 秒留存；
- 3 秒留存差/不消耗 → 先查开头是否圈错人、翻译腔/硬广首帧，**固定正文只换前 3 秒**；
- 有播无转化 → 看评论区是围观吃瓜还是询价/问用法，核查人群拉偏 / 卖点太浅 / 原生感违和；
- GMV Max 删素材铁律：优先清理“偶尔出单但 1–2 周起不来的鸡肋”与“日耗几十刀的同质素材”；**切忌误删**前期种草留人资产素材和扛消耗的老主力。
请严格输出一个 \`\`\`json ... \`\`\` 代码块（不要输出多余解释文字），JSON 结构必须严格如下：
\`\`\`json
{
  "kind": "review",
  "sections": [
    { "title": "🩺 内容排错与数据反向归因", "bullets": ["现象定位（3s留存 / 中期跳出 / 有播无转化）：...", "根因判定（拉错人 / 卖点太浅 / 原生感违和）：..."] },
    { "title": "⚖️ GMV Max 素材去留判定", "bullets": ["当前素材定位（扛消耗主力 / 种草人群资产 / 待清理鸡肋）：...", "操作建议（保留 / 勿误删 / 清理并替补）：..."] },
    { "title": "🔧 下一轮单变量修改指令", "bullets": ["固定不变部分：...", "唯一改动变量（如只换S1钩子或提前L3实拍证据）：..."] },
    { "title": "📚 可复用原因沉淀（内容表格三问）", "bullets": ["① 对谁说话、凭什么前3秒停下：...", "② 内容推进顺序如何把观众推向成交：...", "③ 可复用原因（换个品或换个切入点能否复用）：..."] }
  ]
}
\`\`\``
};

function isValidHttpUrl(url) {
  if (typeof url !== 'string' || !/^https?:\/\/\S+/i.test(url.trim())) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isSearchUrl(url) {
  if (!isValidHttpUrl(url)) return false;
  try {
    const u = new URL(url.trim());
    const host = u.hostname.toLowerCase();
    const path = u.pathname.toLowerCase();
    if (host.includes('google.') && path.startsWith('/search')) return true;
    if (host.includes('reddit.com') && path.startsWith('/search')) return true;
    if (host.includes('amazon.') && (path === '/s' || path.startsWith('/s/'))) return true;
    if (host.includes('tiktok.com') && path.startsWith('/search')) return true;
    if (host.includes('youtube.com') && path.startsWith('/results')) return true;
    return false;
  } catch {
    return false;
  }
}

function safeJsonParse(str) {
  if (typeof str !== 'string') return null;
  const trimmed = str.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    try {
      const cleaned = trimmed.replace(/,\s*([}\]])/g, '$1');
      return JSON.parse(cleaned);
    } catch {
      return null;
    }
  }
}

function extractJsonFromText(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;

  // 1. Try fenced ```json ... ``` or ``` ... ``` blocks
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  const candidates = [];
  let match;
  while ((match = fenceRegex.exec(rawText)) !== null) {
    if (match[1] && match[1].trim()) candidates.push(match[1].trim());
  }
  for (let i = candidates.length - 1; i >= 0; i--) {
    const parsed = safeJsonParse(candidates[i]);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  }

  // 2. Try direct parse
  const direct = safeJsonParse(rawText);
  if (direct && typeof direct === 'object' && !Array.isArray(direct)) return direct;

  // 3. Try outermost { ... }
  const firstBrace = rawText.indexOf('{');
  const lastBrace = rawText.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = rawText.slice(firstBrace, lastBrace + 1);
    const parsed = safeJsonParse(sliced);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  }

  return null;
}

function toStringArray(val) {
  if (!Array.isArray(val)) return [];
  return val
    .map(item => (typeof item === 'string' ? item.trim() : item ? String(item).trim() : ''))
    .filter(Boolean);
}

function buildFallbackSearchUrl({ sourcePlatform, productTitle, quote, tag, searchQuery }) {
  const plat = String(sourcePlatform || '').toLowerCase();
  const baseQuery = String(searchQuery || '').trim()
    || [productTitle, quote || tag].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 90)
    || 'product review';

  if (plat.includes('reddit')) {
    return `https://www.reddit.com/search/?q=${encodeURIComponent(baseQuery)}`;
  }
  if (plat.includes('amazon')) {
    return `https://www.google.com/search?q=${encodeURIComponent(`site:amazon.com ${baseQuery}`)}`;
  }
  if (plat.includes('tiktok')) {
    return `https://www.google.com/search?q=${encodeURIComponent(`site:tiktok.com ${baseQuery}`)}`;
  }
  if (plat.includes('youtube')) {
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(baseQuery)}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(baseQuery)}`;
}

function normalizeEvidenceLevel(level) {
  const s = String(level || '').trim();
  if (s.includes('事实')) return '事实';
  if (s.includes('买家') || s.includes('自述')) return '买家自述';
  return '推断';
}

function matchGroundedSource(pain, groundedSources, usedIndices) {
  if (!groundedSources.length) return null;

  const rawUrl = String(pain.source_url || '').trim();
  if (isValidHttpUrl(rawUrl) && !isSearchUrl(rawUrl)) {
    const exactIdx = groundedSources.findIndex(s => s.url === rawUrl);
    if (exactIdx !== -1) {
      usedIndices.add(exactIdx);
      return groundedSources[exactIdx];
    }
    try {
      const targetHost = new URL(rawUrl).hostname.replace(/^www\./, '').toLowerCase();
      const hostIdx = groundedSources.findIndex(s => {
        try {
          const h = new URL(s.url).hostname.replace(/^www\./, '').toLowerCase();
          return h === targetHost || (s.title || '').toLowerCase().includes(targetHost);
        } catch {
          return false;
        }
      });
      if (hostIdx !== -1) {
        usedIndices.add(hostIdx);
        return groundedSources[hostIdx];
      }
    } catch {
      // ignore invalid URL
    }
  }

  const plat = String(pain.source_platform || '').toLowerCase();
  const platTokens = ['reddit', 'amazon', 'tiktok', 'youtube', 'trustpilot', 'wirecutter', 'rtings', 'quora']
    .filter(tok => plat.includes(tok));

  if (platTokens.length) {
    const platIdx = groundedSources.findIndex((s, idx) => {
      if (usedIndices.has(idx)) return false;
      const hay = `${s.title} ${s.url}`.toLowerCase();
      return platTokens.some(tok => hay.includes(tok));
    });
    if (platIdx !== -1) {
      usedIndices.add(platIdx);
      return groundedSources[platIdx];
    }
  }

  const nextUnusedIdx = groundedSources.findIndex((_, idx) => !usedIndices.has(idx));
  if (nextUnusedIdx !== -1) {
    usedIndices.add(nextUnusedIdx);
    return groundedSources[nextUnusedIdx];
  }

  return null;
}

function normalizeNeedsStructured(parsed, { market, platform, productTitle, groundedSources }) {
  const usedIndices = new Set();
  const rawPains = Array.isArray(parsed.pains) ? parsed.pains : [];
  const pains = rawPains.map((p, idx) => {
    const item = p && typeof p === 'object' ? p : {};
    const tag = String(item.tag || `痛点 ${idx + 1}`).trim();
    const evidence_level = normalizeEvidenceLevel(item.evidence_level);
    const source_platform = String(item.source_platform || platform || '海外社媒').trim();
    const quote_original = String(item.quote_original || '').trim();
    const summary_zh = String(item.summary_zh || '').trim();

    const matched = matchGroundedSource(item, groundedSources, usedIndices);
    let source_url = '';
    let source_is_search = false;

    if (matched) {
      source_url = matched.url;
      source_is_search = false;
    } else if (isSearchUrl(item.source_url)) {
      source_url = String(item.source_url).trim();
      source_is_search = true;
    } else {
      source_url = buildFallbackSearchUrl({
        sourcePlatform: source_platform,
        productTitle,
        quote: quote_original,
        tag,
        searchQuery: item.search_query
      });
      source_is_search = true;
    }

    return {
      tag,
      evidence_level,
      source_platform,
      quote_original,
      summary_zh,
      source_url,
      source_is_search
    };
  });

  const sabRaw = parsed.sab && typeof parsed.sab === 'object' ? parsed.sab : {};
  const s0Raw = parsed.stage0_verdict && typeof parsed.stage0_verdict === 'object' ? parsed.stage0_verdict : null;
  const audRaw = parsed.audience && typeof parsed.audience === 'object' ? parsed.audience : null;
  const l2Raw = audRaw?.l2_tiers && typeof audRaw.l2_tiers === 'object' ? audRaw.l2_tiers : null;
  const r3Raw = audRaw?.readiness_3q && typeof audRaw.readiness_3q === 'object' ? audRaw.readiness_3q : null;
  const rawScenes = Array.isArray(parsed.real_scenes) ? parsed.real_scenes : [];
  const real_scenes = rawScenes.map((sc, idx) => {
    const item = sc && typeof sc === 'object' ? sc : {};
    const q = String(item.visual_search_query || `${market} ${item.scene_name || productTitle} real life`).trim();
    return {
      scene_name: String(item.scene_name || `本土场景 ${idx + 1}`).trim(),
      usage_context: String(item.usage_context || '').trim(),
      visual_details: String(item.visual_details || '').trim(),
      scene_prompt_en: String(item.scene_prompt_en || '').trim(),
      visual_search_query: q,
      ref_search_url: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`,
      preview_images: []
    };
  });

  return {
    kind: 'needs',
    market: String(parsed.market || market).trim(),
    platform: String(parsed.platform || platform).trim(),
    stage0_verdict: s0Raw ? {
      decision: String(s0Raw.decision || '推进').trim(),
      competitor_stage: String(s0Raw.competitor_stage || '').trim(),
      dividend_type: String(s0Raw.dividend_type || '').trim(),
      rationale: String(s0Raw.rationale || '').trim()
    } : null,
    audience: audRaw ? {
      core_persona: String(audRaw.core_persona || '').trim(),
      lifestyle_habits: String(audRaw.lifestyle_habits || audRaw.l1_trigger || '').trim(),
      l1_trigger: String(audRaw.l1_trigger || audRaw.lifestyle_habits || '').trim(),
      l2_tiers: l2Raw ? {
        high_intent: String(l2Raw.high_intent || '').trim(),
        hesitant: String(l2Raw.hesitant || '').trim(),
        latent: String(l2Raw.latent || '').trim()
      } : null,
      l3_objections: toStringArray(audRaw.l3_objections),
      l4_native_voice: toStringArray(audRaw.l4_native_voice),
      l5_native_aesthetics: String(audRaw.l5_native_aesthetics || '').trim(),
      active_channels: toStringArray(audRaw.active_channels),
      avoid_persona: String(audRaw.avoid_persona || '').trim(),
      readiness_3q: r3Raw ? {
        who: String(r3Raw.who || '').trim(),
        why_now: String(r3Raw.why_now || '').trim(),
        how_prove: String(r3Raw.how_prove || '').trim()
      } : null
    } : null,
    real_scenes,
    pains,
    counterexamples: toStringArray(parsed.counterexamples),
    sab: {
      situation: String(sabRaw.situation || '').trim(),
      product_action: String(sabRaw.product_action || '').trim(),
      user_benefit: String(sabRaw.user_benefit || '').trim(),
      boundary: String(sabRaw.boundary || '').trim()
    },
    missing_materials: toStringArray(parsed.missing_materials),
    grounded_sources: groundedSources
  };
}

function normalizeScriptStructured(parsed, { durationSeconds, lang }) {
  const sabRaw = parsed.sab && typeof parsed.sab === 'object' ? parsed.sab : {};
  const rawShots = Array.isArray(parsed.shots) ? parsed.shots : [];
  const shots = rawShots.map((s, idx) => {
    const item = s && typeof s === 'object' ? s : {};
    const layer = String(item.sab_layer || '').toUpperCase();
    return {
      id: String(item.id || `S${idx + 1}`).trim(),
      sab_layer: ['S', 'A', 'B'].includes(layer) ? layer : (idx === 0 ? 'S' : idx < rawShots.length - 1 ? 'A' : 'B'),
      time_range: String(item.time_range || '').trim(),
      visual: String(item.visual || '').trim(),
      voiceover: String(item.voiceover || '').trim(),
      visible_result: String(item.visible_result || '').trim(),
      sfx: String(item.sfx || '').trim()
    };
  });
  const checkRaw = parsed.director_check_60 && typeof parsed.director_check_60 === 'object' ? parsed.director_check_60 : null;
  const rawVariants = Array.isArray(parsed.hook_ab_variants) ? parsed.hook_ab_variants : [];
  const hook_ab_variants = rawVariants.map((v, idx) => {
    const item = v && typeof v === 'object' ? v : {};
    return {
      label: String(item.label || `备选开头 ${String.fromCharCode(65 + idx)}`).trim(),
      mechanism: String(item.mechanism || '单变量开头').trim(),
      hook_line: String(item.hook_line || '').trim(),
      target_shift: String(item.target_shift || '').trim()
    };
  }).filter(v => v.hook_line);

  return {
    kind: 'script',
    hook_line: String(parsed.hook_line || shots[0]?.voiceover || '').trim(),
    hook_ab_variants,
    cta_line: String(parsed.cta_line || shots[shots.length - 1]?.voiceover || '').trim(),
    duration_seconds: Number(parsed.duration_seconds) || durationSeconds,
    language: String(parsed.language || lang).trim(),
    sab: {
      situation: String(sabRaw.situation || '').trim(),
      product_action: String(sabRaw.product_action || '').trim(),
      user_benefit: String(sabRaw.user_benefit || '').trim()
    },
    shots,
    director_check_60: checkRaw ? {
      hook_verdict: String(checkRaw.hook_verdict || '').trim(),
      audience_verdict: String(checkRaw.audience_verdict || '').trim(),
      pain_verdict: String(checkRaw.pain_verdict || '').trim()
    } : null,
    constraints: toStringArray(parsed.constraints)
  };
}

function parseMarkdownToSections(rawText) {
  const lines = String(rawText || '').split(/\r?\n/);
  const sections = [];
  let current = { title: '核心结论', bullets: [] };
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const heading = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (heading) {
      if (current.bullets.length) sections.push(current);
      current = { title: heading[1].replace(/\*\*/g, '').trim(), bullets: [] };
    } else {
      const bullet = trimmed.replace(/^[-*•\d.]+\s+/, '').trim();
      if (bullet) current.bullets.push(bullet);
    }
  }
  if (current.bullets.length) sections.push(current);
  return sections;
}

function normalizeGenericStructured(moduleId, parsed, rawText, groundedSources) {
  let sections = [];
  if (parsed && Array.isArray(parsed.sections)) {
    sections = parsed.sections
      .map(sec => {
        if (!sec || typeof sec !== 'object') return null;
        const title = String(sec.title || '').trim();
        const bullets = toStringArray(sec.bullets);
        if (!title && !bullets.length) return null;
        return { title: title || '要点', bullets };
      })
      .filter(Boolean);
  }
  if (!sections.length) {
    sections = parseMarkdownToSections(rawText);
  }
  const out = {
    kind: moduleId,
    sections
  };
  if (groundedSources.length) {
    out.grounded_sources = groundedSources;
  }
  return out;
}

function renderMarkdownReport(structured, rawText, groundedSources) {
  if (!structured) {
    let fallback = rawText || '模型未返回正文，请重试。';
    if (groundedSources.length) {
      fallback += '\n\n---\n### 🌐 实时联网检索参考来源\n' + groundedSources.map(s => `- [${s.title}](${s.url})`).join('\n');
    }
    return fallback;
  }

  if (structured.kind === 'needs') {
    const s0 = structured.stage0_verdict;
    const aud = structured.audience;
    const scenes = Array.isArray(structured.real_scenes) ? structured.real_scenes : [];
    const lines = [];
    if (s0) {
      lines.push(
        `## 0. 市场与竞品阶段初筛`,
        `- **结论**：${s0.decision || '推进'} ｜ **竞品阶段**：${s0.competitor_stage || '—'} ｜ **红利点**：${s0.dividend_type || '—'}`,
        `- **判断依据**：${s0.rationale || '—'}`,
        ''
      );
    }
    if (aud) {
      lines.push(
        `## 1. 目标国家人群 5 层深度调研（L1–L5）`,
        `- **核心精准人群**：${aud.core_persona || '—'}`,
        `- **L1 真实动机与触发瞬间**：${aud.l1_trigger || aud.lifestyle_habits || '—'}`
      );
      if (aud.l2_tiers) {
        lines.push(
          `- **L2 强需求找品者**：${aud.l2_tiers.high_intent || '—'}`,
          `- **L2 犹豫型买家**：${aud.l2_tiers.hesitant || '—'}`,
          `- **L2 无意识潜在人群**：${aud.l2_tiers.latent || '—'}`
        );
      }
      if (aud.l3_objections?.length) lines.push(`- **L3 购买顾虑（决定实拍证据）**：${aud.l3_objections.join('；')}`);
      if (aud.l4_native_voice?.length) lines.push(`- **L4 老外地道原话与情绪**：${aud.l4_native_voice.join(' ｜ ')}`);
      if (aud.l5_native_aesthetics) lines.push(`- **L5 原生感与置景约束**：${aud.l5_native_aesthetics}`);
      if (aud.avoid_persona) lines.push(`- **避开伪需求人群**：${aud.avoid_persona}`);
      if (aud.readiness_3q) {
        lines.push(
          `- **开拍准入 3 问**：卖给谁=${aud.readiness_3q.who || '—'} ｜ 为什么现在买=${aud.readiness_3q.why_now || '—'} ｜ 怎么拍才信服=${aud.readiness_3q.how_prove || '—'}`
        );
      }
      lines.push('');
    }
    if (scenes.length) {
      lines.push(
        `## 2. 目标国家真实视觉场景（实景底图与分镜置景依据）`,
        ...scenes.map((sc, i) => `${i + 1}. **${sc.scene_name}**：${sc.usage_context}｜环境细节：${sc.visual_details}`),
        ''
      );
    }
    lines.push(
      `## 3. 海外真实痛点与溯源证据（${structured.market} · ${structured.platform}）`,
      ...structured.pains.map((p, i) =>
        `${i + 1}. **${p.tag}**（${p.evidence_level} · ${p.source_platform}）\n` +
        (p.quote_original ? `   - 原文引文：${p.quote_original}\n` : '') +
        `   - 中文总结：${p.summary_zh}\n` +
        `   - 溯源链接：${p.source_url}${p.source_is_search ? '（平台检索直达）' : ''}`
      ),
      '',
      '## 4. 交接给脚本的 SAB 因果链',
      `- **S（处境与问题·不讲产品）**：${structured.sab.situation}`,
      `- **A（产品物理动作证明）**：${structured.sab.product_action}`,
      `- **B（有边界用户利益）**：${structured.sab.user_benefit}`,
      `- **合规与承诺边界**：${structured.sab.boundary}`,
      '',
      '## 5. 不买原因与反证',
      ...(structured.counterexamples.length ? structured.counterexamples.map(c => `- ${c}`) : ['- 暂无']),
      '',
      '## 6. 待补拍 / 待核查素材',
      ...(structured.missing_materials.length ? structured.missing_materials.map(m => `- ${m}`) : ['- 暂无'])
    );
    if (structured.grounded_sources?.length) {
      lines.push('', '---', '### 🌐 实时联网检索参考来源', ...structured.grounded_sources.map(s => `- [${s.title}](${s.url})`));
    }
    return lines.join('\n');
  }

  if (structured.kind === 'script') {
    const lines = [
      `## 1. 核心钩子与收口（${structured.language} · ${structured.duration_seconds}s）`,
      `- **Hook（前3秒）**：${structured.hook_line}`,
      `- **CTA（结尾引导）**：${structured.cta_line}`,
      '',
      '## 2. SAB 因果主线',
      `- **S**：${structured.sab.situation}`,
      `- **A**：${structured.sab.product_action}`,
      `- **B**：${structured.sab.user_benefit}`,
      '',
      '## 3. 逐镜执行表',
      ...structured.shots.map(s =>
        `- **${s.id} [${s.time_range}]**\n` +
        `  - 画面动作：${s.visual}\n` +
        `  - 口播 VO：${s.voiceover}\n` +
        `  - 可见证明：${s.visible_result}\n` +
        (s.sfx ? `  - 音效节奏：${s.sfx}` : '')
      ),
      '',
      '## 4. 执行约束',
      ...(structured.constraints.length ? structured.constraints.map(c => `- ${c}`) : ['- 暂无'])
    ];
    return lines.join('\n');
  }

  const lines = [];
  for (const sec of structured.sections || []) {
    lines.push(`## ${sec.title}`);
    for (const b of sec.bullets || []) lines.push(`- ${b}`);
    lines.push('');
  }
  if (groundedSources.length) {
    lines.push('---', '### 🌐 实时联网检索参考来源', ...groundedSources.map(s => `- [${s.title}](${s.url})`));
  }
  return lines.join('\n').trim() || rawText;
}

function extractGroundedSources(cand) {
  const seen = new Set();
  const sources = [];
  const addSource = (title, url) => {
    const cleanUrl = String(url || '').trim();
    if (!isValidHttpUrl(cleanUrl) || seen.has(cleanUrl)) return;
    seen.add(cleanUrl);
    let cleanTitle = String(title || '').trim();
    if (!cleanTitle) {
      try {
        cleanTitle = new URL(cleanUrl).hostname.replace(/^www\./, '');
      } catch {
        cleanTitle = cleanUrl;
      }
    }
    sources.push({ title: cleanTitle, url: cleanUrl });
  };

  const chunks = cand?.groundingMetadata?.groundingChunks || [];
  for (const c of chunks) {
    if (c?.web) addSource(c.web.title, c.web.uri || c.web.url);
    if (c?.retrievedContext) addSource(c.retrievedContext.title, c.retrievedContext.uri || c.retrievedContext.url);
  }

  const citations = cand?.citationMetadata?.citationSources || [];
  for (const s of citations) {
    addSource(s?.title, s?.uri || s?.url);
  }

  return sources.slice(0, 10);
}

async function callGemini({ apiKey, model, systemPrompt, userPrompt, useSearch }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  // Note: Do NOT set responseMimeType: 'application/json' when google_search is enabled,
  // as Gemini API rejects combining Google Search Grounding with JSON responseMimeType.
  const payload = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: { temperature: 0.35, maxOutputTokens: 6144 }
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
  const text = (cand?.content?.parts || [])
    .filter(p => !p.thought && typeof p.text === 'string')
    .map(p => p.text)
    .join('')
    .trim();
  const sources = extractGroundedSources(cand);
  const webSearchQueries = Array.isArray(cand?.groundingMetadata?.webSearchQueries)
    ? cand.groundingMetadata.webSearchQueries
    : [];
  return { text, sources, webSearchQueries };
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
      temperature: 0.35,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error?.message || `LLM API 错误 (${resp.status})`);
  return { text: data.choices?.[0]?.message?.content?.trim() || '', sources: [], webSearchQueries: [] };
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
    ? `\n\n【上一阶段已有产出（必须严格承接其中的人群分层、地道原话、购买顾虑、本土实景与 SAB 策略）】\n${body.previous_results.slice(0, 2).map(r => `### ${r.module} (v${r.revision})\n${String(r.report || '').slice(0, 4800)}`).join('\n\n')}`
    : '';

  const reqs = work.creative_requirements || {};
  const market = work.market || '美国 (US)';
  const platform = work.platform || 'TikTok';
  const durationSeconds = Number(reqs.max_duration_seconds) || 15;
  const lang = reqs.language || (market.includes('CN') ? 'zh-CN' : market.includes('JP') ? 'ja-JP' : market.includes('KR') ? 'ko-KR' : 'en-US');
  const useSearch = ['needs', 'breakdown'].includes(moduleId);

function resolveResearchChannels({ productTitle, market, platform }) {
  const text = String(productTitle || '').toLowerCase();
  let category = '综合消费品';
  let verticalSites = ['Amazon 2-3星差评', 'YouTube 实测评论区'];
  let redditSubs = ['r/BuyItForLife', 'r/reviews'];

  if (/(app|saas|ai|软件|工具|插件|助手|记账|识别|翻译|剪辑|生成)/i.test(text)) {
    category = 'AI App / 软件工具';
    verticalSites = ['App Store / Google Play 1-3星差评', 'Product Hunt', 'X (Twitter) 真实吐槽'];
    redditSubs = ['r/apps', 'r/artificial', 'r/SideProject'];
  } else if (/(车|汽配|支架|magsafe|行车|胎压|充电|耳机|键盘|数码|mount|car|charger)/i.test(text)) {
    category = '汽配 / 3C 数码';
    verticalSites = ['Amazon 2-3星差评', 'YouTube 实测评论区', 'RTINGS / 垂直车友论坛'];
    redditSubs = ['r/cars', 'r/gadgets', 'r/MagSafe'];
  } else if (/(登山|露营|帐篷|户外|徒步|运动|野营|hiking|camp|outdoor|pole|lantern)/i.test(text)) {
    category = '户外 / 运动装备';
    verticalSites = ['REI / Backcountry 买家评价', 'Amazon 2-3星差评', 'Wirecutter 评测'];
    redditSubs = ['r/CampingGear', 'r/hiking', 'r/Ultralight'];
  } else if (/(宠|猫|狗|饮水|粮|美妆|护肤|粉底|面霜|家居|厨房|收纳|冰格|pet|dog|cat|skin|beauty|kitchen)/i.test(text)) {
    category = '家居 / 宠物 / 美妆日用';
    verticalSites = ['Home Depot / Chewy / Sephora 评价', 'Amazon 2-3星差评', 'Facebook 垂类兴趣群'];
    redditSubs = ['r/BuyItForLife', 'r/SkincareAddiction', 'r/dogs'];
  }

  let marketChannels = [];
  let useRedditApi = false;
  if (market.includes('日本') || market.includes('JP')) {
    marketChannels = ['Amazon.co.jp', 'X (Twitter JP)', '価格.com / @cosme', 'Yahoo!知恵袋'];
  } else if (market.includes('韩国') || market.includes('KR')) {
    marketChannels = ['Coupang 差评', 'Naver Cafe / Blog', 'Olive Young', 'YouTube KR'];
  } else if (market.includes('东南亚') || market.includes('SEA')) {
    marketChannels = ['Shopee / Lazada 中差评', 'TikTok Shop 评论区', 'Facebook 本地群'];
  } else if (market.includes('中东') || market.includes('MENA')) {
    marketChannels = ['Noon / Amazon.ae', 'TikTok / Snapchat 评论区', 'Instagram'];
  } else if (market.includes('中国大陆') || market.includes('CN')) {
    marketChannels = ['小红书避坑帖', '京东 / 天猫中差评', '抖音评论区', '知乎'];
  } else {
    marketChannels = [...redditSubs.slice(0, 2), ...verticalSites.slice(0, 2)];
    useRedditApi = true;
  }

  const channels = [...new Set([...marketChannels, `${platform} 评论区与爆款互动`])].slice(0, 5);
  return { category, channels, redditSubs, useRedditApi };
}

async function fetchSandbaseRedditPosts({ apiKey, productTitle, market }) {
  if (!apiKey || !productTitle) return [];
  const q = `${productTitle} review problem`;
  try {
    const resp = await fetch('https://api.sandbase.ai/v1/runs', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'reddit/app/dynamic-search',
        input: {
          query: q,
          search_type: 'post',
          sort: 'RELEVANCE',
          time_range: 'year',
          need_format: true
        }
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) return [];
    const raw = await resp.json();
    const out = raw?.output ?? raw?.data ?? raw;
    const root = Array.isArray(out) ? out[0] : out;
    const children = root?.data?.children || root?.children || [];
    const posts = [];
    for (const item of children) {
      const p = item?.post || item;
      if (!p) continue;
      const url = p.url && /^https?:\/\//i.test(p.url)
        ? p.url
        : (p.permalink ? `https://www.reddit.com${p.permalink}` : '');
      if (!url) continue;
      const sub = typeof p.subreddit === 'object' ? p.subreddit?.name : p.subreddit;
      const bodyText = String(p.content?.markdown || p.selftext || '').replace(/\s+/g, ' ').trim();
      const imgMatch = bodyText.match(/https?:\/\/i\.redd\.it\/[^\s)"']+\.(?:jpg|jpeg|png|webp)/i);
      const userImage = p.media?.url || p.thumbnail?.url || (imgMatch ? imgMatch[0] : '');
      posts.push({
        title: String(p.postTitle || p.title || 'Reddit Discussion').trim(),
        subreddit: sub ? `r/${sub}` : 'Reddit',
        url,
        comments: Number(p.commentCount || 0),
        score: Number(p.score || 0),
        excerpt: bodyText.slice(0, 320),
        user_image: /^https?:\/\//i.test(String(userImage || '')) ? String(userImage) : ''
      });
      if (posts.length >= 6) break;
    }
    return posts;
  } catch {
    return [];
  }
}

  const routePlan = resolveResearchChannels({ productTitle: work.title || '', market, platform });
  const uc = work.user_choices && typeof work.user_choices === 'object' ? work.user_choices : null;
  const userChoiceBlock = uc && ['script', 'production'].includes(moduleId)
    ? [
        '\n【用户拍板锁定的本条视频方向（最高优先级，必须 100% 严格按此执行，不得擅自偏离）】',
        uc.tier_label ? `- 锁定目标人群分层：${uc.tier_label}${uc.tier_desc ? `（${uc.tier_desc}）` : ''}` : '',
        Array.isArray(uc.selected_pains) && uc.selected_pains.length
          ? `- 锁定本条重点痛点（仅围绕以下痛点展开，不要贪多塞入未勾选的痛点）：\n` +
            uc.selected_pains.map((p, i) => `  ${i + 1}. ${p.tag}：${p.summary_zh}${p.quote_original ? `（原话参考：${p.quote_original}）` : ''}`).join('\n')
          : '',
        uc.selected_scene?.scene_name
          ? `- 锁定主实景底图场景（所有核心镜头必须落在此真实场景中）：${uc.selected_scene.scene_name}｜使用需求：${uc.selected_scene.usage_context || '—'}｜环境细节：${uc.selected_scene.visual_details || '—'}`
          : ''
      ].filter(Boolean).join('\n')
    : '';
  const userPrompt = [
    `当前任务名称：${work.title || '未命名新品'}`,
    `自动识别产品品类：${routePlan.category}`,
    `目标国家/市场：${market}`,
    `目标发布平台：${platform}`,
    `本轮动态路由调研阵地：${routePlan.channels.join('、')}`,
    `当前阶段：${moduleId}`,
    `目标与补充说明：${work.brief || `面向${market}的${platform}平台，优先从「${routePlan.channels.join(' / ')}」挖掘真实买家痛点、人群特征与本土视觉场景。`}`,
    `硬约束：最长时长 ${durationSeconds} 秒 | 口播/文案目标语言 ${lang}（需符合${market}本土表达与${platform}平台生态） | 语速上限 ${reqs.max_wpm || 180} 词/分`,
    useSearch ? `联网要求：请优先围绕路由阵地（${routePlan.channels.join(' / ')}）调用 Google Search 检索真实买家差评、痛点讨论与反证，再按约定 JSON 格式输出。` : '',
    userChoiceBlock,
    prevText
  ].filter(Boolean).join('\n');

  const geminiKey = process.env.GEMINI_API_KEY;
  const llmKey = process.env.LLM_API_KEY;
  const sandbaseKey = process.env.SANDBASE_API_KEY;

  if (!geminiKey && !llmKey) {
    return res.status(503).json({
      error: '尚未配置云端大模型 Key。请在 Vercel 项目 Settings → Environment Variables 中添加 GEMINI_API_KEY（或 LLM_API_KEY）并重新部署即可实时运行。'
    });
  }

  try {
    let redditPosts = [];
    if (moduleId === 'needs' && sandbaseKey && routePlan.useRedditApi) {
      redditPosts = await fetchSandbaseRedditPosts({ apiKey: sandbaseKey, productTitle: work.title || '', market });
    }
    const redditContext = redditPosts.length
      ? `\n\n【已通过 SandBase 实时采集到的真实 Reddit 海外买家原帖（请优先引用以下真实原话并原样填写对应的 source_url）】\n` +
        redditPosts.map((p, i) => `${i + 1}. [${p.subreddit} · ${p.comments}评论] ${p.title}\nURL: ${p.url}\n原文摘要: ${p.excerpt}`).join('\n\n')
      : '';
    const finalUserPrompt = userPrompt + redditContext;

    let out;
    let usedModel = '';
    let searchFallbackReason = '';

    if (geminiKey) {
      usedModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
      try {
        out = await callGemini({ apiKey: geminiKey, model: usedModel, systemPrompt, userPrompt: finalUserPrompt, useSearch });
      } catch (e) {
        // Fallback without search tool if grounding fails on specific model/key/region
        if (useSearch) {
          searchFallbackReason = e.message || 'google_search_failed';
          out = await callGemini({ apiKey: geminiKey, model: usedModel, systemPrompt, userPrompt: finalUserPrompt, useSearch: false });
        } else {
          throw e;
        }
      }
    } else {
      usedModel = process.env.LLM_MODEL || 'deepseek-chat';
      const baseUrl = process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1';
      out = await callOpenAICompat({ apiKey: llmKey, baseUrl, model: usedModel, systemPrompt, userPrompt: finalUserPrompt });
    }

    const redditGrounded = redditPosts.map(p => ({ title: `${p.subreddit}: ${p.title}`, url: p.url, user_image: p.user_image }));
    const groundedSources = [...redditGrounded, ...(Array.isArray(out.sources) ? out.sources : [])];
    const parsedJson = extractJsonFromText(out.text);

    let structured = null;
async function fetchRealScenePhotos(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  const photos = [];
  const pushUnique = item => {
    if (!item?.thumb || photos.length >= 2) return;
    if (!photos.some(p => p.thumb === item.thumb)) photos.push(item);
  };

  try {
    const r = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=4`, {
      headers: { 'User-Agent': 'ShixuWorkspace/1.0' },
      signal: AbortSignal.timeout(3200)
    });
    if (r.ok) {
      const data = await r.json();
      for (const item of (data.results || [])) {
        if (item?.thumbnail && item?.url) {
          pushUnique({ thumb: item.thumbnail, url: item.foreign_landing_url || item.url, title: item.title || q, source: 'Openverse' });
        }
      }
    }
  } catch {}

  if (photos.length < 2) {
    try {
      const r2 = await fetch(`https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=4&prop=imageinfo&iiprop=url|mime&iiurlwidth=640&format=json`, {
        headers: { 'User-Agent': 'ShixuWorkspace/1.0' },
        signal: AbortSignal.timeout(3200)
      });
      if (r2.ok) {
        const data2 = await r2.json();
        for (const p of Object.values(data2.query?.pages || {})) {
          const info = p?.imageinfo?.[0];
          if (info?.thumburl && /^image\/(jpeg|png|webp)$/i.test(info.mime || '')) {
            pushUnique({ thumb: info.thumburl, url: info.descriptionurl || info.url || info.thumburl, title: String(p.title || q).replace(/^File:/, ''), source: 'Wikimedia' });
          }
        }
      }
    } catch {}
  }

  return photos;
}

    if (moduleId === 'needs' && parsedJson) {
      structured = normalizeNeedsStructured(parsedJson, {
        market,
        platform,
        productTitle: work.title || '',
        groundedSources
      });
      structured.routing = { category: routePlan.category, channels: routePlan.channels };
      if (Array.isArray(structured.real_scenes) && structured.real_scenes.length) {
        await Promise.all(structured.real_scenes.slice(0, 3).map(async sc => {
          sc.preview_images = await fetchRealScenePhotos(sc.visual_search_query || sc.scene_name);
        }));
      }
    } else if (moduleId === 'script' && parsedJson) {
      structured = normalizeScriptStructured(parsedJson, {
        durationSeconds,
        lang
      });
    } else if (!['needs', 'script'].includes(moduleId)) {
      structured = normalizeGenericStructured(moduleId, parsedJson, out.text, groundedSources);
    }

    const report = renderMarkdownReport(structured, out.text, groundedSources);

    const nextMap = {
      needs: '请审阅上述需求研究与 SAB 交接结论，直接一键推进生成英文分镜脚本。',
      script: '分镜执行稿已生成，可直接送入 7 维防污染盲评或复制纯文本口播稿。',
      breakdown: '爆款拆解完成，可结合拆解结构进入「需求研究」或「脚本创作」。',
      production: '文字制作准备完成，可交由 Cloudflare Seedream/Seedance 管线或实拍执行。',
      review: '复盘诊断完成，建议按上述最小变量开启下一轮开头 A/B 复测。'
    };

    return res.status(200).json({
      mode: 'live_ai',
      model: usedModel,
      grounded_count: groundedSources.length,
      search_queries: out.webSearchQueries || [],
      ...(searchFallbackReason ? { grounding_warning: searchFallbackReason } : {}),
      latency_ms: Date.now() - startedAt,
      summary: `${work.title || '新品'} · ${moduleId} 真实 AI 执行完成（${usedModel}${groundedSources.length ? ` · 联网引用 ${groundedSources.length} 源` : ''}）`,
      structured,
      report,
      next: nextMap[moduleId] || '请核查本轮产出并决定下一步流转。'
    });
  } catch (err) {
    return res.status(500).json({ error: `云端模型调用失败：${err.message}` });
  }
}
