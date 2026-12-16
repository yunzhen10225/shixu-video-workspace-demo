const HOUR = 3_600_000;
const text = x => typeof x === 'string' ? x.trim() : '';
const normal = x => text(x).toLowerCase().replace(/\s+/g,' ');
const known = x => x && !/^(?:[-—]+|未知|暂无|未填|未提供|待补充?|不详|未确认|无|unknown|null|none|n\/?a)$/i.test(x);
const count = x => Number.isSafeInteger(x) && x >= 0;
export const demo = s => s?.demo || /^(?:demo|演示|模拟)/i.test(text(s?.source)) || /^snap-(?:demo-0[1-4]$|e2e-)/.test(s?.id);
const paid = /广告|投流|投放|付费|付款|推广|千川|加热|dou\+|gmv\s*max|\b(?:paid|ads?|promoted|sponsored)\b/i;
const organic = /自然|免费|非付费|\borganic\b/i;
const unclear = /未知|未区分|未分流|未拆分|待确认|不清楚|混合|混投|多渠道|多来源|其他|全部|汇总|合计|综合|不确定|\b(?:mixed|all|unknown|other|combined)\b/i;

function singleSource(source) {
  if (!known(source) || unclear.test(source) || !/\p{L}/u.test(source)) return false;
  if (/[+＋、,，;；/|&]|以及|\band\b/.test(source.replace(/dou\+/ig,'dou'))) return false;
  return !(organic.test(source) && paid.test(source)) && !/(?:自然|推荐|广告|付费|搜索|直播|商品卡).*(?:和|与|及|或).*(?:自然|推荐|广告|付费|搜索|直播|商品卡)/.test(source);
}

function time(value) {
  const raw = text(value);
  const date = raw.match(/^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d/);
  const ms = Date.parse(raw);
  if (!date || !Number.isFinite(ms)) return NaN;
  return new Date(date[1] + 'T00:00:00Z').toISOString().slice(0,10) === date[1] ? ms : NaN;
}

function sample(s) {
  if (!s || demo(s)) return {hours:null,status:'awaiting_snapshots',reason:'请补充实际发布数据，演示数据不参与对照。'};
  const elapsed = time(s.captured_at) - time(s.published_at);
  const hours = Number.isFinite(elapsed) && elapsed >= 0 ? elapsed / HOUR : null;
  if (hours === null) return {hours,status:'mismatched_windows',reason:'请核对发布时间和采集时间。'};
  if (hours < 72) return {hours,status:'mismatched_windows',reason:'发布未满 72 小时，请到期后再采集。'};
  if (!known(normal(s.account))) return {hours,status:'mismatched_contexts',reason:'请补充发布账号。'};
  if (!singleSource(normal(s.traffic_source))) return {hours,status:'mismatched_contexts',reason:'请单独填写一种明确的流量来源。'};
  if (!count(s.views) || s.views === 0) return {hours,status:'missing_common_metrics',reason:'需要大于零的实际播放量。'};
  return {hours,elapsed,status:'ready',reason:'已满 72 小时，可记录本版表现。'};
}

export function observation(snap) {
  const {hours,status,reason} = sample(snap);
  return {hours,ready:status==='ready',reason};
}

