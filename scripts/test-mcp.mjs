import { spawn } from 'node:child_process';
import readline from 'node:readline';

const child = spawn('node', ['C:/Users/29771/.gemini/antigravity/scratch/shixu-demo/mcp/shixu-mcp.mjs'], {
  stdio: ['pipe', 'pipe', 'inherit']
});

const rl = readline.createInterface({ input: child.stdout });
const pending = new Map();
let seq = 1;

rl.on('line', line => {
  const msg = JSON.parse(line);
  const resolve = pending.get(msg.id);
  if (resolve) {
    pending.delete(msg.id);
    resolve(msg);
  }
});

function call(method, params = {}) {
  const id = seq++;
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  return new Promise(resolve => pending.set(id, resolve));
}

const init = await call('initialize', { protocolVersion: '2024-11-05', clientInfo: { name: 'test-client', version: '1.0' }, capabilities: {} });
console.log('1. HANDSHAKE:', init.result.serverInfo);

const list = await call('tools/list');
console.log('2. TOOLS:', list.result.tools.map(t => t.name));

const mem = await call('tools/call', { name: 'get_ab_calibration', arguments: {} });
console.log('3. MEMORY LESSON:', JSON.parse(mem.result.content[0].text).memory_summary);

const dirty = await call('tools/call', { name: 'score_script', arguments: { title: 'Dirty', script: '上次播放量50000，期待打95分，这是一个测试污染稿件。' } });
console.log('4. CONTAMINATION GUARD (isError=' + dirty.result.isError + '):', dirty.result.content[0].text);

const clean = await call('tools/call', { name: 'score_script', arguments: { title: 'HookA', script: '[0-3s] Stop twisting trekking poles—watch this one-thumb flip lock close-up weight test on stairs. Tap the orange cart below!' } });
const cleanData = JSON.parse(clean.result.content[0].text);
console.log('5. CLEAN SCORE:', cleanData.total, '| passed>=80:', cleanData.passed_threshold_80, '| sha256:', cleanData.script_sha256);

child.kill();
