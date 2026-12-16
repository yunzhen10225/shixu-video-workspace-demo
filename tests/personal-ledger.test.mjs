import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmdirSync, unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Worker, parentPort, workerData} from 'node:worker_threads';
import {once} from 'node:events';
import {openPersonalLedger} from '../companion/personal-ledger.mjs';

const owner = 'ou_owner';
const card = {owner, messageId:'om_orig', token:'test-only-opaque-card-identifier', expiresAt:2000,
  context:{round:2, notes:['核对发布记录',null,false,0]}};

function temporaryFile(t, close) {
  const dir = mkdtempSync(join(tmpdir(),'shixu-feishu-'));
  const path = join(dir,'session.db');
  t.after(() => { close?.(); unlinkSync(path); rmdirSync(dir); });
  return path;
}

if (workerData?.personalLedgerFile) {
  const db = openPersonalLedger(workerData.personalLedgerFile);
  parentPort.once('message', () => {
    try {
      parentPort.postMessage([db.claim({...card,now:1000}), db.acceptMessage(card)]);
    } finally {
      db.close();
    }
  });
  parentPort.postMessage('ready');
} else {
  test('卡片校验接收人、原消息和失效时间，错误操作不占用机会', t => {
    const db = openPersonalLedger(':memory:');
    t.after(() => db.close());
    db.issue(card);
    assert.throws(() => db.issue({...card,owner:'ou_other',context:'偷换'}), /重复/);
    for (const change of [{owner:'ou_other'},{messageId:'om_other'},{token:'unknown'},{now:NaN},{now:2000}]) {
      assert.equal(db.claim({...card,now:1000,...change}),null);
    }
    assert.deepEqual(db.claim({...card,now:1999}),card.context);
    assert.equal(db.claim({...card,now:1999}),null);
    assert.throws(() => db.issue(card),/重复/);
    db.issue({...card,token:'expired',expiresAt:Date.now()-1});
    assert.equal(db.claim({...card,token:'expired'}),null);
    assert.equal(db.acceptMessage({owner:'',messageId:'om'}),false);
  });

  test('重启后卡片和消息仍去重，历史按接收人与会话分开，原始卡片标识不落盘', t => {
    let db;
    const file = temporaryFile(t, () => db?.close());
    db = openPersonalLedger(file);
    db.issue(card);
    assert.equal(db.acceptMessage(card),true);
    db.log({owner,thread:'a',step:'收到问题',detail:card.context});
    db.log({owner,thread:'b',step:'另一轮',detail:[1]});
    db.log({owner:'ou_other',thread:'a',step:'另一个人',detail:null});
    db.close();
    assert.equal(readFileSync(file).includes(card.token),false);
    db = openPersonalLedger(file);
    assert.equal(db.acceptMessage(card),false);
    assert.equal(db.acceptMessage({...card,owner:'ou_other'}),true);
    assert.deepEqual(db.claim({...card,now:1000}),card.context);
    db.log({owner,thread:'a',step:'返回结果',detail:'完成'});
    db.close();
    db = openPersonalLedger(file);
    assert.equal(db.claim({...card,now:1100}),null);
    const entries = db.history(owner,'a');
    assert.deepEqual(entries.map(({step,detail})=>[step,detail]),[['收到问题',card.context],['返回结果','完成']]);
    assert(entries.every(r=> Number.isFinite(Date.parse(r.at))));
    assert.equal(db.history('ou_other','a')[0].detail,null);
    assert.deepEqual(db.history(owner,'b')[0].detail,[1]);
    assert.deepEqual(db.history('unknown','a'),[]);
  });

  test('两个独立连接并发领取卡片和私聊消息时分别只有一个成功', async t => {
    const file = temporaryFile(t);
    const db = openPersonalLedger(file);
    try { db.issue(card); } finally { db.close(); }
    const clients = [1,2].map(() => new Worker(new URL(import.meta.url),{workerData:{personalLedgerFile:file}}));
    try {
      await Promise.all(clients.map(c=>once(c,'message')));
      const replies = clients.map(c=>once(c,'message'));
      const exits = clients.map(c=>once(c,'exit'));
      clients.forEach(c=>c.postMessage('claim'));
      const results = (await Promise.all(replies)).map(([response])=>response);
      await Promise.all(exits);
      assert.deepEqual(results.map(([data])=>data).filter(v=>v!==null),[card.context]);
      assert.deepEqual(results.map(([,accepted])=>accepted).sort(),[false,true]);
    } finally { await Promise.all(clients.map(c=>c.terminate())); }
  });
}
