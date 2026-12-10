const methodTitle = (role, label) => ({ opening: '开场动作', proof: '商品证明', pacing: '剪辑节奏' })[role] || label;
const titles = roles => Object.entries(roles ?? {}).map(([role, label]) => [role, methodTitle(role, label)]);
const usable = a => a && !['rejected', 'superseded', 'disabled'].includes(a.use_status) && !/reject|supersed/i.test(a.verification || '');
const isReference = a => usable(a) && (a.creative_reference || a.opening_reference_id);
const productTestPlan = `<details class="panel" data-product-test-plan>
  <summary>产品测试计划</summary>
  <ol>
    <li><strong>定一件要证明的事。</strong>先写买家当下的问题，再选一段能拍清楚的商品动作，五条共用证明和结尾。</li>
    <li><strong>开头和节奏分开测。</strong>01 是共用基准。02、03 只换开头，看 3 秒留存。04、05 复用 01 的开头，只换正文切点，看演示段留存和平均观看时长。两组一起看商品点击和播放量。</li>
    <li><strong>登记实际发布与数据窗口。</strong>01 登记一次。尽量在同账号、同流量来源和相同发布后窗口内比较。默认发布后 72 小时复盘，较早的数据作为快照。</li>
    <li><strong>复跑有价值的结果。</strong>自然发布的差异先当观察。流量不足或结果相互矛盾时，保留记录再复跑。下一轮只选一项变化，例如场景、重音或购买理由。</li>
  </ol>
</details>`;

export function creativeWorkPanel(work, assets, esc, roles) {
  const plan = work.creative_reference_plan;
  return `<section class="panel creative-work" style="margin-top:18px">
    <div class="section-heading"><h2>创作参考与测试</h2></div>
    ${plan ? titles(roles).map(([role, title]) => {
      const part = plan[role];
      const asset = assets.find(a => a.id === part?.reference_id);
      return part && asset ? `<div class="activity"><div><button class="small-link" data-asset="${esc(asset.id)}">${title} · ${esc(asset.title)}</button><p>${esc(part.use)}</p></div></div>` : '';
    }).join('') : ''}
    <div class="card-actions"><button class="btn primary" data-creative-plan="${esc(work.id)}">选择创作参考</button>
      <button class="btn" data-opening-tests="${esc(work.id)}">开头与节奏测试</button></div>
  </section>`;
}

