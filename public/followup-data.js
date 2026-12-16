import {demo, observation} from './attribution.js';

const windowMs = 72 * 3_600_000;
const text = value => typeof value === 'string' ? value.trim() : '';
const present = value => text(value) && !/^(?:[-—]+|未知|暂无|未填|未提供|待补充?|不详|未确认|无|unknown|null|none|n\/?a)$/i.test(text(value));
const usable = r => r && r.id && !r.failed && !r.demo && !r.id.startsWith('res-err-') &&
  (!r.status || r.status === 'ready');

// Reference the exact evidence used at review time. A newer capture is not
// automatically evidence for an older decision, even on the same post.
function reviewIds(state, works, snapshots) {
  const reviewed = new Set();
  for (const r of state.results || []) {
    if (!usable(r) || r.module !== 'review' || r.stale) continue;
    const work = works.get(r.workId);
    if (!work) continue;
    const s = snapshots.get(r.basis?.snapshot_id || work.source_snapshot);
    if (!s || (r.script_id && s.result_id !== r.script_id)) continue;
    if (r.workId === s.work_id && r.basis?.snapshot_id === s.id ||
        work.parent_id === s.work_id && work.source_snapshot === s.id) reviewed.add(s.id);
  }
  for (const m of state.materials || []) {
    if (m.evidence !== 'comparison' || !m.verdict || m.snapshot_ids?.length !== 2) continue;
    const [a,b] = m.snapshot_ids.map(id => snapshots.get(id));
    if (a && b && a.work_id === m.work_id && b.work_id === m.work_id &&
        a.result_id === m.baseline_id && b.result_id === m.result_id && a.result_id !== b.result_id) {
      reviewed.add(a.id);
      reviewed.add(b.id);
    }
  }
  return reviewed;
}

function inspect(group, now, reviewed, owners, duplicates) {
  const {work, script, rows} = group;
  rows.sort((a,b) => Date.parse(b.captured_at) - Date.parse(a.captured_at));
  const latest = rows[0];
  const videoId = text(latest.video_id);
  const platform = text(latest.platform) || text(script.basis?.platform) || text(work.platform);
  const base = {workId:work.id, resultId:script.id, videoId, platform,
    account:text(latest.account), snapshotId:latest.id, dueAt:null};
  const check = reason => ({...base, status:'check', reason});
  if (owners.get(videoId).size > 1) return check('同一视频关联了多个作品或脚本版本，请核对。');
  if (rows.some(s => duplicates.has(s.id))) return check('发布记录编号重复，请核对原始数据。');
  const accounts = new Set(rows.map(s => text(s.account)).filter(present));
  if (accounts.size > 1) return check('同一视频的发布账号不一致，请核对。');
  const platforms = new Set([script.basis?.platform || work.platform, ...rows.map(s => s.platform)]
    .filter(present).map(p => text(p).toLowerCase()));
  if (platforms.size > 1) return check('视频平台与脚本或其他记录不一致，请核对。');
  const starts = new Set(rows.map(s => Date.parse(s.published_at)).filter(Number.isFinite));
  if (starts.size > 1) return check('同一视频的发布时间不一致，请核对。');
  if (rows.some(s => !Number.isFinite(Date.parse(s.captured_at)))) return check('请核对采集时间。');
  const sample = observation(latest);
  if (sample.hours === null) return check(sample.reason);
  if (Date.parse(latest.captured_at) > now) return check('采集时间在未来，请核对时间和时区。');
  base.dueAt = Date.parse(latest.published_at) + windowMs;
  if (now < base.dueAt) return {...base, status:'waiting', reason:'发布未满 72 小时，到期后再采集。'};
  if (sample.hours < 72) return {...base, status:'due', reason:'已满 72 小时，请补一条到期后的数据。'};
  if (!present(platform)) return check('请核对这条视频的发布平台。');
  if (!sample.ready) return check(sample.reason);
  if (rows.some(s => reviewed.has(s.id) && observation(s).ready)) {
    return {...base, status:'reviewed', reason:'这条视频已有满 72 小时的复盘或复测记录。'};
  }
  return {...base, status:'ready', reason:'已采集满 72 小时的数据，可以复盘。'};
}

export function followups(state, now = Date.now()) {
  const works = new Map((state.works || []).filter(w => !w.demo).map(w => [w.id,w]));
  // An archived script can still have a live publication.
  const scripts = new Map((state.results || []).filter(r => usable(r) && r.module === 'script').map(r => [r.id,r]));
  const groups = new Map(), owners = new Map(), snapshots = new Map(), duplicates = new Set();
  for (const s of state.snapshots || []) {
    if (!s || demo(s) || !text(s.id) || !text(s.work_id) || !text(s.result_id) || !present(s.video_id)) continue;
    const video = text(s.video_id);
    const key = JSON.stringify([s.work_id,s.result_id,video]);
    if (!owners.has(video)) owners.set(video,new Set());
    owners.get(video).add(key);
    if (snapshots.has(s.id)) duplicates.add(s.id);
    snapshots.set(s.id,s);
    const work = works.get(s.work_id), script = scripts.get(s.result_id);
    if (!work || !script || script.workId !== work.id) continue;
    if (!groups.has(key)) groups.set(key,{work,script,rows:[]});
    groups.get(key).rows.push(s);
  }
  const reviewed = reviewIds(state,works,snapshots);
  return Array.from(groups.values(), group => inspect(group,now,reviewed,owners,duplicates));
}
