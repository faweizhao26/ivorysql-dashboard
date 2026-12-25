import { timingSafeEqual } from '@/lib/auth';
import { getBeijingDate } from '@/lib/date';
import { recentlyClosedPeriods } from '@/lib/report-period';
import { getOperationsReport, saveOperationsDraft } from '@/lib/operations-report-store';
import { resolveReportWebhookUrls, sendScheduledReportNotifications } from '@/lib/report-webhook';

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get('authorization');
  if (!secret || !auth || !timingSafeEqual(auth, `Bearer ${secret}`)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const forceNotify = new URL(request.url).searchParams.get('notify') === '1';
  const webhookUrls = await resolveReportWebhookUrls();
  const results = [];
  for (const period of recentlyClosedPeriods(getBeijingDate())) {
    try {
      const prior = await getOperationsReport(period);
      const alreadyClosedDraft = Boolean(prior?.finalized_at || prior?.document.period.closed);
      const saved = await saveOperationsDraft(period, true);
      let notified = 0;
      if ((!alreadyClosedDraft || forceNotify) && webhookUrls.length > 0) {
        notified = await sendScheduledReportNotifications(saved.document, webhookUrls);
      }
      results.push({ key: period.key, ok: true, notified });
    } catch (error) {
      console.error('Scheduled operations report:', period.key, error);
      results.push({ key: period.key, ok: false, notified: 0 });
    }
  }
  return Response.json({ periods: results }, { status: results.every(r => r.ok) ? 200 : 500 });
}