export function initCreativeWorkflow({ getState, api, refresh, modal, esc, toast }) {
  const field = (id, label, control) => `<div class="field"><label for="${id}">${label}</label>${control}</div>`;
  const check = (name, id, label, checked = false) => `<label><input name="${name}" type="checkbox" value="${esc(id)}"${checked ? ' checked' : ''}>${esc(label)}</label>`;
  const select = (name, items, value = '', placeholder = '请选择') =>
    `<select id="${name}" name="${name}"><option value="">${esc(placeholder)}</option>${items.map(([id, label]) =>
      `<option value="${esc(id)}"${id === value ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
  const input = (name, value = '', attrs = '') => `<input id="${name}" name="${name}" value="${esc(value)}" ${attrs}>`;
  const area = (name, value = '', attrs = '') => `<textarea id="${name}" name="${name}" rows="3" ${attrs}>${esc(value)}</textarea>`;
  const close = () => document.querySelector('#dialog').close();
  const show = (title, html) => { close(); modal(title, html); };
  const button = (label, attributes, primary = false) => `<button type="button" class="btn${primary ? ' primary' : ''}" ${attributes}>${label}</button>`;
  const footer = (label, action = 'save') => `<div class="form-foot"><button type="button" class="btn" data-close>关闭</button><button type="submit" class="btn primary" value="${action}">${label}</button></div>`;
  const currentWork = key => getState().works.find(w => w.id === key);
  const route = key => '/works/' + encodeURIComponent(key);
  const methodTitles = () => titles(getState().creative_method_roles);
  const references = (role, keep = []) => getState().assets.filter(asset => isReference(asset) &&
    (!role || asset.method_roles?.includes(role) || keep.includes(asset.id))).map(a => [a.id, a.title]);
  const multiPick = (name, ids = [], role) => `<select id="${name}" name="${name}" multiple size="3">${references(role, ids).map(([id, title]) =>
    `<option value="${esc(id)}"${ids.includes(id) ? ' selected' : ''}>${esc(title)}</option>`).join('')}</select>`;
  const data = form => Object.fromEntries(new FormData(form));

  function planForm(key) {
    const work = currentWork(key);
    const research = work.product_research;
    const plan = work.creative_reference_plan || (research ? {
      ...research, material_notes: [research.material_notes, research.proof].filter(Boolean).join('。').slice(0, 2000)
    } : {});
    const materials = getState().assets.filter(asset => work.asset_ids.includes(asset.id) && usable(asset) && !isReference(asset));
    const primary = ['opening', 'pacing', 'proof'];
    const methodFields = roles => methodTitles().filter(([role]) => roles.includes(role)).map(([role, title]) => `<div>
      ${field(role + '_reference_id', title, select(role + '_reference_id',
        references(role === 'proof' ? null : role, [plan[role]?.reference_id]), plan[role]?.reference_id, '暂不选择'))}
      ${field(role + '_use', '怎么用', area(role + '_use', plan[role]?.use, 'maxlength="1000"'))}
    </div>`).join('');
    show('选择创作参考', `<form id="creative-plan-form" data-work-key="${esc(key)}" data-revision="${work.revision}">
      ${field('buyer_question', '买家关心什么', area('buyer_question', plan.buyer_question, 'maxlength="800" required'))}
      ${field('material_notes', '手里有什么能拍', area('material_notes', plan.material_notes, 'maxlength="2000"'))}
      ${materials.length ? `<div class="asset-picker" aria-label="已有可拍素材">${materials.map(a => check('available_asset_ids', a.id, a.title, plan.available_asset_ids?.includes(a.id))).join('')}</div>` : ''}
      <div class="card-actions"><button type="submit" class="btn" value="recommend">找参考</button></div>
      <div data-creative-recommendations aria-live="polite"></div>
      <div class="form-grid">${methodFields(primary)}</div>
      <details data-more-methods ${methodTitles().some(([role]) => !primary.includes(role) && plan[role]) ? 'open' : ''}>
        <summary>口播、场景、编导与复盘</summary>
        <div class="form-grid">${methodFields(methodTitles().map(([role]) => role).filter(role => !primary.includes(role)))}</div>
      </details>
      ${footer('保存到当前作品')}
    </form>`);
    if (work.product_workflow && work.product_research) {
      const form = document.querySelector('#creative-plan-form');
      form.requestSubmit(form.querySelector('[value="recommend"]'));
    }
  }

  function renderSuggestions(form, result) {
    const suggestions = methodTitles().filter(([role]) => result[role]?.length);
    form.querySelector('[data-creative-recommendations]').innerHTML = suggestions.map(([role, name], index) => `<details class="panel" ${index === 0 ? 'open' : ''}>
      <summary>${esc(name)} · ${result[role].length} 条参考</summary>
      ${result[role].map(row => `<div class="activity"><div><strong>${esc(row.title)}</strong>
        <p>${esc(row.technique)}</p><small>${esc(row.reasons.join(' · '))}</small>
        ${row.start_seconds != null ? `<p><a href="/?reference=${encodeURIComponent(row.reference_id)}" target="_blank" rel="noopener">查看原片与 ${esc(row.start_seconds)}–${esc(row.end_seconds)} 秒</a></p>` : ''}
        ${row.unconfirmed_materials.length ? `<p>可拍条件待核对 · ${esc(row.unconfirmed_materials.join('、'))}</p>` : ''}
        ${row.last_observation ? `<p>历史观察 · ${esc(row.last_observation.window_hours)} 小时 · ${esc(snapshotText(row.last_observation))}</p>` : ''}</div>
        ${row.last_review ? `<p><a href="/?work=${encodeURIComponent(row.last_review.work_id)}">历史复盘</a> · ${esc(row.last_review.summary)}</p>` : ''}
        ${button('选用', `data-use-creative="${role}" data-reference-id="${esc(row.reference_id)}"`)}
      </div>`).join('')}</details>`).join('') || '<p>暂无明确匹配，可以手动选择。</p>';
  }

  const videoExtensions = ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi'];
  const timedExtensions = ['.srt', '.vtt', '.json'];
  const fileItems = (extensions, assets = getState().assets) => assets.filter(a => usable(a) && extensions.includes(a.extension)).map(a => [a.id, a.title]);
  const referencePath = key => '/creative-references/' + encodeURIComponent(key);
  const experimentPath = key => route(key) + '/opening-tests';
  const productPath = key => route(key) + '/product-tests';
  const timeAttrs = 'required placeholder="2026-11-29T21:00:00+08:00"';
  const metricFields = {
    views: '播放量', retention_3s: '3 秒留存 (%)', retention_6s: '6 秒留存 (%)', completion_rate: '完播率 (%)',
    avg_watch_seconds: '平均观看秒数', product_clicks: '商品点击', orders: '订单'
  };

  function analysisSummary(record) {
    if (!record) return '<p>选择原片后，Bot 会读取所选时间段、前后画面及可取得的台词。</p>';
    if (record.state === 'running') return '<p role="status">正在读取和拆解原片…</p>';
    const analysis = record.state === 'ready' ? record : record.previous_ready;
    const output = analysis?.result;
    const error = record.error ? `<p role="alert">${esc(record.error)}</p>` : '';
    if (!output) return error;
    const rows = { action: '动作', dialogue: '台词', next_cut: '下一镜怎么接', technique: '可复用做法' };
    const observations = output.frames.map(frame => `<li>${esc(frame.at_seconds)} 秒 · ${esc(frame.observation)}</li>`).join('');
    const ranges = analysis.source;
    return error + `<div class="panel"><p>${esc(ranges.start_seconds)}–${esc(ranges.end_seconds)} 秒
      · <a href="/api/assets/${esc(ranges.video_asset_id)}/file#t=${esc(ranges.start_seconds)}" target="_blank" rel="noopener">查看绑定的原片</a></p>
      <h3>画面</h3><ul>${observations}</ul>
      ${Object.entries(rows).map(([key,label]) => `<h3>${label}</h3><p>${esc(output[key] || '未知')}</p>`).join('')}
      ${output.when_to_use?.length ? `<p>适合 ${esc(output.when_to_use.join('、'))}</p>` : ''}
      ${output.required_materials?.length ? `<p>需要 ${esc(output.required_materials.join('、'))}</p>` : ''}
      </div>`;
  }

  const latestSnapshot = snapshots => [...(snapshots || [])].sort((a, b) => Date.parse(b.captured_at) - Date.parse(a.captured_at))[0];

  function snapshotText(snapshot) {
    return snapshot ? Object.entries(metricFields).filter(([key]) => snapshot[key] != null).map(([key, label]) =>
      label + ' ' + snapshot[key]).join(' · ') || '指标待补' : '';
  }

  function feedbackPanel(rows) {
    if (!rows.length) return '<p>采用这张卡的测试有发布记录后，会显示在这里。</p>';
    const list = rows.filter(row => row.publication || row.snapshots.length || Object.values(row.variants || {}).some(item => item.publication));
    return list.map(row => {
      const workTitle = currentWork(row.workId)?.title || row.workId;
      const entries = row.variant ? [[row.variant, { snapshots: row.snapshots }]] : Object.entries(row.variants || {});
      return `<div class="activity"><div><strong>${esc(workTitle)}</strong>
        <p>v${row.revision} · ${row.variant ? esc(row.version_code || row.variant) + (row.role === 'pacing' ? ' 版节奏' : ' 版开场') : '共用参考'}
          ${row.publication?.video_id ? ' · ' + esc(row.publication.video_id) : ''}</p>
        ${entries.map(([key, item]) => {
          const value = latestSnapshot(item.snapshots);
          const label = item.version_code || key;
          return (!row.variant && item.publication ? `<p>${esc(label)} 版发布 · ${esc(item.publication.video_id)}</p>` : '') +
            (value ? `<p>${row.variant ? '' : esc(label) + ' · '}${esc(value.window_hours)} 小时 · ${esc(snapshotText(value))}</p>` : '');
        }).join('')}
      </div>${row.review_work_id ? `<a class="btn small" href="/?work=${encodeURIComponent(row.review_work_id)}">查看复盘</a>` : ''}
      ${button('查看实验', `data-opening-tests="${esc(row.workId)}"`)}</div>`;
    }).join('') || '<p>参考已用于实验，发布数据待回填。</p>';
  }

  async function referenceWorkbench(key, origin) {
    const asset = getState().assets.find(a => a.id === key);
    const [record, feedback] = await Promise.all([
      api(referencePath(key) + '/analysis'), api(referencePath(key) + '/feedback')
    ]);
    if (origin && (!origin.isConnected || !document.querySelector('#dialog').open)) return;
    const original = asset.creative_reference?.source === 'video';
    show('拆解与复盘', `<div data-reference-workbench-key="${esc(key)}">
      <div class="section-heading"><h2>${esc(asset.title)}</h2></div>
      ${original ? `<p><a href="${esc(asset.source_url)}" target="_blank" rel="noopener noreferrer">原视频页面</a>
      · ${asset.creative_reference.start_seconds}–${asset.creative_reference.end_seconds} 秒</p>
      <div data-analysis-result>${analysisSummary(record)}</div>
      ${usable(asset) && record?.state !== 'running' ? `<form id="reference-analysis-form" data-reference-key="${esc(key)}">
        ${field('video_asset_id', '选择已入库的原视频', select('video_asset_id', fileItems(videoExtensions, getState().assets.filter(a => a.origin === 'original_video' && [a.source_url, ...(a.reference_source_urls || [])].includes(asset.source_url))), record?.source?.video_asset_id, '选择原视频'))}
        ${field('raw_video', '或上传原视频', '<input id="raw_video" name="raw_video" type="file" accept=".mp4,.mov,.m4v,.webm,.mkv,.avi">')}
        ${field('transcript_asset_id', '可选的已有字幕或转写', select('transcript_asset_id', fileItems(timedExtensions), record?.source?.transcript_asset_id, '用自动识别'))}
        ${footer(record?.state === 'ready' ? '重新拆解' : '自动拆解')}
      </form>` : ''}
      ${record?.state === 'running' ? button('刷新拆解状态', `data-reference-workbench="${esc(key)}"`) : ''}` : ''}
      <h3>测试数据回流</h3>${feedbackPanel(feedback)}
    </div>`);
    if (record?.state === 'running') {
      const view = document.querySelector('[data-reference-workbench-key]');
      setTimeout(() => {
        if (view.isConnected && document.querySelector('#dialog').open) {
          referenceWorkbench(key, view).catch(err => toast(err.message));
        }
      }, 3000);
    }
  }

  function changeMode(form) {
    const firstLine = form.elements.mode.value === 'first_line';
    for (const section of form.querySelectorAll('[data-opening-mode]')) {
      const hidden = section.dataset.openingMode !== form.elements.mode.value;
      section.hidden = hidden;
      for (const control of section.querySelectorAll('input,textarea')) control.disabled = hidden;
    }
    for (const title of form.querySelectorAll('[data-variant-label]')) {
      title.textContent = title.dataset.variantLabel + (firstLine ? ' 版首句' : ' 版开头段');
    }
  }

  function experimentForm(key) {
    const work = currentWork(key);
    const plan = work.creative_reference_plan;
    show('建立开头 A/B', `<form id="opening-experiment-form" data-work-key="${esc(key)}" data-revision="${work.revision}">
      ${field('mode', '改动范围', `<select id="mode" name="mode"><option value="first_line">只改首句</option>
        <option value="opening_segment">替换开头段</option></select>`)}
      ${field('shared_body', '共用主体', area('shared_body', plan?.proof?.use, 'required placeholder="开头之后共用的画面、证明、声音与 CTA"'))}
      <div data-opening-mode="first_line">${field('shared_imagery', '共用开头画面', area('shared_imagery', plan?.opening?.use, 'required'))}
        ${field('shared_opening_ref', '共用开头画面参考', select('shared_opening_ref', references(), plan?.opening?.reference_id, '无引用'))}</div>
      <div data-opening-mode="opening_segment" hidden>${field('opening_end_seconds', '接入共用主体的秒数',
        input('opening_end_seconds', '', 'type="number" min="0.001" step="0.001" required disabled'))}</div>
      ${['A', 'B'].map(variant => `<section class="panel">
        <div class="field"><label for="variant_${variant}" data-variant-label="${variant}">${variant} 版首句</label>
        ${area('variant_' + variant, '', 'required')}</div>
        ${field('ref_' + variant, '开场参考', select('ref_' + variant, references(), '', '无引用'))}
      </section>`).join('')}
      ${field('proof_reference', '共用证明参考', select('proof_reference', references(), plan?.proof?.reference_id, '无引用'))}
      ${footer('保存 A/B')}
    </form>`);
  }

  function compareSummary(comparison, left = 'A', right = 'B') {
    if (comparison.status === 'matched_window') {
      const metrics = comparison.metrics || {};
      const rows = Object.entries(metrics).filter(([metric, values]) => metricFields[metric] && (values.A != null || values.B != null));
      const clickPerView = key => {
        const views = metrics.views?.[key];
        const clicks = metrics.product_clicks?.[key];
        return Number.isFinite(clicks) && views > 0 ? (clicks / views * 100).toFixed(2) + '%' : null;
      };
      const ratios = ['A', 'B'].map(clickPerView);
      return `<h3>${esc(comparison.window_hours)} 小时观察对照</h3><p>对比同一发布后窗口，结果用于安排下一轮复测。</p>
        ${rows.map(([metric, values]) => `<p>${esc(metricFields[metric])} · ${esc(left)} ${esc(values.A ?? '未知')} · ${esc(right)} ${esc(values.B ?? '未知')}</p>`).join('')}
        ${ratios.some(value => value !== null) ? `<p>商品点击 ÷ 播放量 · ${esc(left)} ${esc(ratios[0] ?? '未知')} · ${esc(right)} ${esc(ratios[1] ?? '未知')}</p>` : ''}`;
    }
    const status = {
      awaiting_publications: '待登记两版发布', awaiting_snapshots: '待补两版数据',
      mismatched_windows: '数据窗口不一致', mismatched_contexts: '平台、账号或数据来源不同',
      missing_common_metrics: '两版缺少共同指标'
    };
    return `<p>${esc(status[comparison.status] || '待核对数据')}</p>`;
  }

  function productTestForm(key, draft = {}) {
    const work = currentWork(key);
    const plan = work.creative_reference_plan;
    const time = (name, label, value, required = '') => field(name, label,
      input(name, value, 'type="number" min="0.001" step="0.001" ' + required));
    const shared = methodTitles().filter(([role]) => role !== 'opening' && role !== 'pacing')
      .map(([role]) => plan?.[role]?.reference_id).filter(Boolean);
    show('建立产品测试', productTestPlan + `<form id="product-test-form" data-work-key="${esc(key)}" data-revision="${work.revision}">
      ${field('product', '产品', input('product', draft.product ?? work.title, 'maxlength="160" required'))}
      ${field('buyer_question', '买家在什么情况下会问什么', area('buyer_question', draft.buyer_question ?? plan?.buyer_question, 'maxlength="800"'))}
      ${field('proof', '要让观众亲眼看到什么', area('proof', draft.proof ?? plan?.proof?.use, 'maxlength="1000" required'))}
      ${field('materials', '现有实物、可拍动作或素材', area('materials', draft.materials ?? plan?.material_notes, 'maxlength="2000"'))}
      <div class="form-grid">${time('duration_seconds', '全片秒数', draft.duration_seconds ?? work.creative_requirements.max_duration_seconds, 'required')}</div>
      <div class="card-actions"><button type="submit" class="btn" value="draft">${draft.product ? '重新拟稿' : 'Bot 拟 5 条'}</button></div>
      <p data-product-draft-status role="status"></p>
      <details ${draft.product ? 'open' : ''}><summary>编辑开头、共用镜头和节奏切点</summary>
        <div class="form-grid">${time('hook_end_seconds', '开头结束秒数', draft.hook_end_seconds)}
          ${time('body_end_seconds', '正文结束秒数', draft.body_end_seconds)}</div>
        ${field('shots', '共用正文，每行一个镜头', area('shots', draft.shots?.join('\n'), 'placeholder="依次写画面、动作和声音"'))}
        ${field('shared_ending', '共用结尾', area('shared_ending', draft.shared_ending))}
        ${field('suite_refs', '共用参考', multiPick('suite_refs', draft.shared_reference_ids ?? shared))}
        ${['基准开头', '第二种开头', '第三种开头'].map((title, i) => `<section class="panel">
          ${field('opening_label_' + i, title, input('opening_label_' + i, draft.openings?.[i]?.label))}
          ${field('opening_segment_' + i, '画面、动作、台词、接镜', area('opening_segment_' + i, draft.openings?.[i]?.segment))}
          ${field('opening_refs_' + i, '开场参考', multiPick('opening_refs_' + i, draft.openings?.[i]?.reference_ids ?? (i === 0 ? [plan?.opening?.reference_id].filter(Boolean) : []), 'opening'))}
        </section>`).join('')}
        ${['基准节奏', '第二种节奏', '第三种节奏'].map((title, i) => `<section class="panel">
          ${field('rhythm_label_' + i, title, input('rhythm_label_' + i, draft.rhythms?.[i]?.label))}
          ${field('rhythm_cuts_' + i, '正文切点（秒，用逗号分隔）', input('rhythm_cuts_' + i, draft.rhythms?.[i]?.cut_seconds.join('，')))}
          ${field('rhythm_refs_' + i, '节奏参考', multiPick('rhythm_refs_' + i, draft.rhythms?.[i]?.reference_ids ??
            (!draft.product && i === 0 ? [plan?.pacing?.reference_id].filter(Boolean) : []), 'pacing'))}
        </section>`).join('')}
      </details>${footer('保存五条和两组测试')}
    </form>`);
  }

  async function saveProductTest(form, clicked) {
    const fields = data(form);
    const key = form.dataset.workKey;
    const basic = Object.fromEntries(['product', 'buyer_question', 'proof', 'materials'].map(name => [name, fields[name]]));
    basic.duration_seconds = Number(fields.duration_seconds);
    basic.revision = Number(form.dataset.revision);
    if (clicked?.value === 'draft') {
      form.querySelector('[data-product-draft-status]').textContent = 'Bot 正在根据产品和可拍素材拟稿…';
      const draft = await api(productPath(key) + '/draft', 'POST', basic);
      if (form.isConnected) productTestForm(key, draft);
      return;
    }
    const values = new FormData(form);
    const picks = name => values.getAll(name);
    const cuts = value => value.trim() ? value.trim().split(/[,，\s]+/).map(Number) : [];
    await api(productPath(key), 'POST', { ...basic,
      hook_end_seconds: Number(fields.hook_end_seconds), body_end_seconds: Number(fields.body_end_seconds),
      shots: fields.shots.split('\n').map(s => s.trim()).filter(Boolean), shared_ending: fields.shared_ending,
      shared_reference_ids: picks('suite_refs'),
      openings: [0, 1, 2].map(i => ({ label: fields['opening_label_' + i], segment: fields['opening_segment_' + i], reference_ids: picks('opening_refs_' + i) })),
      rhythms: [0, 1, 2].map(i => ({ label: fields['rhythm_label_' + i], cut_seconds: cuts(fields['rhythm_cuts_' + i]), reference_ids: picks('rhythm_refs_' + i) }))
    });
    await experiments(key);
  }

  async function experiments(key, focusId) {
    const [rows, suites] = await Promise.all([api(experimentPath(key)), api(productPath(key))]);
    const links = ids => ids.map(id => getState().assets.find(a => a.id === id)).filter(Boolean)
      .map(a => `<button type="button" class="small-link" data-asset="${esc(a.id)}">${esc(a.title)}</button>`).join(' ');
    const file = id => '/api/assets/' + encodeURIComponent(id) + '/file';
    const visibleAsset = new Set(getState().assets.map(asset => asset.id));
    const attached = item => {
      if (!item) return '';
      const refs = item.references.filter(ref => visibleAsset.has(ref.asset_id));
      return `<div class="card-actions">
        ${visibleAsset.has(item.script_asset_id) ? `<a href="${esc(file(item.script_asset_id))}" download>下载执行脚本</a>` : ''}
        ${refs.length ? `<details><summary>参考素材</summary>${refs.map(ref =>
          `<p><button type="button" class="small-link" data-asset="${esc(ref.asset_id)}">${esc(ref.slot)} · ${esc(ref.purpose)}</button></p>`).join('')}</details>` : ''}
      </div>`;
    };
    const group = (test, attachments = []) => {
      if (!test) return '';
      const pacing = test.mode === 'pacing';
      const title = test.product_test_id ? (pacing ? '节奏测试' : '开头测试') : (test.mode === 'first_line' ? '只改首句' : '替换开头段');
      return `<section class="panel" data-opening-experiment="${esc(test.id)}" data-test-mode="${esc(test.mode)}">
        <h3>${title}${test.is_current ? '' : ' · 历史版本'}${test.product_test_id ? '' : ' · v' + test.revision}</h3>
        <p>${pacing ? '固定开头、镜头顺序和结尾，只改正文切点。' : (test.product_test_id ? '固定正文节奏、证明镜头和结尾。' : '')}</p>
        ${test.shared_imagery ? `<p>共用开头 · ${esc(test.shared_imagery)}</p>` : `<p>${esc(test.opening_end_seconds)} 秒接入共用主体</p>`}
        <details><summary>共用主体与参考</summary><p style="white-space:pre-line">${esc(test.shared_body)}</p>${links(test.shared_reference_ids || [])}</details>
        ${Object.keys(test.variants).map(variant => {
          const item = test.variants[variant];
          const latest = latestSnapshot(item.snapshots);
          const action = item.publication ? 'snapshot' : 'publication';
          const attrs = `data-opening-record="${action}" data-work-key="${esc(key)}" data-test-id="${esc(test.id)}" data-variant="${variant}"`;
          const pickName = 'pacing_' + test.id + '_' + variant;
          const editReference = pacing && test.is_current && !item.publication ? `<details><summary>关联节奏参考</summary>
            <form data-pacing-reference-form data-work-key="${esc(key)}" data-suite-id="${esc(test.product_test_id)}"
              data-code="${esc(item.version_code)}" data-revision="${test.revision}">
              ${field(pickName, '节奏库', multiPick(pickName, item.reference_ids, 'pacing'))}
              <button type="submit" class="btn">保存参考</button>
            </form></details>` : '';
          return `<div class="activity"><div><strong>${esc(item.version_code || variant)} · ${esc(item.label || item.first_line || item.opening_segment)}</strong>
            ${item.label ? `<p style="white-space:pre-line">${esc(item.opening_segment)}</p>${links(item.reference_ids || [])}` : ''}
            ${editReference}
            ${attached(attachments.find(row => row.code === item.version_code))}
            ${item.publication ? `<p>${esc(item.publication.platform)} · ${esc(item.publication.video_id)}</p>` : ''}
            ${latest ? `<p>${esc(latest.window_hours)} 小时 · ${esc(snapshotText(latest))}</p>` : ''}</div>
            ${button(item.publication ? '回填数据' : '登记发布', attrs)}</div>`;
        }).join('')}
        ${test.comparisons ? Object.entries(test.comparisons).map(([variant, comparison]) => {
          const label = test.variants[variant].version_code;
          return `<details><summary>01 对 ${esc(label)}</summary>${compareSummary(comparison, '01', label)}</details>`;
        }).join('') : compareSummary(test.comparison)}
      </section>`;
    };
    show('开头与节奏测试', `<div class="card-actions">${button('建立产品测试', `data-product-test="${esc(key)}"`, true)}
      ${button('单独做开头 A/B', `data-create-opening="${esc(key)}"`)}</div>
      ${productTestPlan}
      ${suites.map(suite => `<section class="panel"><h3>${esc(suite.plan.product)} · 五条 / 两组</h3>
        <p>${esc(suite.plan.buyer_question)}</p><p>画面证明 · ${esc(suite.plan.proof)}</p>
        <details><summary>素材和共用结尾</summary><p>${esc(suite.plan.materials)}</p><p>${esc(suite.plan.shared_ending)}</p></details>
        ${visibleAsset.has(suite.deliverables?.overview_asset_id) ? `<p><a href="${esc(file(suite.deliverables.overview_asset_id))}" download>下载脚本与参考配对说明</a></p>` : ''}
        ${[suite.opening_experiment_id, suite.pacing_experiment_id].map(id =>
          group(rows.find(row => row.id === id), suite.deliverables?.versions)).join('')}
      </section>`).join('')}
      ${rows.filter(row => !row.product_test_id && (!focusId || row.id === focusId)).map(test => group(test)).join('')}
      ${!rows.length ? '<p>还没有测试。</p>' : ''}`);
  }

  async function recordForm(control) {
    const { workKey, testId, variant, openingRecord } = control.dataset;
    const rows = await api(experimentPath(workKey));
    const test = rows.find(row => row.id === testId);
    const published = test.variants[variant].publication;
    const publication = openingRecord === 'publication';
    const existing = getState().snapshots.filter(s => published && s.video_id === published.video_id && s.published_at &&
      Date.parse(s.published_at) === Date.parse(published.published_at)).map(s => [s.id, s.captured_at + ' · ' + (s.source || '快照')]);
    show((test.variants[variant].version_code || variant) + ' 版 · ' + (publication ? '登记发布' : '回填数据'), `<form id="opening-record-form"
      data-work-key="${esc(workKey)}" data-test-id="${esc(testId)}" data-variant="${variant}" data-revision="${test.revision}" data-record="${openingRecord}">
      ${publication ? `<div class="form-grid">
        ${field('platform', '平台', input('platform', '', 'required placeholder="TikTok"'))}
        ${field('account', '账号', input('account', '', 'required'))}
        ${field('video_id', '视频 ID', input('video_id', '', 'required'))}
        ${field('published_at', '发布时间（含时区）', input('published_at', '', timeAttrs))}
        ${field('video_url', '视频链接', input('video_url', '', 'type="url"'))}
        ${field('version', '实际发布版名称或编号', input('version'))}
      </div>${field('asset_id', '已入库的成片', select('asset_id', fileItems(videoExtensions), '', '未关联本地成片'))}` :
      `<p>${esc(published.video_id)}</p><input type="hidden" name="video_id" value="${esc(published.video_id)}">
        ${existing.length ? field('snapshot_id', '关联已有快照', select('snapshot_id', existing, '', '录入新数据')) : ''}
        <div data-snapshot-fields>
        ${field('captured_at', '采集时间（含时区）', input('captured_at', '', timeAttrs))}
        <div class="form-grid">${Object.entries(metricFields).map(([metric, label]) =>
          field(metric, label, input(metric, '', 'type="number" min="0" step="any"'))).join('')}</div>
        ${field('source', '数据来源', input('source', '', 'placeholder="例如平台后台截图"'))}
        ${field('traffic_source', '流量来源', input('traffic_source', '', 'placeholder="例如自然流量或付费流量"'))}
        </div>`}
      ${footer(publication ? '保存实际发布' : '保存并回写参考')}
    </form>`);
  }

  async function startAnalysis(form) {
    const values = new FormData(form);
    const key = form.dataset.referenceKey;
    const file = values.get('raw_video');
    let assetId = values.get('video_asset_id');
    if (file?.size) {
      const response = await fetch('/api' + referencePath(key) + '/video?name=' + encodeURIComponent(file.name), {
        method: 'POST', headers: { 'x-video-ops': '1', 'content-type': 'application/octet-stream' }, body: file
      });
      const saved = await response.json();
      if (!response.ok) throw Error(saved.error || '上传失败');
      assetId = saved.id;
      await refresh();
    }
    if (!assetId) throw Error('请上传原视频，或从库里选择已登记的原片');
    await api(referencePath(key) + '/analysis', 'POST', {
      video_asset_id: assetId, transcript_asset_id: values.get('transcript_asset_id') || undefined
    });
    await referenceWorkbench(key, form);
  }

  async function saveExperiment(form) {
    const fields = data(form);
    const firstLine = fields.mode === 'first_line';
    const variant = key => ({
      [firstLine ? 'first_line' : 'opening_segment']: fields['variant_' + key],
      reference_ids: [fields['ref_' + key]].filter(Boolean)
    });
    await api(experimentPath(form.dataset.workKey), 'POST', {
      revision: Number(form.dataset.revision), mode: fields.mode, shared_body: fields.shared_body,
      ...(firstLine ? { shared_imagery: fields.shared_imagery } : { opening_end_seconds: Number(fields.opening_end_seconds) }),
      shared_reference_ids: [fields.proof_reference, firstLine ? fields.shared_opening_ref : ''].filter(Boolean),
      variants: { A: variant('A'), B: variant('B') }
    });
    await experiments(form.dataset.workKey);
  }

  async function saveRecord(form) {
    const { workKey, testId, variant, record, revision } = form.dataset;
    const fields = data(form);
    await api(experimentPath(workKey) + '/' + encodeURIComponent(testId) + '/' + variant + '/' + record, 'POST',
      { ...fields, revision: Number(revision) });
    await refresh();
    await experiments(workKey);
  }

  document.addEventListener('change', event => {
    if (event.target.matches('#opening-experiment-form [name="mode"]')) changeMode(event.target.form);
    if (event.target.matches('#opening-record-form [name="snapshot_id"]')) {
      const fields = event.target.form.querySelector('[data-snapshot-fields]');
      fields.hidden = Boolean(event.target.value);
      for (const field of fields.querySelectorAll('input')) field.disabled = fields.hidden;
    }
  });

  document.addEventListener('click', async event => {
    const control = event.target.closest('button');
    if (!control) return;
    try {
      if (control.dataset.referenceWorkbench) return await referenceWorkbench(control.dataset.referenceWorkbench, control);
      if (control.dataset.openingTests) return await experiments(control.dataset.openingTests, control.dataset.openingTestId);
      if (control.dataset.productTest) return productTestForm(control.dataset.productTest);
      if (control.dataset.createOpening) return experimentForm(control.dataset.createOpening);
      if (control.dataset.openingRecord) return await recordForm(control);
      if (control.dataset.creativePlan) return planForm(control.dataset.creativePlan);
      if (control.dataset.useCreative) {
        const form = control.closest('form');
        const select = form.elements[control.dataset.useCreative + '_reference_id'];
        select.value = control.dataset.referenceId;
        const panel = select.closest('details');
        if (panel) panel.open = true;
        select.focus();
      }
    } catch (error) { toast(error.message); }
  });

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (!form.hasAttribute('data-pacing-reference-form') &&
        !['creative-plan-form', 'reference-analysis-form', 'opening-experiment-form', 'opening-record-form', 'product-test-form'].includes(form.id)) return;
    event.preventDefault();
    const clicked = event.submitter;
    if (clicked) clicked.disabled = true;
    try {
      if (form.id === 'reference-analysis-form') return await startAnalysis(form);
      if (form.id === 'opening-experiment-form') return await saveExperiment(form);
      if (form.id === 'opening-record-form') return await saveRecord(form);
      if (form.id === 'product-test-form') return await saveProductTest(form, clicked);
      if (form.hasAttribute('data-pacing-reference-form')) {
        const { workKey, suiteId, code, revision } = form.dataset;
        const picker = form.querySelector('select');
        const refs = Array.from(picker.selectedOptions, option => option.value);
        await api(productPath(workKey) + '/' + encodeURIComponent(suiteId) + '/pacing-references', 'POST',
          { revision: Number(revision), references_by_version: { [code]: refs } });
        return await experiments(workKey);
      }
      const fields = { ...data(form), available_asset_ids: new FormData(form).getAll('available_asset_ids') };
      const path = route(form.dataset.workKey) + '/creative-references';
      if (clicked?.value === 'recommend') return renderSuggestions(form, await api(path + '/recommend', 'POST', fields));
      await api(path, 'POST', { ...fields, expected_revision: Number(form.dataset.revision) });
      close();
      await refresh();
      toast('创作参考已保存到作品。');
    } catch (error) {
      const status = form.querySelector('[data-product-draft-status]');
      if (status) status.textContent = error.message;
      toast(error.message);
    }
    finally { if (clicked) clicked.disabled = false; }
  });
}
