(() => {
  const STORAGE_KEY = 'shixu_demo_state_v1';
  const origFetch = window.fetch.bind(window);
  let seedPromise = null;
  let stateCache = null;
  const inFlightWorks = new Set();

  async function loadState() {
    if (stateCache) return stateCache;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        stateCache = JSON.parse(saved);
        // Heal any stale _inFlight or stuck running status left over from a mid-run refresh
        let healed = false;
        for (const w of (stateCache.works || [])) {
          if (w._inFlight) { delete w._inFlight; healed = true; }
          if (w.status === 'running' && !inFlightWorks.has(w.id)) {
            w.status = (stateCache.results || []).some(r => r.workId === w.id) ? 'ready' : 'draft';
            healed = true;
          }
        }
        if (healed) saveState();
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

  const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function saveState(notify = false) {
    let quotaExceeded = false;
    try {
      if (stateCache) localStorage.setItem(STORAGE_KEY, JSON.stringify(stateCache));
    } catch {
      quotaExceeded = true;
      try {
        if (stateCache) {
          const slim = structuredClone(stateCache);
          if (slim.demo_meta?.asset_data_map) {
            for (const [k, v] of Object.entries(slim.demo_meta.asset_data_map)) {
              if (v?.dataUrl && v.dataUrl.length > 262144) {
                slim.demo_meta.asset_data_map[k] = { text: '（演示沙盒大文件仅保留在当前会话内存，刷新页面后需重新上传）' };
              }
            }
          }
          localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
        }
      } catch {}
    }
    if (notify) {
      window.dispatchEvent(new CustomEvent('shixu:state-changed'));
    }
    return !quotaExceeded;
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

    // 2. Asset file proxy to /demo-assets/* or sandbox uploads
    const assetMatch = path.match(/^\/api\/assets\/([^/]+)\/file$/);
    if (assetMatch && method === 'GET') {
      const id = decodeURIComponent(assetMatch[1]);
      const inlineData = state.demo_meta?.asset_data_map?.[id];
      if (inlineData) {
        if (inlineData.dataUrl) {
          return origFetch(inlineData.dataUrl);
        }
        return new Response(inlineData.text || '', {
          status: 200,
          headers: { 'content-type': 'text/plain; charset=utf-8' }
        });
      }
      const mapped = state.demo_meta?.asset_file_map?.[id];
      if (mapped) return origFetch(mapped);
      const asset = (state.assets || []).find(a => a.id === id);
      return new Response(asset?.note || asset?.title || '演示素材文本预览（已脱敏）', {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8' }
      });
    }

    const assetRejectMatch = path.match(/^\/api\/assets\/([^/]+)\/reject$/);
    if (assetRejectMatch && method === 'POST') {
      const id = decodeURIComponent(assetRejectMatch[1]);
      const asset = (state.assets || []).find(a => a.id === id);
      if (!asset) return jsonResp({ error: '未找到对应素材' }, 404);
      asset.use_status = 'rejected';
      asset.rejection_note = String(body.note || '').trim();
      saveState(true);
      return jsonResp({ ok: true, id });
    }

    if (['/api/upload', '/api/assets', '/api/notes', '/api/creative-references'].includes(path) && method === 'POST') {
      const id = 'asset-live-' + Math.random().toString(16).slice(2, 10);
      const isUpload = path === '/api/upload';
      const isRef = path === '/api/creative-references';
      const rawName = String(body.name || body.path || '').trim();
      const extMatch = rawName.match(/(\.[a-z0-9]{1,6})$/i);
      const extension = isUpload ? (extMatch ? extMatch[1].toLowerCase() : '.bin') : (path === '/api/assets' && extMatch ? extMatch[1].toLowerCase() : '.md');
      const asset = {
        id,
        title: String(body.title || rawName || (isRef ? '创作参考' : '新建素材')).trim(),
        category: isRef ? 'reference' : (body.category || 'evidence'),
        origin: body.origin || (isRef ? 'document' : 'unknown'),
        extension,
        size: isUpload && body.base64 ? Math.round((String(body.base64).length * 3) / 4) : new Blob([String(body.content || body.note || '')]).size || 1024,
        path: body.path || `sandbox/${id}${extension}`,
        source_url: body.source_url || '',
        market: body.market || '美国 (US)',
        rights: body.rights || '沙盒演示',
        tags: Array.isArray(body.tags) ? body.tags : [],
        note: String(body.content || body.note || '').trim(),
        use_status: 'active',
        verification: 'sandbox_added',
        sha256: 'sandbox-' + id.slice(-8),
        ...(isRef ? {
          method_roles: Array.isArray(body.method_roles) ? body.method_roles : [],
          creative_reference: {
            source: body.source || 'own',
            start_seconds: Number(body.start_seconds || 0),
            end_seconds: Number(body.end_seconds || 0)
          }
        } : {})
      };
      state.demo_meta = state.demo_meta || {};
      state.demo_meta.asset_data_map = state.demo_meta.asset_data_map || {};
      if (isUpload && body.base64) {
        const mimeMap = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.txt': 'text/plain', '.md': 'text/plain', '.csv': 'text/csv', '.json': 'application/json' };
        const mime = mimeMap[extension] || 'application/octet-stream';
        state.demo_meta.asset_data_map[id] = { dataUrl: `data:${mime};base64,${body.base64}` };
      } else if (body.content) {
        state.demo_meta.asset_data_map[id] = { text: String(body.content) };
      }
      state.assets = state.assets || [];
      state.assets.unshift(asset);
      state.activity = state.activity || [];
      state.activity.unshift({ type: 'asset.imported', created_at: new Date().toISOString() });
      const persisted = saveState(true);
      if (!persisted && isUpload) {
        toast('文件较大，已保存在当前会话内存（其他修改仍会持久保存）');
      }
      return jsonResp(asset, 201);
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
        saveState(true);
      }
      return jsonResp({ ok: true, sandbox: true });
    }

    async function executeStageLive(work) {
      if (inFlightWorks.has(work.id)) return;
      const runModule = work.module;
      inFlightWorks.add(work.id);
      work.status = 'running';
      work.updated_at = new Date().toISOString();
      saveState(true);
      try {
        const previous_results = (state.results || []).filter(r => r.workId === work.id && !r.stale);
        const resp = await origFetch('/api/demo/run-stage', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ work, previous_results })
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || '云端执行失败');
        if (work.status === 'cancelled') return;
        work.revision = (work.revision || 0) + 1;
        work.status = 'ready';
        work.updated_at = new Date().toISOString();
        state.results.unshift({
          id: 'res-live-' + Date.now(),
          workId: work.id,
          module: runModule,
          revision: work.revision,
          status: 'ready',
          summary: data.summary,
          report: data.report,
          structured: data.structured || null,
          mode: data.mode || null,
          latency_ms: data.latency_ms || null,
          next: data.next,
          created_at: new Date().toISOString()
        });
        state.activity.unshift({ type: 'work.result', created_at: new Date().toISOString() });
        saveState(true);
        const latencyLabel = Number.isFinite(Number(data.latency_ms)) ? `（${(Number(data.latency_ms) / 1000).toFixed(1)}s）` : '';
        toast(`「${work.title}」本轮真实 AI 执行完成${latencyLabel}`);
      } catch (err) {
        if (work.status === 'cancelled') return;
        work.status = 'ready';
        work.updated_at = new Date().toISOString();
        state.results.unshift({
          id: 'res-err-' + Date.now(),
          workId: work.id,
          module: runModule,
          revision: work.revision || 1,
          status: 'ready',
          summary: '本轮云端 AI 未完成（请检查 Vercel GEMINI_API_KEY 配置）',
          report: `## 执行提示\n\n${err.message}\n\n请在 Vercel 项目 \`Settings → Environment Variables\` 中配置 \`GEMINI_API_KEY\` 并重新部署后，点击「运行本轮」即可真实联网运行。`,
          next: '配置 Key 后点击「运行本轮」重试。',
          created_at: new Date().toISOString()
        });
        saveState(true);
        toast(err.message);
      } finally {
        inFlightWorks.delete(work.id);
        delete work._inFlight;
      }
    }

    // 4. Work creation / run / cancel / gate / product-workflow / opening-tests
    if (path === '/api/works' && method === 'POST') {
      const w = {
        id: 'work-live-' + Math.random().toString(16).slice(2, 10),
        title: body.title || '新产品任务',
        brief: body.brief || '',
        market: body.market || '美国 (US)',
        platform: body.platform || 'TikTok',
        module: body.module || 'needs',
        status: body.run ? 'running' : 'draft',
        revision: 0,
        asset_ids: body.asset_ids || [],
        change_scope: body.change_scope || 'full',
        product_workflow: Boolean(body.product_workflow),
        creative_requirements: body.creative_requirements || { max_duration_seconds: 15, language: 'en-US', max_wpm: 180 },
        updated_at: new Date().toISOString()
      };
      state.works.unshift(w);
      state.activity.unshift({ type: 'work.created', created_at: new Date().toISOString() });
      saveState();
      if (body.run) void executeStageLive(w);
      return jsonResp(w, 201);
    }

    const workItemMatch = path.match(/^\/api\/works\/([^/]+)$/);
    if (workItemMatch && method === 'PATCH') {
      const id = decodeURIComponent(workItemMatch[1]);
      const w = state.works.find(x => x.id === id);
      if (!w) return jsonResp({ error: '未找到对应作品任务' }, 404);
      if (body.title !== undefined) w.title = String(body.title).trim() || w.title;
      if (body.brief !== undefined) w.brief = String(body.brief);
      if (body.module !== undefined) w.module = body.module;
      if (body.market !== undefined) w.market = body.market;
      if (body.platform !== undefined) w.platform = body.platform;
      if (Array.isArray(body.asset_ids)) w.asset_ids = body.asset_ids;
      if (body.change_scope !== undefined) w.change_scope = body.change_scope;
      if (Array.isArray(body.affected_shot_ids)) w.affected_shot_ids = body.affected_shot_ids;
      if (body.continuation !== undefined) w.continuation = body.continuation;
      if (body.creative_requirements) {
        w.creative_requirements = { ...(w.creative_requirements || {}), ...body.creative_requirements };
      }
      if (w.status === 'cancelled') w.status = 'ready';
      w.revision = (w.revision || 0) + 1;
      w.updated_at = new Date().toISOString();
      state.activity.unshift({ type: 'work.revised', created_at: new Date().toISOString() });
      saveState(true);
      return jsonResp(w);
    }

    if (workItemMatch && method === 'DELETE') {
      const id = decodeURIComponent(workItemMatch[1]);
      const exists = (state.works || []).some(x => x.id === id);
      if (!exists) return jsonResp({ error: '未找到对应作品任务' }, 404);
      state.works = (state.works || []).filter(x => x.id !== id);
      state.results = (state.results || []).filter(r => r.workId !== id);
      state.cards = (state.cards || []).filter(c => c.workId !== id);
      saveState(true);
      return jsonResp({ ok: true, deleted: id });
    }

    const workCancel = path.match(/^\/api\/works\/([^/]+)\/cancel$/);
    if (workCancel && method === 'POST') {
      const w = state.works.find(x => x.id === decodeURIComponent(workCancel[1]));
      if (w) {
        w.status = 'cancelled';
        w.updated_at = new Date().toISOString();
        state.activity.unshift({ type: 'work.cancelled', created_at: new Date().toISOString() });
        saveState(true);
      }
      return jsonResp({ ok: true });
    }

    const workRun = path.match(/^\/api\/works\/([^/]+)\/run$/);
    if (workRun && method === 'POST') {
      const w = state.works.find(x => x.id === decodeURIComponent(workRun[1]));
      if (w && !inFlightWorks.has(w.id)) {
        void executeStageLive(w);
      }
      return jsonResp({ ok: true, running: true });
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
      const w = state.works.find(x => x.id === gateMatch[1]);
      if (w && body.decision === 'pass') {
        w.research_approved = true;
        saveState();
      }
      return jsonResp({ ok: true, saved: true }, 201);
    }

    const advRunMatch = path.match(/^\/api\/works\/([^/]+)\/advance-and-run$/);
    if (advRunMatch && method === 'POST') {
      const w = state.works.find(x => x.id === decodeURIComponent(advRunMatch[1]));
      if (w) {
        if (inFlightWorks.has(w.id)) return jsonResp({ error: '当前阶段仍在执行中，请稍候或先暂停任务。' }, 409);
        const next = body.target_module || state.modules.find(m => m.id === w.module)?.next;
        if (w.module === 'needs') w.research_approved = true;
        if (body.user_choices) w.user_choices = body.user_choices;
        if (next) w.module = next;
        w.updated_at = new Date().toISOString();
        saveState();
        void executeStageLive(w);
      }
      return jsonResp(w || { ok: true });
    }

    const advMatch = path.match(/^\/api\/works\/([^/]+)\/advance$/);
    if (advMatch && method === 'POST') {
      const w = state.works.find(x => x.id === decodeURIComponent(advMatch[1]));
      if (w) {
        if (inFlightWorks.has(w.id)) return jsonResp({ error: '当前阶段仍在执行中，请稍候或先暂停任务。' }, 409);
        const next = body.target_module || state.modules.find(m => m.id === w.module)?.next;
        if (w.module === 'needs') w.research_approved = true;
        if (body.user_choices) w.user_choices = body.user_choices;
        if (next) w.module = next;
        w.updated_at = new Date().toISOString();
        saveState();
        if (body.run) void executeStageLive(w);
      }
      return jsonResp(w || { ok: true });
    }

    const adoptHookMatch = path.match(/^\/api\/works\/([^/]+)\/adopt-hook$/);
    if (adoptHookMatch && method === 'POST') {
      const wid = decodeURIComponent(adoptHookMatch[1]);
      const r = (state.results || []).find(x => x.id === body.result_id && x.workId === wid) || (state.results || []).find(x => x.workId === wid && x.structured?.kind === 'script');
      if (!r?.structured) return jsonResp({ error: '未找到对应脚本结果' }, 404);
      const hook = String(body.hook_line || '').trim();
      if (!hook) return jsonResp({ error: '开头不能为空' }, 400);
      r.structured.hook_line = hook;
      const shots = Array.isArray(r.structured.shots) ? r.structured.shots : [];
      const firstVoIdx = shots.findIndex(sh => String(sh?.voiceover || '').trim());
      const targetIdx = firstVoIdx >= 0 ? firstVoIdx : 0;
      if (shots[targetIdx]) shots[targetIdx].voiceover = hook;
      saveState(true);
      return jsonResp({ ok: true });
    }

    const frameSaveMatch = path.match(/^\/api\/works\/([^/]+)\/frames$/);
    if (frameSaveMatch && method === 'POST') {
      const w = state.works.find(x => x.id === decodeURIComponent(frameSaveMatch[1]));
      if (!w) return jsonResp({ error: '未找到该作品任务' }, 404);
      w.generated_frames = Array.isArray(w.generated_frames) ? w.generated_frames : [];
      w.generated_frames.unshift({
        id: 'frame-' + Date.now(),
        dataUrl: body.dataUrl,
        scene_name: body.scene_name || '',
        model: body.model || '',
        used_scene_image: Boolean(body.used_scene_image),
        used_product_image: Boolean(body.used_product_image),
        created_at: new Date().toISOString()
      });
      w.generated_frames = w.generated_frames.slice(0, 4);
      saveState(true);
      return jsonResp({ ok: true, frames: w.generated_frames });
    }

    const pfMatch = path.match(/^\/api\/works\/([^/]+)\/product-workflow$/);
    if (pfMatch && method === 'GET') {
      const w = state.works.find(x => x.id === pfMatch[1]);
      const resList = (state.results || []).filter(r => r.workId === w?.id);
      const hasNeeds = resList.find(r => r.module === 'needs');
      const hasScript = resList.find(r => r.module === 'script');
      let stage = 'research';
      if (w?.module === 'script') stage = hasScript ? 'experiment' : 'script';
      else if (w?.module === 'review') stage = 'review';
      else if (hasNeeds) stage = 'research';
      return jsonResp({
        stage,
        status: w?.status || 'ready',
        revision: w?.revision || 1,
        research_result_id: hasNeeds?.id || null,
        research_approved: Boolean(w?.research_approved),
        script_id: hasScript?.id || null,
        research: w?.product_research || null,
        method_ids: [],
        opening: hasScript ? { first_line: '（已基于当前脚本生成，可进入阶段验收或盲评）', alternative: '' } : null
      });
    }

    const scriptExport = path.match(/^\/api\/works\/([^/]+)\/scripts\/([^/]+)\/export$/);
    if (scriptExport && method === 'GET') {
      const [, exportWorkId, exportRunId] = scriptExport;
      const w = state.works.find(x => x.id === decodeURIComponent(exportWorkId));
      const resItem = (state.results || []).find(r => r.id === decodeURIComponent(exportRunId));
      let text = '';
      if (resItem?.structured?.kind === 'script') {
        const sc = resItem.structured;
        const lines = [
          `# 拾序执行脚本导出`,
          `# 作品：${w?.title || '未命名作品'}`,
          `# 语言：${sc.language || 'en-US'} | 时长：${sc.duration_seconds || 15}s`,
          ''
        ];
        if (sc.hook_line) lines.push(`Hook: ${sc.hook_line}`);
        if (sc.cta_line) lines.push(`CTA: ${sc.cta_line}`);
        if (sc.hook_line || sc.cta_line) lines.push('');
        (sc.shots || []).forEach((s, idx) => {
          lines.push(`[${s.time_range || `Shot ${idx + 1}`} | ${s.id || `S${idx + 1}`}]`);
          if (s.visual) lines.push(`Visual: ${s.visual}`);
          if (s.voiceover) lines.push(`VO: ${s.voiceover}`);
          if (s.visible_result) lines.push(`Proof: ${s.visible_result}`);
          if (s.sfx) lines.push(`SFX: ${s.sfx}`);
          lines.push('');
        });
        if (Array.isArray(sc.constraints) && sc.constraints.length) {
          lines.push('# 执行约束');
          sc.constraints.forEach(c => lines.push(`- ${c}`));
        }
        text = lines.join('\n');
      } else if (resItem?.report) {
        text = `# 拾序执行脚本导出\n# 作品：${w?.title || '未命名作品'}\n\n${resItem.report}`;
      } else {
        text = [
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
      }
      const safeName = (w?.title || 'shixu-script').replace(/[^\w\u4e00-\u9fa5-]+/g, '-').slice(0, 32);
      return new Response(text, {
        status: 200,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'content-disposition': `attachment; filename="${safeName || 'shixu-script'}.txt"`,
          'x-script-sha256': 'demo-sha256-script'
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
    if (!dlg.open) dlg.showModal();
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

  async function openEvalModal(prefillScript = '', workTitle = '') {
    const sampleScript = String(prefillScript || '').trim() ||
`[0-3s Hook | Close-up Flip Lock]
VO (en-US): Stop twisting stuck trekking poles mid-hike—watch this one-thumb flip lock snap tight in one second.
Visual: Macro shot of thumb opening aluminum flip-lock on steep trail stairs, instant length drop, weight-bearing click test.

[3-9s Demo Proof | Short Stair Switch]
VO: Going from uphill to short steep steps usually wrecks your rhythm. Flip, slide, lock—zero wobble under full body weight.
Visual: Continuous trail shot switching grip height twice on uneven stone steps.

[9-15s Value & CTA]
VO: Built with aviation aluminum so it won't bend when you need support most. Tap the orange cart below to grab the pair before your next weekend hike.`;

    const targetPill = workTitle ? `<div class="note" style="margin:8px 0 0;padding:8px 12px">当前盲评对象：<strong>${escHtml(workTitle)}</strong></div>` : '';
    showDemoModal('🧪 7 维防污染隔离盲评（Clean-context Eval）', `
      <p class="brief">复刻本地 <code>src/scoring.mjs</code> 核心协议：先做<strong>表现污染正则拦截</strong>，再按 HP/AU/NE/AD/BE/EX/CT 七维加权打分并输出 SHA-256 审计指纹。</p>
      ${targetPill}
      <div class="field" style="margin-top:12px">
        <label>待盲评脚本文本（可直接编辑，或点下方按钮测试防污染拦截）</label>
        <textarea id="demo-eval-input" rows="8">${escHtml(sampleScript)}</textarea>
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
          body: JSON.stringify({ title: workTitle || 'TWSITTE 登山杖脚本', script })
        });
        const data = await res.json();
        if (!res.ok) {
          out.innerHTML = `<div class="attention-card" style="border-color:#d56e3e;background:#fff5f2"><h3>🛡️ 隔离协议已阻断评分</h3><p>${escHtml(data.error)}</p></div>`;
          return;
        }
        const dimsHtml = Object.entries(data.dimensions || {}).map(([k, v]) => `
          <div class="eval-dim">
            <div class="eval-dim-top">
              <strong>${escHtml(k)} · ${escHtml(data.labels?.[k] || k)}（权重 ${escHtml(data.weights?.[k])}%）</strong>
              <span><b>${escHtml(v.score)} / 5</b> · 置信度 ${escHtml(v.confidence)}</span>
            </div>
            <div class="eval-bar"><span style="width:${Math.min(100, Math.max(0, (Number(v.score) / 5) * 100))}%"></span></div>
            <p>${escHtml(v.reason)}</p>
          </div>
        `).join('');
        out.innerHTML = `
          <div class="eval-score-head">
            <div>
              <div style="font-size:11px;color:#5b6d58">七维加权诊断分（非销量预测）</div>
              <div class="eval-total">${escHtml(data.total)} <span style="font-size:14px;font-weight:400">/ 100</span></div>
            </div>
            <div class="eval-meta">
              模式：${data.mode === 'live_llm' ? '云端实时 LLM' : '零成本沙盒评测'}<br>
              耗时：${escHtml(data.latency_ms)} ms · 工具调用事件：${escHtml(data.tool_events_observed)}<br>
              SHA-256：<code>${escHtml(String(data.script_sha256 || '').slice(0, 14))}…</code>
            </div>
          </div>
          ${dimsHtml}
        `;
      } catch (err) {
        out.innerHTML = `<div class="note">评测请求失败：${escHtml(err.message)}</div>`;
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
          <strong>${escHtml(openCard?.title || '阶段推进确认')}</strong>
          <p style="margin:8px 0">${escHtml(openCard?.text || '请确认当前脚本版本是否锁定并进入制作准备阶段。')}</p>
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

  const E2E_PRESETS = {
    magsafe: {
      name: 'MagSafe 强磁车载手机支架（美区汽配）',
      market: 'TikTok US · 汽配车载',
      pains: [
        { src: 'Amazon 1★ 差评', en: '"Suction cup melts off the dashboard in Texas summer heat."', zh: '高温暴晒吸盘融化脱落，车主极度反感粘胶/吸盘款。' },
        { src: 'Reddit r/cars', en: '"My phone flew off on a pothole right when I needed GPS."', zh: '过坑洼/急刹车手机飞出，核心需要“单手吸稳+强颠簸实测”。' },
        { src: 'TikTok 评论区', en: '"Hate squeezing spring clamps with two hands while driving."', zh: '讨厌双手掰夹臂，追求 1 秒单手啪嗒吸附的解压动作。' }
      ],
      hooks: [
        { code: 'Hook A · 强动作特写', score: 87.5, ret3s: 43.8, comp: 27.4, status: 'good', vo: '0–2.5s 急刹实测近景+脆响：“Hit a pothole at 40mph—watch why this N52 magnet never drops your phone.”' },
        { code: 'Hook B · 痛点反问', score: 78.0, ret3s: 31.2, comp: 18.6, status: 'good', vo: '0–2.5s 撕掉融化旧支架：“Still peeling melted suction cups off your dash every summer?”' },
        { code: 'Hook C · 纯口播(拦截)', score: 66.5, ret3s: 17.9, comp: 9.2, status: 'warn', vo: '0–2.5s 车内纯口播无手持特写：“Let me tell you three reasons why you need a better car mount.”' }
      ],
      pipeline: [
        { item: 'Hook A 首帧场景图 + 急刹防抖动态特写', stack: 'Cloudflare · Seedream → Seedance', cost: '¥0.42', time: '68s' },
        { item: 'Hook B 高温对比图 + 单手吸附转场镜头', stack: 'Cloudflare · Seedream → Seedance', cost: '¥0.39', time: '62s' },
        { item: '中后段共用实测 + 英文字幕/音效合成', stack: '可灵 + FFmpeg 节奏快切 (1.8s/镜)', cost: '¥0.35', time: '54s' }
      ]
    },
    camp_light: {
      name: '便携折叠户外露营灯（美区户外）',
      market: 'TikTok US · 户外露营',
      pains: [
        { src: 'REI 评论', en: '"Blinding harsh white light ruins the whole campfire vibe."', zh: '冷白光刺眼破坏露营氛围，需要暖光无极调光演示。' },
        { src: 'TikTok 评论区', en: '"Takes up half my backpack and dies after one night."', zh: '体积太大占背包，且续航虚标，需要折叠对比与充电宝反充实测。' },
        { src: 'Reddit r/camping', en: '"No hook to hang inside a tent ceiling."', zh: '帐篷内不好挂，顶部磁吸+隐藏挂钩是一眼种草卖点。' }
      ],
      hooks: [
        { code: 'Hook A · 折叠展开特写', score: 86.0, ret3s: 42.1, comp: 26.0, status: 'good', vo: '0–2.5s 掌心大小 1 秒展开成三叶主灯：“Fits in your palm, lights up the entire campsite in 1 second.”' },
        { code: 'Hook B · 停电应急场景', score: 79.5, ret3s: 33.4, comp: 19.5, status: 'good', vo: '0–2.5s 夜间帐篷一秒点亮暖光：“Stop packing bulky lanterns—this one charges your phone too.”' },
        { code: 'Hook C · 参数平铺(拦截)', score: 64.0, ret3s: 16.5, comp: 8.8, status: 'warn', vo: '0–2.5s 静态产品图口播：“This camping lantern has 10000mAh battery and three modes.”' }
      ],
      pipeline: [
        { item: 'Hook A 掌心展开三叶灯动态特写', stack: 'Cloudflare · Seedream → Seedance', cost: '¥0.40', time: '64s' },
        { item: 'Hook B 夜间帐篷暖光切换动效', stack: 'Cloudflare · Seedream → Seedance', cost: '¥0.38', time: '59s' },
        { item: '共用防水/反充演示 + 英文口播字幕', stack: '可灵 + FFmpeg 快切', cost: '¥0.33', time: '50s' }
      ]
    }
  };

  function buildCustomPreset(customName) {
    const clean = String(customName || '').trim() || 'MagSafe 强磁车载手机支架';
    return {
      name: clean,
      market: 'TikTok US · 自定义新品',
      pains: [
        { src: 'Amazon / Reddit 抓取', en: `"Tired of cheap ${clean} alternatives breaking after two weeks."`, zh: `美区买家对同类「${clean}」最大的顾虑是耐用性与真实效果不符。` },
        { src: 'TikTok 高赞评论', en: '"Show it working in real life, not just studio photos!"', zh: '观众对棚拍图免疫，前 2 秒必须看到一手实拍动作证明。' },
        { src: '竞品差评聚合', en: '"Setup took forever—wish it worked out of the box."', zh: '上手门槛高易劝退，需要 1 秒操作对比突出省心。' }
      ],
      hooks: [
        { code: 'Hook A · 0-2s 实物强动作', score: 85.5, ret3s: 41.2, comp: 25.1, status: 'good', vo: `0–2.5s 近景实拍动作+音效：“Watch how this ${clean} solves the #1 headache in 2 seconds.”` },
        { code: 'Hook B · 痛点对比切入', score: 77.0, ret3s: 30.5, comp: 17.8, status: 'good', vo: `0–2.5s 新旧对比分屏：“Stop wasting money on flimsy ${clean}—here’s the real upgrade.”` },
        { code: 'Hook C · 纯口播(拦截)', score: 65.0, ret3s: 18.1, comp: 9.0, status: 'warn', vo: `0–2.5s 人物纯口播无特写：“Today I want to introduce this new ${clean} to everyone.”` }
      ],
      pipeline: [
        { item: `Hook A「${clean}」近景动作首帧 + 动态演示`, stack: 'Cloudflare · Seedream → Seedance', cost: '¥0.41', time: '65s' },
        { item: `Hook B「${clean}」痛点对比转场镜头`, stack: 'Cloudflare · Seedream → Seedance', cost: '¥0.38', time: '60s' },
        { item: '共用中后段证明 + 英文口播与字幕合成', stack: '可灵 + FFmpeg 节奏快切', cost: '¥0.34', time: '52s' }
      ]
    };
  }

  function openNewProductFlow() {
    let presetKey = 'magsafe';
    let currentData = E2E_PRESETS.magsafe;
    let step = 1;
    let liveScoreCache = null;
    let committedToWorkspace = false;

    const stepLabels = ['抓美区痛点', '3版A/B脚本', '7维盲评把关', 'Cloudflare出片', '飞书审批发布', '72h复盘入库'];

    function renderFlow() {
      const stepsHtml = stepLabels.map((lbl, idx) => {
        const n = idx + 1;
        const cls = n < step ? 'done' : (n === step ? 'active' : '');
        return `<div class="e2e-step ${cls}"><b>STEP ${n}</b>${lbl}</div>`;
      }).join('');

      let bodyHtml = '';
      if (step === 1) {
        bodyHtml = `<div class="e2e-box">
          <h3>Step 1 · 自动抓取美区买家真实痛点（证据溯源防编造）</h3>
          <div class="e2e-grid3">
            ${currentData.pains.map(p => `<div class="e2e-mini"><strong>${escHtml(p.src)}</strong><p style="margin:6px 0;color:#20392e"><em>${escHtml(p.en)}</em></p><p style="margin:0;color:#5c6857">${escHtml(p.zh)}</p></div>`).join('')}
          </div>
          <div class="note" style="margin:12px 0 0">每条痛点自动绑定来源与 SHA-256 内容指纹，进入下一步前锁定事实边界，禁止 AI 夸大产品参数。</div>
        </div>`;
      } else if (step === 2) {
        bodyHtml = `<div class="e2e-box">
          <h3>Step 2 · 拆解爆款结构 → 控制变量生成 3 版开头脚本</h3>
          <p class="hint" style="margin:0 0 10px">中后段演示与 CTA 完全共用，只换前 2.5 秒开头，确保发布后能归因出真实停滑变量：</p>
          <div class="e2e-grid3">
            ${currentData.hooks.map(h => `<div class="e2e-mini ${escHtml(h.status)}"><strong>${escHtml(h.code)}</strong><p style="margin:6px 0 0">${escHtml(h.vo)}</p></div>`).join('')}
          </div>
        </div>`;
      } else if (step === 3) {
        const scoreInfo = liveScoreCache
          ? `✅ 已实测调用云端盲评接口：Hook A 实得 <b>${escHtml(liveScoreCache.total)} 分</b>（耗时 ${escHtml(liveScoreCache.latency_ms)}ms · tool_events=0 · SHA-256 ${escHtml(String(liveScoreCache.script_sha256 || '').slice(0, 12))}…）`
          : '点击下方按钮实时调用 /api/demo/score，或在预设盲评中查看 3 版得分与废稿拦截：';
        bodyHtml = `<div class="e2e-box">
          <h3>Step 3 · 开拍前 7 维防污染盲评（拦截低质废稿）</h3>
          <div class="note" style="margin:0 0 12px">${scoreInfo}</div>
          <div class="e2e-grid3">
            ${currentData.hooks.map(h => `<div class="e2e-mini ${escHtml(h.status)}">
              <strong>${escHtml(h.code)}</strong>
              <div style="font-size:20px;font-weight:700;margin:6px 0;color:${h.status === 'warn' ? '#b84a27' : '#20392e'}">${escHtml(h.score)} <span style="font-size:11px;font-weight:400">/ 100</span></div>
              <p style="margin:0">${h.status === 'warn' ? '❌ 拦截：前 2 秒无实物近景动作证明，按历史 Bad Case 记忆预测高流失，建议弃用或补拍特写。' : '✅ 通过：前 3 秒动作与美区痛点对齐，无夸大违规词，放行进入出片队列。'}</p>
            </div>`).join('')}
          </div>
          <div class="card-actions"><button type="button" class="btn small" id="e2e-live-score">🧪 实时调用云端接口复核 Hook A</button></div>
        </div>`;
      } else if (step === 4) {
        bodyHtml = `<div class="e2e-box">
          <h3>Step 4 · 接入 Cloudflare 批量生图 → 生视频动效管线</h3>
          <p class="hint" style="margin:0 0 10px">通过筛选的 Hook A / B 自动推送至 Cloudflare 队列（Seedream 生图 → Seedance 图生视频 + 特效转场），总预估成本 <b>¥1.16 / 套</b>、耗时约 <b>3 分钟</b>：</p>
          ${currentData.pipeline.map(row => `<div class="connection" style="padding:11px 0"><div><p style="margin:0 0 3px"><b>${escHtml(row.item)}</b></p><small>${escHtml(row.stack)}</small></div><b>已完成 · ${escHtml(row.time)} · ${escHtml(row.cost)}</b></div>`).join('')}
        </div>`;
      } else if (step === 5) {
        bodyHtml = `<div class="e2e-box">
          <h3>Step 5 · 飞书卡片人工确认（Human-in-the-loop）→ 定时自动发 TikTok</h3>
          <div class="feishu-card" style="margin:8px 0">
            <div class="feishu-head"><span>拾序工作台 · 新品发布审批卡</span><span style="font-size:11px">TikTok US 定时队列</span></div>
            <div class="feishu-body">
              <strong>新品：${escHtml(currentData.name)}</strong>
              <div class="feishu-kv">
                • 放行版本：Hook A（盲评 ${escHtml(currentData.hooks[0].score)}）+ Hook B（盲评 ${escHtml(currentData.hooks[1].score)}）<br>
                • 已自动拦截：Hook C（缺前 2 秒实物特写）<br>
                • 发布计划：美西时间 18:00 定时自动发布至 TikTok，并在 72h 后自动回传数据至飞书。
              </div>
              <button type="button" class="btn primary" id="e2e-approve-publish">✅ 批准发布并回传 72h 复盘数据 →</button>
            </div>
          </div>
        </div>`;
      } else {
        bodyHtml = `<div class="e2e-box">
          <h3>Step 6 · 72h 真实留存回流 & 自动写入工作台闭环</h3>
          <p class="hint" style="margin:0 0 12px">数据已每日自动回传至飞书并同步入库「复盘与诊断」——验证 Hook A 强动作特写 3 秒留存遥遥领先：</p>
          ${currentData.hooks.map(h => `<div class="e2e-bar-row">
            <span><b>${escHtml(h.code)}</b></span>
            <div class="e2e-track"><div class="e2e-fill ${h.status === 'warn' ? 'bad' : ''}" style="width:${Math.min(100, h.ret3s * 2)}%"></div></div>
            <span><b>${escHtml(h.ret3s)}%</b> 3s留存</span>
          </div>`).join('')}
          <div class="eval-calib-box" style="margin:14px 0 0">
            <h3>✅ 新产品已沉淀进当前工作台</h3>
            <p>本次试跑的 <strong>「${escHtml(currentData.name)}」</strong> 已自动写入首页「最近的作品」与「复盘与诊断」数据表（关闭此弹窗即可直接查看），下一轮选题将自动沿用 Hook A 强动作模式。</p>
          </div>
        </div>`;
      }

      showDemoModal('▶ 60 秒试跑：丢一个新产品跑完 AI 全流程', `
        <div class="e2e-presets">
          <button type="button" class="e2e-preset ${presetKey === 'magsafe' ? 'active' : ''}" data-e2e-preset="magsafe">🚗 MagSafe 强磁车载支架（汽配）</button>
          <button type="button" class="e2e-preset ${presetKey === 'camp_light' ? 'active' : ''}" data-e2e-preset="camp_light">⛺ 户外折叠露营灯</button>
          <div style="display:flex;gap:6px;flex:1;min-width:200px">
            <input id="e2e-custom-input" placeholder="或输入任意新产品名（如：宠物自动饮水机）" style="padding:5px 10px;font-size:12px;border:1px solid #dce3d3;border-radius:999px;flex:1">
            <button type="button" class="btn small" id="e2e-custom-go">套用</button>
          </div>
        </div>
        <div class="e2e-steps">${stepsHtml}</div>
        ${bodyHtml}
        <div class="form-foot" style="justify-content:space-between;margin-top:10px;padding-top:14px">
          <button type="button" class="btn" id="e2e-prev" ${step === 1 ? 'disabled' : ''}>← 上一步</button>
          <div style="display:flex;gap:8px">
            ${step < 6 ? `<button type="button" class="btn primary" id="e2e-next">${step === 5 ? '批准并看 72h 复盘 →' : '推进下一步 →'}</button>` : `<button type="button" class="btn primary" id="e2e-finish">关闭并在工作台查看结果</button>`}
          </div>
        </div>
      `);

      const dlg = document.getElementById('demo-dialog');
      dlg.querySelectorAll('[data-e2e-preset]').forEach(btn => {
        btn.addEventListener('click', () => {
          presetKey = btn.dataset.e2ePreset;
          currentData = E2E_PRESETS[presetKey];
          step = 1;
          liveScoreCache = null;
          committedToWorkspace = false;
          renderFlow();
        });
      });
      const applyCustom = () => {
        const val = dlg.querySelector('#e2e-custom-input')?.value?.trim();
        if (!val) return toast('请先输入一个新产品名称');
        presetKey = 'custom';
        currentData = buildCustomPreset(val);
        step = 1;
        liveScoreCache = null;
        committedToWorkspace = false;
        renderFlow();
      };
      dlg.querySelector('#e2e-custom-go')?.addEventListener('click', applyCustom);
      dlg.querySelector('#e2e-custom-input')?.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); applyCustom(); }
      });
      dlg.querySelector('#e2e-prev')?.addEventListener('click', () => { if (step > 1) { step--; renderFlow(); } });
      const advance = async () => {
        if (step === 5 && !committedToWorkspace) {
          const st = await loadState();
          const newWorkId = 'work-e2e-' + Date.now();
          st.works.unshift({
            id: newWorkId,
            title: `${currentData.name}｜AI 全流程试跑`,
            brief: `由「新产品 6 步全流程」自动生成：已完成美区痛点抓取、Hook A/B/C 控制变量脚本、7 维盲评（拦截 Hook C）、Cloudflare 批量出片与飞书审批发布。`,
            module: 'review',
            status: 'ready',
            revision: 1,
            asset_ids: [],
            change_scope: 'full',
            updated_at: new Date().toISOString()
          });
          st.snapshots.unshift({
            id: 'snap-e2e-' + Date.now(),
            video_id: `TT-US-NEW-${currentData.name.slice(0, 10)}-HookA`,
            captured_at: new Date().toISOString(),
            views: 16420,
            retention_3s: currentData.hooks[0].ret3s,
            completion_rate: currentData.hooks[0].comp,
            product_clicks: 368,
            orders: 22,
            blind_score_v0: currentData.hooks[0].score,
            calibration_note: `新品全流程实测：Hook A 强动作特写 3s 留存 ${currentData.hooks[0].ret3s}%，远超被盲评拦截的纯口播 Hook C（${currentData.hooks[2].ret3s}%）。`
          });
          st.activity.unshift({ type: 'work.created', created_at: new Date().toISOString() });
          saveState(true);
          committedToWorkspace = true;
          toast(`已批准发布并将「${currentData.name}」写入工作台与复盘表`);
        }
        if (step < 6) { step++; renderFlow(); }
      };
      dlg.querySelector('#e2e-next')?.addEventListener('click', advance);
      dlg.querySelector('#e2e-approve-publish')?.addEventListener('click', advance);
      dlg.querySelector('#e2e-finish')?.addEventListener('click', () => {
        dlg.close();
        document.querySelector('.nav button[data-route="diagnosis"]')?.click();
      });
      dlg.querySelector('#e2e-live-score')?.addEventListener('click', async e => {
        const b = e.currentTarget;
        b.disabled = true;
        b.textContent = '盲评接口计算中…';
        try {
          const r = await origFetch('/api/demo/score', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ title: currentData.name, script: currentData.hooks[0].vo + ' Close-up weight test and tap orange cart below!' })
          });
          liveScoreCache = await r.json();
          renderFlow();
        } catch (err) {
          toast('盲评请求失败：' + err.message);
          b.disabled = false;
        }
      });
    }

    renderFlow();
  }

  function showImageLightbox(src, title = '目标国家实景底图', sourceUrl = '') {
    const rawSrc = String(src || '').trim();
    if (!/^(https?:\/\/|\/|data:image\/)/i.test(rawSrc)) return;
    const safeSrc = escHtml(rawSrc);
    const safeUrl = /^https?:\/\//i.test(String(sourceUrl || '')) ? escHtml(sourceUrl) : '';
    showDemoModal(`🖼 ${escHtml(title)}`, `
      <div class="sx-lightbox-wrap">
        <img class="sx-lightbox-img" src="${safeSrc}" alt="${escHtml(title)}" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'note',textContent:'外部实景原图暂不可直接预览（可能受源站防盗链限制），可点击下方按钮在新标签页查看原图来源。'}))">
        <div class="sx-lightbox-foot">
          <span class="hint">可直接右键另存，直接作为图生视频实景底图使用</span>
          ${safeUrl ? `<a class="btn small" href="${safeUrl}" target="_blank" rel="noopener noreferrer">打开原图来源 ↗</a>` : ''}
        </div>
      </div>
    `);
  }

  function resetSandbox() {
    if (!confirm('确认重置云端沙盒数据？\n\n这会恢复初始演示作品与快照，清除本次会话中新增的本地测试数据。')) return;
    localStorage.removeItem(STORAGE_KEY);
    stateCache = null;
    location.reload();
  }

  window.__shixuDemo = { openEvalModal, openFeishuModal, openArchModal, openNewProductFlow, showImageLightbox, resetSandbox };

  window.addEventListener('DOMContentLoaded', () => {
    document.getElementById('demo-dialog')?.addEventListener('click', e => {
      if (e.target.id === 'demo-dialog') e.target.close();
    });
  });
})();
