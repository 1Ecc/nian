// 「丢给小念」：一条链接或一句念头，放进明早的筛选，或直接种进「在等」。
// 站长贴链接时当场读全文（readLink），把读取过程和读到的内容摆在右边；成员的链接读取在灰度中。
import { client } from '../../core/api.js';
import { applyServerState, patch, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';

export const openDrop = () => patch('shell', { dropOpen: true });
export const closeDrop = () => {
  if (slices.shell.peek().dropOpen) patch('shell', { dropOpen: false });
};

/** 链接读取是否对当前账号开放（灰度：只对站长）。 */
export const canReadLinks = () => slices.session.peek().user?.role === 'owner';

export const firstUrl = (text) => String(text || '').match(/https?:\/\/[^\s"'<>）)]+/i)?.[0] || '';

/** 当场读一个链接；失败时返回 { error }。 */
export async function readLink(url) {
  try {
    return await client.readDrop(url);
  } catch (err) {
    return { error: err.message };
  }
}

/** 用用户自己的模型先看一眼：{ ok, gist, rel } 或 { ok: false, message }。 */
export async function glanceLink(url) {
  try {
    return await client.glanceDrop(url);
  } catch (err) {
    return { ok: false, message: err.message };
  }
}

/** dest: 'daily'（明早优先评估）| 'wish'（直接放进在等）| 'sub'（同时订阅作者）。成功返回 true。 */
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
      applyServerState(await client.addDrop(text, { sub: dest === 'sub' }));
      toast(dest === 'sub' ? '收下了，也替你订阅了作者' : '小念收下了，明天自动筛选先看这条');
    }
    closeDrop();
    return true;
  } catch (err) {
    toast(err.message);
    return false;
  }
}
