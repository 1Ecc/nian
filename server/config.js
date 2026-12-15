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

function quota(value, fallback) {
  const n = Number(value);
  return value?.trim() && Number.isSafeInteger(n) && n >= 0 ? n : fallback;
}

function concurrency(value, fallback) {
  const n = Number(value);
  return value?.trim() && Number.isInteger(n) ? Math.min(8, Math.max(1, n)) : fallback;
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
  const publicUrls = (env.NIAN_PUBLIC_URL ?? '').split(',').map(url => url.trim().replace(/\/$/, '')).filter(Boolean);
  const xBridge = env.NIAN_X_BRIDGE?.trim();
  if (xBridge === 'twitterapi') console.warn('NIAN_X_BRIDGE=twitterapi 已停用，按 off 处理');
  const publicDailyTokens = Number(env.NIAN_PUBLIC_LLM_DAILY_TOKENS?.trim() || 400000);
  return {
    root,
    registrationOpen: env.NIAN_REGISTRATION_OPEN !== '0',
    requireAuthProof: env.NIAN_AUTH_PROOF === '1',
    allowRemote: ['1', 'true'].includes(env.NIAN_ALLOW_REMOTE),
    trustProxy: ['1', 'true'].includes(env.NIAN_TRUST_PROXY),
    publicUrls,
    host: env.NIAN_HOST || '127.0.0.1',
    port: Number(env.NIAN_PORT || 4180),
    dataDir: path.resolve(root, env.NIAN_DATA_DIR || 'data'),
    // 交流群二维码不进仓库，运行时从数据目录读取（或用 NIAN_GROUP_QR 指定文件）。
    groupQr: path.resolve(root, env.NIAN_GROUP_QR?.trim() || path.join(env.NIAN_DATA_DIR || 'data', 'public', 'wechat-qr.png')),
    webDir: path.join(root, 'web'),
    aihotSocksProxy: env.NIAN_AIHOT_SOCKS_PROXY || '',
    // X 订阅桥：默认走免费的 fxtwitter；付费接口不再接入（旧的 twitterapi 按 off 处理）。
    xBridge: !xBridge ? 'fxtwitter' : ['fxtwitter', 'rsshub', 'off'].includes(xBridge) ? xBridge : 'off',
    fxtwitterBase: env.NIAN_FXTWITTER_BASE?.trim().replace(/\/+$/, '') || 'https://api.fxtwitter.com',
    // 丢给小念读链接的兜底：Jina Reader（免费、有频率限制）。
    jinaReader: env.NIAN_JINA_READER?.trim() !== 'off',
    // 用户接入或检查模型 Key 时按需从 models.dev 刷新模型目录。
    catalogRefresh: env.NIAN_CATALOG_REFRESH?.trim() !== 'off',
    jinaKey: env.NIAN_JINA_KEY?.trim() || '',
    wechatRssBase: env.NIAN_WECHAT_RSS_BASE?.trim().replace(/\/+$/, '') || '',
    tz: env.NIAN_TZ || 'Asia/Shanghai',
    publicAt: /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(env.NIAN_PUBLIC_AT ?? '') ? env.NIAN_PUBLIC_AT : '06:00',
    publicLlm: {
      baseUrl: env.NIAN_PUBLIC_LLM_BASE?.trim() || 'https://api.deepseek.com',
      model: env.NIAN_PUBLIC_LLM_MODEL?.trim() || 'deepseek-flash',
      dailyTokens: Number.isSafeInteger(publicDailyTokens) && publicDailyTokens >= 0 ? publicDailyTokens : 400000,
    },
    // 对外可访问的地址，写进推送消息里的链接。
    publicUrl: publicUrls[0] || `http://localhost:${env.NIAN_PORT || 4180}`,
    // 每天最多 3 张卡。产品定义里写死的上限，不做成配置项。
    maxCards: 3,
    // 送进模型的候选条数上限。超出的按来源评分截掉，并在信号页写明。
    siftLimit: Number(env.NIAN_SIFT_LIMIT || 220),
    // 单次归并请求的条数与字符预算，避免单批过长触发截断或结构失效。
    siftBatchSize: Number(env.NIAN_SIFT_BATCH_SIZE || 50),
    siftBatchChars: Number(env.NIAN_SIFT_BATCH_CHARS || 16000),
    siftConcurrency: concurrency(env.NIAN_SIFT_CONCURRENCY, 3),
    // 来源自带评分（目前只有 AIHOT）低于这个数的不送模型。
    weakScore: Number(env.NIAN_WEAK_SCORE || 45),
    llm: {
      // anthropic：调 Claude API；manual：把请求写到文件，等人放回结果（验证用）；none：只刷不写卡。
      // 只有用户显式配置才启用，不能因宿主机有开发密钥就自动承担写卡成本。
      provider: env.NIAN_LLM || 'none',
      apiKey: '',
      baseUrl: '',
      siftModel: env.NIAN_MODEL_SIFT || 'claude-opus-5-5',
      translateModel: env.NIAN_MODEL_TRANSLATE || 'claude-opus-5-5',
      // 模型因安全策略拒答时，由服务端换模型重跑。设为 off 关闭。
      fallbacks: env.NIAN_LLM_FALLBACKS || 'default',
    },
    userDailyTokens: quota(env.NIAN_USER_DAILY_TOKENS, 45000),
    firstRoundTokens: quota(env.NIAN_FIRST_ROUND_TOKENS, 60000),
    firstRoundDaily: quota(env.NIAN_FIRST_ROUND_DAILY, 50),
    signalCacheSize: quota(env.NIAN_SIGNAL_CACHE_SIZE, 500),
    signalCacheTtlMs: quota(env.NIAN_SIGNAL_CACHE_TTL_MS, 600000),
    pushEnabled: env.NIAN_PUSH === 'on',
    push: {
      serverchanKey: env.NIAN_SERVERCHAN_KEY ?? '',
      wecomWebhook: env.NIAN_WECOM_WEBHOOK ?? '',
    },
    scheduler: env.NIAN_SCHEDULER !== 'off',
    schedulerConcurrency: concurrency(env.NIAN_SCHEDULER_CONCURRENCY, 2),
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
