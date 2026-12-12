import { createSwitchableLlm } from './llm/index.js';
import { readPushSettings } from './push.js';

export function userContext({ db, config, llm }, user) {
  const scoped = { ...config, user, push: config.pushEnabled ? readPushSettings(config, user) : {} };
  return { db: db.forUser(user), config: scoped, llm: llm.forUser(user), user };
}

export function userModels(config, llm, deps) {
  // 测试可显式注入无凭据的 fixture。真实连接始终由每个用户的配置单独创建。
  if (llm?.forUser) return llm;
  if (config.llm.provider === 'fixture' && llm?.name === 'fixture') {
    return createSwitchableLlm(config, { ...deps, fixtureLlm: llm });
  }
  return createSwitchableLlm(config, deps);
}
