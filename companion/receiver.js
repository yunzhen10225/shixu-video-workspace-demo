// Shixu public handoff v1. Load with the existing desktop studio module.
(() => {
  const origin = 'https://shixu-demo-live.vercel.app';
  const token = new URLSearchParams(location.hash.slice(1)).get('shixu-transfer');
  const sender = window.opener;
  if (!sender || window.top !== window || !/^[a-f0-9]{32}$/.test(token || '')) return;

  function notify(type) {
    sender.postMessage({type:'shixu:'+type, token}, origin);
  }
  async function request(path, data) {
    const file=data instanceof File;
    const r=await fetch('/api/studio'+path, data===undefined ? {} : {
      method:'POST', headers:{'x-video-ops':'1',...(!file && {'content-type':'application/json'})},
      body:file?data:JSON.stringify(data)
    });
    const body=await r.json();
    if (!r.ok) throw Error(body.error||'本机处理失败。');
    return body;
  }
  function checkFile(file,image=false) {
    const allowed=image?/\.(png|jpe?g|webp)$/i:/\.(mp4|m4v|mov|webm|mkv|avi)$/i;
    if (!(file instanceof File) || !allowed.test(file.name) || file.size<1 ||
        file.size>(image?30:150)*1024*1024 || /[\\/\x00-\x1f]/.test(file.name))
      throw Error('文件类型、名称或大小不符合要求，请返回公开版重新选择。');
  }
  async function receive(event) {
    if (event.source!==sender || event.origin!==origin ||
        event.data?.type!=='shixu:prepare' || event.data.token!==token) return;
    window.removeEventListener('message',receive);
    const dlg=document.createElement('dialog');
    dlg.innerHTML=`<div class="modal-head"><h2>接收公开版复刻方案</h2></div>
      <div class="modal-body"><strong></strong><p class="brief"></p>
      <p class="note">确认后将这些文件保存到本机素材库，按原视频复核切点并准备 Hypit 工程。此步不会提交模型或扣费。</p>
      <p role="status" aria-live="polite"></p>
      <div class="form-foot"><button type="button" class="btn">取消</button>
        <button type="button" class="btn primary" disabled>接收并准备方案</button></div></div>`;
    document.body.append(dlg);
    const [cancel,accept]=dlg.querySelectorAll('button');
    const status=dlg.querySelector('[role=status]');
    let started=false;
    cancel.onclick=()=>dlg.close();
    dlg.oncancel=e=>{if(started)e.preventDefault()};
    dlg.onclose=()=>{if(!started)notify('cancelled');dlg.remove()};
    dlg.showModal();
    try {
      const {video,product,character,plan}=event.data;
      checkFile(video);
      if(product)checkFile(product,true);
      if(character)checkFile(character,true);
      const {start,end,subject,resolution,sound,goal,webCuts}=plan;
      if (!Number.isFinite(start)||!Number.isFinite(end)||start<0||end-start<3.99999||end-start>30.00001||
          !['other','person'].includes(subject)||(subject==='person'&&!character)||
          !['480p','720p'].includes(resolution)||!['silent','original','generate'].includes(sound)||
          !Array.isArray(webCuts)||webCuts.length>600||
          webCuts.some((t,i)=>!Number.isFinite(t)||t<=(i?webCuts[i-1]:start)||t>=end)||
          typeof goal!=='string'||!goal.trim()||goal.length>1000)
        throw Error('请返回公开版核对选段、参考图与复刻要求。');
      const roles=[...(product?['product']:[]),...(character?['character']:[])];
      const files=[video,product,character].filter(Boolean);
      dlg.querySelector('strong').textContent=files.map(f=>f.name).join(' · ');
      dlg.querySelector('.brief').textContent=[start+'–'+end+' 秒', (webCuts.length+1)+' 个镜头',resolution,
        {silent:'无声',original:'配回原声',generate:'生成声音'}[sound],
        subject==='person'?'真人换角，先去头补背景':'无真人或已处理',goal].join(' · ');
      accept.disabled=false;
      notify('received');
      accept.onclick=async()=>{
        if(started)return;
        started=true;
        cancel.disabled=accept.disabled=true;
        notify('accepted');
        let analysis;
        try{
          status.textContent='正在保存所选文件…';
          const ids=[];
          for(const file of files) {
            const asset=await request('/upload?name='+encodeURIComponent(file.name),file);
            ids.push(asset.id);
          }
          status.textContent='正在本机核对镜头与时间…';
          analysis=await request('',{kind:'analyze',asset_ids:[ids[0]],params:{timelineOnly:true}});
          while(analysis.state==='running'){
            await new Promise(done=>setTimeout(done,900));
            analysis=await request('/'+analysis.id);
          }
          if(analysis.state!=='done')throw Error(analysis.message||'本机逐镜拆解失败。');
          const shots=analysis.shots;
          const first=shots.find(x=>x.start<=start && x.end>start);
          // The decoder and the browser can differ by a fraction of a frame at EOF.
          const lastTime=Math.min(end,shots.at(-1).end);
          const last=shots.find(x=>x.start<lastTime && x.end>=lastTime);
          if(!first||!last||end-lastTime>0.08||lastTime-start<3.99999||webCuts.some(t=>t>=lastTime))
            throw Error('浏览器与本机读取的时长不一致，请在本机重新确认选段。');
          const params={first:first.shot,last:last.shot,start,end:lastTime,subject,resolution,sound,goal,roles};
          const health=await (await fetch('/api/health',{cache:'no-store'})).json();
          if(health.webTimeline)params.webCuts=webCuts;
          else{
            // Running 0.7 services can detect a different number of shots than the browser.
            const local=shots.map(s=>s.start).filter(t=>t>start&&t<lastTime);
            if(local.length!==webCuts.length||local.some((t,i)=>Math.abs(t-webCuts[i])>.001)){
              const offsets=webCuts.map(t=>Number((t-start).toFixed(3))).join('、');
              const timing=offsets?'按网页选段的 '+(webCuts.length+1)+' 个镜头制作，片段内仅在第 '+offsets+' 秒切镜':'网页选段为一个连续镜头，保持一镜到底';
              params.goal=goal+'\n'+timing+'。以下自动检测的镜头时间仅供核对，如有差异，以此处网页切点为准。';
              if(params.goal.length>1000)throw Error('本机当前版本无法容纳全部切点与要求，请缩短复刻要求，或更新本机服务后重新接收。');
            }
          }
          const job=await request('',{kind:'hypit',source_id:analysis.id,asset_ids:ids,params});
          notify('preparing');
          location.replace('/?studio=hypit&job='+encodeURIComponent(job.id));
        }catch(error){
          notify('failed');
          status.textContent=error.message;
          cancel.textContent=analysis?.state==='done'?'在本机核对分镜':'返回本机工作台';
          cancel.disabled=false;
          cancel.onclick=()=>analysis?.state==='done'
            ?location.replace('/?studio=analyze&job='+encodeURIComponent(analysis.id)):dlg.close();
          dlg.oncancel=null;
        }
      };
    }catch(error){status.textContent=error.message;notify('failed')}
  }
  window.addEventListener('message',receive);
  notify('ready');
})();
