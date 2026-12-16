import {scan,poster,recordMotion,seconds,sendToDesktop} from './remake-media.js';
import {packHypit} from './hypit-package.js';

const graphic=`<svg viewBox="0 0 212 114" width="212" height="114" aria-hidden="true">
  <rect x="28" y="24" width="104" height="72" rx="10" fill="#aecfb4" transform="rotate(-11 28 24)"/>
  <rect x="76" y="10" width="108" height="75" rx="10" fill="#f3c178" transform="rotate(10 76 10)"/>
  <rect x="49" y="23" width="116" height="78" rx="11" fill="#26664b"/>
  <path d="M60 34H154M60 90H154" stroke="#caf0cb" stroke-width="5" stroke-dasharray="8 8"/>
  <path d="M98 46L123 62L98 78Z" stroke="#fff" stroke-linejoin="round" fill="#fff" stroke-width="3"/>
</svg>`;
const fmt=t=>String(seconds(t));
function prompt(plan,product,character){
  const {start,end,goal,subject,sound,shots}=plan;
  const cuts=shots.filter(x=>x.start<end&&x.end>start)
    .map(x=>fmt(Math.max(0,x.start-start))+'–'+fmt(Math.min(end,x.end)-start)+' 秒');
  return [
    '以 @video1 为动作和剪辑参考，'+goal,
    product&&'按 @image1 还原商品的外观、材质、比例和标识，使用中保持结构一致。',
    character&&'按 @image'+(product?2:1)+' 重建完整角色，保持服装、体型与四肢比例，手与道具自然接触。',
    subject==='person'&&'按去头补背景后的动作参考重建穿衣全身，避免只贴头像或保留原人物身体。',
    '沿用参考的构图、机位与切点。保留动作的起势、接触、结果和收势，跨镜保持光线和物件连续。',
    cuts.length&&'片段内镜头节奏 '+(cuts.length<=24?cuts.join('，'):'按顺序对齐全部 '+cuts.length+' 个镜头。'),
    sound==='generate'?'按画面动作同步生成声音。':'生成无声画面，保留动作节拍。'
  ].filter(Boolean).join('\n');
}
const ref=(key,label)=>`<div class="rm-ref">
  <input id="rm-${key}" type="file" hidden accept=".jpg,.jpeg,.webp,.png">
  <button class="btn" type="button" data-ref="${key}"><span>＋</span>${label}</button>
  <button type="button" data-remove="${key}" aria-label="移除${label}" hidden>×</button>
</div>`;
const markup=`<div class="page-title"><div><h1>拆解与复刻</h1><p id="rm-work" hidden></p></div>
  <div class="actions"><button class="btn" id="rm-text">用链接或文案拆解</button></div></div>
<div class="rm-grid">
  <section class="surface rm-source">
    <div class="section-top"><h2>参考视频</h2><div class="actions">
      <select id="rm-library" aria-label="从素材库选择视频" hidden></select>
      <button class="small-link" id="rm-change" hidden>更换视频</button>
    </div></div>
    <input type="file" accept=".mp4,.webm,.mov,.m4v,.mkv,.avi" id="rm-file" hidden>
    <button id="rm-drop" type="button">${graphic}<strong>拖入视频，自动拆分镜头</strong>
      <small>MP4、MOV 或 WebM，最大 150 MB</small><span class="btn primary">选择视频</span>
    </button>
    <div id="rm-player" hidden>
      <video id="rm-video" controls playsinline preload="auto"></video>
      <p id="rm-meta"></p>
    </div>
    <p id="rm-info" role="status"></p>
    <div id="rm-edit" hidden>
      <div class="section-top"><h3 id="rm-count"></h3><div class="actions">
        <button class="small-link" id="rm-split">在播放位置切开</button>
        <button class="small-link" id="rm-merge">与前镜合并</button>
      </div></div>
      <div id="rm-strip" aria-label="选择镜头"></div>
      <div class="rm-trim">
        <label>起点（秒）<input id="rm-start" type="number" min="0" step=".001"></label>
        <label>终点（秒）<input id="rm-end" type="number" min="0" step=".001"></label>
        <button class="btn" id="rm-preview">预览选段</button>
      </div>
      <div class="section-top rm-summary"><small id="rm-length"></small><button class="small-link" id="rm-reset">重置选段</button></div>
    </div>
    <small class="rm-privacy">视频在当前标签页中处理，不上传到公开站。刷新后需重新选择。</small>
  </section>
  <section class="surface rm-plan">
    <div class="section-top"><h2>Hypit 复刻</h2><small>连续 4–30 秒</small></div>
    <fieldset><legend>原片里有真人吗？</legend>
      <div class="rm-pair">
        <label><input type="radio" name="rm-subject" value="other">无真人或已处理</label>
        <label><input type="radio" name="rm-subject" value="person">有，需要换角</label>
      </div>
    </fieldset>
    <small id="rm-person" hidden>请添加穿衣全身角色图。本机先去头、补背景，再按动作重建全身。</small>
    <label for="rm-goal">想改什么，保留什么？</label>
    <textarea id="rm-goal" rows="3" maxlength="1000" placeholder="例如，把杯子换成我的保温杯，保留开盖、倒水的动作和切镜节奏。"></textarea>
    <div class="rm-pair">${ref('product','商品图')}${ref('character','角色图')}</div>
    <div class="rm-pair">
      <label>画质<select id="rm-res"><option value="480p">480p 试片</option><option value="720p">720p 高清</option></select></label>
      <label>声音<select id="rm-sound"><option value="silent">无声</option><option value="original">后期配回原声</option><option value="generate">生成声音</option></select></label>
    </div>
    <details id="rm-direction"><summary>预览复刻提示词</summary><p></p></details>
    <div class="rm-actions">
      <button class="btn primary" id="rm-local">在本机准备方案</button>
      <button class="btn" id="rm-export">导出 Hypit 工程</button>
    </div>
    <small id="rm-reason"></small>
    <p id="rm-status" role="status" aria-live="polite"></p>
    <small class="rm-privacy">本机准备需启动拾序桌面版。准备和导出均不扣费，生成前另行确认。<button type="button" class="small-link" data-route="models">模型与用量</button></small>
  </section>
</div>`;

