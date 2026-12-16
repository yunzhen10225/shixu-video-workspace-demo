const statusNames={open:'待处理',acknowledged:'已知悉',resolved:'已关闭'};
const severityNames={critical:'严重',high:'优先处理',warning:'需检查',warn:'需检查',medium:'需检查',low:'提示',info:'提示'};
const decisionNames={pass:'本阶段通过',needs_evidence:'需要补证',rework:'需要返工'};
const scopeNames={exploration:'探索范围',production:'正式阶段'};
const arr=value=>Array.isArray(value)?value:[];
const usableAsset=a=>!['rejected','superseded','disabled'].includes(String(a.use_status||'').toLowerCase())&&!/reject|supersed/i.test(String(a.verification||''));
const stamp=value=>{if(!value)return '未知';const d=new Date(value);return Number.isNaN(d.getTime())?'未知':d.toLocaleString('zh-CN',{hour12:false});};
const workId=item=>item.work_id||item.workId;
const safeUrl=value=>{try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.href:'';}catch{return '';}};

function healthText(daemon){
 if(!daemon||!Object.keys(daemon).length)return '尚未取得进程状态';
 if(daemon.error)return '巡查进程异常';
 if(daemon.healthy===false||daemon.running===false)return '巡查进程未就绪';
 const s=daemon.status||daemon.state;
 if(['offline','stopped','stale','unhealthy','error','dead'].includes(s))return '巡查进程未就绪';
 if(daemon.healthy===true||daemon.running===true||['running','healthy','online','ready','observing'].includes(s))return '巡查进程在线';
 return '进程状态待核查';
}

export function gateButton(work,esc){
 return `<button class="btn" data-gate-open="${esc(work.id)}">阶段验收</button>`;
}

export function supervisionView(state,esc){
 const s=state.supervision||{},daemon=s.daemon||{},findings=arr(s.findings),works=arr(state.works);
 if(state.demo_meta){
  return `<section class="surface"><h2>检查当前版本</h2>
    <p class="brief">选择一条作品，核对当前阶段的要求、分镜和证据。检查结果保存在本机，成片仍需人工核实。</p>
    <button class="btn primary" data-gate-select ${works.length?'':'disabled'}>选择作品检查</button>
    </section>`;
 }
 const active=findings.filter(f=>f.status!=='resolved'),closed=findings.filter(f=>f.status==='resolved');
 function finding(f){const w=works.find(w=>w.id===f.work_id),active=f.status!=='resolved';return `<article class="attention-card"><div class="result-head"><h3>${esc(f.title||f.code||'待核查问题')}</h3><span class="badge ${active?'waiting_user':'muted'}">${esc(severityNames[f.severity]||f.severity||'待定')} · ${esc(statusNames[f.status]||'未知状态')}</span></div><p>${esc(f.detail||'尚无详细记录。')}</p>${f.suggestion?`<p>建议：${esc(f.suggestion)}</p>`:''}<small>${esc(w?.title||f.work_id||'系统运行')} ${f.revision!=null?`· v${esc(f.revision)}`:''}</small><div class="card-actions">${f.work_id?`<button class="btn small" data-work="${esc(f.work_id)}">查看原任务</button>`:''}${active?`${f.status==='open'?`<button class="btn small" data-supervision-action="acknowledge" data-finding="${esc(f.id)}" data-signature="${esc(f.signature)}">知悉</button>`:''}<button class="btn small" data-supervision-action="dismiss" data-finding="${esc(f.id)}" data-signature="${esc(f.signature)}">说明并关闭</button>${f.work_id?`<button class="btn small danger" data-supervision-action="pause" data-finding="${esc(f.id)}" data-signature="${esc(f.signature)}">暂停该版本</button>`:''}`:''}</div></article>`;}
 return `<div class="section-heading"><h2>监督与验收</h2><button class="btn" data-supervision-scan>立即巡查</button></div><section class="panel"><div class="connection"><div><p>${esc(healthText(daemon))}</p><small>只读观察 · 最近巡查：${esc(stamp(s.last_scan_at))}${daemon.last_heartbeat_at||daemon.heartbeat_at?` · 心跳：${esc(stamp(daemon.last_heartbeat_at||daemon.heartbeat_at))}`:''}</small>${daemon.error?`<p>${esc(daemon.error)}</p>`:''}</div><span class="badge muted">${s.mode==='observe'||!s.mode?'观察模式':esc(s.mode)}</span></div><p class="brief">巡查检查版本、运行状态和证据缺口，记录问题并交给你处理。阶段推进需要本版本的验收记录，不会自动运行模型或扣费。</p><div class="card-actions"><button class="btn primary" data-gate-select ${works.length?'':'disabled'}>选择任务验收</button></div></section><div class="section-heading"><h2>问题记录</h2><span class="hint">${active.length} 条待处理</span></div>${active.map(finding).join('')||'<div class="panel"><p class="brief">当前没有未关闭的问题记录。没有问题记录不代表作品或市场效果已经通过验证。</p></div>'}${closed.length?`<details><summary class="hint" style="margin:18px 0;cursor:pointer">查看 ${closed.length} 条已关闭记录</summary>${closed.map(finding).join('')}</details>`:''}`;
}

