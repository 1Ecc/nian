import { createSwitchableLlm } from './llm/index.js';
import { readPushSettings } from './push.js';

export function userContext({ db, config, llm }, user) {
  const scoped = { ...config, user, push: readPushSettings(config, user) };
  return { db: db.forUser(user), config: scoped, llm: llm.forUser(user), user };
}

export function userModels(config, llm, deps) {
  // 测试可显式注入无凭据的 fixture。真实连接始终由每个用户的配置单独创建。
  if (llm?.forUser) return llm;
  if (config.llm.provider === 'fixture' && llm?.name === 'fixture') {
    const models = createSwitchableLlm(config, deps);
    return { forUser(user) {
      const current = models.forUser(user);
      return {
        userId: user.id,
        get name() { return current.name === 'none' ? llm.name : current.name; },
        get live() { return current.name === 'none' ? llm.live : current.live; },
        json: req => current.name === 'none' ? llm.json(req) : current.json(req),
        reload: current.reload,
      };
    } };
  }
  return createSwitchableLlm(config, deps);
}
