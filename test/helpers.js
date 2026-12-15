// 测试用的公共件：内存数据库、固定配置、一份够用的档案。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import { createHash, randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { after } from 'node:test';
import { createServer as httpServer } from '../server/index.js';
import { createApi as apiHandler } from '../server/api.js';
import { writeSecret, userSecretsRoot } from '../server/secrets.js';
import { openDb } from '../server/db.js';
import { loadConfig, ROOT } from '../server/config.js';
import { seedSources } from '../server/pipeline/run.js';

const TEST_SALT = randomBytes(16);
const TEST_PASSWORD = `scrypt:${TEST_SALT.toString('hex')}:${scryptSync('test-password', TEST_SALT, 64).toString('hex')}`;
export const TEST_USER = { id: 'test-owner', role: 'owner', username: 'test-owner', displayName: '测试管理员' };
const databaseCookies = new WeakMap();
const serverCookies = new WeakMap();

export function testOwner(database) {
  const user = TEST_USER;
  const now = new Date().toISOString();
  database.run(`INSERT OR IGNORE INTO users (id,username,display_name,role,password_hash,created_at)
    VALUES (?,?,?,?,?,?)`, user.id, user.username, user.displayName, user.role, TEST_PASSWORD, now);
  const token = randomBytes(32).toString('base64url');
  database.run(`INSERT INTO sessions(id,user_id,token_hash,created_at,last_seen_at,expires_at)
    VALUES (?,?,?,?,?,?)`, randomUUID(), user.id, createHash('sha256').update(token).digest('hex'),
  now, now, new Date(Date.now() + 86400000).toISOString());
  databaseCookies.set(database.raw, `nian_session=${token}`);
  return database.forUser(user);
}

export function createServer(options) {
  const server = httpServer(options);
  serverCookies.set(server, databaseCookies.get(options.db.raw));
  return server;
}

export function createApi(options) {
  const handler = apiHandler(options);
  return (method, url, query, body) => handler(method, url, query, body, { user: options.db.user });
}

export function setup(overrides = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nian-test-'));
  after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const config = { ...loadConfig({ root: dataDir, webDir: path.join(ROOT, 'web') }), dataDir,
    llm: { provider: 'fixture', siftModel: 'm', translateModel: 'm', fallbacks: 'off' },
    push: { serverchanKey: '', wecomWebhook: '' }, catalogRefresh: false, ...overrides };
  const db = testOwner(openDb(':memory:'));
  if (overrides.push) writeSecret(path.join(userSecretsRoot(config, db.userId), 'push.json'), overrides.push);
  // 测试不联网：默认信号源写进去再全部关掉，条目由各个测试自己塞。
  seedSources(db);
  db.run('UPDATE sources SET enabled = 0');
  db.kvSet('profile', { confirmed: true, goals: ['副业：做内容'], hours: 6, budget: 300, pushTime: '08:00', have: ['会写代码'], wont: [], learned: [] });
  return { db, config };
}

/** 直接走服务的 HTTP 请求处理器，便于在禁止监听端口的环境测试。 */
export function requestInProcess(server, url, { method = 'GET', headers, body, encrypted = false } = {}) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(body)]), {
    method, url, socket: { encrypted }, headers: { host: 'localhost:4180', cookie: serverCookies.get(server), ...Object.fromEntries(new Headers(headers)) },
  });
  return new Promise((resolve, reject) => {
    const chunks = [];
    const res = new Writable({ write(chunk, _encoding, done) { chunks.push(chunk); done(); } });
    let status;
    let responseHeaders;
    res.writeHead = (code, values) => { status = code; responseHeaders = values; };
    res.on('error', reject);
    res.on('finish', () => resolve(new Response(status === 304 ? null : Buffer.concat(chunks), { status, headers: responseHeaders })));
    server.emit('request', req, res);
  });
}

// 互不相似的标题，免得被近似重复的规则折叠掉。
const TOPICS = ['独立游戏上架', '漫剧分账账本', '电视协议逆向', '开源图像模型', '语音笔记转写', '本地量化推理', '机票代订限制', '车机语音助手', '文档字段抽取', '整站多语翻译',
  '沙箱并行开发', '表单原生渲染', '短视频换角色', '编码智能体测试', '增长渠道复盘', '产研岗位合并', '播客切片发布', '手写字体生成', '野火蔓延地图', '冠脉造影教学',
  '象棋涂鸦界面', '电磁场可视化', '太空探索小品', '录像带房间', '儿童绘本印刷', '头像小程序', '资讯公众号', '短剧制作成本', '商家客服部署', '设备控制面板'];
export const item = (n, extra = {}) => ({ extId: `e${n}`, url: `https://example.com/p/${n}`, title: `${TOPICS[n % TOPICS.length]}和${TOPICS[(Math.floor(n / 30) * 13 + n * 7 + 3) % TOPICS.length]}`, summary: `摘要 ${n}`, author: '测试源', publishedAt: '2026-11-12T01:00:00.000Z', score: 80, ...extra });

/** 把一批条目直接塞进某一天，省掉抓取。 */
export function seedItems(db, day, items, sourceId = 'aihot', ownerId = null) {
  for (const it of items) {
    db.run(
      'INSERT INTO items (id, source_id, url, title, summary, author, published_at, fetched_at, day, score, owner_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      `${sourceId}:${it.extId}`, sourceId, it.url, it.title, it.summary, it.author, it.publishedAt, '2026-11-12T02:00:00.000Z', day, it.score, ownerId,
    );
  }
}

export function seedPrivateItems(db, day, items, sourceId = `private-${db.userId}`) {
  seedItems(db, day, items, sourceId, db.userId);
  return sourceId;
}

export const cardDraft = (shiftKey, extra = {}) => ({
  slot: 'main', waitId: '', ambitionType: 'altitude', cheaper: '',
  shiftKey, goal: '副业 · 内容', flag: '', title: `做一件事 ${shiftKey}`, hook: '发生了一件事。', cost: '一个周末', suggest: 'try', suggestWhy: '投入小。',
  shift: '以前不行，现在行了。', yoursTitle: '你的版本', yours: '照着做。', fitTitle: '为什么是你', fit: ['你有 6 小时'],
  test: { title: '最便宜的验证', days: 7, steps: ['第一步', '第二步', '第三步'], pass: '有 10 个人看', stop: '做了 8 小时还不行就停' },
  against: ['有风险'], waitFor: '出现更多案例', signals: [1], ...extra,
});
