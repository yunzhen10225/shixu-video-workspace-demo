import {randomBytes,createHash} from 'node:crypto';
const digest=token=>createHash('sha256').update(token).digest('hex');
export function browserSessions(sql,now=Date.now) {
  sql.exec('CREATE TABLE IF NOT EXISTS sx_login (id TEXT PRIMARY KEY, code TEXT UNIQUE, expires INTEGER NOT NULL, ready INTEGER NOT NULL)');
  const first=(q,...args)=>[...sql.exec(q,...args)][0];
  return {
    create(){
      sql.exec('DELETE FROM sx_login WHERE expires<=?',now());
      if(first('SELECT COUNT(*) AS n FROM sx_login WHERE ready=0').n>=1000)return;
      const id=randomBytes(32).toString('hex');
      const code=randomBytes(6).toString('hex').toUpperCase();
      const expires=now()+300000;
      sql.exec('INSERT INTO sx_login VALUES(?,?,?,0)',digest(id),digest(code),expires);
      return {id,code,expires};
    },
    accept(code){
      if(!/^[0-9A-F]{12}$/.test(code))return false;
      return !!first('UPDATE sx_login SET code=NULL, ready=1,expires=? WHERE code=? AND ready=0 AND expires>? RETURNING id',
        now()+7*86400000,digest(code),now());
    },
    allowed(token){
      return typeof token==='string'&&/^[0-9a-f]{64}$/.test(token)&&!!first('SELECT ready FROM sx_login WHERE id=? AND expires>? AND ready=1',digest(token),now());
    },
    logout(token){if(token)sql.exec('DELETE FROM sx_login WHERE id=?',digest(token))}
  };
}
