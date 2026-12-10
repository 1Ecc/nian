import { useState } from 'preact/hooks';
import { html } from '../../core/html.js';
import { formatAt, summarizeUserAgent } from '../../core/format.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Field } from '../../ui/Field.js';
import { openAuthDialog } from '../auth/index.js';
import {
  changePassword, closeSettings, logout, revokeSession, setUserDisabled, updateDisplayName,
} from './actions.js';

const roleLabel = (role) => (role === 'owner' ? '管理员' : '用户');

function NameForm({ user }) {
  const [name, setName] = useState(user.displayName || '');
  const onSubmit = (e) => {
    e.preventDefault();
    if (name.trim()) updateDisplayName(name.trim());
  };
  return html`
    <form class="refine-form" onSubmit=${onSubmit}>
      <input class="input" aria-label="显示名称" placeholder="显示名称（1–40 字）" minlength="1" maxlength="40" required
        value=${name} onInput=${(e) => setName(e.currentTarget.value)} />
      <${Button} type="submit" size="sm" variant="primary">保存称呼</${Button}>
    </form>
  `;
}

const EMPTY_PASSWORDS = { currentPassword: '', newPassword: '', confirmPassword: '' };

function PasswordForm() {
  const [form, setForm] = useState(EMPTY_PASSWORDS);
  const bind = (key) => ({ name: key, value: form[key], onInput: (e) => setForm({ ...form, [key]: e.currentTarget.value }) });
  const onSubmit = async (e) => {
    e.preventDefault();
    if (await changePassword(form)) setForm(EMPTY_PASSWORDS);
  };
  return html`
    <form class="account-pwd-form" onSubmit=${onSubmit}>
      <${Field} label="当前密码">
        <input class="input" type="password" placeholder="输入当前密码" autocomplete="current-password" required ...${bind('currentPassword')} />
      </${Field}>
      <div class="settings-form-grid">
        <${Field} label="新密码（至少 8 位）">
          <input class="input" type="password" placeholder="8–128 位字符" autocomplete="new-password" minlength="8" maxlength="128" required ...${bind('newPassword')} />
        </${Field}>
        <${Field} label="确认新密码">
          <input class="input" type="password" placeholder="再次输入新密码" autocomplete="new-password" minlength="8" maxlength="128" required ...${bind('confirmPassword')} />
        </${Field}>
      </div>
      <div class="account-pwd-actions">
        <${Button} type="submit" size="sm" variant="primary">更新密码</${Button}>
      </div>
    </form>
  `;
}

function SessionList({ sessions, loading }) {
  if (loading && !sessions.length) return html`<p class="settings-empty">正在读取已登录会话…</p>`;
  if (!sessions.length) return html`<p class="settings-empty">暂无活跃会话记录。</p>`;
  return html`
    <ul class="account-list">
      ${sessions.map((sess) => html`
        <li key=${sess.id} class="row-item session-row">
          <div class="settings-row-main">
            <div class="card-badges">
              <strong>${summarizeUserAgent(sess.userAgent)}</strong>
              ${sess.current ? html`<span class="pill live">当前会话</span>` : null}
            </div>
            <div class="settings-meta">
              ${sess.ip ? `${sess.ip} · ` : ''}登录于 ${formatAt(sess.createdAt)} · 最近活跃：${formatAt(sess.lastSeenAt)}
            </div>
          </div>
          ${!sess.current ? html`<${Button} size="sm" onClick=${() => revokeSession(sess.id)}>下线</${Button}>` : null}
        </li>
      `)}
    </ul>
  `;
}

function UserList({ users, me }) {
  return html`
    <ul class="account-list">
      ${users.map((u) => {
        const canToggle = u.role !== 'owner' && u.id !== me.id;
        return html`
          <li key=${u.id} class="row-item member-row">
            <div class="settings-row-main">
              <div class="card-badges">
                <strong>${u.displayName || u.username}</strong>
                <span class="settings-meta">@${u.username}</span>
                <span class=${`pill ${u.role === 'owner' ? 'accent' : ''}`}>${roleLabel(u.role)}</span>
                ${u.disabled ? html`<span class="pill danger">已停用</span>` : null}
              </div>
              <div class="settings-meta">最近登录：${u.lastLoginAt ? formatAt(u.lastLoginAt) : '尚未登录'}</div>
            </div>
            ${canToggle ? html`
              <${Button} size="sm" variant=${u.disabled ? undefined : 'danger'} onClick=${() => setUserDisabled(u.id, !u.disabled)}>
                ${u.disabled ? '恢复启用' : '停用'}
              </${Button}>
            ` : null}
          </li>
        `;
      })}
    </ul>
  `;
}

function GuestAccountPane() {
  const open = (mode) => {
    closeSettings();
    openAuthDialog({ mode });
  };
  return html`
    <section class="account-section guest-account-pane">
      <div>
        <h3 class="settings-h">登录或注册账号</h3>
        <p class="settings-note">当前处于无账号浏览模式，仅可查看公共信号与调整本机外观。</p>
      </div>
      <ul class="guest-account-list">
        <li>建立你的 7 维度档案与精力边界，每天收到 ≤3 张专属决定卡</li>
        <li>开启 7 天试做跟进、长期念头守候与战绩记录</li>
        <li>随手「丢给小念」评估链接，配置自己的模型连接与自定义信源</li>
      </ul>
      <div class="settings-inline">
        <${Button} size="sm" variant="primary" onClick=${() => open('login')}>登录账号</${Button}>
        <${Button} size="sm" onClick=${() => open('register')}>注册新账号</${Button}>
      </div>
    </section>
  `;
}

export function AccountPane() {
  const { authenticated, user: sessionUser } = slices.session.value;
  if (!authenticated || !sessionUser) return html`<${GuestAccountPane} />`;
  const user = sessionUser;
  const { account } = slices.settings.value;
  const isOwner = user.role === 'owner';
  const sessions = account.sessions || [];
  const hasOthers = sessions.some((s) => !s.current);
  return html`
    <section class="account-section">
      <div class="card-top">
        <div>
          <h3 class="settings-h">当前账号</h3>
          <div class="settings-meta">@${user.username || ''}</div>
        </div>
        <span class=${`pill ${isOwner ? 'accent' : ''}`}>${roleLabel(user.role)}</span>
      </div>
      <${NameForm} key=${user.id} user=${user} />
    </section>

    <section class="account-section">
      <div class="card-top">
        <h3 class="settings-h">修改密码</h3>
        <span class="settings-note">修改后将自动下线其他已登录设备</span>
      </div>
      <${PasswordForm} />
    </section>

    <section class="account-section">
      <div class="card-top">
        <h3 class="settings-h">已登录会话（${sessions.length}）</h3>
        ${hasOthers ? html`<${Button} size="sm" variant="ghost" onClick=${() => revokeSession('others')}>退出其他全部会话</${Button}>` : null}
      </div>
      <${SessionList} sessions=${sessions} loading=${account.loading} />
    </section>

    ${isOwner ? html`
      <section class="account-section">
        <div class="card-top">
          <h3 class="settings-h">用户管理（${(account.users || []).length}）</h3>
          <span class="settings-note">停用后立即踢出该用户全部会话</span>
        </div>
        <${UserList} users=${account.users || []} me=${user} />
      </section>
    ` : null}

    <section class="account-section account-logout-row">
      <div>
        <strong>退出登录</strong>
        <div class="settings-note">离开当前浏览器会话，不会删除任何已保存的数据。</div>
      </div>
      <${Button} size="sm" variant="danger" onClick=${logout}>退出当前账号</${Button}>
    </section>
  `;
}
