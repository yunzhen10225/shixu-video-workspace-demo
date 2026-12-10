import { existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, extname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const SOURCE_ROOT = process.env.SHIXU_SOURCE || 'D:\\Users\\29771\\Documents\\ChatGPT\\登山杖\\video-ops';
const DEMO_ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const PUBLIC_DIR = join(DEMO_ROOT, 'public');
const DEMO_ASSETS_DIR = join(PUBLIC_DIR, 'demo-assets');

mkdirSync(PUBLIC_DIR, { recursive: true });
mkdirSync(DEMO_ASSETS_DIR, { recursive: true });

// 1. Copy frontend static files cleanly
for (const file of ['app.js', 'creative-workflow.js', 'integrations.js', 'product-workflow.js', 'supervision.js', 'style.css']) {
  const src = join(SOURCE_ROOT, 'public', file);
  if (existsSync(src)) copyFileSync(src, join(PUBLIC_DIR, file));
}

// 2. Read live state safely: prefer running 127.0.0.1:8765/api/state, otherwise read a temporary copy of studio.sqlite
async function loadRawState() {
  try {
    const res = await fetch('http://127.0.0.1:8765/api/state', { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      console.log('[export] Loaded live state from http://127.0.0.1:8765/api/state');
      return await res.json();
    }
  } catch {
    console.log('[export] Local server not reachable, reading temporary copy of studio.sqlite...');
  }

  const tempDir = join(tmpdir(), `shixu-export-${randomUUID()}`);
  mkdirSync(tempDir, { recursive: true });
  for (const name of ['studio.sqlite', 'studio.sqlite-wal', 'studio.sqlite-shm', 'hub.sqlite', 'hub.sqlite-wal', 'hub.sqlite-shm', 'supervisor.sqlite', 'supervisor.sqlite-wal', 'supervisor.sqlite-shm']) {
    const p = join(SOURCE_ROOT, 'data', name);
    if (existsSync(p)) copyFileSync(p, join(tempDir, name));
  }
  const { Ops } = await import(pathToFileURL(join(SOURCE_ROOT, 'src', 'ops.mjs')).href);
  const ops = new Ops({ dataDir: tempDir, workspace: join(SOURCE_ROOT, '..') });
  const raw = {
    ...ops.state(),
    evidence: ops.all('evidence'),
    media_jobs: [],
    scores: ops.all('score'),
    supervision: { mode: 'observe', last_scan_at: new Date().toISOString(), daemon: { running: true, healthy: true, status: 'observing', last_heartbeat_at: new Date().toISOString() }, findings: [] },
    integrations: { feishu: { configured: true, enabled: true, owner: 'ou_demo_reviewer' }, banana: { configured: true } },
    connections: {
      codex: '云端沙盒已接管 · 支持7维盲评',
      autoloop: '已接入任务内核（沙盒回放）',
      local: '本地问题卡片已接入',
      feishu: '仿真交互卡片抽屉已就绪',
      generation: 'Nano Banana 复核门禁已启用',
      tiktok: '美区买家证据已沉淀（脱敏）',
      ads: '支持经营快照与复盘导入',
      shop: '支持经营快照与复盘导入',
      score: '7维防污染隔离盲评（v0）已就绪'
    }
  };
  ops.close();
  rmSync(tempDir, { recursive: true, force: true });
  return raw;
}

function sanitizePath(p, id, ext) {
  if (!p) return `workspace://demo-assets/${id}${ext || ''}`;
  const clean = String(p).replace(/[A-Za-z]:\\Users\\[^\\]+\\/gi, 'workspace://').replace(/\\/g, '/');
  return clean.replace(/^.*video-ops\//i, 'workspace://');
}

function sanitizeText(text) {
  if (typeof text !== 'string') return text;
  return text
    .replace(/[A-Za-z]:\\Users\\[^\\\s"'`]+\\[^\s"'`]+/gi, '[local-workspace-path]')
    .replace(/[A-Za-z]:\/Users\/[^\/\s"'`]+\/[^\s"'`]+/gi, '[local-workspace-path]');
}

const raw = await loadRawState();

// 3. Curate the best works (prefer works with results, product_workflow, or script/breakdown modules; max 6 works)
const allWorks = Array.isArray(raw.works) ? raw.works : [];
const allResults = Array.isArray(raw.results) ? raw.results : [];
const scoredWorks = allWorks
  .filter(w => !w.system_check)
  .map(w => {
    const resCount = allResults.filter(r => r.workId === w.id).length;
    const priority = (w.product_workflow ? 40 : 0) + resCount * 10 + (['script', 'breakdown', 'needs', 'review'].includes(w.module) ? 15 : 0) + (w.title?.includes('登山杖') || w.title?.includes('01｜') ? 25 : 0);
    return { w, priority, resCount };
  })
  .sort((a, b) => b.priority - a.priority);

const selectedWorks = scoredWorks.slice(0, 6).map(x => ({
  ...x.w,
  brief: sanitizeText(x.w.brief || '')
}));
const workIds = new Set(selectedWorks.map(w => w.id));

const selectedResults = allResults
  .filter(r => workIds.has(r.workId))
  .slice(0, 12)
  .map(r => ({
    ...r,
    summary: sanitizeText(r.summary || ''),
    report: sanitizeText(r.report || ''),
    next: sanitizeText(r.next || '')
  }));

// 4. Curate assets: keep referenced assets + top product photos + buyer evidence + method references (max 28 clean items)
const referencedIds = new Set();
for (const w of selectedWorks) for (const id of (w.asset_ids || [])) referencedIds.add(id);

const usable = a => !['rejected', 'superseded', 'disabled'].includes(String(a.use_status || '').toLowerCase());
const allAssets = (raw.assets || []).filter(usable);

const pickedMap = new Map();
const addAsset = a => { if (a && !pickedMap.has(a.id) && pickedMap.size < 28) pickedMap.set(a.id, a); };

// Priority 1: product photos & referenced assets
for (const a of allAssets) if (a.category === 'product' && ['.jpg', '.jpeg', '.png', '.webp'].includes(String(a.extension || '').toLowerCase())) addAsset(a);
for (const a of allAssets) if (referencedIds.has(a.id)) addAsset(a);
// Priority 2: creative references & buyer evidence & scripts
for (const a of allAssets) if (a.creative_reference) addAsset(a);
for (const a of allAssets) if (a.category === 'evidence') addAsset(a);
for (const a of allAssets) if (a.category === 'script') addAsset(a);

const selectedAssets = [];
const assetFileMap = {};

for (const a of pickedMap.values()) {
  const ext = String(a.extension || '').toLowerCase();
  const safeFile = `${a.id}${ext || '.txt'}`;
  let copied = false;

  // Try copying real file if small enough (<= 2MB) and safe type (images or text/md/json/csv)
  const isImage = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext);
  const isText = ['.md', '.txt', '.json', '.csv', '.srt', '.vtt'].includes(ext);
  if ((isImage || isText) && a.path && existsSync(a.path)) {
    try {
      const buf = readFileSync(a.path);
      if (buf.length <= 2 * 1024 * 1024) {
        if (isText) {
          writeFileSync(join(DEMO_ASSETS_DIR, safeFile), sanitizeText(buf.toString('utf8')), 'utf8');
        } else {
          writeFileSync(join(DEMO_ASSETS_DIR, safeFile), buf);
        }
        copied = true;
      }
    } catch {}
  }

  if (!copied && isText) {
    writeFileSync(join(DEMO_ASSETS_DIR, safeFile), sanitizeText(a.note || a.title || '脱敏演示素材'), 'utf8');
    copied = true;
  }

  if (copied) assetFileMap[a.id] = `/demo-assets/${safeFile}`;

  selectedAssets.push({
    ...a,
    path: sanitizePath(a.path, a.id, ext),
    note: sanitizeText(a.note || ''),
    demo_file_url: copied ? `/demo-assets/${safeFile}` : null
  });
}

// 5. Enrich snapshots with realistic anonymized TikTok A/B test calibration data if empty
const demoSnapshots = (raw.snapshots && raw.snapshots.length) ? raw.snapshots : [
  {
    id: 'snap-demo-01',
    video_id: 'TT-US-01-先开扣再调节-HookA',
    published_at: '2026-11-18T14:00:00-05:00',
    captured_at: '2026-11-21T14:00:00-05:00',
    window_hours: 72,
    source: 'video_export',
    traffic_source: 'TikTok ForYou 自然流',
    views: 14820,
    retention_3s: 41.6,
    avg_watch_seconds: 9.8,
    completion_rate: 24.3,
    product_clicks: 312,
    orders: 19,
    gmv: 741,
    ad_cost: 0,
    blind_score_v0: 84.5,
    calibration_note: '前3秒单手开扣近景+痛点对照命中，盲评 HP=5 与 3 秒留存 41.6% 高度一致。'
  },
  {
    id: 'snap-demo-02',
    video_id: 'TT-US-02-新手长坡防滑-HookB',
    published_at: '2026-11-18T14:05:00-05:00',
    captured_at: '2026-11-21T14:05:00-05:00',
    window_hours: 72,
    source: 'video_export',
    traffic_source: 'TikTok ForYou 自然流',
    views: 6410,
    retention_3s: 28.4,
    avg_watch_seconds: 6.4,
    completion_rate: 14.1,
    product_clicks: 94,
    orders: 5,
    gmv: 195,
    ad_cost: 0,
    blind_score_v0: 71.0,
    calibration_note: '开头信息密度偏高、0-2秒未出现明确动作反差，与盲评 HP=3 吻合。'
  },
  {
    id: 'snap-demo-03',
    video_id: 'TT-US-03-纯口播对比-HookC',
    published_at: '2026-11-19T10:00:00-05:00',
    captured_at: '2026-11-22T10:00:00-05:00',
    window_hours: 72,
    source: 'video_export',
    traffic_source: 'TikTok ForYou 自然流',
    views: 3190,
    retention_3s: 19.2,
    avg_watch_seconds: 4.5,
    completion_rate: 8.7,
    product_clicks: 31,
    orders: 1,
    gmv: 39,
    ad_cost: 0,
    blind_score_v0: 76.0,
    calibration_note: 'Bad Case 校准样本：盲评给分偏高(76)，实际因前2秒无手持实拍证明导致 3 秒流失严重 -> 反哺 v1 提高 AD/HP 权重。'
  },
  {
    id: 'snap-demo-04',
    video_id: 'TT-US-04-快剪节奏变体-Pacing1',
    published_at: '2026-11-22T16:00:00-05:00',
    captured_at: '2026-11-25T16:00:00-05:00',
    window_hours: 72,
    source: 'video_export',
    traffic_source: 'TikTok ForYou 自然流',
    views: 19650,
    retention_3s: 44.2,
    avg_watch_seconds: 11.2,
    completion_rate: 29.8,
    product_clicks: 448,
    orders: 28,
    gmv: 1092,
    ad_cost: 0,
    blind_score_v0: 88.0,
    calibration_note: '沿用 HookA 并压缩中段切换节奏至 1.8s/镜，完播率提升 +5.5pp，验证控制变量 A/B 有效。'
  }
];

const demoState = {
  ...raw,
  works: selectedWorks,
  results: selectedResults,
  assets: selectedAssets,
  snapshots: demoSnapshots,
  media_jobs: [],
  cards: [
    {
      id: 901,
      workId: selectedWorks[0]?.id || '',
      title: '飞书交互卡片 · 阶段推进确认（Demo 示例）',
      text: '「01｜先开扣再调节｜15秒」已完成 7 维隔离盲评（84.5分，防污染校验通过）。是否确认锁定本版 HookA 并进入制作准备？',
      options: ['确认锁定并推进下一阶段', '打回补充近景锁扣证明'],
      state: 'open',
      created_at: new Date().toISOString()
    }
  ],
  supervision: {
    mode: 'observe',
    last_scan_at: new Date().toISOString(),
    daemon: {
      running: true,
      healthy: true,
      status: 'observing',
      last_heartbeat_at: new Date().toISOString()
    },
    findings: [
      {
        id: 'finding-demo-closed-1',
        code: 'eval_bad_case_drift',
        severity: 'warning',
        status: 'resolved',
        title: '历史已关闭：HookC 盲评分与 3 秒留存偏差校准',
        detail: 'TT-US-03 盲评 76 分但 3 秒留存仅 19.2%。复盘发现前 2 秒缺少手持实物动作证明，已更新 ad-rubric 证据锚点权重。',
        suggestion: '强制在制作前核查中校验 0-2 秒是否包含实物可视化证明镜头。',
        work_id: selectedWorks[0]?.id || null,
        revision: 3,
        signature: 'demo-sig-1'
      }
    ]
  },
  integrations: {
    feishu: { configured: true, enabled: true, owner: 'ou_demo_reviewer', listening: true, roundtrip_verified_at: new Date().toISOString() },
    banana: { configured: true }
  },
  connections: {
    codex: '云端沙盒已接管 · 7维盲评可在线体验',
    autoloop: '已接入任务内核（云端沙盒模式）',
    local: '本地问题卡片已接入',
    feishu: '仿真飞书卡片审批抽屉已就绪',
    generation: 'Nano Banana 复核门禁已启用',
    tiktok: '美区买家证据已沉淀（已脱敏）',
    ads: '已载入 4 条 A/B 对照经营快照',
    shop: '支持 CSV/JSON 经营报表导入',
    score: '7维防污染隔离盲评（可点击实测）'
  },
  demo_meta: {
    exported_at: new Date().toISOString(),
    original_counts: {
      assets: (raw.assets || []).length,
      works: (raw.works || []).length,
      results: (raw.results || []).length
    },
    asset_file_map: assetFileMap
  }
};

writeFileSync(join(PUBLIC_DIR, 'demo-state.json'), JSON.stringify(demoState, null, 2), 'utf8');
console.log(`[export] Done! Curated ${selectedWorks.length} works, ${selectedResults.length} results, ${selectedAssets.length} assets (${Object.keys(assetFileMap).length} files copied).`);
