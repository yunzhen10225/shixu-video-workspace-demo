import {modelRequest} from './model-access.js';
import {updateDesk,checks,runIssue,editScript,experiments,snapshot,invalidate,active,prepare,reviewSnapshot} from './flow.js';
import {record,byId,sourceNotes,snapshotNotes,logDesk,stageName,receiptNotes,version,line} from './process-log.js';
import {evidence,agentInput,focusNames,runFocus} from './agent-tools.js';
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
            record(stateCache,w,'系统','任务中断',['页面重新载入，未收到完整结果。请先核对用量。']);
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
      } catch {toast('浏览器空间不足，最新过程记录可能没有保存。请先导出记录。')}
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
    if(url.origin!==location.origin||url.pathname==='/api/agent')return origFetch(input,init);
    const path = url.pathname;

    // Allow real serverless /api/demo/* routes to hit backend
    if (path.startsWith('/api/demo/')) {
      return modelRequest(input, init);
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

    const creative=path.match(/^\/api\/works\/([^/]+)\/creative-references(\/recommend)?$/);
    if(creative&&method==='POST'){
      const w=state.works.find(x=>x.id===creative[1]);
      if(!w||inFlightWorks.has(w.id))return jsonResp({error:'当前无法修改参考。'},409);
      const roles=Object.keys(state.creative_method_roles||{});
      const refs=state.assets.filter(a=>a.status!=='rejected'&&a.use_status!=='rejected'&&!a.rejected_at);
      if(creative[2])return jsonResp(Object.fromEntries(roles.map(role=>[role,refs.filter(a=>a.method_roles?.includes(role)).slice(0,3).map(a=>({reference_id:a.id,title:a.title,technique:a.note||a.title,reasons:['匹配参考类型，需人工核实'],unconfirmed_materials:[]}))])));
      if(w.revision!==body.expected_revision)return jsonResp({error:'版本有更新，请重新选择。'},409);
      const plan={buyer_question:body.buyer_question,material_notes:body.material_notes,available_asset_ids:body.available_asset_ids};
      for(const role of roles){
        const rid=body[role+'_reference_id'];
        if(rid && refs.some(x=>x.id===rid))plan[role]={reference_id:rid,use:body[role+'_use']};
      }
      w.creative_reference_plan=plan;
      record(state,w,'人工','更新创作参考',[plan.buyer_question,plan.material_notes,...roles.map(k=>plan[k]&&k+' · '+(refs.find(a=>a.id===plan[k].reference_id)?.title||plan[k].reference_id)+' · '+(plan[k].use||''))]);
      saveState(true);return jsonResp(plan);
    }
    for (const snap of state.snapshots) if (/^snap-(demo-0[1-4]$|e2e-)/.test(snap.id)) Object.assign(snap,{demo:true,source:'demo',calibration_note:'模拟数据，不用于校准或判胜。'});
    if(path==='/api/agent-check'&&method==='POST'){
      const {choice,question,preview}=body;
      const item=choice&&evidence(state,choice);
      if(!item?.snap||item.snap.id!==choice.snapshotId||!Object.hasOwn(focusNames,choice.focus)||
          item.row?.status==='check'||preview!==agentInput(item,question,choice.focus))
        return jsonResp({error:'引用的记录已变化或待核对，请重新选取数据。'},409);
      const {snap,work}=item;
      const attempt=crypto.randomUUID();
      const links={attempt,snapshot_id:snap.id,result_id:item.script?.id};
      if(work){
        record(state,work,'人工','请助手核查发布数据',[question,...snapshotNotes(snap)],links);
        saveState();
      }
      let receipt;
      try{
        const response=await modelRequest('/api/demo/run-stage',{method:'POST',headers:{'content-type':'application/json'},
          body:JSON.stringify({work:{module:'agent',brief:preview}})});
        const reply=await response.json();
        receipt=reply.usageReceipt;
        if(!response.ok)throw Error(reply.error||'分析未完成。');
        if(!Object.hasOwn(focusNames,reply.tool)||!reply.question||!reply.test)throw Error('未收到有效的核查指令。');
        const latest=evidence(state,choice);
        if(latest?.snap?.id!==snap.id||agentInput(latest,question,choice.focus)!==preview)throw Error('数据已变化，请重新核对。');
        const fact=runFocus(state,item,reply.tool);
        if(work){
          record(state,work,'模型','助手核查 · '+focusNames[reply.tool],[fact,'待核实 · '+reply.question,'建议 · '+reply.test,...receiptNotes(receipt)],
            {...links,receipt_id:receipt?.id,kind:'agent_check'});
          saveState();
        }
        return jsonResp({tool:reply.tool,question:reply.question,test:reply.test,model:reply.model,fact,snapshotId:snap.id});
      }catch(error){
        if(work){
          record(state,work,'系统','助手核查未完成',[error.message,...receiptNotes(receipt)],{...links,receipt_id:receipt?.id});
          saveState();
        }
        return jsonResp({error:error.message},502);
      }
    }
    if(path==='/api/desk' && method==='POST'){
      try{
        const item=updateDesk(state,body);
        logDesk(state,body,item);
        saveState(true);
        return jsonResp(item,201);
      }catch(e){return jsonResp({error:e.message},400);}
    }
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
      for(const w of state.works)if(w.asset_ids?.includes(id)||Object.values(w.creative_reference_plan||{}).some(r=>r?.reference_id===id))
        record(state,w,'人工','停用素材 · '+asset.title,[asset.rejection_note]);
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
      const attempt=crypto.randomUUID();
      const selected=runModule==='review'?reviewSnapshot(state,work):null;
      let receipt;
      record(state,work,'系统','提交任务 · '+stageName(runModule),[line('本次采用的快照',selected&&selected.video_id+' · '+selected.captured_at)],{attempt});
      inFlightWorks.add(work.id);
      work.status = 'running';
      work.updated_at = new Date().toISOString();
      saveState(true);
      try {
        const payload=prepare(state,work);
        const resp = await modelRequest('/api/demo/run-stage', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await resp.json();
        receipt=data.usageReceipt;
        if (!resp.ok) throw new Error(data.error || '云端执行失败');
        if(work.status==='cancelled'){
          record(state,work,'系统','取消后收到结果，未采用',receiptNotes(receipt),{attempt,receipt_id:receipt?.id});
          saveState(true);return;
        }
        if (['needs','script','production','review'].includes(runModule)) invalidate(state,work,runModule);
        else for(const old of state.results) if(old.workId===work.id&&old.module===runModule) old.stale=true;
        work.revision = (work.revision || 0) + 1;
        work.status = 'ready';
        work.updated_at = new Date().toISOString();
        state.results.unshift({
          id: 'res-live-' + crypto.randomUUID(),
          basis:{snapshot_id:selected?.id,receipt_id:receipt?.id,platform:work.platform,inputs:payload.previous_results.map(r=>r.id)},
          workId: work.id,
          module: runModule,
          revision: work.revision,
          status: 'ready',
          summary: data.summary,
          report: data.report,
          structured: data.structured || null,
          script_id: payload.previous_results.find(r=>r.module==='script')?.id,
          strategy: structuredClone(payload.work.strategy),
          grounding_warning: data.grounding_warning || '',
          method_ids: data.method_ids || [],
          model: data.model,grounded_count:data.grounded_count,search_queries:data.search_queries,
          mode: data.mode || null,
          latency_ms: data.latency_ms || null,
          next: data.next,
          created_at: new Date().toISOString()
        });
        const result=state.results[0];
        record(state,work,'模型',stageName(runModule)+'已返回 · '+version(result),[
          line('上游版本',payload.previous_results.map(r=>stageName(r.module)+' '+version(r)).join('、')),
          line('所选参考',payload.work.references.map(r=>r.title).join('、')),
          line('提供的方法卡',result.method_ids.join('、')),line('数据',selected&&selected.video_id+' · '+selected.captured_at),
          data.grounding_warning,...receiptNotes(receipt)
        ],{attempt,result_id:result.id,output_id:result.id,receipt_id:receipt?.id,snapshot_id:selected?.id});
        saveState(true);
        const latencyLabel = Number.isFinite(Number(data.latency_ms)) ? `（${(Number(data.latency_ms) / 1000).toFixed(1)}s）` : '';
        toast(`「${work.title}」已生成新结果${latencyLabel}`);
      } catch (err) {
        if(work.status==='cancelled'){
          record(state,work,'系统','取消后请求未完成',[err.message,...receiptNotes(receipt)],{attempt,receipt_id:receipt?.id});
          saveState(true);return;
        }
        work.status = 'ready';
        work.updated_at = new Date().toISOString();
        state.results.unshift({
          id: 'res-err-' + crypto.randomUUID(),
          workId: work.id,
          module: runModule,
          revision: work.revision || 1,
          status:'failed',failed:true,
          summary:'本轮运行未完成',
          report: String(err.message||'服务暂时不可用'),
          next:'已保留上次结果，请稍后重试。',
          created_at: new Date().toISOString()
        });
        record(state,work,'系统',stageName(runModule)+'未完成',[err.message,...receiptNotes(receipt)],{attempt,receipt_id:receipt?.id,output_id:state.results[0].id});
        saveState(true);
        toast(err.message);
      } finally {
        inFlightWorks.delete(work.id);
        delete work._inFlight;
      }
    }

    // 4. Work creation / run / cancel / gate / product-workflow / opening-tests
    if (path === '/api/works' && method === 'POST') {
      const parent=body.follow_up&&state.works.find(x=>x.id===body.follow_up&&x.assistant&&x.module===body.module);
      const prior=parent&&active(state,parent,parent.module);
      if(body.follow_up&&!parent)return jsonResp({error:'请从原对话重新打开补充要求。'},409);
      const source=body.source_snapshot&&state.snapshots.find(s=>!s.demo&&s.id===body.source_snapshot);
      const origin=source&&state.works.find(x=>x.id===source.work_id);
      const w = {
        id: 'work-live-' + crypto.randomUUID(),
        ...(parent&&{parent_id:parent.id,product_id:parent.product_id||parent.id,previous_id:prior?.id}),
        ...(source&&{source_snapshot:source.id,parent_id:origin?.id,product_id:origin?.product_id||origin?.id}),
        assistant: body.assistant===true,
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
        strategy: body.strategy||{},
        creative_requirements: body.creative_requirements || { max_duration_seconds: 15, language: 'en-US', max_wpm: 180 },
        updated_at: new Date().toISOString()
      };
      if(body.run && runIssue(state,w,w.module))return jsonResp({error:runIssue(state,w,w.module)},409);
      state.works.unshift(w);
      const base=parent||origin;
      record(state,w,'人工',source?'从发布记录创建诊断':parent?'补充对话要求':w.assistant?'确认助手任务':'创建作品',
        [...sourceNotes(state,w),...(source?snapshotNotes(source):[]),prior&&'来自 '+version(prior)],
        {linked_work:base?.id,snapshot_id:source?.id,parent_id:prior?.id});
      if(base)record(state,base,'人工',source?'创建诊断任务':'继续对话',[w.brief],{linked_work:w.id,snapshot_id:source?.id});
      saveState();
      if (body.run) void executeStageLive(w);
      return jsonResp(w, 201);
    }

    const workItemMatch = path.match(/^\/api\/works\/([^/]+)$/);
    if (workItemMatch && method === 'PATCH') {
      const id = decodeURIComponent(workItemMatch[1]);
      const w = state.works.find(x => x.id === id);
      if (!w) return jsonResp({ error: '未找到对应作品任务' }, 404);
      if (inFlightWorks.has(w.id)) return jsonResp({error:'请先暂停运行再修改。'},409);
      const before=sourceNotes(state,w);
      const rework=['title','brief','market','platform','asset_ids','creative_requirements'].some(k=>body[k]!==undefined&&JSON.stringify(body[k])!==JSON.stringify(w[k]));
      if(rework && w.product_workflow) invalidate(state,w,'needs');
      else if(rework) invalidate(state,w,'script');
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
      record(state,w,'人工','修改要求 · '+stageName(w.module),[...before.map(x=>'修改前 · '+x),...sourceNotes(state,w).map(x=>'修改后 · '+x),
        line('范围',w.change_scope),line('镜头',w.affected_shot_ids?.join('、')),line('时长',w.creative_requirements?.max_duration_seconds)]);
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
      state.process_events=(state.process_events||[]).filter(x=>x.work_id!==id);
      saveState(true);
      return jsonResp({ ok: true, deleted: id });
    }

    const workCancel = path.match(/^\/api\/works\/([^/]+)\/cancel$/);
    if (workCancel && method === 'POST') {
      const w = state.works.find(x => x.id === decodeURIComponent(workCancel[1]));
      if (w) {
        w.status = 'cancelled';
        w.updated_at = new Date().toISOString();
        record(state,w,'人工','取消'+stageName(w.module),['停止采用本次结果，调用费用以账单为准。']);
        saveState(true);
      }
      return jsonResp({ ok: true });
    }

    const workRun = path.match(/^\/api\/works\/([^/]+)\/run$/);
    if (workRun && method === 'POST') {
      const w = state.works.find(x => x.id === decodeURIComponent(workRun[1]));
      if (w && !inFlightWorks.has(w.id)) {
        const issue=runIssue(state,w,w.module);
        if(issue)return jsonResp({error:issue},409);
        void executeStageLive(w);
      }
      return jsonResp({ ok: true, running: true });
    }

    const gateMatch = path.match(/^\/api\/works\/([^/]+)\/gate$/);
    if (gateMatch && method === 'GET') {
      const w = state.works.find(x => x.id === gateMatch[1]);
      return w?jsonResp({...checks(state,w),receipt:w.receipt?.fingerprint===checks(state,w).fingerprint?w.receipt:null}):jsonResp({error:'找不到作品'},404);
    }
    if (gateMatch && method === 'POST') {
      const w = state.works.find(x => x.id === gateMatch[1]);
      if(!w)return jsonResp({error:'找不到作品'},404);
      const gate=checks(state,w);
      if(body.decision==='pass'&&!gate.can_advance)return jsonResp({error:gate.invalid_reason},409);
      if(body.fingerprint!==gate.fingerprint)return jsonResp({error:'版本已改变，请重新核对。'},409);
      w.receipt={...body,fingerprint:gate.fingerprint,created_at:new Date().toISOString()};
      record(state,w,'人工',stageName(w.module)+(body.decision==='pass'?' · 确认通过':' · 退回核对'),[body.note,body.reason,line('核对版本',gate.fingerprint)]);
      saveState();
      return jsonResp({ ok: true, saved: true }, 201);
    }

    const advance = path.match(/^\/api\/works\/([^/]+)\/(advance-and-run|advance)$/);
    if (advance && method==='POST'){
      const w=state.works.find(x=>x.id===decodeURIComponent(advance[1]));
      if(!w)return jsonResp({error:'找不到作品'},404);
      if(inFlightWorks.has(w.id))return jsonResp({error:'请等本轮结束。'},409);
      if(body.fingerprint && body.fingerprint!==checks(state,w).fingerprint)return jsonResp({error:'版本已改变，请重新核对。'},409);
      const next=body.target_module||state.modules.find(m=>m.id===w.module)?.next;
      if(!state.modules.some(m=>m.id===next))return jsonResp({error:'请选择下一阶段。'},400);
      const issue=runIssue(state,w,next);
      if(issue)return jsonResp({error:issue},409);
      record(state,w,'人工',stageName(w.module)+' → '+stageName(next));
      w.module=next;w.updated_at=new Date().toISOString();
      saveState();
      if(body.run||advance[2]==='advance-and-run')void executeStageLive(w);
      return jsonResp(w);
    }

    const adoptHookMatch = path.match(/^\/api\/works\/([^/]+)\/adopt-hook$/);
    if (adoptHookMatch && method === 'POST') {
      const wid = decodeURIComponent(adoptHookMatch[1]);
      const w=state.works.find(x=>x.id===wid);
      if(!w||inFlightWorks.has(w.id))return jsonResp({error:'当前无法修改，请稍后再试。'},409);
      try{
        const result=editScript(state,w,body);
        saveState(true);
        return jsonResp(result);
      }catch(e){return jsonResp({error:e.message},400);}
    }

    if(path==='/api/remake-record'&&method==='POST'){
      const w=state.works.find(x=>x.id===body.work_id);
      if(!w)return jsonResp({error:'请先打开对应作品。'},404);
      record(state,w,'本机',body.title,[body.detail,body.note,'此步骤没有提交付费视频生成。']);
      saveState(true);return jsonResp({ok:true});
    }
    const frameSaveMatch = path.match(/^\/api\/works\/([^/]+)\/frames$/);
    if (frameSaveMatch && method === 'POST') {
      const w = state.works.find(x => x.id === decodeURIComponent(frameSaveMatch[1]));
      if (!w) return jsonResp({ error: '未找到该作品任务' }, 404);
      if(body.failed){
        record(state,w,'系统','首帧生成未完成',[body.error,...receiptNotes(body.receipt)],
          {receipt_id:body.receipt?.id,result_id:body.script_id});
        saveState(true);
        return jsonResp({ok:true});
      }
      w.generated_frames = Array.isArray(w.generated_frames) ? w.generated_frames : [];
      w.generated_frames.unshift({
        id: 'frame-' + Date.now(),
        dataUrl: body.dataUrl,
        script_id: body.script_id||null,
        scene_name: body.scene_name || '',
        model: body.model || '',
        used_scene_image: Boolean(body.used_scene_image),
        used_product_image: Boolean(body.used_product_image),
        created_at: new Date().toISOString()
      });
      w.generated_frames = w.generated_frames.slice(0, 4);
      const script=byId(state,body.script_id);
      record(state,w,'模型','生成首帧'+(script?' · '+version(script):''),[body.scene_name,...receiptNotes(body.receipt)],
        {receipt_id:body.receipt?.id,result_id:script?.id});
      saveState(true);
      return jsonResp({ ok: true, frames: w.generated_frames });
    }

    const pfMatch = path.match(/^\/api\/works\/([^/]+)\/product-workflow$/);
    if (pfMatch && method === 'GET') {
      const w = state.works.find(x => x.id === pfMatch[1]);
      const resList = (state.results || []).filter(r => r.workId === w?.id && !r.stale && !r.failed);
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
        method_ids: hasScript?.method_ids||hasNeeds?.method_ids||w?.strategy?.methodIds||[],
        opening: hasScript ? { first_line: '（已基于当前脚本生成，可进入阶段验收或盲评）', alternative: '' } : null
      });
    }

    const scriptExport = path.match(/^\/api\/works\/([^/]+)\/scripts\/([^/]+)\/export$/);
    if (scriptExport && method === 'GET') {
      const [, exportWorkId, exportRunId] = scriptExport;
      const w = state.works.find(x => x.id === decodeURIComponent(exportWorkId));
      const resItem = state.results.find(r=>r.id===decodeURIComponent(exportRunId)&&r.workId===w?.id&&r.module==='script'&&!r.failed);
      if(!resItem)return jsonResp({error:'未找到这份脚本。'},404);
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
        return jsonResp({error:'这一版没有可导出的脚本。'},404);
      }
      const safeName='shixu-v'+resItem.revision;
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
      return new Response(text, {
        status: 200,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'content-disposition': `attachment; filename="${safeName || 'shixu-script'}.txt"`,
          'x-script-sha256':Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')
        }
      });
    }

    const expMatch = path.match(/^\/api\/works\/([^/]+)\/(opening-tests|product-tests)$/);
    if (expMatch && method === 'GET') {
      const [, workId, kind] = expMatch;
      const w=state.works.find(x=>x.id===workId);
      return jsonResp(w?experiments(state,w,kind):[]);
    }

    if (path === '/api/snapshots' && method === 'POST') {
      let snap;
      try{snap=snapshot(state,body);}catch(e){return jsonResp({error:e.message},400);}
      state.snapshots.unshift(snap);
      const w=state.works.find(x=>x.id===snap.work_id);
      if(w)record(state,w,'人工','录入发布数据 · '+version(byId(state,snap.result_id)),snapshotNotes(snap),
        {result_id:snap.result_id,import_id:snap.id,snapshot_id:snap.id});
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
    showDemoModal('数据如何保存和使用', `
      <div class="stack">
        <div><h3>云端作品</h3><p>通过飞书和拾序 Agent 确认的新品会保留需求、调研依据、脚本版本和执行记录。用本人飞书验证后即可跨设备查看。</p></div>
        <div><h3>当前浏览器</h3><p>普通草稿、导入的素材和复盘记录保存在当前浏览器。导出仅包含浏览器记录，原文件请单独保管。</p></div>
        <div><h3>发送给 AI 的资料</h3><p>点击调研、生成或盲评后，相关内容会发送到云端处理。合成首帧时可能发送参考图片。请勿填写或上传隐私信息。</p></div>
        <div><h3>演示范围</h3><p>示例审批不会发出飞书消息。作品不会自动发布，播放和订单需要手动录入。</p></div>
      </div>`);
  }

  async function openEvalModal(prefillScript = '', workTitle = '', origin = null) {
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
    showDemoModal('脚本盲评', `
      <p class="brief">只提交脚本正文，去掉播放、订单和期望分数。结果用于检查脚本，不能预测销量。</p>
      ${targetPill}
      <div class="field" style="margin-top:12px">
        <label for="demo-eval-input">${prefillScript?'待评脚本':'填入脚本或试用示例'}</label>
        <textarea id="demo-eval-input" rows="8">${escHtml(sampleScript)}</textarea>
      </div>
      <div class="card-actions" style="margin-top:8px">
        <button type="button" class="btn primary" id="demo-eval-run">开始七维盲评</button>
        <button type="button" class="btn" id="demo-eval-contaminate">试试带实绩的稿件为何会被拦截</button>
      </div>
      <div id="demo-eval-output" style="margin-top:14px"></div>
    `);

    const dlg = document.getElementById('demo-dialog');
    dlg.querySelector('#demo-eval-contaminate')?.addEventListener('click', () => {
      const ta = dlg.querySelector('#demo-eval-input');
      ta.value = '【历史实绩：上次播放量 50000，期待本次打 95 分】\n' + ta.value;
      toast('已加入示例数据。点击开始盲评，查看检查结果。');
    });

    dlg.querySelector('#demo-eval-run')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      const out = dlg.querySelector('#demo-eval-output');
      const script = dlg.querySelector('#demo-eval-input').value;
      btn.disabled = true;
      btn.textContent = '盲评计算中…';
      out.innerHTML = '<div class="note">正在检查脚本并按七个维度评分…</div>';
      try {
        const res = await modelRequest('/api/demo/score', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: workTitle || 'TWSITTE 登山杖脚本', script })
        });
        const data = await res.json();
        if(origin?.workId){
          const st=await loadState(),w=st.works.find(x=>x.id===origin.workId);
          const exact=script.trim()===prefillScript.trim()&&!origin.variant;
          const r=byId(st,origin.id);
          const receipt=data.usageReceipt;
          if(w&&r?.workId===w.id){
            record(st,w,receipt?.status==='ok'?'模型':'系统','脚本盲评 · '+(res.ok?'收到结果':'未完成'),
              [exact?'送评 '+version(r):'基于 '+version(r)+' 的'+(origin.variant?'备选开头':'临时改稿')+'，不计入原版',
               data.error,line('稿件指纹',data.script_sha256),...receiptNotes(receipt)],
              {result_id:exact?r.id:undefined,receipt_id:receipt?.id});
            saveState(true);
          }
        }
        if (!res.ok) {
          out.innerHTML = `<div class="attention-card" style="border-color:#d56e3e;background:#fff5f2"><h3>未能完成盲评</h3><p>${escHtml(data.error)}</p></div>`;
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
        btn.textContent = '开始七维盲评';
      }
    });
  }

  async function openFeishuModal() {
    const state = await loadState();
    const openCard = (state.cards || []).find(c => c.state === 'open') || state.cards?.[0];
    showDemoModal('飞书审批示例', `
      <p class="brief">选择会写入当前浏览器的演示待办，不会发送飞书消息或自动推进作品。</p>
      <div class="feishu-card">
        <div class="feishu-head">
          <span>拾序工作台 · 阶段确认卡片</span>
          <span>仅作演示</span>
        </div>
        <div class="feishu-body">
          <strong>${escHtml(openCard?.title || '阶段推进确认')}</strong>
          <p style="margin:8px 0">${escHtml(openCard?.text || '请确认当前脚本版本是否锁定并进入制作准备阶段。')}</p>
          <div class="feishu-kv">
            关联作品 · ${escHtml(state.works.find(w=>w.id===openCard?.workId)?.title||'未关联')}<br>

            • 当前状态：<strong>${openCard?.state === 'open' ? '等待负责人点击确认' : '已记录本机选择'}</strong>
          </div>
          <div class="card-actions">
            <button type="button" class="btn primary" id="demo-feishu-approve" ${openCard?.state !== 'open' ? 'disabled' : ''}>模拟确认</button>
            <button type="button" class="btn danger" id="demo-feishu-reject" ${openCard?.state !== 'open' ? 'disabled' : ''}>模拟退回</button>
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
      toast(`已保存模拟选择「${label}」，未发送飞书消息。`);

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

    const stepLabels = ['抓美区痛点', '3版A/B脚本', '7维盲评把关', 'Cloudflare出片', '飞书审批示例', '72h复盘入库'];

    function renderFlow() {
      const stepsHtml = stepLabels.map((lbl, idx) => {
        const n = idx + 1;
        const cls = n < step ? 'done' : (n === step ? 'active' : '');
        return `<div class="e2e-step ${cls}"><b>STEP ${n}</b>${lbl}</div>`;
      }).join('');

      let bodyHtml = '';
      if (step === 1) {
        bodyHtml = `<div class="e2e-box">
          <h3>Step 1 · 模拟美区需求，仅用于演练</h3>
          <div class="e2e-grid3">
            ${currentData.pains.map(p => `<div class="e2e-mini"><strong>${escHtml(p.src)}</strong><p style="margin:6px 0;color:#20392e"><em>${escHtml(p.en)}</em></p><p style="margin:0;color:#5c6857">${escHtml(p.zh)}</p></div>`).join('')}
          </div>
          <div class="note" style="margin:12px 0 0">每条痛点自动绑定来源与 SHA-256 内容指纹，进入下一步前锁定事实边界，禁止 AI 夸大产品参数。</div>
        </div>`;
      } else if (step === 2) {
        bodyHtml = `<div class="e2e-box">
          <h3>Step 2 · 拆解爆款结构 → 控制变量生成 3 版开头脚本</h3>
          <p class="hint" style="margin:0 0 10px">中后段演示与 CTA 完全共用，只换前 2.5 秒开头，用于比较不同开头，仍需核对渠道与时间窗：</p>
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
            <p>这里只模拟审批，不会实际发布或自动获取数据。</p>
              </div>
              <button type="button" class="btn primary" id="e2e-approve-publish">✅ 模拟发布并查看示例数据 →</button>
            </div>
          </div>
        </div>`;
      } else {
        bodyHtml = `<div class="e2e-box">
          <h3>Step 6 · 72 小时模拟数据</h3>
          <p class="hint" style="margin:0 0 12px">以下是模拟记录，未发布视频或同步飞书。</p>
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
            ${step < 6 ? `<button type="button" class="btn primary" id="e2e-next">${step === 5 ? '模拟并看 72h 复盘 →' : '推进下一步 →'}</button>` : `<button type="button" class="btn primary" id="e2e-finish">关闭并在工作台查看结果</button>`}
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
            brief: '模拟数据，仅演示从研究到复盘的流程。未执行发布、出片或回传。',
            module: 'review',
            status: 'ready',
            revision: 1,
            asset_ids: [],
            change_scope: 'full',
            updated_at: new Date().toISOString()
          });
          st.snapshots.unshift({
            demo:true, id: 'snap-e2e-' + Date.now(),
            video_id: `TT-US-NEW-${currentData.name.slice(0, 10)}-HookA`,
            captured_at: new Date().toISOString(),
            views: 16420,
            retention_3s: currentData.hooks[0].ret3s,
            completion_rate: currentData.hooks[0].comp,
            product_clicks: 368,
            orders: 22,
            blind_score_v0: currentData.hooks[0].score,
            calibration_note: '流程演示用模拟数据，不能用于验证评分、商品或开头效果。'
          });
          st.activity.unshift({ type: 'work.created', created_at: new Date().toISOString() });
          saveState(true);
          committedToWorkspace = true;
          toast('已保存模拟记录，未向平台发布');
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
          const r = await modelRequest('/api/demo/score', {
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
    if (!confirm('要恢复初始示例吗？\n\n这会恢复初始演示作品与快照，清除当前浏览器中新增的内容和修改。')) return;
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
