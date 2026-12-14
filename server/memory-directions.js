export const directions = [
  { id: 'works', name: '作品与副业', opening: '你想自己做出点什么？哪怕还只是个念头。', options: ['有个产品想法', '想多一份收入', '还没想好'] },
  { id: 'career', name: '本职破局', opening: '工作里有什么事，你觉得用 AI 能做得完全不一样？', options: ['有件重复的活', '想做个新项目', '想换个方向'] },
  { id: 'tools', name: '效率与工具', opening: '最近哪件事最耗你时间或精力？', options: ['写东西', '开会和沟通', '找信息'] },
  { id: 'learn', name: '学新本事', opening: '有没有一项本事，你觉得补上了能做成更大的事？', options: ['写代码', '做设计', '做增长'] },
  { id: 'far', name: '远一点的念头', opening: '有没有一件你想做、但觉得现在还做不到的事？', options: ['技术还不够', '没时间没钱', '说不清'] },
];

export const legacyDirectionIds = ['career', 'interest', 'efficiency', 'finance', 'health', 'growth', 'other'];
const aliases = new Map(Object.entries({ interest: 'works', finance: 'works', efficiency: 'tools', health: 'tools', growth: 'learn', other: 'far' }));
export const directionIds = directions.map(d => d.id);
export const directionId = id => aliases.get(id) ?? id;
