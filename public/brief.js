export const tasks={script:'写脚本',needs:'做调研',breakdown:'拆解视频',review:'做复盘'};
export function parseBrief(text,fallback='script'){
  const raw=String(text||'').trim();
  const match=raw.match(/^(?:帮我)?(需求调研|做调研|调研|写脚本|脚本|拆解视频|视频拆解|拆解|发布复盘|做复盘|复盘)[：:\s]+([\s\S]*)/);
  const module=match?(/调研/.test(match[1])?'needs':/拆解/.test(match[1])?'breakdown':/复盘/.test(match[1])?'review':'script'):fallback;
  const brief=(match?match[2]:raw).trim();
  if(!Object.hasOwn(tasks,module)||brief.length<4||brief.length>1800)throw Error('请用 4–1800 字说明产品、场景或想解决的问题。');
  const title=brief.replace(/\s+/g,' ').slice(0,34);
  const duration=Number(brief.match(/(\d{1,3})\s*(?:秒|s\b)/i)?.[1]||15);
  return {title,brief,module,platform:'TikTok',market:/英国/.test(brief)?'英国':/日本/.test(brief)?'日本':/美国|美区/.test(brief)?'美国':'待确认',
    creative_requirements:{max_duration_seconds:Math.max(1,Math.min(180,duration)),max_wpm:180,language:/中文/.test(brief)?'zh-CN':/日语/.test(brief)?'ja-JP':'en-US'}};
}
export function excerpt(result){
  const s=result?.structured;
  const lines=(s?.shots||[]).slice?.(0,6)?.map?.(shot=>[shot.time_range,shot.visual,shot.voiceover].filter(Boolean).join('  '));
  return (lines?.filter(Boolean).join('\n')||String(result.report||result.summary||'').replace(/[|#*]/g,'').trim()).slice(0,1300);
}


// Lookups run against browser evidence only. Content creation still needs a confirmed card.
export function intent(text){
  const q=String(text||'').trim();
  if(/^(?:请|帮我)?(?:需求调研|做调研|调研|写脚本|脚本|拆解视频|视频拆解|拆解|发布复盘|做复盘|复盘)[：:\s]/.test(q))return parseBrief(q.replace(/^请/,''),'script').module;
  if(/(?:生成|起草|写|创作|出)(?:.{0,28})(?:脚本|分镜|口播|文案)|(?:脚本|分镜|口播|文案).{0,6}(?:生成|创作)/.test(q))return 'script';
  if(/拆解|拆一下/.test(q))return 'breakdown';
  if(/调研|市场研究/.test(q))return 'needs';
  if(/^(?:请|帮我)?复盘.{0,80}(播放[量 ]*\d|数据如下)/.test(q))return 'review';
  return 'lookup';
}
