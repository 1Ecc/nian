// 演示模式：地址带 ?demo=1 时加载种子数据、不请求后端（ADR-0009）。
export function isDemoMode(search = globalThis.location?.search || '') {
  return new URLSearchParams(search).get('demo') === '1';
}
