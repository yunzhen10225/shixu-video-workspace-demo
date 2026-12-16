import test from 'node:test';
import assert from 'node:assert/strict';
import {makeLedger, balances} from '../lib/monthly-ledger.mjs';

const month = '2026-12';
const input = {id:'task-A', at:'2026-11-30T16:00:00Z', member:'test_007', service:'stage', model:'gemini'};
const connection = {url:'https://example.invalid', token:'local-fixture-only'};
function fakeRedis() {
  let data = null;
  const writes = [];
  const fetcher = async (url, request) => {
    assert.equal(url, connection.url);
    assert.equal(request.headers.Authorization, 'Bearer ' + connection.token);
    assert.equal(request.redirect, 'error');
    assert.equal(request.method, 'POST');
    assert(request.signal instanceof AbortSignal);
    const [op, arg, count, key, previous, next] = JSON.parse(request.body);
    if (op === 'GET') {
      assert.equal(arg, 'tests:ledger');
      const result = data;
      return {ok:true, json:async () => ({result})};
    }
    assert.equal(op, 'EVAL');
    assert.match(arg, /'GET'.*KEYS\[1\][\s\S]*~=[ ]*ARGV\[1\][\s\S]*'SET'.*KEYS\[1\].*ARGV\[2\]/);
    assert.equal(count, '1');
    assert.equal(key, 'tests:ledger');
    writes.push(next);
    const result = (data ?? '') === previous ? 1 : 0;
    if (result) data = next;
    return {ok:true, json:async () => ({result})};
  };
  const ledger = makeLedger({...connection, fetcher, namespace:'tests'});
  return {ledger, writes};
}
const service = {kind:'service', service:'stage', enabled:true, holdFen:30, points:4};
const member = {kind:'member', member:input.member, limit:8};
const bill = {kind:'bill', id:input.id, previous:null, costFen:15};
async function configured() {
  const testCase = fakeRedis();
  const {ledger} = testCase;
  await ledger.edit(month, {kind:'budget', budgetFen:60});
  await ledger.edit(month, service);
  await ledger.edit(month, member);
  return testCase;
}

test('没有预算时照常跟踪，设置预算后须配置正数预留，访客和管理员也受平台预算约束', async () => {
  const {ledger} = fakeRedis();
  const empty = await ledger.read(month);
  assert.deepEqual(Object.keys(empty.services), ['stage','score','frame']);
  assert.deepEqual(balances(empty), {paidFen:0, heldFen:0, remainingFen:null, pointsUsed:{}});
  await assert.rejects(ledger.reserve(month, input), {status:429});
  const guest = {...input, member:'guest'};
  const entry = await ledger.reserve(month, guest);
  assert.equal(entry.points, 0);
  assert.equal(entry.costFen, null);
  await ledger.finish(month, guest.id, {status:'cancelled'});
  await ledger.edit(month, {kind:'budget', budgetFen:30});
  await assert.rejects(ledger.reserve(month, {...guest, id:'B'}), /预留金额/);
  await ledger.edit(month, {...service, enabled:false});
  await assert.rejects(ledger.reserve(month, {...guest, id:'B'}), /暂停/);
  await ledger.edit(month, service);
  const admin = await ledger.reserve(month, {...guest, id:'C', member:'admin'});
  assert.equal(admin.points, 0);
  await assert.rejects(ledger.reserve(month, {...guest, id:'B'}), /预算不足/);
});

test('实付覆盖预留，账单必须带上一金额，完成与提交均不可重复，超预算仍可登记实付', async () => {
  const {ledger} = await configured();
  const entry = await ledger.reserve(month, {...input, costFen:1, status:'ok', points:0, private:'omit'});
  assert.deepEqual(entry, {...input, status:'reserved', costFen:null, points:4, holdFen:30, tokens:null, elapsedMs:null});
  await assert.rejects(ledger.reserve(month, input), {status:409});
  await assert.rejects(ledger.edit(month, bill), {status:409});
  await assert.rejects(ledger.edit(month, {...member, limit:2}), {status:400});
  await assert.rejects(ledger.edit(month, {kind:'budget', budgetFen:29}), {status:400});
  const row = await ledger.finish(month, input.id, {status:'ok', tokens:124, elapsedMs:63, model:'actual', costFen:0});
  assert.equal(row.costFen, null);
  assert.equal(row.model, 'actual');
  await assert.rejects(ledger.finish(month, input.id, {status:'ok'}), {status:409});
  assert.deepEqual(balances(await ledger.read(month)), {paidFen:0, heldFen:30, remainingFen:30, pointsUsed:{test_007:4}});
  const doc = await ledger.edit(month, bill);
  assert.deepEqual(balances(doc), {paidFen:15, heldFen:0, remainingFen:45, pointsUsed:{test_007:4}});
  await assert.rejects(ledger.edit(month, bill), {status:409});
  const corrected = await ledger.edit(month, {...bill, previous:15, costFen:65});
  assert.equal(balances(corrected).remainingFen, -5);
  await assert.rejects(ledger.reserve(month, {...input, id:'B'}), {status:429});
});

