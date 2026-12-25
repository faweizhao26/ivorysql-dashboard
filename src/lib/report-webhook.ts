import { getReminderSettings, type ReminderSettings } from './db';
import { deriveReportKpis, type ReportDocument } from './operations-report';

export function isSafeReportWebhookUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw.trim()) return false;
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

export function buildReportWebhookPayload(
  webhookUrl: string,
  message: string,
): Record<string, unknown> {
  const host = new URL(webhookUrl).hostname.toLowerCase();
  if (host.endsWith('feishu.cn') || host.endsWith('larksuite.com')) {
    return {
      msg_type: 'text',
      content: { text: message },
    };
  }
  if (host.endsWith('slack.com')) {
    return { text: message };
  }
  return { content: message };
}

export function formatScheduledReportNotification(
  doc: ReportDocument,
  baseUrl = process.env.NEXT_PUBLIC_APP_URL || '',
): string {
  const kpis = deriveReportKpis(doc);
  const checks = doc.checks ?? [];
  const trimmedBase = baseUrl.trim().replace(/\/$/, '');
  const reportPath = `/reports?kind=${doc.period.kind}&key=${encodeURIComponent(doc.period.key)}`;
  const linkLine = trimmedBase ? `查看与定稿：${trimmedBase}${reportPath}` : `报告路径：${reportPath}`;

  const lines: string[] = [
    `📋 IvorySQL 运营报告草稿已自动就绪 · ${doc.period.label}`,
    `统计周期：${doc.period.start} 至 ${doc.period.end}`,
    '',
    '核心指标预览：',
    ...kpis.map(k => `• ${k.label}：${k.value}${k.delta ? `（${k.delta}）` : ''}`),
  ];

  if (checks.length > 0) {
    lines.push(
      '',
      `⚠️ 报前待补齐提醒（共 ${checks.length} 项）：`,
      ...checks.map(c => `• ${c.label}`),
    );
  } else {
    lines.push('', '✅ 报前数据体检已全部通过，可直接补充人工点评并定稿。');
  }

  lines.push('', linkLine);
  return lines.join('\n');
}

export async function resolveReportWebhookUrls(): Promise<string[]> {
  const envRaw = process.env.REPORT_WEBHOOK_URL;
  if (envRaw && envRaw.trim()) {
    return [...new Set(envRaw.split(',').map(s => s.trim()).filter(isSafeReportWebhookUrl))];
  }
  try {
    const settings = (await getReminderSettings()) as ReminderSettings[] | null;
    if (!Array.isArray(settings)) return [];
    const urls = settings
      .filter(s => s.reminder_enabled === 1 && isSafeReportWebhookUrl(s.webhook_url))
      .map(s => s.webhook_url!.trim());
    return [...new Set(urls)];
  } catch {
    return [];
  }
}

export async function sendScheduledReportNotifications(
  doc: ReportDocument,
  urls: string[],
  fetcher: typeof fetch = fetch,
): Promise<number> {
  if (urls.length === 0) return 0;
  const message = formatScheduledReportNotification(doc);
  let sent = 0;
  for (const url of urls) {
    try {
      const res = await fetcher(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify(buildReportWebhookPayload(url, message)),
      });
      if (res.ok) sent += 1;
    } catch (error) {
      console.error('Failed to send scheduled report webhook:', error);
    }
  }
  return sent;
}