export function createRemake({esc,assets,assetFileUrl,workForm,onRecord}){
  const root=document.createElement('div');
  root.className='rm';
  root.innerHTML=markup;
  const $=id=>root.querySelector('#rm-'+id),all=sel=>[...root.querySelectorAll(sel)];
  const video=$('video'),start=$('start'),end=$('end');
  let source,url,controller,duration=0,shots=[],previewing=false,exporting=false,sending=false;
  let work=null,loadedAsset=null;
  const refs={product:null,character:null};
  const subject=()=>root.querySelector('[name=rm-subject]:checked')?.value;
  const getPlan=()=>{
    const data={start:start.valueAsNumber,end:end.valueAsNumber,shots:shots.map(({start,end})=>({start,end})),
      resolution:$('res').value,sound:$('sound').value,goal:$('goal').value.trim(),subject:subject()};
    return {...data,prompt:prompt(data,refs.product,refs.character)};
  };
  function status(message,error=false,pending=false){
    sending=pending;
    $('status').textContent=message;
    $('status').classList.toggle('rm-error',error);
    update();
  }
  function info(message,error=false){
    $('info').textContent=message;
    $('info').classList.toggle('rm-error',error);
  }
  function update(){
    const p=getPlan(),len=seconds(p.end-p.start),person=p.subject==='person';
    const valid=shots.length&&p.start>=0&&p.end<=duration&&len>0;
    $('person').hidden=!person;
    $('length').textContent=valid?`已选 ${fmt(len)} 秒 · 点镜头选取，按住 Shift 连选`:'请核对起止时间';
    $('preview').disabled=!valid||exporting||sending;
    all('[data-shot]').forEach((b,i)=>b.setAttribute('aria-pressed',String(Boolean(valid&&shots[i].start<p.end&&shots[i].end>p.start))));
    const error=!shots.length?'':duration<4?'视频不足 4 秒，可以查看镜头。复刻请换一条更长的视频。':
      !valid||len<4||len>30?'请选择连续 4–30 秒。':
      !p.subject?'请确认原片里是否有真人。':
      person&&!refs.character?'请添加穿衣全身角色图。':!p.goal?'请填写复刻要求。':'';
    $('direction').querySelector('p').textContent=!shots.length||error?error||'选择视频并填写要求后预览。':p.prompt;
    $('reason').textContent=error||(shots.length&&p.sound==='original'?'工程只含无声选段，请保留原片以便配回原声。':'');
    $('local').disabled=$('export').disabled=Boolean(!shots.length||error||exporting||sending);
    $('export').hidden=person;
    $('change').disabled=$('library').disabled=exporting||sending;
  }
  function range(a,b){
    previewing=false;
    video.pause();
    start.value=fmt(a);
    end.value=fmt(b);
    video.currentTime=a;
    update();
  }
  function timeline(){
    $('count').textContent=shots.length+' 个镜头';
    $('strip').innerHTML=shots.map(({start,end,poster},i)=>`<button data-shot="${i}" title="镜头 ${i+1}，${fmt(start)} 到 ${fmt(end)} 秒">
      <img src="${poster}" alt=""><span>${fmt(start)}–${fmt(end)}s</span></button>`).join('');
    update();
  }
  $('strip').onclick=e=>{
    const b=e.target.closest('[data-shot]');
    if(!b)return;
    const s=shots[+b.dataset.shot];
    if(e.shiftKey&&Number.isFinite(start.valueAsNumber)&&Number.isFinite(end.valueAsNumber))
      range(Math.min(s.start,start.valueAsNumber),Math.max(s.end,end.valueAsNumber));
    else range(s.start,s.end);
  };
  function atPlayhead(){
    return shots.findIndex(s=>s.start<=seconds(video.currentTime)&&seconds(video.currentTime)<s.end);
  }
  $('split').onclick=()=>{
    video.pause();
    const i=atPlayhead(),s=shots[i],t=seconds(video.currentTime);
    if(!s||video.seeking||t-s.start<.05||s.end-t<.05)return info('请把播放位置移到镜头中间，等画面显示后再切开。',true);
    shots.splice(i,1,{...s,end:t},{start:t,end:s.end,poster:poster(video)});
    info('已在 '+fmt(t)+' 秒切开，复刻将沿用这些切点。');
    timeline();
  };
  $('merge').onclick=()=>{
    video.pause();
    const i=video.ended?shots.length-1:atPlayhead();
    if(i<=0)return info('请先点击第二个或之后的镜头。',true);
    shots[i-1].end=shots[i].end;
    shots.splice(i,1);
    info('已合并镜头，复刻将沿用这些切点。');
    timeline();
    range(shots[i-1].start,shots[i-1].end);
  };
  $('reset').onclick=()=>range(0,Math.min(duration,30));
  $('preview').onclick=async()=>{
    if(previewing){video.pause();return}
    video.currentTime=start.valueAsNumber;
    previewing=true;
    $('preview').textContent='暂停预览';
    try{await video.play()}catch{video.pause();info('无法播放，请重新选择视频。',true)}
  };
  function limit(){
    if(!previewing)return;
    if(video.currentTime>=end.valueAsNumber)video.pause();
    else requestAnimationFrame(limit);
  }
  video.onplay=()=>{if(previewing)limit()};
  video.onpause=()=>{previewing=false;$('preview').textContent='预览选段'};
  start.oninput=end.oninput=()=>{video.pause();update()};
  start.onchange=()=>{if(start.valueAsNumber>=0&&start.valueAsNumber<duration)video.currentTime=start.valueAsNumber};
  root.querySelector('.rm-plan').oninput=()=>{if(!exporting&&!sending)$('status').textContent='';update()};

  function resetVideo(){
    controller?.abort();
    controller=new AbortController();
    video.pause();
    video.removeAttribute('src');
    video.load();
    if(url)URL.revokeObjectURL(url);
    source=url=loadedAsset=null;
    duration=0;
    shots=[];
    start.value=end.value='';
    $('strip').replaceChildren();
    $('player').hidden=$('edit').hidden=$('change').hidden=true;
    $('drop').hidden=false;
    all('[name=rm-subject]').forEach(r=>r.checked=false);
    info('');
    status('');
  }
  async function load(file,asset=null){
    if(!file||exporting||sending)return;
    if(!/\.(mp4|webm|mov|m4v|mkv|avi)$/i.test(file.name)||!file.size||file.size>150*1024*1024)
      return info('请选择不大于 150 MB 的视频文件。',true);
    resetVideo();
    const {signal}=controller;
    source=file;
    loadedAsset=asset;
    url=URL.createObjectURL(file);
    video.src=url;
    $('meta').textContent=file.name;
    $('drop').hidden=true;
    $('change').hidden=$('player').hidden=false;
    info('正在读取视频…');
    try{
      const data=await scan(url,signal,n=>info('正在检测切点 '+n+'%'));
      if(signal.aborted)return;
      ({shots,duration}=data);
      start.max=end.max=duration;
      $('meta').textContent=`${file.name} · ${fmt(duration)} 秒 · ${video.videoWidth} × ${video.videoHeight}`;
      $('edit').hidden=false;
      info('切点为画面变化估算，可在播放位置调整。');
      $('reset').click();
      timeline();
    }catch(error){
      if(!signal.aborted){resetVideo();info(error.message,true)}
    }
  }
  const pick=()=>{if(!exporting&&!sending)$('file').click()};
  $('change').onclick=$('drop').onclick=pick;
  $('file').onchange=e=>{load(e.target.files[0]);e.target.value=''};
  $('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('dragging')};
  $('drop').ondragleave=()=>$('drop').classList.remove('dragging');
  $('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('dragging');load(e.dataTransfer.files[0])};
  async function library(asset){
    if(exporting||sending)return;
    resetVideo();
    const {signal}=controller;
    const path=asset&&assetFileUrl(asset);
    if(!path)return info((asset?.title||'这条素材')+' 只有登记信息，请从电脑选择原视频。');
    info('正在读取素材库视频…');
    try{
      const uri=new URL(path,location.href);
      if(uri.protocol!=='data:'&&uri.origin!==location.origin)throw Error();
      const r=await fetch(uri,{signal});
      if(!r.ok)throw Error();
      const blob=await r.blob();
      if(!signal.aborted)load(new File([blob],'reference'+asset.extension,{type:blob.type}),asset);
    }catch{if(!signal.aborted)info('未找到可播放的原件，请从电脑选择视频。',true)}
  }
  $('library').onchange=e=>{
    if(e.target.value)library(assets().find(a=>a.id===e.target.value));
    e.target.value='';
  };
  const refVersion={character:0,product:0};
  function setRef(key,file){
    refVersion[key]++;
    refs[key]=file;
    const btn=root.querySelector(`[data-ref="${key}"]`);
    const role=key==='product'?'商品图':'角色图';
    btn.innerHTML=file?`<img src="" alt=""><span>${esc(file.name)}</span>`:'<span>＋</span>'+role;
    btn.title=file?role+' · '+file.name:role;
    if(file){
      const img=btn.querySelector('img'),src=URL.createObjectURL(file);
      img.onload=img.onerror=()=>URL.revokeObjectURL(src);
      img.src=src;
    }
    btn.nextElementSibling.hidden=!file;
    update();
  }
  for(const key of ['product','character']){
    root.querySelector(`[data-ref="${key}"]`).onclick=()=>$(key).click();
    root.querySelector(`[data-remove="${key}"]`).onclick=()=>{setRef(key,null);status('')};
    $(key).onchange=async e=>{
      const file=e.target.files[0],id=++refVersion[key];
      e.target.value='';
      if(!file)return;
      if(!/\.(jpg|jpeg|webp|png)$/i.test(file.name)||file.size>=30*1024*1024)
        return status('请选择小于 30 MB 的 JPG、PNG 或 WebP 图片。',true);
      if(file.size+(refs[key==='character'?'product':'character']?.size||0)>=46*1024*1024)
        return status('参考图合计需小于 46 MB。',true);
      try{
        const bitmap=await createImageBitmap(file);
        const {width:w,height:h}=bitmap;
        bitmap.close();
        if(id!==refVersion[key])return;
        const other=refs[key==='character'?'product':'character'];
        if(other&&other.size===file.size){
          const [a,b]=await Promise.all([file,other].map(async x=>new Uint8Array(await x.arrayBuffer())));
          if(id!==refVersion[key])return;
          if(a.every((x,i)=>b[i]===x))return status('请为商品和角色选择不同的图片。',true);
        }
        if(Math.min(w,h)<300||Math.max(w,h)>6000||w/h<.4||w/h>2.5)
          return status('参考图边长需在 300–6000 像素之间，宽高比在 0.4–2.5 之间。',true);
        setRef(key,file);
        status('');
      }catch{status('图片无法读取，请换一张参考图。',true)}
    };
  }
  $('text').onclick=()=>{
    const p=getPlan(),brief=source&&shots.length?[
      '参考视频选段 '+p.start+'–'+p.end+' 秒。',p.goal,
      '浏览器估算镜头（秒）'+shots.filter(s=>s.end>p.start&&s.start<p.end).map(s=>fmt(s.start)+'–'+fmt(s.end)).join('、'),
      '请补充视频链接、字幕或画面描述。此处仅带入时间信息。'
    ].join('\n'):'';
    workForm(null,{module:'breakdown',title:work?.title||source?.name||'',brief,asset_ids:loadedAsset?[loadedAsset.id]:[]});
  };
  function busy(flag){
    for(const el of all('.rm-plan :is(input,select,textarea,button),.rm-source :is(input,button,select),#rm-text'))el.disabled=flag;
    update();
  }
  function rememberPlan(title,plan,note){
    if(work?.id)onRecord?.({work_id:work.id,title,note,
      detail:[source?.name,plan.start+'–'+plan.end+' 秒',plan.goal].filter(Boolean).join(' · ')});
  }
  $('local').onclick=()=>{
    video.pause();
    sending=true;
    busy(true);
    const plan=getPlan();
    const notify=(msg,error,pending)=>{status(msg,error,pending);if(!pending){
      busy(false);rememberPlan(error?'本机交接未完成':'本机交接回执',plan,msg);
    }};
    try{sendToDesktop({video:source,...refs},plan,notify)}
    catch(error){notify(error.message,true)}
  };
  $('export').onclick=async()=>{
    const plan=getPlan(),pics={...refs};
    if(plan.subject!=='other')return;
    exporting=true;
    video.pause();
    busy(true);
    try{
      let last;
      const motion=await recordMotion(url,plan,n=>{
        if(last!==n)$('status').textContent='正在截取无声选段 '+n+'%，请保持页面在前台。';
        last=n;
      });
      const zip=await packHypit(plan,{motion,...pics});
      const link=document.createElement('a');
      link.href=URL.createObjectURL(zip);
      link.download=`拾序-Hypit-${plan.start}-${plan.end}s.zip`;
      link.click();
      rememberPlan('导出 Hypit 工程',plan,'已请求下载，尚未核片。');
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      status('工程包已生成。解压后先核对无声选段，再用 Hypit 打开 video.svrun。');
    }catch(error){status(error.message,true)}
    finally{exporting=false;busy(false)}
  };
  update();
  return {
    start(){
      if(source)$('goal').focus();
      else pick();
    },
    mount(node,entry){
      if(!node){video.pause();return}
      node.append(root);
      const videos=assets().filter(a=>assetFileUrl(a));
      $('library').hidden=!videos.length;
      $('library').innerHTML='<option value="">从素材库选择</option>'+videos.map(a=>`<option value="${esc(a.id)}">${esc(a.title)}</option>`).join('');
      if(entry&&!exporting&&!sending){
        if((entry.work?.id||null)!==(work?.id||null)){
          resetVideo();
          for(const key in refs)setRef(key,null);
          $('goal').value='';
        }
        work=entry.work||null;
        $('work').hidden=!work;
        $('work').textContent=work?.title||'';
        const asset=entry.asset||assets().find(a=>work?.asset_ids?.includes(a.id));
        if(asset&&asset.id!==loadedAsset?.id)library(asset);
      }
      update();
    }
  };
}
