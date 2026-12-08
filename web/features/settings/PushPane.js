import { useState } from 'preact/hooks';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Field } from '../../ui/Field.js';
import { clearPushChannel, saveDaily, savePush, sendTestPush } from './actions.js';
import { NotifyUrls } from './NotifyUrls.js';

function ChannelCard({ title, configured, statusLabel, channel, description, children }) {
  return html`
    <div class="push-channel-card">
      <div class="card-top">
        <strong>${title}</strong>
        <div class="settings-inline">
          <span class=${`pill ${configured ? 'live' : ''}`}>${statusLabel}</span>
          ${configured ? html`<${Button} size="sm" variant="ghost" onClick=${() => clearPushChannel(channel)}>清除</${Button}>` : null}
        </div>
      </div>
      <p class="settings-note">${description}</p>
      ${children}
    </div>
  `;
}

function DailySection({ settings }) {
  const publicAt = settings.publicAt || '06:00';
  const [form, setForm] = useState({ autoDaily: Boolean(settings.autoDaily), dailyTime: settings.dailyTime || '06:30' });
  const dirty = form.autoDaily !== Boolean(settings.autoDaily) || form.dailyTime !== (settings.dailyTime || '06:30');
  const onSubmit = async (e) => {
    e.preventDefault();
    await saveDaily(form);
  };
  return html`
    <form class="settings-section" onSubmit=${onSubmit}>
      <div class="card-top">
        <h3 class="settings-h">每日写卡</h3>
      </div>
      <p class="settings-note">公共信号每天 ${publicAt} 统一处理，不花你的模型额度。写卡用你自己的模型。</p>
      <label class="settings-check">
        <input type="checkbox" checked=${form.autoDaily}
          onChange=${(e) => setForm({ ...form, autoDaily: e.currentTarget.checked })} />
        <span>每天定时写卡</span>
      </label>
      <p class="settings-note">${form.autoDaily
        ? `每天 ${form.dailyTime} 自动筛你的私人信号并写卡。`
        : '关闭时不会自动写卡，需要时在「今日」手动刷新。'}</p>
      <div class="settings-push-foot">
        <${Field} label="写卡时间" class="settings-push-time">
          <input type="time" class="input" min=${publicAt} value=${form.dailyTime} disabled=${!form.autoDaily}
            onInput=${(e) => setForm({ ...form, dailyTime: e.currentTarget.value })} />
        </${Field}>
        <${Button} type="submit" size="sm" variant="primary" disabled=${!dirty}>保存</${Button}>
      </div>
    </form>
  `;
}

export function PushPane() {
  const settings = slices.server.value.settings || {};
  const { pendingRemovals } = slices.settings.value;
  const ch = settings.pushChannels || {};
  const logs = settings.pushLogs || [];
  const [form, setForm] = useState({ serverchanKey: '', wecomWebhook: '', pushTime: settings.pushTime || '08:00' });
  const bind = (key) => ({ value: form[key], onInput: (e) => setForm({ ...form, [key]: e.currentTarget.value }) });
  const onSubmit = async (e) => {
    e.preventDefault();
    if (await savePush(form)) setForm({ ...form, serverchanKey: '', wecomWebhook: '' });
  };
  return html`
    <${DailySection} settings=${settings} />

    <form class="settings-section" onSubmit=${onSubmit}>
      <div class="card-top">
        <h3 class="settings-h">微信与推送通知</h3>
        <span class="settings-note">仅当今日有新卡、叫醒或到期试做时才会发送</span>
      </div>

      <${ChannelCard} title="Server酱 SendKey" channel="serverchan" configured=${ch.serverchanConfigured}
        statusLabel=${ch.serverchanConfigured ? `已配置 (${ch.serverchanMask})` : '未配置'}
        description="通过 Server酱把早上的提醒推到你的微信。保存后不再显示完整的 SendKey。">
        <input class="input" type="password" autocomplete="off" aria-label="Server酱 SendKey" ...${bind('serverchanKey')}
          placeholder=${ch.serverchanConfigured ? '已保存，留空保持不变；填写新值将覆盖' : '填写 SendKey，保存后不再显示'} />
      </${ChannelCard}>

      <${ChannelCard} title="企业微信群机器人 Webhook" channel="wecom" configured=${ch.wecomConfigured}
        statusLabel=${ch.wecomConfigured ? '已配置' : '未配置'}
        description="把早上的提醒发到一个企业微信群。填群机器人的 Webhook 地址。">
        <input class="input" type="password" autocomplete="off" aria-label="企业微信群机器人 Webhook" ...${bind('wecomWebhook')}
          placeholder=${ch.wecomConfigured ? '已保存，留空保持不变；填写新 HTTPS Webhook 将覆盖' : 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...'} />
      </${ChannelCard}>

      <div class="settings-push-foot">
        <${Field} label="推送时间" class="settings-push-time">
          <input type="time" class="input" ...${bind('pushTime')} />
        </${Field}>
        <${Button} type="submit" size="sm" variant="primary">保存推送设置</${Button}>
      </div>
    </form>

    <${NotifyUrls} items=${ch.notifyUrls || []} pending=${pendingRemovals || {}} />

    <div class="push-test-row">
      <span class="settings-note">测试消息会发给上面所有已设置的方式。</span>
      <${Button} size="sm" onClick=${sendTestPush}>发送测试消息</${Button}>
    </div>

    <section class="settings-section">
      <h4 class="settings-h4">推送记录</h4>
      ${logs.length ? html`
        <ul class="settings-list">
          ${logs.map((l, i) => html`
            <li key=${i} class="row-item">
              <div><span class="mono faint settings-log-day">${l.day}</span><span>${l.detail || (l.ok ? '推送成功' : l.error || '未推送')}</span></div>
            </li>
          `)}
        </ul>
      ` : html`<p class="settings-empty">暂无推送记录。</p>`}
    </section>
  `;
}
