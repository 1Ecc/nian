// 模型与连接分别存储。连接通过 modelIds 引用模型，不把模型名当成服务商。
export function buildModels(connectionId, providerId, input) {
  const translate = String(input.translateModel || '').trim();
  const sift = String(input.siftModel || '').trim() || translate;
  if ([translate, sift].some((name) => name.length > 160 || /[\r\n\0]/.test(name))) throw new Error('模型名称格式不正确');
  if (input.mode === 'byok' && !translate) throw new Error('请填写写卡使用的模型名称');
  return [
    { id: `${connectionId}-sift`, providerId, name: sift, purpose: 'sift' },
    { id: `${connectionId}-translate`, providerId, name: translate, purpose: 'translate' },
  ];
}

export function connectionModels(state, connection) {
  const name = (purpose) => state.models.find((m) => m.id === connection.modelIds[purpose])?.name || '';
  return { siftModel: name('sift'), translateModel: name('translate') };
}
