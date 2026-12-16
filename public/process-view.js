import {timeline,version,byId} from './process-log.js';
import {active,experiments,matched,pairText} from './flow.js';
import {observation} from './attribution.js';

export const clock=t=>t&&Number.isFinite(Date.parse(t))?new Date(t).toLocaleString('zh-CN',{hour12:false}):'时间未记录';

export function comparisons(state,w,h){
  const group=experiments(state,w,'opening-tests')[0];
  if(!group)return '';
  const base=group.variants.A;
  const open=v=>`<button class="small-link" type="button" data-desk="snapshot" data-owner="${h(v.result_id)}">录入 ${h(v.version_code)} 数据</button>
    ${v.videos.length>1?`<label class="field">对照视频<select data-compare-work="${h(w.id)}" data-result="${h(v.result_id)}">
      <option value="" disabled ${!v.chosen?'selected':''}>请选择视频</option>
      ${v.videos.map(id=>`<option value="${h(id)}" ${v.chosen===id?'selected':''}>${h(id)}</option>`).join('')}</select></label>`:''}`;
  return `<details class="trace-pair" open><summary>只换首句 · ${Object.keys(group.variants).length} 版</summary>
    <div><strong>${h(base.version_code)}</strong>　${h(base.opening_segment)}　${open(base)}</div>
    ${Object.entries(group.comparisons).map(([side,c])=>{
      const v=group.variants[side],ok=c.status==='matched_window';
      const chosen=c.snapshot_ids?.map(id=>state.snapshots.find(x=>x.id===id));
      const saved=state.materials?.find(m=>m.work_id===w.id&&m.result_id===v.result_id&&m.evidence==='comparison'&&m.snapshot_ids.join('/')===c.snapshot_ids?.join('/'));
      return `<section><strong>${h(v.version_code)}</strong>　${h(v.opening_segment)}　${open(v)}
        <p>${h(base.version_code)} 对 ${h(v.version_code)} · ${h(pairText(c))}</p>
        ${ok?`<small>${chosen.map(s=>h(s.video_id)+' · '+clock(s.captured_at)).join(' / ')}<br>${h(c.reason)}</small>
        ${saved?`<p>已记录 · ${h(saved.verdict)} · ${h(saved.text)}</p>`:`<button type="button" class="small-link" data-desk="study" data-owner="${h(w.id)}" data-index="${side}">记录复测判断</button>`}`:''}</section>`;
    }).join('')}</details>`;
}
export function processDialog(ctx,w){
  const state=ctx.getState(),h=x=>ctx.esc(String(x??''));
  const entries=timeline(state,w),r=active(state,w,'script');
  const parent=state.works.find(x=>x.id===w.parent_id);
  const snapshots=r?matched(state,w,r):[];
  const jump=work=>work?`<button class="small-link" data-work="${h(work.id)}">查看「${h(work.title)}」↗</button>`:'';
  const cases=(state.materials||[]).filter(m=>m.work_id===w.id&&m.kind==='lesson');
  const notes=(state.process_events||[]).filter(x=>x.work_id===w.id&&x.kind==='observation');
  ctx.modal('过程与归因',`<div class="trace">
    <header><h3>${h(w.title)}</h3>
    <p>${r?'当前脚本 '+version(r)+' · '+snapshots.length+' 条发布快照':'尚无当前脚本'} · ${cases.length} 条经验记录</p>
    ${parent?'上一步 '+jump(parent):''}
    ${r&&!snapshots.length?'<p>还没有这版的发布数据，不能判断内容效果。</p>':''}
    ${snapshots.length?`<details><summary>本版发布依据</summary>${snapshots.map(s=>`<p>${h(s.video_id)} · ${clock(s.captured_at)}<br>${h(observation(s).reason)}</p>`).join('')}</details>`:''}
    ${notes.length?`<p>上次计划 · ${h(notes.at(-1).next)}</p>`:''}
    <div class="actions"><button type="button" class="btn small" data-desk="observe" data-owner="${h(w.id)}">记下观察与下一步</button>
    ${r?`<button class="small-link" data-desk="snapshot" data-owner="${h(r.id)}">录入这版数据</button>`:''}</div></header>
    ${comparisons(state,w,h)}
    <div class="trace-bar"><strong>按发生顺序 · ${entries.length}</strong><small>当前浏览器</small></div>
    <ol>${entries.map((e,i)=>{
      const linked=state.works.find(x=>x.id===e.linked_work);
      const output=byId(state,e.output_id);
      const refs=(e.snapshot_ids||[e.snapshot_id]).map(id=>state.snapshots.find(s=>s.id===id)).filter(Boolean);
      const notes=e.notes||[];
      return `<li><div class="trace-meta"><span>${h(e.actor)}</span><time>${clock(e.at)}</time></div>
        <strong>${h(e.title)}</strong>
        ${notes.length?`<p>${h(notes[0].slice(0,135))}${notes[0].length>135?'…':''}</p>`:''}
        ${notes.length>1||notes[0]?.length>135||output?.report||refs.length?`<details><summary>查看依据</summary>
          ${(notes[0]?.length>135?notes:notes.slice(1)).map(v=>`<p>${h(v)}</p>`).join('')}
          ${refs.map(s=>`<p>快照 · ${h(s.video_id)} · ${clock(s.captured_at)}</p>`).join('')}
          ${output?.report?`<p>${h(output.report)}</p>`:''}</details>`:''}
        ${jump(linked)}</li>`;
    }).join('')}</ol>
    ${entries.length?'':'<p>这件作品尚无可追溯记录。之前没有记录的步骤不会补写。</p>'}
  </div>`);
}
