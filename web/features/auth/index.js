// 账号板块：登录弹窗、无账号示例预览拦截与引导弹窗、启动时的登录态检查、登录失效与退出。
export { AuthDialog, AuthScreen, AuthView } from './AuthView.js';
export { GuestInlineCard, GuestPreviewDialog, GuestPreviewGuard } from './GuestGate.js';
export {
  bootSession, closeAuthDialog, closeGuestPreviewModal, openAuthDialog, openGuestPreviewModal, signOut,
} from './actions.js';
