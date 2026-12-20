import { NextResponse } from 'next/server';
import { 
  getReminderSettings, 
  saveReminderSettings, 
  getStalePlatforms,
  updateReminderLastSent,
  logReminderSent,
  type ReminderSettings,
} from '@/lib/db';
import { isReminderEligible } from '@/lib/data-safeguards';
import { eventAccess } from '@/lib/event-access';
import { getPlatformLabel } from '@/lib/platform-labels';

const denied = () => NextResponse.json({ error: '仅管理员可管理提醒配置' }, { status: 403 });

function isSafeWebhookUrl(raw: unknown): boolean {
  if (raw === undefined || raw === null || raw === '') return true;
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80:') ||
      /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  if (await eventAccess() !== 'admin') return denied();
  const { searchParams } = new URL(request.url);
  const platform = searchParams.get('platform');

  try {
    if (platform) {
      const settings = await getReminderSettings(platform) as ReminderSettings | null;
      return NextResponse.json(settings, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const settings = (await getReminderSettings() as ReminderSettings[]).filter(setting => isReminderEligible(setting.platform));
    const stalePlatforms = await getStalePlatforms();

    return NextResponse.json({
      settings,
      stalePlatforms,
      hasStaleData: stalePlatforms.length > 0
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Error fetching reminder settings:', error);
    return NextResponse.json({ error: 'Failed to fetch data' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (await eventAccess() !== 'admin') return denied();
  try {
    const body = await request.json();
    const { platform, update_frequency_days, reminder_enabled, webhook_url } = body;

    if (!platform) {
      return NextResponse.json({ error: 'Missing platform' }, { status: 400 });
    }
    if (!isReminderEligible(platform)) {
      return NextResponse.json({ error: 'This platform is retired from update reminders' }, { status: 400 });
    }
    if (!isSafeWebhookUrl(webhook_url)) {
      return NextResponse.json({ error: 'Webhook URL 必须是公网 HTTPS 地址' }, { status: 400 });
    }
    const freq = update_frequency_days === undefined || update_frequency_days === null ? 7 : Number(update_frequency_days);
    if (!Number.isInteger(freq) || freq < 1 || freq > 365) {
      return NextResponse.json({ error: '更新频率必须为 1–365 之间的整数' }, { status: 400 });
    }

    await saveReminderSettings({
      platform,
      update_frequency_days: freq,
      reminder_enabled: reminder_enabled !== undefined ? (reminder_enabled ? 1 : 0) : 1,
      webhook_url: typeof webhook_url === 'string' && webhook_url.trim() ? webhook_url.trim() : undefined
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error saving reminder settings:', error);
    return NextResponse.json({ error: 'Failed to save data' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (await eventAccess() !== 'admin') return denied();
  try {
    const body = await request.json();
    const { platform, action } = body;

    if (!platform || !action) {
      return NextResponse.json({ error: 'Missing platform or action' }, { status: 400 });
    }

    if (action === 'send_reminder') {
      const settings = await getReminderSettings(platform) as ReminderSettings | null;
      
      if (settings?.webhook_url) {
        if (!isSafeWebhookUrl(settings.webhook_url)) {
          return NextResponse.json({ error: 'Webhook URL 不安全，请重新配置公网 HTTPS 地址' }, { status: 400 });
        }
        try {
          const platformName = getPlatformLabel(platform);
          const daysSince = settings.last_data_updated
            ? Math.max(0, Math.floor((Date.now() - new Date(settings.last_data_updated).getTime()) / 86_400_000))
            : null;
          const detail = daysSince === null
            ? `尚未有更新记录（建议每 ${settings.update_frequency_days} 天更新）`
            : `距上次更新已 ${daysSince} 天（设定更新周期 ${settings.update_frequency_days} 天）`;
          const reminderText = `🔔 数据更新提醒：${platformName} ${detail}，请及时更新！`;
          const isSlack = new URL(settings.webhook_url).hostname.toLowerCase().endsWith('slack.com');
          const response = await fetch(settings.webhook_url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(10_000),
            body: JSON.stringify(isSlack ? { text: reminderText } : { content: reminderText })
          });

          if (response.ok) {
            await updateReminderLastSent(platform);
            await logReminderSent(platform, 'sent');
            return NextResponse.json({ success: true, message: 'Reminder sent' });
          } else {
            await logReminderSent(platform, 'failed');
            return NextResponse.json({ error: 'Failed to send webhook' }, { status: 500 });
          }
        } catch {
          await logReminderSent(platform, 'error');
          return NextResponse.json({ error: 'Webhook error' }, { status: 500 });
        }
      } else {
        return NextResponse.json({ error: 'No webhook URL configured' }, { status: 400 });
      }
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('Error processing reminder action:', error);
    return NextResponse.json({ error: 'Failed to process action' }, { status: 500 });
  }
}