// Suggestions and self-review are not part of the recorded cut. Keep every
// other shot field, including first-shot timing, imagery and sound.
function scriptParts(variant) {
  const sc = variant?.script;
  if (!Array.isArray(sc?.shots) || sc.shots.length < 2) return null;
  const [first,...body] = sc.shots;
  const opening = text(first?.voiceover);
  if (!opening || !sc.shots.every(sh=>sh && text(sh.visual) && text(sh.time_range))) return null;
  if ([sc.hook_line,variant.opening_segment].some(x=>x!=null && text(x)!==opening)) return null;
  const {hook_line,hook_ab_variants,director_check_60,shots,...rest} = sc;
  const {voiceover,...openingShot} = first;
  const fixed = JSON.stringify({...rest,shots:[openingShot,...body]}, (_,v) =>
    v && typeof v==='object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
  return {opening,fixed};
}

function reject(status,reason) {
  return {status,reason,window_hours:null,metrics:{},snapshot_ids:[]};
}

function versionRows(v) {
  const snaps = Array.isArray(v?.snapshots) ? v.snapshots.filter(s=>s && !demo(s)) : [];
  if (!snaps.length) return reject('awaiting_snapshots','请为两个版本分别导入实际发布数据。');
  const rows = snaps.filter(s=>text(s.id) && text(s.video_id) && text(s.work_id) && text(s.result_id)
    && s.result_id===v.result_id && (!v.work_id || v.work_id===s.work_id));
  if (!rows.length) return reject('mismatched_contexts','请把发布记录关联到对应作品和脚本版本。');
  if (new Set(rows.map(s=>text(s.video_id))).size>1) {
    return reject('mismatched_contexts','同一脚本版本关联了多条视频，请先确定要对照的发布视频。');
  }
  if (v.publication?.video_id && text(v.publication.video_id)!==text(rows[0].video_id)) {
    return reject('mismatched_contexts','数据对应的视频和登记的发布视频不一致。');
  }
  return rows.map(s=>({s,...sample(s),platform:normal(s.platform || v.publication?.platform || v.platform)}))
    .filter(r=>known(r.platform) && [v.platform,v.publication?.platform].every(p=>!p || normal(p)===r.platform));
}

function contextGap(a,b) {
  const x=a.s, y=b.s;
  if (x.work_id!==y.work_id) return '请选取同一作品的两个脚本版本。';
  if (x.result_id===y.result_id || text(x.video_id)===text(y.video_id) || x.id===y.id) return '两个版本需要各自独立的发布记录。';
  if (a.platform!==b.platform) return '请选取同一平台的发布记录。';
  if (text(x.account)!==text(y.account)) return '请选取同一账号的发布记录。';
  if (normal(x.traffic_source)!==normal(y.traffic_source)) return '两版需要相同的流量来源。';
  if (paid.test(x.traffic_source) || x.ad_cost!=null || y.ad_cost!=null) {
    if (![x.ad_cost,y.ad_cost].every(n=>Number.isFinite(n)&&n>=0)) return '请补齐两版的实际广告花费。';
    if (x.ad_cost!==y.ad_cost) return '两版广告花费不同，请对照相同投放金额的记录。';
  }
  return '';
}

const keys=['views','product_clicks','orders','retention_3s','completion_rate'];
function metric(k,n) {
  if (k==='retention_3s'||k==='completion_rate') return Number.isFinite(n)&&n>=0&&n<=100 ? n : null;
  return count(n) ? n : null;
}

function compare(left,right) {
  const base=scriptParts(left), other=scriptParts(right);
  if (!base || !other) return reject('multiple_variables','请补齐两版分镜，单独列出与首句一致的首镜口播。');
  if (base.fixed!==other.fixed) return reject('multiple_variables','画面、时间或正文也有变化，请只更换首镜口播。');
  if (base.opening===other.opening) return reject('multiple_variables','两版首句相同，请选用不同的开头。');
  const leftRows=versionRows(left), rightRows=versionRows(right);
  if (leftRows.status) return leftRows;
  if (rightRows.status) return rightRows;
  if (!leftRows.length || !rightRows.length) return reject('mismatched_contexts','请核对发布平台和版本记录。');

  // Keep the most informative gap if no complete pair exists. Compare whole
  // snapshots; never combine one capture's clicks with another one's views.
  let best, gap, progress=-1;
  function note(depth,status,reason) {
    if(depth>progress) {progress=depth;gap=reject(status,reason);}
  }
  for (const a of leftRows) for (const b of rightRows) {
    const incomplete=[a,b].find(r=>r.status!=='ready');
    if(incomplete) {note(0,incomplete.status,incomplete.reason); continue;}
    const issue=contextGap(a,b);
    if(issue) {note(1,'mismatched_contexts',issue); continue;}
    const diff=Math.abs(a.elapsed-b.elapsed);
    if(diff>=HOUR) {note(2,'mismatched_windows','请选取发布后相差不足 1 小时的采集窗口。'); continue;}
    if(!count(a.s.product_clicks)||!count(b.s.product_clicks)) {
      note(3,'missing_common_metrics','请补齐两版商品点击数，未记录不能当作零。'); continue;
    }
    const total=a.elapsed+b.elapsed;
    if(!best || total<best.total || (total===best.total && diff<best.diff)) best={a,b,total,diff};
  }
  if(!best) return gap;
  const {a,b}=best;
  return {
    status:'matched_window',reason:'仅描述两版表现差异，不能据此认定由首句造成。',
    window_hours:Math.floor(Math.min(a.hours,b.hours)),
    metrics:Object.fromEntries(keys.map(k=>[k,{A:metric(k,a.s[k]),B:metric(k,b.s[k])}])),
    snapshot_ids:[a.s.id,b.s.id]
  };
}

export function compareOpenings(variants={}) {
  return Object.fromEntries(Object.entries(variants).filter(([key])=>key!=='A')
    .map(([key,variant])=>[key,compare(variants.A,variant)]));
}
