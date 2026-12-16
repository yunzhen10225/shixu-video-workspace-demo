import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

const valid = value => typeof value === 'string' && value.trim() !== '' && !value.includes('\0');
const validTime = value => Number.isSafeInteger(value) && value >= 0;
const digest = token => createHash('sha256').update(token).digest('hex');

function encode(value) {
  const json = JSON.stringify(value);
  if (json === undefined) throw new TypeError('请提供可保存的 JSON 数据。');
  return json;
}

// Callers supply conversation data only. Authentication stays in the Feishu CLI.
export function openPersonalLedger(filename) {
  const db = new DatabaseSync(filename, {timeout:5000});
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS personal_cards (
        token_digest TEXT PRIMARY KEY, owner TEXT NOT NULL, message_id TEXT NOT NULL,
        context TEXT NOT NULL, expires_at INTEGER NOT NULL, claimed_at INTEGER
      ) STRICT;
      CREATE TABLE IF NOT EXISTS personal_messages (
        owner TEXT NOT NULL, message_id TEXT NOT NULL, PRIMARY KEY (owner, message_id)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS personal_history (
        seq INTEGER PRIMARY KEY, owner TEXT NOT NULL, thread TEXT NOT NULL,
        at TEXT NOT NULL, step TEXT NOT NULL, detail TEXT NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS personal_thread ON personal_history(owner,thread,seq);
    `);
    const issue = db.prepare(`INSERT INTO personal_cards
      (token_digest,owner,message_id,context,expires_at) VALUES (?,?,?,?,?)
      ON CONFLICT(token_digest) DO NOTHING`);
    // Checking ownership and consuming the card must be a single database operation.
    const claim = db.prepare(`UPDATE personal_cards SET claimed_at=?
      WHERE token_digest=? AND owner=? AND message_id=? AND expires_at>? AND claimed_at IS NULL
      RETURNING context`);
    const accept = db.prepare(`INSERT INTO personal_messages (owner,message_id) VALUES (?,?)
      ON CONFLICT(owner,message_id) DO NOTHING`);
    const log = db.prepare('INSERT INTO personal_history (owner,thread,at,step,detail) VALUES (?,?,?,?,?)');
    const history = db.prepare('SELECT at,step,detail FROM personal_history WHERE owner=? AND thread=? ORDER BY seq');

    return {
      issue({owner,messageId,token,context,expiresAt}) {
        if (![owner,messageId,token].every(valid) || !validTime(expiresAt))
          throw new TypeError('请核对卡片接收人、消息编号、卡片标识和过期时间。');
        if (!issue.run(digest(token),owner,messageId,encode(context),expiresAt).changes)
          throw new Error('这张卡片已登记，不能重复使用卡片标识。');
      },
      claim({owner,messageId,token,now=Date.now()}) {
        if (![owner,messageId,token].every(valid) || !validTime(now)) return null;
        const row = claim.get(now,digest(token),owner,messageId,now);
        return row ? JSON.parse(row.context) : null;
      },
      acceptMessage({owner,messageId}) {
        return valid(owner) && valid(messageId) && accept.run(owner,messageId).changes === 1;
      },
      log({owner,thread,step,detail}) {
        if (![owner,thread,step].every(valid)) throw new TypeError('请提供接收人、会话编号和步骤。');
        log.run(owner,thread,new Date().toISOString(),step,encode(detail));
      },
      history(owner,thread) {
        if (!valid(owner) || !valid(thread)) return [];
        return history.all(owner,thread).map(({at,step,detail}) => ({at,step,detail:JSON.parse(detail)}));
      },
      close() { if (db.isOpen) db.close(); }
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
