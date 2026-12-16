import {frameDifference,detectCuts} from './shot-boundaries.js';

export const seconds=n=>Number(n.toFixed(3));
const unreadable='无法读取视频，请选用能在浏览器播放的 MP4 或 WebM。';
function wait(video,event,signal) {
  return new Promise((resolve,reject)=>{
    const finish=error=>{
      clearTimeout(timer);
      video.removeEventListener(event,done);
      video.removeEventListener('error',bad);
      signal?.removeEventListener('abort',bad);
      error?reject(error):resolve();
    };
    const done=()=>finish(),bad=()=>finish(Error(unreadable));
    const timer=setTimeout(bad,15000);
    video.addEventListener(event,done);
    video.addEventListener('error',bad);
    signal?.addEventListener('abort',bad);
    if(signal?.aborted)bad();
  });
}
async function open(url,signal) {
  const v=document.createElement('video');
  v.muted=true;
  v.playsInline=true;
  v.preload='auto';
  const ready=wait(v,'loadeddata',signal);
  v.src=url;
  await ready;
  if(!Number.isFinite(v.duration)||!v.videoWidth||v.duration<=0)throw Error(unreadable);
  return v;
}
async function seek(v,t,signal) {
  if(signal?.aborted)throw Error('已更换文件。');
  if(Math.abs(v.currentTime-t)<0.0005)return;
  const ready=wait(v,'seeked',signal);
  v.currentTime=t;
  await ready;
}
function canvas(w,h,read=false){
  const c=document.createElement('canvas');
  c.width=w;
  c.height=h;
  return c.getContext('2d',{willReadFrequently:read,alpha:false});
}
function release(v){
  v.pause();
  v.removeAttribute('src');
  v.load();
}
export async function scan(url,signal,progress){
  const v=await open(url,signal);
  try{
    const duration=seconds(v.duration);
    if(duration<.01)throw Error(unreadable);
    const step=Math.max(.16,duration/500);
    const ctx=canvas(64,36,true),samples=[];
    let last;
    for(let i=0;i*step<duration-.001;i++){
      const time=seconds(i*step);
      await seek(v,time,signal);
      ctx.drawImage(v,0,0,64,36);
      const frame=ctx.getImageData(0,0,64,36).data;
      samples.push({time,diff:last?frameDifference(last,frame):0});
      last=frame;
      if(i%5===0)progress(Math.round(time/duration*100));
    }
    const marks=[0,...detectCuts(samples,duration),duration];
    const shots=[];
    for(let i=0;i<marks.length-1;i++){
      const start=marks[i],end=marks[i+1];
      await seek(v,Math.min(start+.15,(start+end)/2),signal);
      shots.push({start,end,poster:poster(v)});
    }
    return {duration,shots};
  }finally{release(v)}
}
export function poster(v){
  const ctx=canvas(192,108);
  const scale=Math.min(192/v.videoWidth,108/v.videoHeight);
  const w=v.videoWidth*scale,h=v.videoHeight*scale;
  ctx.drawImage(v,(192-w)/2,(108-h)/2,w,h);
  return ctx.canvas.toDataURL('image/jpeg',.75);
}

export async function recordMotion(url,{start,end},progress){
  const mime=['video/mp4;codecs=avc1.42E01E','video/webm;codecs=vp9','video/webm;codecs=vp8']
    .find(m=>window.MediaRecorder?.isTypeSupported(m));
  if(!mime||!HTMLCanvasElement.prototype.captureStream)
    throw Error('此浏览器无法导出视频，请改用新版 Chrome 或在本机准备方案。');
  const v=await open(url);
  let stream;
  try{
    await seek(v,start);
    const scale=Math.min(1,1280/Math.max(v.videoWidth,v.videoHeight));
    const w=2*Math.round(v.videoWidth*scale/2),h=2*Math.round(v.videoHeight*scale/2);
    const ctx=canvas(w,h);
    // Capture canvas pixels only. Neither the source file nor its audio enters the archive.
    stream=ctx.canvas.captureStream(30);
    const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5000000});
    const parts=[];
    return await new Promise((resolve,reject)=>{
      let raf,timer,finished=false;
      function stop(error){
        if(finished)return;
        finished=true;
        cancelAnimationFrame(raf);
        clearTimeout(timer);
        document.removeEventListener('visibilitychange',visibility);
        if(rec.state!=='inactive')rec.stop();
        if(error)reject(error);
      }
      function visibility(){if(document.hidden)stop(Error('导出中断。请保持此标签页在前台，重新导出。'))}
      function paint(){
        if(finished)return;
        if(v.currentTime>=end||v.ended)return stop();
        ctx.drawImage(v,0,0,w,h);
        progress(Math.floor(Math.max(0,v.currentTime-start)/(end-start)*100));
        raf=requestAnimationFrame(paint);
      }
      rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
      rec.onerror=()=>stop(Error('无法录制选段，请在本机准备。'));
      rec.onstop=()=>resolve(new Blob(parts,{type:rec.mimeType}));
      v.onerror=()=>stop(Error(unreadable));
      v.onended=()=>stop();
      rec.start();
      timer=setTimeout(()=>stop(Error('播放中断，请检查视频后重新导出。')),(end-start+8)*1000);
      document.addEventListener('visibilitychange',visibility);
      paint();
      v.play().catch(()=>stop(Error('浏览器未能播放选段，请在本机准备。')));
    });
  }finally{
    stream?.getTracks().forEach(track=>track.stop());
    release(v);
  }
}

export function sendToDesktop(files,{start,end,subject,goal,resolution,sound,shots},status){
  const webCuts=shots.map(s=>s.start).filter(t=>t>start&&t<end);
  const origin='http://127.0.0.1:8765';
  const token=crypto.randomUUID().replaceAll('-','');
  const peer=window.open(origin+'/?studio=analyze#shixu-transfer='+token,'_blank');
  if(!peer)throw Error('请允许打开本机拾序窗口后再试。');
  let sent=false,received=false,accepted=false;
  const stop=()=>{
    clearInterval(timer);
    window.removeEventListener('message',receive);
  };
  const started=Date.now();
  const timer=setInterval(()=>{
    if(peer.closed||(!received&&Date.now()-started>12000)){
      stop();
      if(!received)status('没有连上本机拾序。请先启动支持接收方案的桌面版，非真人片段也可直接导出工程。',true);
      else status(accepted?'已交给本机处理，请在本机制作记录中查看。':'已关闭接收窗口。');
    }
  },500);
  function receive(e){
    if(e.origin!==origin||e.source!==peer||e.data?.token!==token)return;
    switch(e.data.type){
      case 'shixu:ready':
        if(sent)return;
        sent=true;
        peer.postMessage({type:'shixu:prepare',token,...files,plan:{start,end,subject,goal,resolution,sound,webCuts}},origin);
        break;
      case 'shixu:received':received=true;status('请在本机窗口核对文件和选段。',false,true);break;
      case 'shixu:accepted':accepted=true;status('本机正在核对镜头，请在新窗口查看进度。',false,true);break;
      case 'shixu:preparing':stop();status('本机已开始准备工程，请在本机窗口预览。');break;
      case 'shixu:cancelled':stop();status('已取消接收，当前选段已保留。');break;
      case 'shixu:failed':stop();status('本机未能接收或处理方案，请查看本机窗口的提示。',true);break;
    }
  }
  window.addEventListener('message',receive);
  status('正在连接这台电脑上的拾序…',false,true);
}
