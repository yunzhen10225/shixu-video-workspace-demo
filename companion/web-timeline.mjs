// The desktop decoder still verifies the source, clip bounds and safety masks.
// Only the creative timeline uses the reviewed browser cuts.
export function webTimeline(cuts,start,end,detected){
  if(cuts===undefined)return detected;
  if(!Array.isArray(cuts)||cuts.length>600||
     cuts.some((t,i)=>!Number.isFinite(t)||t<=(i?cuts[i-1]:start)||t>=end))
    throw Error('网页切点不在所选片段内或时间重复，请重新核对选段。');
  const marks=[start,...cuts,end];
  const sec=n=>Number((n-start).toFixed(3));
  return marks.slice(1).map((to,i)=>{
    const from=marks[i];
    const at=detected.flatMap(c=>c.at).filter(t=>Number(t)>sec(from)&&Number(t)<sec(to));
    return {time:sec(from)+'–'+sec(to)+' 秒',shot:i+1,at,camera:'',description:'沿用网页选段与切点'};
  });
}
