// 轻提示：任何模块调用 toast('…')，由 ui/Toast 组件显示。
import { signal } from '@preact/signals';

export const toastMessage = signal({ id: 0, text: '' });

export function toast(text) {
  toastMessage.value = { id: toastMessage.peek().id + 1, text: String(text || '') };
}
