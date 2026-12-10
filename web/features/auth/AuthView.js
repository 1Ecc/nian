import { useState } from 'preact/hooks';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { closeAuthDialog, login, register, switchMode } from './actions.js';

function useDraft(initial) {
  const [draft, setDraft] = useState(initial);
  const bind = (key) => ({ name: key, value: draft[key], onInput: (e) => { const v = e.currentTarget.value; setDraft((d) => ({ ...d, [key]: v })); } });
  return [draft, bind, setDraft];
}

function LoginForm({ busy, canRegister }) {
  const [draft, bind, setDraft] = useDraft({ username: '', password: '', remember: true });
  const onSubmit = (e) => {
    e.preventDefault();
    login({ username: draft.username.trim(), password: draft.password, remember: draft.remember });
  };
  return html`
    <form class="auth-form" onSubmit=${onSubmit}>
      <label class="auth-field">
        <span>账号名 / 邮箱</span>
        <input class="input" placeholder="输入你的账号名或邮箱" autocomplete="username" required ...${bind('username')} />
      </label>
      <label class="auth-field">
        <span>密码</span>
        <input class="input" type="password" placeholder="输入密码" autocomplete="current-password" required ...${bind('password')} />
      </label>
      <label class="auth-remember">
        <input type="checkbox" name="remember" checked=${draft.remember} onChange=${(e) => { const v = e.currentTarget.checked; setDraft((d) => ({ ...d, remember: v })); }} />
        <span>在这个设备上保持登录（30 天）</span>
      </label>
      <${Button} type="submit" variant="primary" class="auth-submit" busy=${busy} busyLabel="正在登录…">登录</${Button}>
    </form>
    ${canRegister ? html`
      <div class="auth-switch">
        <button type="button" class="mini-link" onClick=${() => switchMode('register')}>注册账号</button>
      </div>
    ` : null}
  `;
}

function RegisterForm({ busy }) {
  const [draft, bind] = useDraft({ username: '', displayName: '', password: '' });
  const onSubmit = (e) => {
    e.preventDefault();
    register({ username: draft.username.trim(), displayName: draft.displayName.trim(), password: draft.password });
  };
  return html`
    <form class="auth-form" onSubmit=${onSubmit}>
      <label class="auth-field">
        <span>账号名 / 邮箱</span>
        <input class="input" placeholder="3–64 位字母、数字或邮箱" autocomplete="username" minlength="3" maxlength="64" required ...${bind('username')} />
      </label>
      <label class="auth-field">
        <span>怎么称呼你（可选）</span>
        <input class="input" placeholder="默认使用账号名" maxlength="40" ...${bind('displayName')} />
      </label>
      <label class="auth-field">
        <span>设置密码（至少 8 位）</span>
        <input class="input" type="password" placeholder="8–128 位字符" autocomplete="new-password" minlength="8" maxlength="128" required ...${bind('password')} />
      </label>
      <${Button} type="submit" variant="primary" class="auth-submit" busy=${busy} busyLabel="正在注册…">注册并登录</${Button}>
    </form>
    <div class="auth-switch">
      <button type="button" class="mini-link" onClick=${() => switchMode('login')}>已有账号？返回登录</button>
    </div>
  `;
}

/** 登录 / 注册卡（独立页与弹窗共用）。 */
export function AuthView({ embedded = false } = {}) {
  const auth = slices.session.value;
  const canRegister = auth.registrationOpen !== false;
  const mode = canRegister && auth.mode === 'register' ? 'register' : 'login';
  const busy = Boolean(auth.submitting);
  const title = mode === 'register' ? '注册 Nian' : '登录 Nian';
  const subText = mode === 'register'
    ? '注册后将拥有独立空间，可以连接自己的模型。'
    : (auth.authPrompt || '');
  return html`
    <section class=${cx('auth-card', embedded && 'is-embedded')} aria-label=${title} aria-busy=${busy ? 'true' : 'false'}>
      <div class="auth-brand-row">
        <img class="brand-lockup auth-brand-lockup brand-img-light" src="brand/nian-horizontal-lockup-light.svg" alt="Nian" width="131" height="34" />
        <img class="brand-lockup auth-brand-lockup brand-img-dark" src="brand/nian-horizontal-lockup-dark.svg" alt="Nian" width="131" height="34" />
        <div class="auth-brand-tag">每天只为你留最值得拍板的决定</div>
      </div>
      <div class="auth-head">
        ${!embedded ? html`<h1 class="auth-title">${title}</h1>` : null}
        ${subText ? html`<p class="auth-sub">${subText}</p>` : null}
      </div>
      ${auth.error ? html`<div class="auth-error" role="alert">${auth.error}</div>` : null}
      ${mode === 'register' ? html`<${RegisterForm} busy=${busy} />` : html`<${LoginForm} busy=${busy} canRegister=${canRegister} />`}
    </section>
  `;
}

/** 登录 / 注册弹窗：无账号浏览时按需唤起。 */
export function AuthDialog() {
  const auth = slices.session.value;
  const canRegister = auth.registrationOpen !== false;
  const mode = canRegister && auth.mode === 'register' ? 'register' : 'login';
  const title = mode === 'register' ? '注册 Nian' : '登录 Nian';
  return html`
    <${Dialog} open=${Boolean(auth.authDialogOpen) && !auth.authenticated} onClose=${closeAuthDialog} title=${title} titleId="auth-dialog-title" class="auth-dialog is-narrow">
      <div class="ui-dialog-body auth-dialog-body">
        <${AuthView} embedded />
      </div>
    </${Dialog}>
  `;
}

/** 登录屏：兼容独立展示场景。 */
export function AuthScreen() {
  return html`<main class="auth-screen" id="main"><${AuthView} /></main>`;
}
