const usableAsset=a=>!['rejected','superseded','disabled'].includes(String(a.use_status||'').toLowerCase())&&!/reject|supersed/i.test(String(a.verification||''));

function methodCatalogView(state,esc){
 const catalog=state.method_catalog,units=catalog?.units;
 if(!Array.isArray(units)||!units.length)return `<div class="section-heading"><h2>业务方法</h2></div><div class="panel">当前服务尚未载入新方法，请关闭并重新启动工作台后编辑范围。</div>`;
 const internal=new Set(['direction','assets','acceptance']);
 return `<div class="section-heading"><h2>业务方法</h2><span class="hint">${units.length} 个单元 · 按本轮范围读取</span></div><div class="panel flush table-wrap"><table class="data-table"><thead><tr><th>单元</th><th>工作范围</th><th>入口</th></tr></thead><tbody>${units.map(unit=>`<tr><td>${esc(unit.name||unit.id)}${unit.components?.length?`<p class="hint">${unit.components.map(item=>esc(item.name)).join(" · ")}</p>`:""}</td><td>${esc(unit.id==='production'?'文字制作准备':unit.id==='score'||unit.host_only?'宿主调度隔离评分':internal.has(unit.id)?'内部协作':'当前业务阶段')}</td><td>${esc(unit.entry||`${unit.id}/SKILL.md`)}</td></tr>`).join('')}</tbody></table></div><div class="note">每轮按模块与修改范围读取母方法及适用原文章节，记录来源、章节和内容指纹。规则、稿件或素材变化后，重新核对受影响的验收。制作单元只做文字准备；装载记录不代表产品、成片或听音通过。评分方法留在宿主，独立评分只接干净稿和评分表。</div>`;
}

