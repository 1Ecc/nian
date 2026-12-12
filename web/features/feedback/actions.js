// 反馈与交流群：账号菜单里的「反馈」「加交流群」「反馈记录（管理员）」三个弹窗共用的状态与动作。
import { client } from '../../core/api.js';
import { patch, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';

/** 交流群：先加站长个人微信，再拉进群。wechatId 留空时不显示「复制微信号」。 */
export const GROUP = {
  name: 'Ecc',
  note: '小念',
  wechatId: '',
  // 二维码不进仓库，由服务器从数据目录读取；没设置时卡片只显示文字。
  qr: 'api/public/group-qr',
};

export const KINDS = [
  { id: 'bug', label: '遇到问题', placeholder: '哪里不对？比如：点了「拍板」没反应、刷新后卡片没了……' },
  { id: 'idea', label: '想要的功能', placeholder: '希望小念能帮你做什么？说说你的场景就行。' },
  { id: 'other', label: '其他', placeholder: '想说什么都可以。' },
];
export const MAX_TEXT = 1000;

/** 当前打开的是哪个：'form' | 'group' | 'records' | null。 */
export const openFeedback = () => patch('shell', { feedback: 'form' });
export const openGroup = () => patch('shell', { feedback: 'group' });
export const openFeedbackRecords = () => patch('shell', { feedback: 'records' });
export const closeFeedback = () => {
  if (slices.shell.peek().feedback) patch('shell', { feedback: null });
};

const isOwner = () => slices.session.peek().user?.role === 'owner';

/** 提交一条反馈；成功返回 true。 */
export async function submitFeedback({ kind, text, contact, page }) {
  try {
    await client.submitFeedback({ kind, text: text.trim(), contact: contact?.trim() || undefined, page });
    return true;
  } catch (err) {
    toast(err.message);
    return false;
  }
}

/** 管理员：读新反馈条数，给账号菜单挂角标。非管理员什么都不做。 */
export async function loadFeedbackUnseen() {
  if (!isOwner()) return;
  try {
    const { unseen } = await client.adminFeedback({ limit: 1 });
    patch('shell', { feedbackUnseen: Number(unseen) || 0 });
  } catch {
    /* 角标拿不到不影响使用 */
  }
}

/** 管理员：按类型读反馈记录。 */
export async function loadFeedbackRecords(kind) {
  return client.adminFeedback(kind ? { kind } : {});
}

/** 管理员：记下「都看过了」，清掉角标。 */
export async function markFeedbackSeen() {
  try {
    await client.markFeedbackSeen();
    patch('shell', { feedbackUnseen: 0 });
  } catch {
    /* 下次再清 */
  }
}

export async function copyWechatId() {
  try {
    await navigator.clipboard.writeText(GROUP.wechatId);
    toast(`已复制微信号，加好友时备注「${GROUP.note}」`);
  } catch {
    toast(`微信号：${GROUP.wechatId}`);
  }
}