test('取消立即释放，错误或未知保留至核账，账单改正按提交时点数恢复', async () => {
  for (const status of ['cancelled','error','unknown']) {
    const {ledger} = await configured();
    await ledger.reserve(month, input);
    await ledger.finish(month, input.id, {status});
    const before = balances(await ledger.read(month));
    if (status === 'cancelled') {
      assert.equal(before.heldFen, 0);
      assert.equal(before.pointsUsed.test_007 ?? 0, 0);
      await assert.rejects(ledger.edit(month, bill), {status:409});
      continue;
    }
    assert.equal(before.heldFen, 30);
    assert.equal(before.pointsUsed.test_007, 4);
    await ledger.edit(month, {...service, points:8});
    const free = await ledger.edit(month, {...bill, costFen:0});
    assert.equal(balances(free).remainingFen, 60);
    assert.equal(free.entries[0].points, 0);
    const fixed = await ledger.edit(month, {...bill, previous:0});
    assert.equal(fixed.entries[0].points, 4);
    await assert.rejects(ledger.reserve(month, {...input, id:'B'}), /点数/);
  }
});

test('上海月份独立，预算和规则延续，跨月补账不影响新月，也不能跨月重复提交同一任务', async () => {
  const {ledger} = await configured();
  await ledger.reserve(month, input);
  await ledger.finish(month, input.id, {status:'ok'});
  const next = '2027-01';
  const jan = await ledger.read(next);
  assert.deepEqual(jan.entries, []);
  assert.equal(jan.budgetFen, 60);
  assert.equal(jan.members.test_007, 8);
  const at = '2026-12-31T16:00:00Z';
  await assert.rejects(ledger.reserve(next, {...input, at}), {status:409});
  await assert.rejects(ledger.reserve(month, {...input, at, id:'B'}), {status:400});
  const second = await ledger.reserve(next, {...input, at, id:'B'});
  assert.equal(second.points, 4);
  await ledger.edit(month, bill);
  assert.deepEqual((await ledger.read(next)).entries, [second]);
  assert.equal((await ledger.read(month)).entries[0].costFen, 15);
});

test('并发抢同一预算，只能成功一次，冲突不自动重提', async () => {
  const {ledger, writes} = await configured();
  await ledger.edit(month, {kind:'budget', budgetFen:30});
  const before = writes.length;
  const result = await Promise.allSettled([ledger.reserve(month, input), ledger.reserve(month, {...input, id:'B'})]);
  assert.equal(writes.length - before, 2);
  assert.equal(result.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(result.find(x => x.status === 'rejected').reason.status, 409);
  assert.equal((await ledger.read(month)).entries.length, 1);
});

test('拒绝异常金额、跨字段写入、保留成员编号与非法状态，拒绝时不写账本', async () => {
  const {ledger, writes} = await configured();
  const before = writes.length;
  for (const change of [
    null, {}, {kind:'budget', budgetFen:-1}, {kind:'budget', budgetFen:0.1},
    {...bill, costFen:2 ** 53}, {...member, limit:'2'}, {...member, member:'__proto__'},
    {...member, member:'guest'}, {...service, service:'constructor'}, {...service, enabled:1},
    {...service, holdFen:-1}, {...service, points:-2}, {...service, budgetFen:null}
  ]) await assert.rejects(ledger.edit(month, change), {status:400});
  await assert.rejects(ledger.read('2026-13'), {status:400});
  await assert.rejects(ledger.reserve(month, {...input, member:'bad name'}), {status:400});
  await assert.rejects(ledger.finish(month, input.id, {status:'reserved'}), {status:400});
  assert.equal(writes.length, before);
});

test('未使用 HTTPS 不发送凭证，网络、格式和授权错误不暴露敏感信息或重置原记录', async () => {
  let calls = 0;
  const fetcher = async () => {calls++; throw new Error(connection.token)};
  const local = makeLedger({...connection, url:'http://test.invalid', fetcher});
  await assert.rejects(local.read(month), {status:503});
  assert.equal(calls, 0);
  for (const response of [fetcher, async () => ({ok:false}), async () => ({ok:true, json:async () => ({error:connection.token})}),
    async () => ({ok:true, json:async () => ({result:'{}'})})]) {
    const ledger = makeLedger({...connection, fetcher:response});
    await assert.rejects(ledger.edit(month, member), e => e.status === 503 && !e.message.includes(connection.token));
  }
});
