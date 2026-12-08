import { createHash } from 'node:crypto';
import { hostname, homedir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import path from 'node:path';
import { createSubscriptionLlm } from '../server/llm/subscription-cli.js';
import { readSecret, writeSecret } from '../server/secrets.js';

const USAGE = '用法：npm run device -- [站点地址] [--login]';

async function main() {
  const args = process.argv.slice(2);
  const sites = args.filter(arg => !arg.startsWith('--'));
  const flags = new Set(args.filter(arg => arg.startsWith('--')));
  if (sites.length > 1 || [...flags].some(flag => flag !== '--login')) throw new Error(USAGE);
  const url = new URL(sites[0] ?? 'http://localhost:4180');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
    !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) {
    throw new Error('请输入 Nian 的站点地址。远程站点须使用 HTTPS。');
  }
  const store = path.join(homedir(), '.nian', 'devices', createHash('sha256').update(url.origin).digest('hex') + '.json');
  let token = readSecret(store, '本机设备凭据损坏')?.token;

  async function send(action, body = {}) {
    const signed = !['authorize', 'token'].includes(action);
    const res = await fetch(new URL('/api/model-device/' + action, url), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
      headers: { 'Content-Type': 'application/json', ...(signed && { Authorization: 'Bearer ' + token }) },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'Nian 返回 ' + res.status), { status: res.status, code: data.error });
    return data;
  }

  // 设备授权：终端显示短码，本人在网页上允许后领取设备令牌。
  async function authorize() {
    const grant = await send('authorize', { name: hostname() });
    console.log([
      '',
      '这台电脑需要在 Nian 网页上授权一次。',
      '',
      `  授权码：${grant.userCode}`,
      `  打开：  ${grant.verificationUriComplete}`,
      '',
      `登录后核对授权码与电脑名「${hostname()}」，点「允许」。授权码 ${Math.round(grant.expiresIn / 60)} 分钟内有效。`,
      '正在等待网页确认…',
    ].join('\n'));
    let interval = grant.interval;
    const deadline = Date.now() + grant.expiresIn * 1000;
    for (;;) {
      await wait(interval * 1000);
      try {
        return (await send('token', { deviceCode: grant.deviceCode })).token;
      } catch (err) {
        if (err.code === 'authorization_pending') continue;
        if (err.code === 'slow_down') { interval += 5; continue; }
        if (err.code === 'access_denied') throw new Error('网页上拒绝了这次授权。');
        if (err.code === 'expired_token') throw new Error('授权码已过期，请重新运行 npm run device。');
        if (err.status || Date.now() > deadline) throw err;
        console.error('暂时连不上 Nian，将重试。', err.message);
      }
    }
  }

  if (!token || flags.has('--login')) {
    token = await authorize();
    writeSecret(store, { token });
    console.log('授权成功，凭据已保存在本机。');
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
      if (err.status === 401) throw new Error(`设备授权已失效，请运行 npm run device -- ${url.origin} --login 重新授权。`);
      console.error('与 Nian 的连接中断，将重试。', err.message);
      await wait(5000);
    }
    await wait(2000);
  }
}

main().catch(err => { console.error(err.message); process.exitCode = 1; });
