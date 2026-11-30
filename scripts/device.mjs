import { createHash } from 'node:crypto';
import { hostname, homedir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { createSubscriptionLlm } from '../server/llm/subscription-cli.js';
import { readSecret, writeSecret } from '../server/secrets.js';

async function main() {
  const [site = 'http://localhost:4180', option] = process.argv.slice(2);
  const url = new URL(site);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
    !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) {
    throw new Error('请输入 Nian 的站点地址。远程站点须使用 HTTPS。');
  }
  if (option && option !== '--pair') throw new Error('可用参数为 --pair');
  const store = path.join(homedir(), '.nian', 'devices', createHash('sha256').update(url.origin).digest('hex') + '.json');
  let token = readSecret(store, '本机设备凭据损坏')?.token;

  async function send(action, body = {}) {
    const res = await fetch(new URL('/api/model-device/' + action, url), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
      headers: { 'Content-Type': 'application/json', ...(action !== 'pair' && { Authorization: 'Bearer ' + token }) },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw Object.assign(new Error('Nian 返回 ' + res.status), { status: res.status });
    return res.json();
  }

  if (!token || option === '--pair') {
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    let code;
    try { code = (await terminal.question('粘贴 Nian「模型连接」中的一次性设备配对码：')).trim(); }
    finally { terminal.close(); }
    ({ token } = await send('pair', { code, name: hostname() }));
    writeSecret(store, { token });
  }

  const adapters = new Map(['cli', 'codex'].map(provider => [provider, createSubscriptionLlm({ llm: { provider } })]));
  console.log('正在连接 ' + url.origin + '。保持此终端运行即可接收模型任务。');
  for (;;) {
    try {
      const { task } = await send('poll');
      if (task) {
        let result;
        try {
          const adapter = adapters.get(task.provider);
          if (!adapter) throw new Error('未知模型适配器');
          const { data } = await adapter.json(task.request);
          result = { id: task.id, ok: true, data };
        } catch (err) {
          console.error(err.message);
          result = { id: task.id, ok: false };
        }
        await send('result', result);
      }
    } catch (err) {
      if (err.status === 401) throw new Error('设备授权已失效，请用 --pair 重新配对。');
      console.error('与 Nian 的连接中断，将重试。', err.message);
      await wait(5000);
    }
    await wait(2000);
  }
}

main().catch(err => { console.error(err.message); process.exitCode = 1; });
