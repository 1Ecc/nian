// 「丢给小念」：一条链接或一句念头，放进明早的筛选，或直接种进「在等」。
import { client } from '../../core/api.js';
import { applyServerState, patch, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';

export const openDrop = () => patch('shell', { dropOpen: true });
export const closeDrop = () => {
  if (slices.shell.peek().dropOpen) patch('shell', { dropOpen: false });
};

/** dest: 'daily'（明早优先评估）| 'wish'（直接放进在等）。成功返回 true。 */
export async function submitDrop(text, dest) {
  try {
    if (dest === 'wish') {
      applyServerState(await client.addWish({
        title: text.slice(0, 60),
        waitFor: '等待匹配到更低成本的成熟配方',
        readyItems: [],
        missingItems: ['低门槛工具链信号'],
      }));
      toast('已直接种进「跟进 → 在等」');
    } else {
      applyServerState(await client.addDrop(text));
      toast('小念收下了，明天自动筛选先看这条');
    }
    closeDrop();
    return true;
  } catch (err) {
    toast(err.message);
    return false;
  }
}
