// 设置板块对外暴露：弹窗组件、打开设置、电脑授权确认（#/devices?code=…）。
export { SettingsDialog } from './SettingsDialog.js';
export { DeviceAuthDialog } from './models/DeviceAuthDialog.js';
export { openDeviceAuth, openSettings } from './actions.js';
