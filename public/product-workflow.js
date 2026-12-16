const steps = [
  ['research', '选题'], ['methods', '选方法卡'], ['script', '写脚本'],
  ['experiment', '开头 A/B'], ['publication', '登记发布'], ['data', '回填数据'], ['review', '复盘']
];

export const productFlowPanel = (work, esc) => work.product_workflow
  ? `<section class="panel" data-product-flow-panel="${esc(work.id)}" aria-label="产品创作流程">
       <h2>产品创作流程</h2><p role="status">正在读取进度…</p>
     </section>` : '';

export function initProductFlow({ api, esc, modal, refresh, openWork, getState, toast }) {
  const endpoint = key => '/works/' + encodeURIComponent(key) + '/product-workflow';
  const close = () => document.querySelector('#dialog').close();
  const field = (label, name, value = '', max = 800, required = true) =>
    `<div class="field"><label for="flow-${name}">${label}</label>
       <textarea rows="2" id="flow-${name}" name="${name}" maxlength="${max}" ${required ? 'required' : ''}>${esc(value)}</textarea></div>`;
  const actions = (name, label, primary = true) =>
    `<button type="button" class="btn${primary ? ' primary' : ''}" data-product-flow-action="${name}">${label}</button>`;
  const submit = label => `<div class="form-foot"><button type="submit" class="btn primary">${label}</button></div>`;
  const testLink = (key, experiment) =>
    `<button type="button" class="btn primary" data-opening-tests="${esc(key)}" data-opening-test-id="${esc(experiment.id)}">打开本轮 A/B</button>`;
  const busy = state => ['queued', 'running', 'waiting_user'].includes(state.status);
  const brief = (research, ids) => research?.buyer_question
    ? `<p><strong>买家问题</strong>　${esc(research.buyer_question)}</p>
       <p><strong>画面要证明</strong>　${esc(research.proof)}</p>${ids.length ? `<p>已选 ${ids.length} 张方法卡</p>` : ''}` : '';

  function stepContent(key, state) {
    if (state.status === 'cancelled') return '<p>该任务已暂停。</p>';
    switch (state.stage) {
      case 'research':
        if (busy(state)) return '<p>需求研究进行中。需要补充信息时，问题会回到这个作品。</p>';
        if (state.research_approved) return actions('research', '确认选题并进入选卡');
        if (state.research_result_id) return actions('gate', '验收需求与证据');
        return actions('run', '开始需求研究');
      case 'methods':
        return `<div class="card-actions"><button type="button" class="btn primary" data-creative-plan="${esc(key)}">找方法卡</button>
          ${actions('methods-skip', '本轮不借用方法卡', false)}</div>`;
      case 'script':
        return busy(state) ? '<p>脚本运行中，结果会接回当前选题和方法。</p>' : actions('run', '按选题和方法写脚本');
      case 'experiment':
        return state.opening
          ? actions('opening', '用当前脚本建首句 A/B')
          : '<p>首镜需要一条能单独替换的口播，正文需要独立镜头。修订脚本后即可建立首句 A/B。</p>';
      case 'publication':
        return '<p>先检查成片的动作和完整口播，再登记 A、B 实际发布的视频及版本。</p>' + testLink(key, state.experiment);
      case 'data': {
        const messages = {
          awaiting_snapshots: '给 A、B 回填同一采集窗口的数据。商品卡自然单留给复盘单列。',
          mismatched_windows: 'A、B 已登记数据窗口不同，请补一对等长窗口的快照。',
          mismatched_contexts: '平台、账号或流量来源不一致，暂不能对照。',
          missing_common_metrics: '两版需要至少一项同口径指标，请核对报表。'
        };
        return `<p>${esc(messages[state.experiment.comparison.status] || '等待可比较的 A/B 数据。')}</p>` + testLink(key, state.experiment);
      }
      case 'review':
        if (state.review) return `<p>复盘任务已建立，使用匹配的 ${esc(state.review.window_hours)} 小时数据。</p>
          <button type="button" class="btn primary" data-work="${esc(state.review.id)}">查看复盘任务</button>`;
        return actions('review', '用匹配数据开始复盘') + testLink(key, state.experiment);
      case 'reviewed':
        return `<button type="button" class="btn primary" data-work="${esc(state.review.id)}">查看复盘结果</button>`;
      default:
        return '';
    }
  }

  async function load() {
    const panel = document.querySelector('[data-product-flow-panel]');
    if (!panel) return;
    const key = panel.dataset.productFlowPanel;
    try {
      const state = await api(endpoint(key));
      if (!panel.isConnected) return;
      panel.productFlowState = state;
      const current = state.stage === 'reviewed' ? 'review' : state.stage;
      panel.innerHTML = `<h2>产品创作流程</h2><div class="step-list">${steps.map(([id, label]) =>
        `<span class="${id === current ? 'current' : ''}"${id === current ? ' aria-current="step"' : ''}>${label}</span>`).join('')}</div>
        ${brief(state.research, state.method_ids)}
        <div class="product-flow-next">${stepContent(key, state)}</div>`;
    } catch (error) {
      if (panel.isConnected) panel.querySelector('p').textContent = error.message;
    }
  }

  let pendingImages = [];

  function compressImageToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        if (!file.type.startsWith('image/') || file.size <= 220 * 1024) {
          return resolve({ name: file.name, base64: dataUrl.split(',')[1] || '', previewUrl: dataUrl });
        }
        const img = new Image();
        img.onerror = () => resolve({ name: file.name, base64: dataUrl.split(',')[1] || '', previewUrl: dataUrl });
        img.onload = () => {
          const maxSide = 960;
          let { width, height } = img;
          if (width > maxSide || height > maxSide) {
            const ratio = maxSide / Math.max(width, height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const outUrl = canvas.toDataURL('image/jpeg', 0.82);
          const outName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
          resolve({ name: outName, base64: outUrl.split(',')[1] || '', previewUrl: outUrl });
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function renderPendingPreviews() {
    const wrap = document.querySelector('#flow-image-previews');
    if (!wrap) return;
    if (!pendingImages.length) {
      wrap.innerHTML = '';
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    wrap.innerHTML = pendingImages.map((img, idx) =>
      `<div class="sx-upload-thumb"><img src="${esc(img.previewUrl)}" alt="${esc(img.name)}"><span>${esc(img.name)}</span><button type="button" data-remove-pending-img="${idx}" aria-label="移除图片">×</button></div>`
    ).join('');
  }

  function intake() {
    pendingImages = [];
    const materials = getState().assets.filter(asset => ['product', 'evidence', 'media'].includes(asset.category) &&
      !['rejected', 'superseded', 'disabled'].includes(asset.use_status));
    modal('新建产品', `<form id="product-flow-form" data-flow-kind="create">
      <div class="field"><label for="flow-title">产品名称</label><input id="flow-title" name="title" maxlength="120" required placeholder="例如：MagSafe 强磁车载支架 / 折叠露营灯"></div>
      <div class="form-grid">
        <div class="field"><label for="flow-market">目标出海国家 / 市场</label>
          <select id="flow-market" name="market">
            <option value="美国 (US)" selected>美国 (US)</option>
            <option value="英国 (UK)">英国 (UK)</option>
            <option value="欧洲 (EU)">欧洲 (EU)</option>
            <option value="日本 (JP)">日本 (JP)</option>
            <option value="韩国 (KR)">韩国 (KR)</option>
            <option value="东南亚 (SEA)">东南亚 (SEA)</option>
            <option value="中东 (MENA)">中东 (MENA)</option>
            <option value="中国大陆 (CN)">中国大陆 (CN)</option>
          </select>
        </div>
        <div class="field"><label for="flow-platform">目标发布平台</label>
          <select id="flow-platform" name="platform">
            <option value="TikTok" selected>TikTok</option>
            <option value="Instagram Reels">Instagram Reels</option>
            <option value="YouTube Shorts">YouTube Shorts</option>
            <option value="X (Twitter)">X (Twitter)</option>
            <option value="抖音">抖音</option>
            <option value="小红书">小红书</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label for="flow-product-images">📷 上传产品图 / 参考图（选填 · 推荐）</label>
        <label class="sx-upload-drop" for="flow-product-images">
          <strong>点击选择产品图（支持多张 PNG / JPG / WebP）</strong>
          <small>只有产品图也没关系：上传后会自动入库并显示在右侧「后续做视频区」，直接作为图生视频的产品参考图</small>
          <input id="flow-product-images" type="file" accept="image/*" multiple hidden>
        </label>
        <div id="flow-image-previews" class="sx-upload-grid" hidden></div>
      </div>
      <div class="field"><label for="flow-brief">补充背景、卖点或已知情况（选填）</label>
        <textarea rows="2" id="flow-brief" name="brief" maxlength="4000" placeholder="例如：主打单手快拆 / 价格 $29.9 / 目标人群怕松动掉落。如果只有产品图，这里留空也可以，系统会尝试检索，未核实的信息将保留为假设。"></textarea>
      </div>
      <div class="field"><label for="flow-duration">成片时长上限（秒）</label>
        <input id="flow-duration" type="number" name="duration" min="4" max="60" value="15" required></div>
      ${materials.length ? `<details class="sx-fold" style="margin-bottom:14px"><summary><span>📁 从素材库复用已有资料（选填 · 首次新建可跳过）</span><small>共 ${materials.length} 份已入库</small></summary>
        <div class="sx-fold-body">
          <p class="hint" style="margin:0 0 10px">💡 这里的资料来自左侧「素材库」。如果你之前已导入过该商品的实拍图、竞品链接或买家评论截图，可勾选直接关联；<strong>第一次新建产品只需上传上面的产品图即可，不用管这里。</strong></p>
          <div class="asset-picker">${materials.map(asset =>
            `<label><input type="checkbox" name="asset_ids" value="${esc(asset.id)}">${esc(asset.title)}</label>`).join('')}</div>
        </div></details>` : ''}
      <details class="sx-fold"><summary>补充证据与竞品情况</summary><div class="sx-fold-body">
        <label class="field">需求原话与出处<textarea name="sources" placeholder="每行一条，附直达网址"></textarea></label>
        <label class="field">已核实的商品事实<textarea name="proof" placeholder="只填同款规格和实测结果"></textarea></label>
        <label class="field">竞品阶段与渠道机会<textarea name="marketSignal" placeholder="时间、变化、出处与反例"></textarea></label>
      </div></details>
      <p class="hint">运行会将填写的内容和所选资料的文字说明交给 AI。请勿填写隐私信息。</p>
      <div class="form-foot"><button type="submit" class="btn" value="draft">先存草稿</button><button type="submit" class="btn primary" value="run">创建并调研</button></div></form>`);
  }

  const workflowForm = (key, state, action, title, fields, label) => modal(title,
    `<form id="product-flow-form" data-flow-kind="${action}" data-work-key="${esc(key)}">
       <input type="hidden" name="revision" value="${esc(state.revision)}">${fields}${submit(label)}
     </form>`);

  document.addEventListener('change', async event => {
    if (event.target.id !== 'flow-product-images') return;
    const files = Array.from(event.target.files || []).filter(f => f.type.startsWith('image/'));
    if (!files.length) return;
    for (const file of files.slice(0, 6)) {
      if (file.size > 8 * 1024 * 1024) {
        toast(`「${file.name}」超过 8MB，已跳过`);
        continue;
      }
      try {
        const item = await compressImageToBase64(file);
        pendingImages.push(item);
      } catch (err) {
        toast(err.message || '图片处理失败');
      }
    }
    event.target.value = '';
    renderPendingPreviews();
  });

  document.addEventListener('click', async event => {
    const rmBtn = event.target.closest('[data-remove-pending-img]');
    if (rmBtn) {
      pendingImages.splice(Number(rmBtn.dataset.removePendingImg), 1);
      renderPendingPreviews();
      return;
    }
    const trigger = event.target.closest('button');
    if (!trigger) return;
    if (trigger.hasAttribute('data-new-product')) return intake();
    const action = trigger.dataset.productFlowAction;
    if (!action) return;
    const panel = trigger.closest('[data-product-flow-panel]');
    const key = panel.dataset.productFlowPanel;
    const state = panel.productFlowState;
    try {
      if (action === 'run') return document.querySelector('[data-run="' + key + '"]')?.click();
      if (action === 'gate') return document.querySelector('[data-gate-open="' + key + '"]')?.click();
      if (action === 'methods-skip') {
        await api(endpoint(key) + '/methods-skip', 'POST', { revision: state.revision });
        return load();
      }
      if (action === 'research') return workflowForm(key, state, action, '确认选题',
        `<input type="hidden" name="result_id" value="${esc(state.research_result_id)}">
         ${field('一个买家问题', 'buyer_question', state.research?.buyer_question)}
         ${field('一个可拍的商品证明', 'proof', state.research?.proof, 1000)}
         ${field('已有或待补的可拍素材', 'material_notes', state.research?.material_notes, 2000, false)}`, '保存并进入选卡');
      if (action === 'opening') return workflowForm(key, state, action, '只改首句的 A/B',
        `<input type="hidden" name="script_id" value="${esc(state.script_id)}">
         <p><strong>A 版来自当前脚本</strong>　${esc(state.opening.first_line)}</p>
         ${field('B 版首句', 'alternative', state.opening.alternative, 500)}
         <p>画面、正文、口播人、片尾与切点共用。只换首句后配和它的字幕。</p>`, '建立 A/B');
      if (action === 'review') return workflowForm(key, state, action, '复盘本轮 A/B',
        `<input type="hidden" name="experiment_id" value="${esc(state.experiment.id)}">
         <p>匹配窗口 ${esc(state.experiment.comparison.window_hours)} 小时。</p>
         ${field('商品卡自然单与来源（选填）', 'product_card_note', '', 1500, false)}`, '开始复盘');
    } catch (error) { toast(error.message); }
  });

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id !== 'product-flow-form') return;
    event.preventDefault();
    const button=event.submitter||form.querySelector('[type="submit"]');
    button.disabled = true;
    const data = new FormData(form);
    const { flowKind, workKey } = form.dataset;
    try {
      if (flowKind === 'create') {
        const market = String(data.get('market') || '美国 (US)');
        const platform = String(data.get('platform') || 'TikTok');
        const title = String(data.get('title') || '').trim();
        const langMap = { '中国大陆 (CN)': 'zh-CN', '日本 (JP)': 'ja-JP', '韩国 (KR)': 'ko-KR' };
        const uploadedIds = [];
        for (let i = 0; i < pendingImages.length; i++) {
          const img = pendingImages[i];
          const res = await api('/upload', 'POST', {
            title: `${title || '产品'} · 参考图 ${i + 1}`,
            category: 'product',
            origin: 'original_photo',
            market,
            tags: ['产品图', '视频生成参考'],
            note: '新建产品时上传的产品参考图（供后续图生视频参考）',
            name: img.name,
            base64: img.base64
          });
          const newId = res?.id || res?.asset?.id;
          if (newId) uploadedIds.push(newId);
        }
        pendingImages = [];
        const assetIds = [...new Set([...uploadedIds, ...data.getAll('asset_ids')])];
        const work = await api('/works', 'POST', {
          product_workflow: true, run: button.value!=='draft', strategy:{sources:data.get('sources'),marketSignal:data.get('marketSignal'),proof:data.get('proof')}, title, brief: data.get('brief'),
          market, platform,
          creative_requirements: { max_duration_seconds: Number(data.get('duration')), language: langMap[market] || 'en-US', max_wpm: 180 },
          asset_ids: assetIds
        });
        close();
        return await openWork(work.id);
      }
      const payload = { ...Object.fromEntries(data), revision: Number(data.get('revision')) };
      const result = await api(endpoint(workKey) + '/' + flowKind, 'POST', payload);
      close();
      if (flowKind === 'review') return await openWork(result.id);
      await refresh();
      if (flowKind === 'opening') {
        document.querySelector('[data-opening-test-id="' + result.id + '"]')?.focus();
        toast('A/B 已建立，等待登记实际发布。');
      }
    } catch (error) {
      button.disabled = false;
      toast(error.message);
    }
  });
  return load;
}

