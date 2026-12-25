import { eventAccess } from '@/lib/event-access';
import { getBeijingDate } from '@/lib/date';
import { reportPeriod, type ReportKind } from '@/lib/report-period';
import {
  finalizeOperationsDraft,
  generateOperationsReport,
  getOperationsReport,
  listOperationsReportStatuses,
  saveOperationsDraft,
  saveOperationsNotes,
  unfinalizeOperationsDraft,
} from '@/lib/operations-report-store';

const headers = { 'Cache-Control': 'private, no-store' };
const deny = () => Response.json({ error: '仅管理员可查看运营报告' }, { status: 403, headers });
const UUID_RE = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function isReportKind(value: unknown): value is ReportKind {
  return value === 'month' || value === 'quarter' || value === 'year';
}

function fail(error: unknown) {
  if (error instanceof RangeError || error instanceof SyntaxError) {
    return Response.json(
      { error: error instanceof SyntaxError ? '请求格式无效' : error.message },
      { status: 400, headers },
    );
  }
  console.error('Operations report:', error);
  return Response.json({ error: '运营报告暂不可用，请重试' }, { status: 500, headers });
}

export async function GET(request: Request) {
  if ((await eventAccess()) !== 'admin') return deny();
  try {
    const query = new URL(request.url).searchParams;
    if (query.get('meta') === 'statuses') {
      const kind = query.get('kind');
      const year = Number(query.get('year'));
      if (!isReportKind(kind) || !Number.isInteger(year) || year < 2000 || year > 2100) {
        throw new RangeError('报告周期参数无效');
      }
      const statuses = await listOperationsReportStatuses(kind, year);
      return Response.json({ statuses }, { headers });
    }

    const period = reportPeriod(query.get('kind'), query.get('key'), getBeijingDate());
    const reportYear = Number(period.start.slice(0, 4));
    const wantLivePreview = query.get('preview') === '1';
    const [saved, statuses] = await Promise.all([
      getOperationsReport(period),
      listOperationsReportStatuses(period.kind, reportYear),
    ]);

    if (!saved) {
      return Response.json(
        {
          document: await generateOperationsReport(period),
          revision: null,
          finalized_at: null,
          notes: { highlights: '', commentary: '', nextFocus: '' },
          statuses,
        },
        { headers },
      );
    }

    if (wantLivePreview && !saved.finalized_at) {
      const liveDocument = await generateOperationsReport(period);
      return Response.json({ ...saved, liveDocument, statuses }, { headers });
    }

    return Response.json({ ...saved, statuses }, { headers });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  if ((await eventAccess()) !== 'admin') return deny();
  try {
    const body = await request.json();
    const period = reportPeriod(body?.kind, body?.key, getBeijingDate());
    const reportYear = Number(period.start.slice(0, 4));
    const withStatuses = async <T extends object>(payload: T) => ({
      ...payload,
      statuses: await listOperationsReportStatuses(period.kind, reportYear),
    });

    if (body.action === 'generate') {
      const saved = await saveOperationsDraft(period, false, body.notes);
      return Response.json(await withStatuses(saved), { headers });
    }

    if (body.action === 'save_notes') {
      const saved = await saveOperationsNotes(period, body.notes);
      return Response.json(await withStatuses(saved), { headers });
    }

    if (body.action === 'unfinalize') {
      if (typeof body.revision !== 'string' || !UUID_RE.test(body.revision)) {
        throw new RangeError('报告版本无效，请刷新后重试');
      }
      const reopened = await unfinalizeOperationsDraft(period, body.revision);
      return reopened
        ? Response.json(await withStatuses(reopened), { headers })
        : Response.json({ error: '报告状态已变更，请刷新后重试' }, { status: 409, headers });
    }

    if (body.action !== 'finalize' || typeof body.revision !== 'string' || !UUID_RE.test(body.revision)) {
      throw new RangeError('请先保存草稿');
    }
    if (!period.closed) throw new RangeError('该统计周期尚未结束，暂不可定稿');

    const saved = await finalizeOperationsDraft(period, body.revision, body.notes);
    return saved
      ? Response.json(await withStatuses(saved), { headers })
      : Response.json({ error: '草稿已变更或定稿，请重新加载后确认' }, { status: 409, headers });
  } catch (error) {
    return fail(error);
  }
}
