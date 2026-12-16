import {decodeFrame,header,pingFrame,ackFrame} from './feishu-wire.mjs';
const decoder=new TextDecoder();
export function asPersonal(body,config,owner){
  const h=body?.header,e=body?.event;
  if(body?.schema!=='2.0'||h?.app_id!==config.appId||!e)return;
  const type=h.event_type;
  if(type==='im.message.receive_v1'){
    const who=e.sender?.sender_id?.open_id,m=e.message;
    if(who!==owner||e.sender.sender_type!=='user'||m?.chat_type!=='p2p'||m.message_type!=='text')return;
    let content;
    try{content=JSON.parse(m.content).text}catch{return}
    if(typeof content!=='string'||!content.trim()||!m.message_id)return;
    return {type,message_id:m.message_id,sender_id:who,sender_type:'user',chat_type:'p2p',message_type:'text',content:content.trim()};
  }
  if(type==='card.action.trigger'&&e.operator?.open_id===owner&&e.context?.open_message_id&&e.action?.tag==='button'){
    return {type,message_id:e.context.open_message_id,operator_id:owner,action_tag:e.action.tag,
      action_name:e.action.name,action_value:e.action.value,form_value:e.action.form_value,host:e.host};
  }
}
// Only a single object holds the app connection. Acknowledge after durable enqueue, before model I/O.
export class FeishuSocket{
 constructor(config,enqueue){
  this.config=config;this.enqueue=enqueue;this.parts=new Map();this.state='idle';this.last=0;
 }
 async ensure(){
  if(!this.config.secret){this.state='unconfigured';return}
  if(this.connecting)return this.connecting;
  if(this.ws&&this.ws.readyState===1&&Date.now()-this.last<this.interval*2+20000)return;
  this.connecting=this.open().catch(e=>{
    const reason=String(e?.message||'');
    const info=/redirect/i.test(reason)?'redirect':/signal/i.test(reason)?'signal':/fetch/i.test(reason)?'fetch':/timeout|aborted|timed out/i.test(reason)?'timeout':/reset|disconnected|closed|connection/i.test(reason)?'network':/illegal invocation/i.test(reason)?'invocation':/url/i.test(reason)?'url':/binaryType/i.test(reason)?'binary':/not implemented/i.test(reason)?'runtime':/script will never|canceled|cancelled/.test(reason)?'cancelled':'other';
    this.state='failed-'+this.step+'-'+(e?.name||'error')+'-'+info;
  }).finally(()=>{this.connecting=null});
  return this.connecting;
 }
 async open(){
  const {appId,secret}=this.config;
  this.state='connecting';this.step='endpoint';
  const res=await fetch('https://open.feishu.cn/callback/ws/endpoint',{method:'POST',redirect:'manual',
    headers:{'Content-Type':'application/json','locale':'zh'},body:JSON.stringify({AppID:appId,AppSecret:secret}),signal:AbortSignal.timeout(22000)});
  this.step='endpoint-'+res.status;
  const data=await res.json();
  if(data.code!==0||!data.data?.URL){this.state='rejected-'+Number(data.code);return}
  const address=new URL(data.data.URL);
  this.step='address';
  if(address.protocol!=='wss:'||!/(^|\.)(feishu\.cn|larksuite\.com)$/.test(address.hostname))throw Error('unexpected domain');
  const service=Number(address.searchParams.get('service_id'));
  if(!Number.isInteger(service))throw Error('service id');
  this.interval=Math.max(10,Number(data.data.ClientConfig?.PingInterval)||120)*1000;
  this.step='upgrade';
  address.protocol='https:';
  const r=await fetch(address.href,{headers:{Upgrade:'websocket'},redirect:'manual'});
  if(!r.webSocket){this.state='upgrade-'+r.status;return}
  const ws=r.webSocket;
  const old=this.ws;
  this.ws=ws;this.last=Date.now();this.parts.clear();clearTimeout(this.timer);
  if(old)try{old.close(1000)}catch{}
  const done=()=>{
    if(ws!==this.ws)return;
    this.ws=null;clearTimeout(this.timer);this.state='disconnected';
    this.timer=setTimeout(()=>this.ensure(),Math.max(5000,Number(data.data.ClientConfig?.ReconnectInterval||10)*1000));
  };
  this.step='accept';
  ws.binaryType='arraybuffer';ws.accept();
  ws.addEventListener('close',done);ws.addEventListener('error',done);
  ws.addEventListener('message',event=>{
    if(ws!==this.ws)return;
    try{
      this.last=Date.now();
      const f=decodeFrame(event.data);
      const type=header(f,'type');
      if(type==='pong'&&f.method===0){
        this.state='connected';
        if(f.payload.length){
          const v=JSON.parse(decoder.decode(f.payload));
          if(v.PingInterval>0)this.interval=v.PingInterval*1000;
        }
        return;
      }
      if(type!=='event'||f.method!==1)return;
      const body=this.assemble(f);
      if(!body)return;
      const scheduled=this.enqueue(body);
      ws.send(ackFrame(f,scheduled&&body.header?.event_type==='card.action.trigger'?'工作台已收到，请在私聊查看进度。':'',Date.now()-this.last));
    }catch{this.state='frame-error'}
  });
  this.state='connected';
  const ping=()=>{
    if(ws!==this.ws)return;
    try{ws.send(pingFrame(service));this.timer=setTimeout(ping,this.interval)}
    catch{done()}
  };
  ping();
 }
 assemble(f){
   const n=Number(header(f,'sum')||1),i=Number(header(f,'seq')||0);
   if(n===1)return JSON.parse(decoder.decode(f.payload));
   const id=header(f,'message_id');
   if(!id||!Number.isInteger(n)||!Number.isInteger(i)||n>64||n<1||i<0||i>=n)return;
   for(const [key,p] of this.parts)if(Date.now()-p.at>30000)this.parts.delete(key);
   const part=this.parts.get(id)||{at:Date.now(),list:new Map()};
   part.list.set(i,decoder.decode(f.payload));this.parts.set(id,part);
   if(part.list.size<n)return;
   this.parts.delete(id);
   return JSON.parse(Array.from({length:n},(_,j)=>part.list.get(j)).join(''));
 }
}