export function initSupervision({getState,api,refresh,modal,esc,toast}){
 const field=(label,inner)=>`<div class="field"><label>${esc(label)}${inner}</label></div>`;
 const foot=(label='保存记录')=>`<div class="form-foot"><button type="button" class="btn" data-close>取消</button><button type="submit" class="btn primary">${esc(label)}</button></div>`;
 const close=()=>document.querySelector('#dialog')?.close();
 const moduleName=id=>arr(getState().modules).find(m=>m.id===id)?.name||id||'未知阶段';
 function refsFor(w){
  const state=getState(),selected=new Set(arr(w.asset_ids));
  const assets=arr(state.assets).filter(a=>selected.has(a.id)&&usableAsset(a)).map(a=>({id:a.id,label:`素材 · ${a.title||a.id}`,url:`/api/assets/${encodeURIComponent(a.id)}/file`}));
  const results=arr(state.results).filter(r=>workId(r)===w.id&&r.revision===w.revision&&r.module===w.module&&!r.stale).slice(0,1).map(r=>({id:`result:${r.id}`,label:`本阶段结果 · ${r.summary||r.id} · v${r.revision}`,text:r.report||r.summary||''}));
  const evidence=arr(state.evidence).filter(e=>workId(e)===w.id).map(e=>({id:`evidence:${e.id}`,label:`来源记录 · ${e.platform||'未知平台'} · ${String(e.quote||e.explanation||e.id).slice(0,85)}`,url:safeUrl(e.url),text:e.explanation||e.quote||''}));
  const linked = Object.values(w.product_review?.snapshot_ids || {});
  const snapshots = arr(state.snapshots).filter(row => row.work_id === w.id || linked.includes(row.id))
    .map(row => ({id:`snapshot:${row.id}`, label:`数据快照 · ${row.video_id} · ${row.window_hours ?? '未知'} 小时`, text: JSON.stringify(row)}));
  return [...results,...assets,...evidence,...snapshots];
 }
 function receiptHtml(receipt,refs){
  if(!receipt)return '<p class="brief">尚无可用于当前版本的验收记录。</p>';
  const label=id=>refs.find(r=>r.id===id)?.label||id;
  return `<details><summary style="cursor:pointer">最近记录：${esc(decisionNames[receipt.decision]||receipt.decision||'未知')} · ${esc(scopeNames[receipt.scope]||receipt.scope||'范围未记录')} · ${esc(stamp(receipt.created_at||receipt.reviewed_at))}</summary><div class="metadata" style="margin-top:14px">${arr(receipt.checks).map(c=>`<div><label>${esc(c.id)} · ${c.passed===true?'记录为通过':'未通过／待核查'}</label><p>${esc(c.note||'无观察说明')}<br>${arr(c.refs).map(id=>esc(label(id))).join('<br>')||'未引用材料'}</p></div>`).join('')}<div><label>整体说明</label><p>${esc(receipt.note||'未填写')}</p></div></div></details>`;
 }
 function refPicker(items,index){
  if(!items.length)return '<p class="hint">没有可引用的入库材料。先保存实际素材、来源或本轮结果。</p>';
  return `<details><summary style="cursor:pointer">选择本项依据（${items.length}份）</summary><div class="asset-picker">${items.map(r=>`<label><input type="checkbox" name="check_${index}_ref" value="${esc(r.id)}"><span>${esc(r.label)}${r.url?` <a href="${esc(r.url)}" target="_blank" rel="noopener">打开原材料 ↗</a>`:''}</span></label>`).join('')}</div></details>`;
 }
 function preflightHtml(preflight){
  if(!preflight)return '';
  const r=preflight.requirements||{},limits=[r.max_duration_seconds!=null?`最长 ${r.max_duration_seconds} 秒`:'',r.language?`对白 ${r.language}`:'',r.max_wpm!=null?`口播不超过 ${r.max_wpm} 词/分`:''].filter(Boolean);
  const issues=arr(preflight.issues),warnings=arr(preflight.warnings);
  return `<section style="margin:18px 0"><h3>制作前核查</h3>${limits.length?`<p>${limits.map(esc).join(' · ')}</p>`:''}${issues.length?`<div role="alert"><p>以下问题仍阻止通过：</p><ul>${issues.map(issue=>`<li>${esc(issue)}</li>`).join('')}</ul></div>`:''}${warnings.length?`<ul>${warnings.map(warning=>`<li>${esc(warning)}</li>`).join('')}</ul>`:''}<p class="hint">程序检查记录与绑定关系；自然试读、实物操作、商品画面和完整视听仍须实际核验。</p></section>`;
 }
 async function openGate(id){
  const gate=await api(`/works/${encodeURIComponent(id)}/gate`),w=arr(getState().works).find(w=>w.id===id);
  if(!w)throw Error('任务已不存在，请刷新列表。');
  const refs=refsFor(w),requirements=arr(gate.requirements),next=arr(getState().modules).find(m=>m.id===w.module)?.next;
  modal('阶段验收',`<form id="stage-gate-form" data-work-id="${esc(id)}" data-fingerprint="${esc(gate.fingerprint||'')}" data-revision="${esc(w.revision)}"><p>${esc(w.title)} · ${esc(moduleName(w.module))} · v${esc(w.revision)}</p><div class="note">逐项记录你实际观察到的内容并引用材料。这是人工观察记录，不能替代产品实测、市场成交或独立验证；未检查的项目保留“未知”。保存和推进均不会运行模型或扣费。</div>${gate.invalid_reason?`<p class="brief">当前限制：${esc(gate.invalid_reason)}</p>`:''}${preflightHtml(gate.preflight)}${receiptHtml(gate.receipt,refs)}${arr(refs).some(r=>r.id.startsWith('result:'))?`<details style="margin:18px 0"><summary style="cursor:pointer">查看本阶段文字结果</summary>${refs.filter(r=>r.id.startsWith('result:')).map(r=>`<p>${esc(r.label)}</p><pre class="file-text">${esc(r.text)}</pre>`).join('')}</details>`:''}<div class="form-grid" style="margin-top:20px">${field('本次判断','<select name="decision"><option value="needs_evidence">需要补证</option><option value="rework">需要返工</option><option value="pass">本阶段通过</option></select>')}${field('核查范围','<select name="scope"><option value="exploration">探索范围：研究与试验，保留局限</option><option value="production">正式范围：用于制作依据；成片需全片实看</option></select>')}</div>${requirements.map((r,index)=>`<fieldset data-gate-check="${esc(r.id)}" style="border:1px solid var(--line);border-radius:8px;padding:16px;margin:0 0 18px"><legend style="font-size:13px;padding:0 5px">${esc(r.label||r.id)}</legend>${field('实际检查结论',`<select name="check_${index}_status"><option value="unknown">未知／尚未检查</option><option value="passed">已检查并通过</option><option value="failed">已检查，仍有问题</option></select>`)}${field('观察到的操作、过程或结果',`<textarea name="check_${index}_note" style="min-height:80px" placeholder="至少8字，写明查看了什么、实际看到什么，以及剩余限制。"></textarea>`)}<div class="field">${refPicker(refs,index)}</div></fieldset>`).join('')||'<p class="brief">未取得验收要求，当前无法填写通过记录。</p>'}${field('整体说明／待补证或返工内容','<textarea name="note" required minlength="8" style="min-height:85px" placeholder="至少8字。探索记录需说明仍缺什么，以及不得据此承诺的效果。"></textarea>')}<p class="hint">探索通过仍须保留缺口、不得承诺效果；脚本进入视频制作需正式范围。记录绑定打开此窗口时的内容指纹；要求、版本或证据改变后须重新验收。</p><p data-gate-error role="alert" class="brief" style="color:#a44736"></p>${foot()}${gate.can_advance&&next?`<div class="form-foot"><button type="button" class="btn primary" data-gate-advance="${esc(w.id)}">进入${esc(moduleName(next))}</button></div><p class="hint">使用当前有效回执进入下一阶段；模型仍需另行运行。</p>`:''}</form>`);
 }
 function findingDialog(id,action,signature){
  const f=arr(getState().supervision?.findings).find(f=>f.id===id);if(!f||f.signature!==signature)throw Error('问题记录已更新，请重新巡查。');
  const pause=action==='pause';
  modal(pause?'暂停问题关联版本':'关闭问题记录',`<form id="supervision-action-form" data-id="${esc(id)}" data-action="${esc(action)}" data-signature="${esc(f.signature)}"><p>${esc(f.title||f.code)}</p><div class="note">${pause?`只请求暂停这条问题关联的任务 v${esc(f.revision??'未知')}。后端会核对版本；不会暂停后续新版本，也不会重试、生成或扣费。`:'保留问题及处理说明，关闭待办状态。关闭不代表问题已被实测解决。'}</div>${field(pause?'暂停说明':'关闭依据','<textarea name="note" required placeholder="写明处理原因和仍需保留的限制。"></textarea>')}${foot(pause?'暂停该版本':'保留说明并关闭')}</form>`);
 }
 document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  try{
   if(b.hasAttribute('data-supervision-scan')){b.disabled=true;try{await api('/supervision/scan','POST',{});await refresh();toast('已巡查并更新问题记录；未执行任务。');}finally{b.disabled=false;}return;}
   if(b.hasAttribute('data-gate-select')){
    const works=arr(getState().works);if(!works.length)return toast('先建立一个作品任务。');
    return modal('选择验收任务',`<form id="stage-gate-select-form">${field('当前任务',`<select name="work_id" required>${works.map(w=>`<option value="${esc(w.id)}">${esc(w.title)} · ${esc(moduleName(w.module))} · v${esc(w.revision)}</option>`).join('')}</select>`)}${foot('读取该版本验收要求')}</form>`);
   }
   if(b.dataset.gateOpen){b.disabled=true;try{await openGate(b.dataset.gateOpen);}finally{b.disabled=false;}return;}
   if(b.dataset.gateAdvance){b.disabled=true;try{await api(`/works/${encodeURIComponent(b.dataset.gateAdvance)}/advance`,'POST',{fingerprint:b.closest('form').dataset.fingerprint});close();await refresh();toast('已进入下一阶段；尚未运行模型。');}finally{b.disabled=false;}return;}
   if(b.dataset.supervisionAction){
    const action=b.dataset.supervisionAction,id=b.dataset.finding;
    if(action!=='acknowledge')return findingDialog(id,action,b.dataset.signature);
    b.disabled=true;try{await api(`/supervision/findings/${encodeURIComponent(id)}/action`,'POST',{action,signature:b.dataset.signature});await refresh();toast('已记录知悉；问题仍保留。');}finally{b.disabled=false;}
   }
  }catch(error){toast(error.message||'操作失败，请刷新后重试。');}
 });
 document.addEventListener('submit',async e=>{
  const form=e.target;if(!['stage-gate-select-form','stage-gate-form','supervision-action-form'].includes(form.id))return;
  e.preventDefault();const fd=new FormData(form),button=form.querySelector('[type="submit"]');button.disabled=true;
  const errorNode=form.querySelector('[data-gate-error]');if(errorNode)errorNode.textContent='';
  try{
   if(form.id==='stage-gate-select-form')return await openGate(fd.get('work_id'));
   if(form.id==='supervision-action-form'){
    await api(`/supervision/findings/${encodeURIComponent(form.dataset.id)}/action`,'POST',{action:form.dataset.action,signature:form.dataset.signature,note:String(fd.get('note')||'').trim()});close();await refresh();return toast('已保留处理记录。');
   }
   const decision=String(fd.get('decision')),checks=[...form.querySelectorAll('[data-gate-check]')].map((node,index)=>({id:node.dataset.gateCheck,passed:fd.get(`check_${index}_status`)==='passed',note:String(fd.get(`check_${index}_note`)||'').trim(),refs:fd.getAll(`check_${index}_ref`)}));
   if(decision==='pass'){
    if(!checks.length)throw Error('尚未取得验收要求，不能记录通过。');
    if(checks.some(c=>!c.passed||c.note.length<8||!c.refs.length))throw Error('记录通过前，每项都需明确检查通过、至少8字具体观察，并引用实际查看的材料。');
   }
   await api(`/works/${encodeURIComponent(form.dataset.workId)}/gate`,'POST',{fingerprint:form.dataset.fingerprint,decision,scope:fd.get('scope'),checks,note:String(fd.get('note')||'').trim()});
   await refresh();await openGate(form.dataset.workId);toast('已保存本版本人工验收记录。');
  }catch(error){if(errorNode)errorNode.textContent=error.message||'保存失败。';toast(error.message||'操作失败，请刷新后重试。');}
  finally{button.disabled=false;}
 });
}
