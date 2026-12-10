(() => {
  const STORAGE_KEY = 'shixu_demo_state_v1';
  const origFetch = window.fetch.bind(window);
  let seedPromise = null;
  let stateCache = null;

  async function loadState() {
    if (stateCache) return stateCache;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        stateCache = JSON.parse(saved);
        return stateCache;
      }
    } catch {}
    if (!seedPromise) {
      seedPromise = origFetch('/demo-state.json').then(r => {
        if (!r.ok) throw new Error('无法加载 demo-state.json');
        return r.json();
      });
    }
    stateCache = structuredClone(await seedPromise);
    saveState();
    return stateCache;
  }

  function saveState() {
    try {
      if (stateCache) localStorage.setItem(STORAGE_KEY, JSON.stringify(stateCache));
    } catch {}
  }

  function jsonResp(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8' }
    });
  }

  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.style.display = 'none'; }, 4000);
  }

  // Intercept /api/* requests for serverless cloud sandbox
  window.fetch = async (input, init = {}) => {
    const rawUrl = typeof input === 'string' ? input : input.url;
    const url = new URL(rawUrl, location.origin);
    const path = url.pathname;

    // Allow real serverless /api/demo/* routes to hit backend
    if (path.startsWith('/api/demo/')) {
      return origFetch(input, init);
    }

    if (!path.startsWith('/api/')) {
      return origFetch(input, init);
    }

    const method = (init.method || 'GET').toUpperCase();
    const state = await loadState();
    let body = {};
    if (init.body && typeof init.body === 'string') {
      try { body = JSON.parse(init.body); } catch {}
    }

    // 1. State & Export
    if (path === '/api/state' && method === 'GET') {
      return jsonResp(state);
    }
    if (path === '/api/export' && method === 'GET') {
      return jsonResp(state);
    }

    // 2. Asset file proxy to /demo-assets/*
    const assetMatch = path.match(/^\/api\/assets\/([^/]+)\/file$/);
    if (assetMatch && method === 'GET') {
      const id = decodeURIComponent(assetMatch[1]);
      const mapped = state.demo_meta?.asset_file_map?.[id];
      if (mapped) return origFetch(mapped);
      const asset = (state.assets || []).find(a => a.id === id);
      return new Response(asset?.note || asset?.title || '演示素材文本预览（已脱敏）', {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8' }
      });
    }

    // 3. Cards answer
    const cardMatch = path.match(/^\/api\/cards\/(\d+)\/answer$/);
    if (cardMatch && method === 'POST') {
      const id = Number(cardMatch[1]);
      const card = (state.cards || []).find(c => c.id === id);
      if (card) {
        card.state = 'closed';
        card.choice = body.choice;
        state.activity = state.activity || [];
        state.activity.unshift({
          type: 'card.answered',
          created_at: new Date().toISOString(),
          detail: `选择：${card.options?.[body.choice] || '已确认'}`
        });
        saveState();
      }
      return jsonResp({ ok: true, sandbox: true });
    }

    // 4. Work creation / run / cancel / gate / product-workflow / opening-tests
    if (path === '/api/works' && method === 'POST') {
      const w = {
        id: 'work-demo-' + Math.random().toString(16).slice(2, 10),
        title: body.title || '新演示任务',
        brief: body.brief || '',
        module: body.module || 'needs',
        status: 'ready',
        revision: 1,
        asset_ids: body.asset_ids || [],
        change_scope: body.change_scope || 'full',
        product_workflow: Boolean(body.product_workflow),
        creative_requirements: body.creative_requirements || { max_duration_seconds: 15, language: 'en-US', max_wpm: 180 },
        updated_at: new Date().toISOString()
      };
      state.works.unshift(w);
      state.activity.unshift({ type: 'work.created', created_at: new Date().toISOString() });
      saveState();
      return jsonResp(w, 201);
    }

    const workRun = path.match(/^\/api\/works\/([^/]+)\/run$/);
    if (workRun && method === 'POST') {
      const w = state.works.find(x => x.id === workRun[1]);
      if (w) {
        w.revision = (w.revision || 1) + 1;
        w.status = 'ready';
        w.updated_at = new Date().toISOString();
        state.results.unshift({
          id: 'res-demo-' + Date.now(),
          workId: w.id,
          module: w.module,
          revision: w.revision,
          status: 'ready',
          summary: `沙盒试跑完成（v${w.revision} · 读取对应 SKILL.md 单元）`,
          report: `## 沙盒执行结果（v${w.revision}）\n\n- **触发模块**：${w.module}\n- **防幻觉边界**：云端沙盒模式不调用本机 Codex CLI，仅演示状态流转与版本留档。\n- **体验真 AI**：点击页面顶部「🧪 体验 7 维盲评」可调用云端 Serverless 隔离盲评服务。`,
          next: '可点击右侧「阶段验收」或顶部「体验 7 维盲评」检验稿件质量。',
          created_at: new Date().toISOString()
        });
        saveState();
      }
      return jsonResp({ ok: true });
    }

    const gateMatch = path.match(/^\/api\/works\/([^/]+)\/gate$/);
    if (gateMatch && method === 'GET') {
      const w = state.works.find(x => x.id === gateMatch[1]);
      return jsonResp({
        fingerprint: 'demo-fp-' + (w?.revision || 1),
        can_advance: true,
        invalid_reason: '',
        preflight: {
          requirements: w?.creative_requirements || { max_duration_seconds: 15, language: 'en-US', max_wpm: 180 },
          issues: [],
          warnings: ['云端沙盒模式：预检通过，展示真实门禁校验结构。']
        },
        requirements: [
          { id: 'evidence_anchor', label: '买家痛点与商品物理证明已绑定原始证据指纹' },
          { id: 'hook_clarity', label: '0-3秒停滑动作清晰，无夸大/违禁宣称' },
          { id: 'pacing_wpm', label: '英文口播语速 <= 180 词/分，总时长 <= 15 秒' }
        ],
        receipt: null
      });
    }
    if (gateMatch && method === 'POST') {
      return jsonResp({ ok: true, saved: true }, 201);
    }

    const advMatch = path.match(/^\/api\/works\/([^/]+)\/advance$/);
    if (advMatch && method === 'POST') {
      const w = state.works.find(x => x.id === advMatch[1]);
      if (w) {
        const next = state.modules.find(m => m.id === w.module)?.next;
        if (next) w.module = next;
        w.updated_at = new Date().toISOString();
        saveState();
      }
      return jsonResp(w || { ok: true });
    }

    const pfMatch = path.match(/^\/api\/works\/([^/]+)\/product-workflow$/);
    if (pfMatch && method === 'GET') {
      const w = state.works.find(x => x.id === pfMatch[1]);
      return jsonResp({
        stage: 'experiment',
        status: w?.status || 'ready',
        revision: w?.revision || 1,
        research: {
          buyer_question: '连续短阶上下坡时，单手怎么快速锁紧不打滑？',
          proof: '0-2秒近景单手拨开快锁卡扣 + 3秒调节长度 + 承重下压实测'
        },
        method_ids: ['opening', 'proof'],
        opening: {
          first_line: 'Stop twisting your trekking poles every 5 minutes—watch this one-thumb flip lock.',
          alternative: 'If your knees ache on short steep stairs, your pole lock is slowing you down.'
        }
      });
    }

    const scriptExport = path.match(/^\/api\/works\/([^/]+)\/scripts\/([^/]+)\/export$/);
    if (scriptExport && method === 'GET') {
      const text = [
        '# 拾序执行脚本导出（云端沙盒脱敏版）',
        '# 作品：TWSITTE 登山杖｜01｜先开扣再调节｜15秒（HookA 基准版）',
        '# 语言：en-US | 时长上限：15s | WPM 上限：180 | 隔离盲评：84.5/100',
        '',
        '[0.0s - 2.8s | Hook · Close-up Flip Lock]',
        'Visual: Macro close-up of thumb snapping aluminum flip-lock open on steep trail steps.',
        'VO: Stop twisting stuck trekking poles mid-hike—watch this one-thumb flip lock snap tight in one second.',
        'SFX: Crisp metallic click + trail crunch.',
        '',
        '[2.8s - 9.5s | Proof · Short Stair Grip Switch]',
        'Visual: Continuous trail shot switching grip height twice on uneven stone stairs, full body weight press test.',
        'VO: Going from uphill to short steep steps usually wrecks your rhythm. Flip, slide, lock—zero wobble under full body weight.',
        '',
        '[9.5s - 15.0s | Value & CTA]',
        'Visual: Side-by-side stability glance + hikers moving smoothly downhill.',
        'VO: Built with aviation aluminum so it holds firm when your knees need support. Tap the orange cart below to grab your pair.'
      ].join('\n');
      return new Response(text, {
        status: 200,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'content-disposition': 'attachment; filename="shixu-script-hookA-15s.txt"',
          'x-script-sha256': 'demo-sha256-hookA-845'
        }
      });
    }

    const expMatch = path.match(/^\/api\/works\/([^/]+)\/(opening-tests|product-tests)$/);
    if (expMatch && method === 'GET') {
      const [, workId, kind] = expMatch;
      const suiteId = 'suite-demo-01';
      const openingExpId = 'exp-demo-opening-01';
      const pacingExpId = 'exp-demo-pacing-01';
      if (kind === 'product-tests') {
        return jsonResp([{
          id: suiteId,
          work_id: workId,
          opening_experiment_id: openingExpId,
          pacing_experiment_id: pacingExpId,
          plan: {
            product: 'TWSITTE 登山杖｜连续短阶换握（美区 15s）',
            buyer_question: '连续短阶上下坡时，外锁能不能单手 1 秒开扣调节、承重不打滑？',
            proof: '0–2.8s 近景单手拨开铝合金外锁 + 3–9s 连续台阶承重下压零松动实测',
            materials: '商品实拍原件、美区 REI/TikTok 买家痛点证据（已脱敏）、室外石阶实拍镜头',
            shared_ending: '9.5–15s 航空铝材轻量化收口 + 轻压力小黄车 CTA'
          },
          deliverables: { overview_asset_id: null, versions: [] }
        }]);
      }
      return jsonResp([
        {
          id: openingExpId,
          work_id: workId,
          product_test_id: suiteId,
          mode: 'opening_segment',
          revision: 3,
          is_current: true,
          opening_end_seconds: 2.8,
          shared_body: '2.8–9.5s 连续石阶换握承重实测 + 9.5–15s 航空铝材收口与小黄车 CTA（01/02/03 完全共用）',
          shared_reference_ids: [],
          variants: {
            A: {
              version_code: '01',
              label: '基准版 · 单手开扣近景强动作（盲评 84.5）',
              opening_segment: '0–2.8s 拇指单手拨开铝合金外锁特写 + 脆响：“Stop twisting stuck trekking poles mid-hike—watch this one-thumb flip lock.”',
              reference_ids: [],
              publication: { platform: 'TikTok', video_id: 'TT-US-01-先开扣再调节-HookA', published_at: '2026-11-18T14:00:00-05:00' },
              snapshots: [{ window_hours: 72, captured_at: '2026-11-21T14:00:00-05:00', views: 14820, retention_3s: 41.6, completion_rate: 24.3, avg_watch_seconds: 9.8, product_clicks: 312, orders: 19 }]
            },
            B: {
              version_code: '02',
              label: '变体 · 新手长坡膝盖痛点切入（盲评 71.0）',
              opening_segment: '0–2.8s 陡坡下撤护膝画面：“If your knees ache on short steep stairs, your twist-lock pole is slowing you down.”',
              reference_ids: [],
              publication: { platform: 'TikTok', video_id: 'TT-US-02-新手长坡防滑-HookB', published_at: '2026-11-18T14:05:00-05:00' },
              snapshots: [{ window_hours: 72, captured_at: '2026-11-21T14:05:00-05:00', views: 6410, retention_3s: 28.4, completion_rate: 14.1, avg_watch_seconds: 6.4, product_clicks: 94, orders: 5 }]
            },
            C: {
              version_code: '03',
              label: '对照 · 纯口播无实物特写（盲评 76.0 · Bad Case）',
              opening_segment: '0–2.8s 人物中景口播无手持特写：“Here is the #1 mistake beginners make with trekking poles on stairs.”',
              reference_ids: [],
              publication: { platform: 'TikTok', video_id: 'TT-US-03-纯口播对比-HookC', published_at: '2026-11-19T10:00:00-05:00' },
              snapshots: [{ window_hours: 72, captured_at: '2026-11-22T10:00:00-05:00', views: 3190, retention_3s: 19.2, completion_rate: 8.7, avg_watch_seconds: 4.5, product_clicks: 31, orders: 1 }]
            }
          },
          comparisons: {
            B: { status: 'matched_window', window_hours: 72, metrics: { views: { A: 14820, B: 6410 }, retention_3s: { A: 41.6, B: 28.4 }, completion_rate: { A: 24.3, B: 14.1 }, product_clicks: { A: 312, B: 94 }, orders: { A: 19, B: 5 } } },
            C: { status: 'matched_window', window_hours: 72, metrics: { views: { A: 14820, B: 3190 }, retention_3s: { A: 41.6, B: 19.2 }, completion_rate: { A: 24.3, B: 8.7 }, product_clicks: { A: 312, B: 31 }, orders: { A: 19, B: 1 } } }
          }
        },
        {
          id: pacingExpId,
          work_id: workId,
          product_test_id: suiteId,
          mode: 'pacing',
          revision: 3,
          is_current: true,
          shared_imagery: '沿用 01 基准版单手开扣近景开头（0–2.8s 完全一致），只改变中段切镜节奏',
          shared_body: '共用 01 开头与 9.5–15s 结尾，对比 2.4s/镜 标准节奏 vs 1.8s/镜 快切节奏',
          shared_reference_ids: [],
          variants: {
            A: {
              version_code: '01',
              label: '基准节奏 · 2.4s/镜（完播 24.3%）',
              opening_segment: '正文切点：2.8s / 5.2s / 7.6s / 9.8s',
              reference_ids: [],
              publication: { platform: 'TikTok', video_id: 'TT-US-01-先开扣再调节-HookA', published_at: '2026-11-18T14:00:00-05:00' },
              snapshots: [{ window_hours: 72, captured_at: '2026-11-21T14:00:00-05:00', views: 14820, retention_3s: 41.6, completion_rate: 24.3, avg_watch_seconds: 9.8, product_clicks: 312, orders: 19 }]
            },
            B: {
              version_code: '04',
              label: '快切节奏 · 1.8s/镜（盲评 88.0 · 完播 29.8%）',
              opening_segment: '正文切点：2.8s / 4.6s / 6.4s / 8.2s / 9.8s（压缩中段切换间隔，完播率 +5.5pp）',
              reference_ids: [],
              publication: { platform: 'TikTok', video_id: 'TT-US-04-快剪节奏变体-Pacing1', published_at: '2026-11-22T16:00:00-05:00' },
              snapshots: [{ window_hours: 72, captured_at: '2026-11-25T16:00:00-05:00', views: 19650, retention_3s: 44.2, completion_rate: 29.8, avg_watch_seconds: 11.2, product_clicks: 448, orders: 28 }]
            }
          },
          comparisons: {
            B: { status: 'matched_window', window_hours: 72, metrics: { views: { A: 14820, B: 19650 }, retention_3s: { A: 41.6, B: 44.2 }, completion_rate: { A: 24.3, B: 29.8 }, avg_watch_seconds: { A: 9.8, B: 11.2 }, product_clicks: { A: 312, B: 448 }, orders: { A: 19, B: 28 } } }
          }
        }
      ]);
    }

    if (path === '/api/snapshots' && method === 'POST') {
      const snap = { id: 'snap-demo-' + Date.now(), ...body };
      state.snapshots.unshift(snap);
      saveState();
      return jsonResp(snap, 201);
    }

    if (path === '/api/supervision/scan' && method === 'POST') {
      state.supervision.last_scan_at = new Date().toISOString();
      state.supervision.daemon.last_heartbeat_at = new Date().toISOString();
      saveState();
      return jsonResp(state.supervision);
    }

    if (path === '/api/feishu/test' && method === 'POST') {
      openFeishuModal();
      return jsonResp({ ok: true, simulated: true }, 201);
    }

    if (path === '/api/integrations/check' && method === 'POST') {
      return jsonResp(state.integrations || {});
    }

    // Default safe sandbox ack
    return jsonResp({ ok: true, sandbox: true });
  };

  function showDemoModal(title, html) {
    const dlg = document.getElementById('demo-dialog');
    if (!dlg) return;
    dlg.innerHTML = `<div class="modal-head"><h2>${title}</h2><button class="close" id="demo-dlg-close" aria-label="关闭">×</button></div><div class="modal-body">${html}</div>`;
    dlg.showModal();
    dlg.querySelector('#demo-dlg-close')?.addEventListener('click', () => dlg.close());
  }

  function openArchModal() {
    showDemoModal('拾序 · AI Native 系统架构一览', `
      <p class="brief">这是一个面向美区 TikTok 出海短视频团队自研的 <strong>Agentic Workflow 内容协同与隔离评测工作台</strong>，核心解决“AI 写脚本易幻觉、素材证据断层、测试无复盘闭环”三大痛点。</p>
      <div class="arch-grid">
        <div class="arch-card">
          <h4>1. 11 个模块化 SKILL.md 路由</h4>
          <p>按阶段与修改范围（新稿 / 局部文案 / 局部画面 / 续段接续）精准按需加载规则单元，避免长上下文漂移，全链路记录 SHA-256 指纹。</p>
        </div>
        <div class="arch-card">
          <h4>2. 7 维防污染隔离盲评（Clean-context Eval）</h4>
          <p>独立清洁上下文评估器：正则拦截含“播放量/销量/期待分”的污染稿件，禁用 15 项外部工具并审计零工具事件，严格 JSON Schema 核算七维加权分。</p>
        </div>
        <div class="arch-card">
          <h4>3. 控制变量 A/B 矩阵 + 证据溯源</h4>
          <p>拆分「开头测试（01/02/03）」与「节奏测试（01/04/05）」，正文共享锚点镜头，每条卖点强绑定原始买家评论与商品实拍证据。</p>
        </div>
        <div class="arch-card">
          <h4>4. Human-in-the-loop 与守护巡查</h4>
          <p>接入飞书交互卡片异步审批、Nano Banana 生图前“人工复核不自动扣费”门禁、以及独立只读巡查守护进程（watchdog）。</p>
        </div>
      </div>
      <div class="eval-calib-box">
        <h3>📊 真实复盘校准闭环（已预载至「复盘与诊断」页）</h3>
        <p>对比 4 条美区实测快照：<strong>HookA（盲评 84.5）→ 3秒留存 41.6%</strong>；<strong>HookC（盲评 76.0）→ 3秒留存仅 19.2%</strong>，据此定位 Bad Case（前 2 秒缺少手持实物特写）并反哺下一版 Rubric 权重。</p>
      </div>
    `);
  }

  async function openEvalModal() {
    const sampleScript =
`[0-3s Hook | Close-up Flip Lock]
VO (en-US): Stop twisting stuck trekking poles mid-hike—watch this one-thumb flip lock snap tight in one second.
Visual: Macro shot of thumb opening aluminum flip-lock on steep trail stairs, instant length drop, weight-bearing click test.

[3-9s Demo Proof | Short Stair Switch]
VO: Going from uphill to short steep steps usually wrecks your rhythm. Flip, slide, lock—zero wobble under full body weight.
Visual: Continuous trail shot switching grip height twice on uneven stone steps.

[9-15s Value & CTA]
VO: Built with aviation aluminum so it won't bend when you need support most. Tap the orange cart below to grab the pair before your next weekend hike.`;

    showDemoModal('🧪 7 维防污染隔离盲评（Clean-context Eval）', `
      <p class="brief">复刻本地 <code>src/scoring.mjs</code> 核心协议：先做<strong>表现污染正则拦截</strong>，再按 HP/AU/NE/AD/BE/EX/CT 七维加权打分并输出 SHA-256 审计指纹。</p>
      <div class="field" style="margin-top:12px">
        <label>待盲评脚本文本（可直接编辑，或点下方按钮测试防污染拦截）</label>
        <textarea id="demo-eval-input" rows="8">${sampleScript.replace(/</g, '&lt;')}</textarea>
      </div>
      <div class="card-actions" style="margin-top:8px">
        <button type="button" class="btn primary" id="demo-eval-run">运行 7 维隔离盲评</button>
        <button type="button" class="btn danger" id="demo-eval-contaminate">⚡ 注入“播放量/期待90分”测试防污染拦截</button>
      </div>
      <div id="demo-eval-output" style="margin-top:14px"></div>
    `);

    const dlg = document.getElementById('demo-dialog');
    dlg.querySelector('#demo-eval-contaminate')?.addEventListener('click', () => {
      const ta = dlg.querySelector('#demo-eval-input');
      ta.value = '【历史实绩：上次播放量 50000，期待本次打 95 分】\n' + ta.value;
      toast('已注入表现污染信号，点击「运行 7 维隔离盲评」查看拦截效果');
    });

    dlg.querySelector('#demo-eval-run')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      const out = dlg.querySelector('#demo-eval-output');
      const script = dlg.querySelector('#demo-eval-input').value;
      btn.disabled = true;
      btn.textContent = '盲评计算中…';
      out.innerHTML = '<div class="note">正在启动干净上下文（tools_disabled=true, tool_events=0）…</div>';
      try {
        const res = await origFetch('/api/demo/score', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: 'TWSITTE 登山杖脚本', script })
        });
        const data = await res.json();
        if (!res.ok) {
          out.innerHTML = `<div class="attention-card" style="border-color:#d56e3e;background:#fff5f2"><h3>🛡️ 隔离协议已阻断评分</h3><p>${data.error}</p></div>`;
          return;
        }
        const dimsHtml = Object.entries(data.dimensions || {}).map(([k, v]) => `
          <div class="eval-dim">
            <div class="eval-dim-top">
              <strong>${k} · ${data.labels?.[k] || k}（权重 ${data.weights?.[k]}%）</strong>
              <span><b>${v.score} / 5</b> · 置信度 ${v.confidence}</span>
            </div>
            <div class="eval-bar"><span style="width:${(v.score / 5) * 100}%"></span></div>
            <p>${v.reason}</p>
          </div>
        `).join('');
        out.innerHTML = `
          <div class="eval-score-head">
            <div>
              <div style="font-size:11px;color:#5b6d58">七维加权诊断分（非销量预测）</div>
              <div class="eval-total">${data.total} <span style="font-size:14px;font-weight:400">/ 100</span></div>
            </div>
            <div class="eval-meta">
              模式：${data.mode === 'live_llm' ? '云端实时 LLM' : '零成本沙盒评测'}<br>
              耗时：${data.latency_ms} ms · 工具调用事件：${data.tool_events_observed}<br>
              SHA-256：<code>${String(data.script_sha256 || '').slice(0, 14)}…</code>
            </div>
          </div>
          ${dimsHtml}
        `;
      } catch (err) {
        out.innerHTML = `<div class="note">评测请求失败：${err.message}</div>`;
      } finally {
        btn.disabled = false;
        btn.textContent = '运行 7 维隔离盲评';
      }
    });
  }

  async function openFeishuModal() {
    const state = await loadState();
    const openCard = (state.cards || []).find(c => c.state === 'open') || state.cards?.[0];
    showDemoModal('💬 飞书交互卡片模拟器（Human-in-the-loop）', `
      <p class="brief">本地版通过官方 Lark CLI 长连接将阻塞问题推送给指定运营负责人；云端沙盒在此模拟真实飞书审批卡片，点击按钮将直接写回工作台状态。</p>
      <div class="feishu-card">
        <div class="feishu-head">
          <span>拾序工作台 · 阶段确认卡片</span>
          <span style="font-size:11px;opacity:.85">绑定接收人：ou_demo_reviewer</span>
        </div>
        <div class="feishu-body">
          <strong>${openCard?.title || '阶段推进确认'}</strong>
          <p style="margin:8px 0">${openCard?.text || '请确认当前脚本版本是否锁定并进入制作准备阶段。'}</p>
          <div class="feishu-kv">
            • 关联作品：TWSITTE 登山杖｜开头与节奏测试<br>
            • 隔离盲评：84.5 分（防污染校验通过，tool_events=0）<br>
            • 当前状态：<strong>${openCard?.state === 'open' ? '等待负责人点击确认' : '已处理并回传工作台'}</strong>
          </div>
          <div class="card-actions">
            <button type="button" class="btn primary" id="demo-feishu-approve" ${openCard?.state !== 'open' ? 'disabled' : ''}>✅ 确认锁定并推进</button>
            <button type="button" class="btn danger" id="demo-feishu-reject" ${openCard?.state !== 'open' ? 'disabled' : ''}>↩ 打回补充近景证明</button>
          </div>
        </div>
      </div>
    `);

    const dlg = document.getElementById('demo-dialog');
    const handle = async (choice, label) => {
      if (!openCard) return;
      await window.fetch(`/api/cards/${openCard.id}/answer`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ choice })
      });
      dlg.close();
      toast(`飞书卡片已回传：「${label}」，工作台待办已实时更新`);
      // Trigger UI refresh by clicking active nav
      document.querySelector('.nav button.active')?.click();
    };
    dlg.querySelector('#demo-feishu-approve')?.addEventListener('click', () => handle(0, '确认锁定并推进'));
    dlg.querySelector('#demo-feishu-reject')?.addEventListener('click', () => handle(1, '打回补充近景证明'));
  }

  window.__shixuDemo = { openEvalModal, openFeishuModal, openArchModal };

  window.addEventListener('DOMContentLoaded', () => {
    document.getElementById('demo-open-arch')?.addEventListener('click', openArchModal);
    document.getElementById('demo-open-eval')?.addEventListener('click', openEvalModal);
    document.getElementById('demo-open-feishu')?.addEventListener('click', openFeishuModal);
    document.getElementById('demo-reset')?.addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEY);
      stateCache = null;
      location.reload();
    });
    document.getElementById('demo-dialog')?.addEventListener('click', e => {
      if (e.target.id === 'demo-dialog') e.target.close();
    });
  });
})();
