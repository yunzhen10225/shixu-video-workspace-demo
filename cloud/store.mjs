import {createHash,randomUUID} from 'node:crypto';

const iso=()=>new Date().toISOString();
const valid=s=>typeof s==='string'&&s.trim()!==''&&!s.includes('\0');
const validTime=t=>Number.isSafeInteger(t)&&t>=0;
const digest=token=>createHash('sha256').update(token).digest('hex');
function encode(value){
  const raw=JSON.stringify(value);
  if(raw===undefined)throw new TypeError('请提供可保存的 JSON 数据。');
  return raw;
}

// The caller chooses a separate Durable Object for each workspace owner.
export function cloudStore(sql){
  sql.exec(`CREATE TABLE IF NOT EXISTS sx_agent_records (
    kind TEXT NOT NULL, id TEXT NOT NULL, work_id TEXT, created_at TEXT NOT NULL,
    data TEXT NOT NULL, PRIMARY KEY(kind,id)
  )`);
  sql.exec('CREATE INDEX IF NOT EXISTS sx_agent_work ON sx_agent_records(kind,work_id,created_at)');
  sql.exec(`CREATE TABLE IF NOT EXISTS sx_agent_cards (
    token_digest TEXT PRIMARY KEY, owner TEXT NOT NULL, message_id TEXT NOT NULL,
    context TEXT NOT NULL, expires_at INTEGER NOT NULL, claimed_at INTEGER
  )`);
  sql.exec(`CREATE TABLE IF NOT EXISTS sx_agent_messages (
    owner TEXT NOT NULL, message_id TEXT NOT NULL, PRIMARY KEY(owner,message_id)
  )`);
  sql.exec(`CREATE TABLE IF NOT EXISTS sx_agent_history (
    seq INTEGER PRIMARY KEY, owner TEXT NOT NULL, thread TEXT NOT NULL,
    at TEXT NOT NULL, step TEXT NOT NULL, detail TEXT NOT NULL
  )`);
  sql.exec('CREATE INDEX IF NOT EXISTS sx_agent_thread ON sx_agent_history(owner,thread,seq)');

  const first=(query,...args)=>[...sql.exec(query,...args)][0];
  const rows=(query,...args)=>Array.from(sql.exec(query,...args),row=>JSON.parse(row.data));
  function get(kind,id){
    const row=first('SELECT data FROM sx_agent_records WHERE kind=? AND id=?',kind,String(id));
    return row?JSON.parse(row.data):null;
  }
  function all(kind){
    return rows('SELECT data FROM sx_agent_records WHERE kind=? ORDER BY created_at DESC,rowid DESC',kind);
  }
  function save(kind,item){
    if(!valid(kind)||!valid(item?.id))throw new TypeError('请提供记录类型和编号。');
    item.updated_at=iso();
    item.created_at ||= first('SELECT created_at FROM sx_agent_records WHERE kind=? AND id=?',kind,item.id)?.created_at || item.updated_at;
    sql.exec(`INSERT INTO sx_agent_records(kind,id,work_id,created_at,data) VALUES (?,?,?,?,?)
      ON CONFLICT(kind,id) DO UPDATE SET work_id=excluded.work_id,created_at=excluded.created_at,data=excluded.data`,
      kind,item.id,item.workId??null,item.created_at,encode(item));
    return item;
  }
  const ops={
    get,all,save,
    work(id){
      const work=get('work',id);
      if(!work)throw Error('找不到这件作品。');
      return work;
    },
    createWork(input){
      return save('work',{...input,id:'work-'+randomUUID(),revision:1,status:'draft'});
    },
    results(id){
      return id?rows(`SELECT data FROM sx_agent_records WHERE kind='result' AND work_id=?
        ORDER BY created_at DESC,rowid DESC`,id):all('result');
    },
    audit(type,detail){
      return save('activity',{id:'event-'+randomUUID(),type,detail});
    }
  };
  const ledger={
    issue({owner,messageId,token,context,expiresAt}){
      if(![owner,messageId,token].every(valid)||!validTime(expiresAt))
        throw new TypeError('请核对卡片接收人、消息编号、卡片标识和过期时间。');
      const added=first(`INSERT INTO sx_agent_cards(token_digest,owner,message_id,context,expires_at)
        VALUES (?,?,?,?,?) ON CONFLICT(token_digest) DO NOTHING RETURNING 1 AS added`,
        digest(token),owner,messageId,encode(context),expiresAt);
      if(!added)throw Error('这张卡片已登记，不能重复使用卡片标识。');
    },
    claim({owner,messageId,token,now=Date.now()}){
      if(![owner,messageId,token].every(valid)||!validTime(now))return null;
      // The original card and its owner must match in the same statement that consumes it.
      const row=first(`UPDATE sx_agent_cards SET claimed_at=?
        WHERE token_digest=? AND owner=? AND message_id=? AND expires_at>? AND claimed_at IS NULL
        RETURNING context`,now,digest(token),owner,messageId,now);
      return row?JSON.parse(row.context):null;
    },
    acceptMessage({owner,messageId}){
      return valid(owner)&&valid(messageId)&&!!first(`INSERT INTO sx_agent_messages(owner,message_id)
        VALUES (?,?) ON CONFLICT(owner,message_id) DO NOTHING RETURNING 1 AS added`,owner,messageId);
    },
    log({owner,thread,step,detail}){
      if(![owner,thread,step].every(valid))throw new TypeError('请提供接收人、会话编号和步骤。');
      sql.exec('INSERT INTO sx_agent_history(owner,thread,at,step,detail) VALUES (?,?,?,?,?)',
        owner,thread,iso(),step,encode(detail));
    },
    history(owner,thread){
      if(!valid(owner)||!valid(thread))return [];
      return Array.from(sql.exec('SELECT at,step,detail FROM sx_agent_history WHERE owner=? AND thread=? ORDER BY seq',
        owner,thread),({at,step,detail})=>({at,step,detail:JSON.parse(detail)}));
    },
    close(){} // Storage lifetime is managed by the Durable Object.
  };
  return {ops,ledger};
}