export function integrationView(state,esc){
 if(state.demo_meta){
  const units=state.method_catalog?.units||[];
  return `<div class="stack">
    <section class="surface"><h2>创作与分析</h2>
     <p>在作品里运行调研、生成脚本、准备分镜和复盘。需要首帧图时，在已有脚本的作品中展开「视频首帧」。</p>
     <div class="actions"><button class="btn primary" data-route="tasks">查看作品</button><button class="btn" data-home-module="score">脚本盲评</button><button class="btn" data-route="models">模型与用量</button></div>
    </section>
    <section class="surface"><h2>素材与经营数据</h2><p>公开版支持手动保存原始资料和发布数据。不会自动读取店铺、广告后台或本机文件。</p>
      <div class="actions"><button class="btn" data-action="import">导入素材</button><button class="btn" data-action="snapshot">记录发布数据</button></div>
    </section>
    <section class="surface"><h2>飞书助手</h2><p>查作品和到期提醒，确认后可让模型分析。浏览器记录不会同步到飞书。</p>
      <div class="actions"><button class="btn primary" data-route="assistant">打开助手</button><button class="btn" data-ux="example">查看审批示例</button></div>
    </section>
    <details class="surface"><summary>工作环节 · ${units.length} 项</summary>${units.map(u=>`<article class="topic"><strong>${esc(u.name||u.id)}</strong><small>${esc(u.components?.map(c=>c.name).join(' · '))}</small></article>`).join('')}</details>
   </div>`;
 }
 const media=state.media_jobs||[],i=state.integrations||{};
 return methodCatalogView(state,esc)+`<div class="section-heading"><h2>接入操作</h2><button class="btn" data-integrate="check">检查连接</button></div><div class="modules"><section class="panel"><h3>飞书问题卡片</h3><p>官方CLI长连接。只有绑定的接收者在原消息中作答，才会接续原作品。</p><p>${esc(i.feishu?.error||'完成飞书官方应用配置和消息授权后启用。')}</p><button class="btn primary" data-integrate="feishu">${i.feishu?.enabled?'调整或停用':'配置并启用'}</button><button class="btn" data-integrate="feishu-test">发送接续测试卡片</button><p><a href="https://github.com/larksuite/cli" target="_blank" rel="noopener">官方配置说明</a></p></section><section class="panel"><h3>Nano Banana 图片</h3><p>${i.banana?.configured?'已检测到现有密钥配置':'尚未检测到配置'}。先查看实际参考与完整指令，再确认付费提交。状态未知时不会自动重发。</p><button class="btn primary" data-integrate="media">准备一张图片</button> <button class="btn" data-integrate="track">找回已有任务</button></section><section class="panel"><h3>实际视频末帧</h3><p>用本机FFmpeg解码原视频至结束，保存最后一帧并回到素材库，供下一段接续。</p><button class="btn" data-integrate="frame">提取末帧</button></section><section class="panel"><h3>买家证据</h3><p>登记原链接、短引文、时间、身份与美国市场依据；搜索摘要、元数据和评论分开记录。</p><button class="btn" data-integrate="evidence">保存原始证据</button></section><section class="panel"><h3>经营报表</h3><p>读取已入库CSV，保留原件、缺失字段和时间。广告、视频与交易数据按来源区分。</p><button class="btn" data-integrate="csv">解析真实CSV</button></section><section class="panel"><h3>隔离诊断评分</h3><p>新建评分任务，只选一份干净脚本文本。宿主启动新CLI清洁会话；程序核算七维分，缺运行证据则阻断。此运行时适配不称原版cheat-score通过。</p><p>当前沿用带货诊断v0，未校准。不会初始化cheat项目或生成播放/销量预测。</p></section></div><div class="section-heading"><h2>媒体任务</h2></div><div class="panel">${media.length?media.map(j=>`<div class="connection"><div><p>${esc(state.works.find(w=>w.id===j.work_id)?.title||j.id)} · v${j.revision}</p><small>${esc(j.model)} · ${esc(j.state)} · ${esc(j.error||j.quality||'')}</small>${(j.asset_ids||[]).map(id=>`<a href="/api/assets/${id}/file" target="_blank" rel="noopener">查看生成结果</a>`).join(' ')}</div>${j.state==='prepared'?`<button class="btn" data-media-review="${j.id}">复核并提交</button>`:j.provider_id?`<button class="btn" data-media-poll="${j.id}">查询并入库</button>`:''}</div>`).join(''):'还没有媒体任务。'}</div><div class="note">生成图片与诊断评分均不代表产品效果或市场验证。视频生成与剪辑服务尚未接通，制作模块只运行文字准备。TikTok登录态评论采集及广告/店铺后台账号尚未接通；当前对话中的插件登录不自动成为本地服务的API凭证。</div>`;
}
export function initIntegrations({getState,api,refresh,modal,esc,toast}){
 const select=(name,items)=>`<select name="${name}" required>${items.map(([id,label])=>`<option value="${esc(id)}">${esc(label)}</option>`).join('')}</select>`;
 const field=(label,inner)=>`<div class="field"><label>${label}${inner}</label></div>`;
 const foot=(label='保存')=>`<div class="form-foot"><button type="button" class="btn" data-close>取消</button><button type="submit" class="btn primary">${label}</button></div>`;
 const workSelect=()=>select('work_id',getState().works.map(w=>[w.id,w.title]));
 function review(j){modal('复核本次付费图片任务',`<form id="media-submit-form" data-id="${j.id}"><p>${esc(j.model)} · v${j.revision} · ${esc(j.params.aspect_ratio)} · ${esc(j.params.image_size)} · ${j.params.image_purpose==='person_location'?'仅人物地点':'含商品画面'}</p><pre class="file-text">${esc(j.params.prompt)}</pre><div class="asset-grid">${j.params.reference_ids.map(id=>`<img class="preview-large" src="/api/assets/${id}/file" alt="本次实际图片参考">`).join('')||'本次为纯文字生成，没有参考图。'}</div><label class="check"><input type="checkbox" name="reviewed" required>已查看实际参考和完整指令，确认主体、动作与用途相符</label><label class="check"><input type="checkbox" name="confirm_paid" required>确认只提交这一次付费生成，按Grsai账户账单计费</label>${foot('确认付费提交一次')}</form>`);}
 document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
  const state=getState();if(b.dataset.mediaReview)return review(state.media_jobs.find(j=>j.id===b.dataset.mediaReview));
  if(b.dataset.mediaPoll){b.disabled=true;await api('/media/'+b.dataset.mediaPoll+'/poll','POST',{});await refresh();return toast('已查询原任务；没有重新提交生成。');}
  switch(b.dataset.integrate){
   case 'check':b.disabled=true;await api('/integrations/check','POST',{});await refresh();return toast('已检查本机实际配置。');
   case 'feishu-test':await api('/feishu/test','POST',{});await refresh();return toast('测试卡片进入投递；请在飞书点击并检查原任务接续。');
   case 'feishu':return modal('配置飞书接续',`<form id="feishu-form"><p>先完成官方CLI应用配置与消息授权。接收者Open ID仅用于把卡片发给指定账号；不填写App Secret。</p>${field('接收者Open ID（授权可识别时可留空）',`<input name="owner" placeholder="ou_…" value="${esc(state.integrations?.feishu?.owner||'')}">`)}<label class="check"><input type="checkbox" name="enabled" ${state.integrations?.feishu?.enabled?'checked':''}>启用问题卡片投递和回答接续</label>${foot('保存飞书配置')}</form>`);
   case 'media':if(!state.works.length)return toast('先建立作品任务。');return modal('准备图片任务',`<form id="media-prepare-form">${field('关联作品',workSelect())}${field('图片用途',select('image_purpose',[['product_scene','含商品画面（须原始实拍）'],['person_location','仅人物地点']]))}${field('完整生成指令','<textarea name="prompt" required placeholder="写明本次真实目标、镜号、人物/产品动作、参考用途和核心效果。不要把未核产品性能写成承诺。"></textarea>')}<div class="form-grid">${field('画幅',select('aspect_ratio',['9:16','16:9','1:1','4:3','3:4'].map(x=>[x,x])))}${field('分辨率',select('image_size',['1K','2K','4K'].map(x=>[x,x])))}</div><div class="field"><label>本次实际图片参考</label><p class="hint">参考图须先在任务中关联到上方作品；含商品画面须包含原始商品实拍。</p><div class="asset-picker">${state.assets.filter(a=>usableAsset(a)&&['.png','.jpg','.jpeg','.webp'].includes(a.extension)).map(a=>`<label><input type="checkbox" name="reference_id" value="${a.id}">${esc(a.title)}</label>`).join('')}</div></div>${foot('保存并复核，暂不扣费')}</form>`);
   case 'track':return modal('找回已有生成任务',`<form id="media-track-form">${field('关联作品',workSelect())}${field('已有Grsai图片任务ID','<input name="provider_id" required>')}<p>仅查询既有任务，不提交新生成。</p>${foot('登记原任务')}</form>`);
   case 'frame':return modal('提取实际末帧',`<form id="frame-form">${field('原视频',select('asset_id',state.assets.filter(a=>usableAsset(a)&&a.extension==='.mp4').map(a=>[a.id,a.title])))}${foot('提取并入库')}</form>`);
   case 'csv':return modal('解析经营CSV',`<form id="csv-form">${field('已入库CSV原报表',select('asset_id',state.assets.filter(a=>usableAsset(a)&&a.extension==='.csv').map(a=>[a.id,a.title])))}${field('报表采集时间（原件无此字段时必填，带时区）','<input name="captured_at" placeholder="2026-11-04T12:00:00+08:00">')}${field('数据来源',select('source',[['video_export','视频后台导出'],['ads_export','广告后台导出'],['shop_export','店铺订单导出']]))}<p>需有video_id或视频ID列。不能对应视频的店铺汇总表先保留原件，不分摊到某条视频。</p>${foot('解析并保存快照')}</form>`);
   case 'evidence':return modal('保存原始买家证据',`<form id="evidence-form">${field('原始链接','<input name="url" type="url" required placeholder="https://www.tiktok.com/…">')}${field('必要的英文短引文','<textarea name="quote"></textarea>')}${field('发布日期（未知留空）','<input name="published_at">')}${field('中文解释与上下文','<textarea name="explanation"></textarea>')}${field('身份依据','<input name="identity_basis" placeholder="未知">')}${field('美国市场关联依据','<input name="market_basis" placeholder="未知">')}${field('材料性质',select('source_kind',[['self_report','自述经历'],['seller_claim','商家宣传'],['creator_promotion','达人推广'],['researcher_inference','研究者推断'],['unknown','未知']]))}${field('实际取得范围',select('access',[['original_comment','原始评论及上下文'],['original_post','原帖正文'],['metadata_only','仅元数据'],['search_snippet','仅搜索摘要'],['blocked','无法访问']]))}${foot('保留来源入库')}</form>`);
  }
 }catch(err){toast(err.message);b.disabled=false;}});
 document.addEventListener('submit',async e=>{const f=e.target;if(!['feishu-form','media-prepare-form','media-submit-form','media-track-form','frame-form','csv-form','evidence-form'].includes(f.id))return;e.preventDefault();const fd=new FormData(f),data=Object.fromEntries(fd),button=f.querySelector('[type=submit]');button.disabled=true;try{
  if(f.id==='media-prepare-form'){const j=await api('/media/prepare','POST',{...data,reference_ids:fd.getAll('reference_id')});document.querySelector('#dialog').close();await refresh();return review(j);}
  if(f.id==='media-submit-form')await api('/media/'+f.dataset.id+'/submit','POST',{reviewed:fd.has('reviewed'),confirm_paid:fd.has('confirm_paid')});
  else if(f.id==='media-track-form')await api('/media/track','POST',data);
  else if(f.id==='frame-form')await api('/media/last-frame','POST',data);
  else if(f.id==='csv-form')await api('/metrics/csv','POST',data);
  else if(f.id==='evidence-form')await api('/evidence','POST',data);
  else if(f.id==='feishu-form')await api('/feishu/config','POST',{owner:data.owner,enabled:fd.has('enabled')});
  document.querySelector('#dialog').close();await refresh();toast('操作已保存；执行状态与效果验收分别记录。');
 }catch(err){toast(err.message);button.disabled=false;}});
}
