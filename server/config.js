// 配置：环境变量优先，其次是 .secrets/*.env（不进 Git）。密钥只读取，不打印。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 把这些文件里的 KEY=VALUE 读进 process.env，已有的环境变量不覆盖。
function loadEnvFiles(files) {
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!m || line.trim().startsWith('#')) continue;
      const value = m[2].replace(/^(['"])(.*)\1$/, '$2');
      if (process.env[m[1]] === undefined && value) process.env[m[1]] = value;
    }
  }
}

export function loadConfig(overrides = {}) {
  // 两处都不进 Git：.secrets/*.env 放密钥，根目录的 .env 放本机的运行设置。
  const root = overrides.root ?? ROOT;
  const secrets = path.join(root, '.secrets');
  loadEnvFiles([
    ...(fs.existsSync(secrets) ? fs.readdirSync(secrets).filter((n) => n.endsWith('.env')).map((n) => path.join(secrets, n)) : []),
    path.join(root, '.env'),
  ]);
  const env = process.env;
  const publicUrls = (env.PAIBAN_PUBLIC_URL ?? '').split(',').map(url => url.trim().replace(/\/$/, '')).filter(Boolean);
  return {
    root,
    allowRemote: ['1', 'true'].includes(env.PAIBAN_ALLOW_REMOTE),
    trustProxy: ['1', 'true'].includes(env.PAIBAN_TRUST_PROXY),
    publicUrls,
    host: env.PAIBAN_HOST || '127.0.0.1',
    port: Number(env.PAIBAN_PORT || 4180),
    dataDir: path.resolve(root, env.PAIBAN_DATA_DIR || 'data'),
    webDir: path.join(root, 'web'),
    tz: env.PAIBAN_TZ || 'Asia/Shanghai',
    // 对外可访问的地址，写进推送消息里的链接。
    publicUrl: publicUrls[0] || `http://localhost:${env.PAIBAN_PORT || 4180}`,
    // 每天最多 3 张卡。产品定义里写死的上限，不做成配置项。
    maxCards: 3,
    // 送进模型的候选条数上限。超出的按来源评分截掉，并在信号页写明。
    siftLimit: Number(env.PAIBAN_SIFT_LIMIT || 220),
    // 来源自带评分（目前只有 AIHOT）低于这个数的不送模型。
    weakScore: Number(env.PAIBAN_WEAK_SCORE || 45),
    llm: {
      // anthropic：调 Claude API；manual：把请求写到文件，等人放回结果（验证用）；none：只刷不写卡。
      // 只有用户显式配置才启用，不能因宿主机有开发密钥就自动承担写卡成本。
      provider: env.PAIBAN_LLM || 'none',
      apiKey: '',
      baseUrl: '',
      cliCommand: '',
      siftModel: env.PAIBAN_MODEL_SIFT || 'claude-opus-5-5',
      translateModel: env.PAIBAN_MODEL_TRANSLATE || 'claude-opus-5-5',
      // 模型因安全策略拒答时，由服务端换模型重跑。设为 off 关闭。
      fallbacks: env.PAIBAN_LLM_FALLBACKS || 'default',
    },
    push: {
      serverchanKey: env.PAIBAN_SERVERCHAN_KEY ?? '',
      wecomWebhook: env.PAIBAN_WECOM_WEBHOOK ?? '',
    },
    scheduler: env.PAIBAN_SCHEDULER !== 'off',
    ...overrides,
  };
}

export function requestHost(req, config) {
  return (config.trustProxy && req.headers['x-forwarded-host']) || req.headers.host;
}

export function requestProtocol(req, config) {
  if (req.socket?.encrypted || config.trustProxy && req.headers['x-forwarded-proto'] === 'https') return 'https';
  return 'http';
}
