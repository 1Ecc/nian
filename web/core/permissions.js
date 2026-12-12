// 谁能手动扫描（ADR-0016）：本机模式与站长可以，远程部署下的普通成员只能等每日定时写卡。
import { slices } from './store.js';

export function canScanManually(session = slices.session.value) {
  return !session.allowRemote || session.user?.role === 'owner';
}
