'use client';

import { useEffect, useState } from 'react';
import { platforms } from '@/lib/manual-data';
import { articlePlatforms } from './constants';

interface ReminderSetting {
  platform: string;
  update_frequency_days: number;
  reminder_enabled: number;
  webhook_url?: string;
  last_data_updated?: string;
  last_reminder_sent?: string;
}

export default function ReminderSection({ onSettingsChange }: { onSettingsChange: () => void }) {
  const [settings, setSettings] = useState<ReminderSetting[]>([]);
  const [platform, setPlatform] = useState('wechat');
  const [updateFrequency, setUpdateFrequency] = useState(7);
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchSettings();
  }, []);

  async function fetchSettings() {
    try {
      const res = await fetch('/api/reminders');
      if (res.ok) {
        const data = await res.json();
        setSettings(data.settings || []);
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      const res = await fetch('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform,
          update_frequency_days: updateFrequency,
          reminder_enabled: reminderEnabled,
          webhook_url: webhookUrl
        })
      });

      if (!res.ok) throw new Error('Failed to save');
      setMessage({ type: 'success', text: '设置保存成功！' });
      fetchSettings();
      onSettingsChange();
    } catch {
      setMessage({ type: 'error', text: '保存失败，请重试' });
    } finally {
      setLoading(false);
    }
  }

  async function sendReminder(targetPlatform: string) {
    if (!confirm(`确定向 ${targetPlatform} 发送提醒吗？`)) return;

    try {
      const res = await fetch('/api/reminders', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: targetPlatform,
          action: 'send_reminder'
        })
      });

      const data = await res.json();
      if (res.ok) {
        alert('提醒发送成功！');
      } else {
        alert(data.error || '发送失败');
      }
    } catch {
      alert('发送失败，请重试');
    }
  }

  function loadSettings(setting: ReminderSetting) {
    setPlatform(setting.platform);
    setUpdateFrequency(setting.update_frequency_days);
    setReminderEnabled(setting.reminder_enabled === 1);
    setWebhookUrl(setting.webhook_url || '');
  }

  return (
    <div className="space-y-6">
      <div className="bg-slate-900/50 rounded-xl p-4 border border-slate-700">
        <h2 className="text-lg font-semibold text-slate-100 mb-2">提醒设置</h2>
        <p className="text-sm text-slate-400 mb-4">
          设置各平台的数据更新频率和提醒方式。当数据超过设定时间未更新时，会在后台首页显示警告。
          支持配置 Discord/Slack Webhook 来发送自动提醒。
        </p>

        {message && (
          <div className={`mb-4 p-3 rounded-lg text-sm ${
            message.type === 'success' ? 'bg-green-500/20 text-green-400 border border-green-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'
          }`}>
            {message.text}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">平台</label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              >
                {Array.from(
                  new Map(
                    [...articlePlatforms, ...platforms.social.map(p => ({ value: p.value, label: p.label }))]
                      .map(p => [p.value, p])
                  ).values()
                ).map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">更新频率（天）</label>
              <input
                type="number"
                value={updateFrequency}
                onChange={(e) => setUpdateFrequency(parseInt(e.target.value) || 7)}
                min={1}
                max={365}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-300 mb-1">Webhook URL</label>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://discord.com/api/webhooks/... 或 Slack webhook URL"
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={reminderEnabled}
                onChange={(e) => setReminderEnabled(e.target.checked)}
                className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
              />
              <span className="text-sm font-medium text-slate-300">启用提醒</span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? '保存中...' : '保存设置'}
            </button>
          </div>
        </form>
      </div>

      <div className="bg-slate-900/50 rounded-xl p-4 border border-slate-700">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">已配置的平台</h2>

        {settings.length === 0 ? (
          <div className="text-slate-500 text-center py-8">暂无配置</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="text-left py-2 px-3 font-medium text-slate-400">平台</th>
                  <th className="text-right py-2 px-3 font-medium text-slate-400">更新频率</th>
                  <th className="text-left py-2 px-3 font-medium text-slate-400">上次更新</th>
                  <th className="text-left py-2 px-3 font-medium text-slate-400">上次提醒</th>
                  <th className="text-center py-2 px-3 font-medium text-slate-400">状态</th>
                  <th className="text-left py-2 px-3 font-medium text-slate-400">操作</th>
                </tr>
              </thead>
              <tbody>
                {settings.map((setting, index) => (
                  <tr key={index} className="border-b border-slate-700/50">
                    <td className="py-2 px-3 font-medium">{setting.platform}</td>
                    <td className="py-2 px-3 text-right">{setting.update_frequency_days} 天</td>
                    <td className="py-2 px-3">
                      {setting.last_data_updated 
                        ? new Date(setting.last_data_updated).toLocaleDateString('zh-CN')
                        : '从未更新'}
                    </td>
                    <td className="py-2 px-3">
                      {setting.last_reminder_sent 
                        ? new Date(setting.last_reminder_sent).toLocaleDateString('zh-CN')
                        : '从未提醒'}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span className={`px-2 py-1 text-xs rounded-full ${
                        setting.reminder_enabled 
                          ? 'bg-green-500/20 text-green-400 border border-green-500/30' 
                          : 'bg-slate-800 text-slate-400'
                      }`}>
                        {setting.reminder_enabled ? '已启用' : '已禁用'}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <button
                        onClick={() => loadSettings(setting)}
                        className="text-indigo-400 hover:text-indigo-300 text-sm mr-3"
                      >
                        编辑
                      </button>
                      <button
                        onClick={() => sendReminder(setting.platform)}
                        className="text-blue-600 hover:text-blue-400 text-sm"
                        disabled={!setting.webhook_url}
                        title={setting.webhook_url ? '发送提醒' : '需要配置 Webhook URL'}
                      >
                        发送提醒
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-indigo-500/10 rounded-xl p-4 border border-indigo-500/30">
        <h3 className="font-semibold text-blue-400 mb-2">💡 如何配置 Webhook 提醒？</h3>
        <div className="text-sm text-blue-300 space-y-2">
          <p><strong>Discord:</strong> 服务器设置 → 集成 → Webhook → 新建 Webhook → 复制 URL</p>
          <p><strong>Slack:</strong> Slack App → Incoming Webhooks → 添加新 Webhook → 选择频道 → 复制 URL</p>
          <p className="mt-2">配置 Webhook 后，系统会在数据超过设定时间未更新时自动发送提醒。</p>
        </div>
      </div>
    </div>
  );
}
