import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export function userSecretsRoot(config, userId) {
  if (typeof userId !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(userId)) {
    throw new TypeError('用户目录标识无效');
  }
  return path.join(config.root, '.secrets', 'users', userId);
}

export function secretsRoot(config, user = config.user) {
  const root = path.join(config.root, '.secrets');
  const dir = user ? userSecretsRoot(config, user.id) : root;
  for (const parent of user ? [root, path.dirname(dir), dir] : [root]) {
    const stat = fs.lstatSync(parent, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) throw new Error('凭据目录无效');
  }
  return dir;
}

export function readSecret(file, invalidMessage) {
  try {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat) return null;
    if (!stat.isFile()) throw new Error();
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    // JSON 解析异常可能摘录文件正文。日志只保留本地提示。
    throw new Error(invalidMessage);
  }
}

export function readPublicLlmKey(config) {
  const file = path.join(secretsRoot({ root: config.root }), 'public-llm.json');
  const saved = readSecret(file, '公共筛选密钥文件无效');
  const key = typeof saved?.apiKey === 'string' ? saved.apiKey.trim() : '';
  return key || process.env.NIAN_PUBLIC_LLM_KEY?.trim() || '';
}

export function prepareSecretsDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(dir).isDirectory()) throw new Error('凭据目录无效');
  fs.chmodSync(dir, 0o700);
}

export function writeSecret(file, value) {
  prepareSecretsDir(path.dirname(file));
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

export const LEGACY_SECRETS = ['llm.json', 'llm-connections.json', 'push.json'];
