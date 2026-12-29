'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clipboard,
  Download,
  Eye,
  FileCheck,
  FileText,
  LockOpen,
  PenLine,
  Printer,
  RefreshCw,
  Save,
  Sparkles,
} from 'lucide-react';
import { getBeijingDate } from '@/lib/date';
import {
  deriveReportKpis,
  hasReportNotes,
  normalizeReportNotes,
  reportBriefText,
  reportMarkdown,
  type ReportDocument,
  type ReportManualNotes,
  type ReportTable,
} from '@/lib/operations-report';
import { ReportAppendix } from '@/components/ReportAppendix';
import type { ReportKind } from '@/lib/report-period';
import type { ReportPeriodStatus, StoredReport } from '@/lib/operations-report-store';

const kinds = [
  ['month', '月报'],
  ['quarter', '季报'],
  ['year', '年报'],
] as const;

type ReportApiPayload = StoredReport & {
  liveDocument?: ReportDocument;
  statuses?: Record<string, ReportPeriodStatus>;
};

const EMPTY_NOTES: ReportManualNotes = { highlights: '', commentary: '', nextFocus: '' };

function notesEqual(a: ReportManualNotes, b: ReportManualNotes): boolean {
  const na = normalizeReportNotes(a);
  const nb = normalizeReportNotes(b);
  return na.highlights === nb.highlights && na.commentary === nb.commentary && na.nextFocus === nb.nextFocus;
}

function periodKeyFor(kind: ReportKind, year: number, part: number): string {
  if (kind === 'year') return String(year);
  if (kind === 'quarter') return `${year}-Q${part}`;
  return `${year}-${String(part).padStart(2, '0')}`;
}

function maxPartFor(kind: ReportKind, year: number, currentYear: number, currentMonth: number): number {
  if (kind === 'year') return 1;
  if (year < currentYear) return kind === 'month' ? 12 : 4;
  return kind === 'month' ? currentMonth : Math.ceil(currentMonth / 3);
}

function parseUrlSelection(
  params: Pick<URLSearchParams, 'get'>,
  currentYear: number,
  currentMonth: number,
): { kind: ReportKind; year: number; index: number; preview: boolean } {
  const rawKind = params.get('kind');
  const kind: ReportKind =
    rawKind === 'month' || rawKind === 'quarter' || rawKind === 'year' ? rawKind : 'month';
  const rawKey = params.get('key') || '';
  const preview = params.get('preview') === '1';

  const clampYear = (y: number) => Math.min(currentYear, Math.max(2022, y));

  if (kind === 'year') {
    const m = /^([1-9]\d{3})$/.exec(rawKey);
    const year = m ? clampYear(Number(m[1])) : currentYear;
    return { kind, year, index: 1, preview };
  }
  if (kind === 'quarter') {
    const m = /^([1-9]\d{3})-Q([1-4])$/.exec(rawKey);
    const year = m ? clampYear(Number(m[1])) : currentYear;
    const limit = maxPartFor('quarter', year, currentYear, currentMonth);
    const index = m ? Math.min(limit, Math.max(1, Number(m[2]))) : Math.ceil(currentMonth / 3);
    return { kind, year, index, preview };
  }
  const m = /^([1-9]\d{3})-(0[1-9]|1[0-2])$/.exec(rawKey);
  const year = m ? clampYear(Number(m[1])) : currentYear;
  const limit = maxPartFor('month', year, currentYear, currentMonth);
  const index = m ? Math.min(limit, Math.max(1, Number(m[2]))) : currentMonth;
  return { kind, year, index, preview };
}

function statusSuffix(status?: ReportPeriodStatus): string {
  if (status === 'finalized') return ' · 已定稿';
  if (status === 'draft') return ' · 草稿';
  return '';
}

function parseFormattedNumber(raw: string | undefined): number {
  if (!raw || raw === '—') return 0;
  const cleaned = raw.replace(/,/g, '').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function ReportTrendChart({ table }: { table: ReportTable }) {
  const hasOutput = table.columns[1] === '内容产出（篇）';
  const offset = hasOutput ? 1 : 0;
  const series = [
    { idx: 1, label: hasOutput ? '内容产出' : '发布记录', color: 'var(--chart-primary)' },
    ...(hasOutput ? [{ idx: 2, label: '全渠道分发', color: 'var(--accent-amber)' }] : []),
    { idx: 2 + offset, label: '完成活动', color: 'var(--accent-emerald)' },
    { idx: 3 + offset, label: '布道行为', color: 'var(--accent-purple)' },
    { idx: 4 + offset, label: '有效贡献者', color: 'var(--accent-cyan)' },
  ];
  const parsedRows = table.rows.map(row => ({
    period: row[0],
    values: series.map(s => ({ ...s, raw: row[s.idx] ?? '—', num: parseFormattedNumber(row[s.idx]) })),
  }));
  const maxBySeries = Object.fromEntries(
    series.map(s => [
      s.idx,
      Math.max(1, ...parsedRows.map(r => r.values.find(v => v.idx === s.idx)?.num ?? 0)),
    ]),
  );
  if (parsedRows.length === 0) return null;

  return (
    <div className="report-chart-block mt-3 rounded-md border border-[var(--card-border)] bg-[var(--field-bg)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <span className="text-xs font-medium text-secondary">分段活跃度对比图</span>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-secondary">
          {series.map(s => (
            <span key={s.label} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>
      <div className="space-y-2.5">
        {parsedRows.map(row => (
          <div key={row.period} className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-2 text-xs">
            <span className="font-medium tabular-nums text-secondary">{row.period}</span>
            <div className={`grid grid-cols-2 gap-2 ${hasOutput ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
              {row.values.map(v => {
                const pct = v.num > 0 ? Math.max(8, Math.round((v.num / maxBySeries[v.idx]) * 100)) : 0;
                return (
                  <div key={v.label} className="flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--card-border)]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: v.color }}
                      />
                    </div>
                    <span className="w-8 text-right tabular-nums text-[11px] text-primary">{v.raw}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ReportChannelShareChart({ table }: { table: ReportTable }) {
  const rowsWithReads = table.rows
    .map(row => ({
      channel: row[0],
      articles: row[1],
      readsRaw: row[3],
      reads: parseFormattedNumber(row[3]),
    }))
    .filter(r => r.reads > 0);
  const totalReads = rowsWithReads.reduce((sum, r) => sum + r.reads, 0);
  if (rowsWithReads.length === 0 || totalReads <= 0) return null;

  return (
    <div className="report-chart-block mt-3 rounded-md border border-[var(--card-border)] bg-[var(--field-bg)] p-3.5">
      <div className="flex items-center justify-between mb-2.5">
        <span className="text-xs font-medium text-secondary">各渠道已知阅读量分布</span>
        <span className="text-[11px] text-muted tabular-nums">合计 {totalReads.toLocaleString('zh-CN')} 次</span>
      </div>
      <div className="space-y-2">
        {rowsWithReads.map(row => {
          const share = (row.reads / totalReads) * 100;
          return (
            <div key={row.channel} className="grid grid-cols-[76px_1fr_116px] items-center gap-2.5 text-xs">
              <span className="truncate font-medium text-primary">{row.channel}</span>
              <div className="h-2.5 overflow-hidden rounded-full bg-[var(--card-border)]">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(4, Math.round(share))}%`,
                    backgroundColor: 'var(--chart-primary)',
                  }}
                />
              </div>
              <span className="text-right tabular-nums text-[11px] text-secondary">
                {row.readsRaw} ({share.toFixed(1)}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<p className="event-empty" role="status">正在汇总报告…</p>}>
      <ReportsPageContent />
    </Suspense>
  );
}

function ReportsPageContent() {
  const today = getBeijingDate();
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));
  const searchParams = useSearchParams();

  const initial = useMemo(
    () => parseUrlSelection(searchParams, currentYear, currentMonth),
    // Read initial URL state and update on browser navigation
    [searchParams, currentYear, currentMonth],
  );

  const [kind, setKind] = useState<ReportKind>(initial.kind);
  const [year, setYear] = useState(initial.year);
  const [index, setIndex] = useState(initial.index);
  const [viewingLive, setViewingLive] = useState(initial.preview);

  // Sync state when browser Back/Forward updates searchParams
  useEffect(() => {
    setKind(initial.kind);
    setYear(initial.year);
    setIndex(initial.index);
    setViewingLive(initial.preview);
  }, [initial.kind, initial.year, initial.index, initial.preview]);

  const limit = maxPartFor(kind, year, currentYear, currentMonth);
  const part = Math.min(index, limit);
  const key = periodKeyFor(kind, year, part);

  const [response, setResponse] = useState<ReportApiPayload | null>(null);
  const [statuses, setStatuses] = useState<Record<string, ReportPeriodStatus>>({});
  const [draftNotes, setDraftNotes] = useState<ReportManualNotes>(EMPTY_NOTES);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  function syncUrl(nextKind: ReportKind, nextKey: string, nextPreview: boolean) {
    const params = new URLSearchParams({ kind: nextKind, key: nextKey });
    if (nextPreview) params.set('preview', '1');
    window.history.pushState(null, '', `/reports?${params.toString()}`);
  }

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ kind, key });
    if (viewingLive) params.set('preview', '1');
    fetch('/api/reports?' + params.toString(), { cache: 'no-store', signal: controller.signal })
      .then(async r => {
        const body = (await r.json().catch(() => ({}))) as ReportApiPayload & { error?: string };
        if (!r.ok) throw new Error(body.error || '报告加载失败');
        if (controller.signal.aborted) return;
        setResponse(body);
        if (body.statuses) setStatuses(body.statuses);
        const incomingNotes = normalizeReportNotes(body.notes);
        setDraftNotes(incomingNotes);
        setNotesExpanded(hasReportNotes(incomingNotes));
      })
      .catch(e => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '报告加载失败');
      });
    return () => controller.abort();
  }, [kind, key, viewingLive, reload]);

  const report =
    response?.document.period.kind === kind && response.document.period.key === key ? response : null;
  const isDiffMode = Boolean(report && viewingLive && report.revision && report.liveDocument);
  const activeDocument =
    isDiffMode && report?.liveDocument ? report.liveDocument : report?.document ?? null;
  const draftDocument = report?.document ?? null;
  const savedNotes = normalizeReportNotes(report?.notes);
  const notesDirty = report ? !notesEqual(draftNotes, savedNotes) : false;

  function resetPeriodState() {
    setError('');
    setNotice('');
    setViewingLive(false);
    setResponse(null);
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作未完成，请重试');
    } finally {
      setBusy(false);
    }
  }

  async function postAction(
    action: 'generate' | 'save_notes' | 'finalize' | 'unfinalize',
    includeNotes = true,
  ) {
    const r = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind,
        key,
        action,
        revision: report?.revision,
        ...(includeNotes ? { notes: draftNotes } : {}),
      }),
    });
    const saved = (await r.json().catch(() => ({}))) as ReportApiPayload & { error?: string };
    if (!r.ok) throw new Error(saved.error || '操作未完成，请重试');
    setViewingLive(false);
    syncUrl(kind, key, false);
    setResponse(saved);
    if (saved.statuses) setStatuses(saved.statuses);
    setDraftNotes(normalizeReportNotes(saved.notes));
    if (action === 'finalize') setNotice('报告已定稿并锁定');
    else if (action === 'unfinalize') setNotice('已解除定稿，现在可以修改点评或刷新数据');
    else if (action === 'save_notes') setNotice('运营补充点评已保存');
    else setNotice(saved.finalized_at ? '这份报告已定稿' : '草稿数据已更新（补充点评已保留）');
  }

  const kpis = activeDocument ? deriveReportKpis(activeDocument) : [];
  const draftKpis = isDiffMode && draftDocument ? deriveReportKpis(draftDocument) : [];
  const checks = activeDocument?.checks ?? [];

  // Count how many KPI cards or table cells differ between saved draft and live preview
  const diffCount = useMemo(() => {
    if (!isDiffMode || !draftDocument || !activeDocument) return 0;
    let count = 0;
    const dKpis = deriveReportKpis(draftDocument);
    const lKpis = deriveReportKpis(activeDocument);
    for (let i = 0; i < lKpis.length; i++) {
      if (dKpis[i] && dKpis[i].value !== lKpis[i].value) count += 1;
    }
    for (const liveSec of activeDocument.sections) {
      if (!liveSec.table) continue;
      const draftSec = draftDocument.sections.find(s => s.title === liveSec.title);
      if (!draftSec?.table) continue;
      const draftRowMap = new Map(draftSec.table.rows.map(r => [r[0], r.slice(1)]));
      for (const [label, ...vals] of liveSec.table.rows) {
        const prevVals = draftRowMap.get(label);
        if (!prevVals) {
          count += 1;
        } else {
          for (let j = 0; j < vals.length; j++) {
            if (prevVals[j] !== undefined && prevVals[j] !== vals[j]) count += 1;
          }
        }
      }
    }
    return count;
  }, [isDiffMode, draftDocument, activeDocument]);

  const statusLabel = report?.finalized_at
    ? '已定稿'
    : isDiffMode
      ? '最新实时预览（未覆盖草稿）'
      : report?.revision
        ? '已存草稿'
        : '实时预览';

  return (
    <div className="event-workspace">
      <header className="event-heading report-no-print">
        <div>
          <h1>运营报告</h1>
          <small>支持自动汇总看板数据、报前缺口体检、人工补充点评，以及飞书简报 / Markdown / Word / PDF 导出</small>
        </div>
      </header>

      <nav aria-label="报告类型" className="event-tabs report-no-print">
        {kinds.map(([value, label]) => (
          <button
            type="button"
            key={value}
            aria-pressed={kind === value}
            disabled={busy}
            onClick={() => {
              if (kind !== value) {
                const nextIdx = value === 'quarter' ? Math.ceil(currentMonth / 3) : currentMonth;
                const nextLim = maxPartFor(value, year, currentYear, currentMonth);
                const nextKey = periodKeyFor(value, year, Math.min(nextIdx, nextLim));
                resetPeriodState();
                setStatuses({});
                setKind(value);
                setIndex(nextIdx);
                syncUrl(value, nextKey, false);
              }
            }}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="event-toolbar report-no-print">
        <div className="event-inline">
          <select
            aria-label="报告年份"
            value={year}
            disabled={busy}
            onChange={e => {
              const nextYear = Number(e.target.value);
              const nextLimit = maxPartFor(kind, nextYear, currentYear, currentMonth);
              const nextPart = Math.min(index, nextLimit);
              const nextKey = periodKeyFor(kind, nextYear, nextPart);
              resetPeriodState();
              setStatuses({});
              setYear(nextYear);
              setIndex(nextPart);
              syncUrl(kind, nextKey, false);
            }}
          >
            {Array.from({ length: Math.max(1, currentYear - 2021) }, (_, i) => currentYear - i).map(y => (
              <option key={y} value={y}>
                {y} 年{kind === 'year' ? statusSuffix(statuses[String(y)]) : ''}
              </option>
            ))}
          </select>

          {kind !== 'year' && (
            <select
              aria-label={kind === 'month' ? '报告月份' : '报告季度'}
              value={part}
              disabled={busy}
              onChange={e => {
                const nextPart = Number(e.target.value);
                const nextKey = periodKeyFor(kind, year, nextPart);
                resetPeriodState();
                setIndex(nextPart);
                syncUrl(kind, nextKey, false);
              }}
            >
              {Array.from({ length: limit }, (_, i) => i + 1).map(i => {
                const optionKey = periodKeyFor(kind, year, i);
                return (
                  <option key={i} value={i}>
                    {kind === 'month' ? `${i} 月` : `第 ${i} 季度`}
                    {statusSuffix(statuses[optionKey])}
                  </option>
                );
              })}
            </select>
          )}

          {report && !report.finalized_at && report.revision && (
            <button
              type="button"
              className="event-button"
              aria-pressed={viewingLive}
              disabled={busy}
              onClick={() => {
                const nextLive = !viewingLive;
                setNotice('');
                setError('');
                setViewingLive(nextLive);
                syncUrl(kind, key, nextLive);
              }}
              title="高亮对比后台刚补录的最新实时数据与当前已存草稿"
            >
              <Eye size={15} />
              {viewingLive ? '返回已存草稿' : '对比实时数据'}
            </button>
          )}
        </div>

        {report && activeDocument && (
          <div className="event-inline">
            {!report.finalized_at && (
              <button
                type="button"
                className="event-button"
                disabled={busy}
                onClick={() => void run(() => postAction('generate', true))}
                title="重新拉取最新看板统计，已填写的运营补充点评会自动保留"
              >
                {report.revision ? <RefreshCw size={15} /> : <Save size={15} />}
                {report.revision ? '刷新草稿数据' : '保存草稿'}
              </button>
            )}

            {report.revision && !report.finalized_at && report.document.period.closed && (
              <button
                type="button"
                className="event-button event-primary"
                disabled={busy || viewingLive}
                title={viewingLive ? '请先点击“刷新草稿数据”或返回已存草稿后再定稿' : '锁定当前报告快照'}
                onClick={() => {
                  if (confirm('定稿后将锁定当前报告数据与点评，不随看板后续更新变化。确定定稿？')) {
                    void run(() => postAction('finalize', true));
                  }
                }}
              >
                <FileCheck size={15} />
                定稿
              </button>
            )}

            {report.finalized_at && report.revision && (
              <button
                type="button"
                className="event-button"
                disabled={busy}
                onClick={() => {
                  if (confirm('解除定稿后可修改补充点评或刷新统计数据，完成后需重新定稿。确定解除定稿？')) {
                    void run(() => postAction('unfinalize', false));
                  }
                }}
              >
                <LockOpen size={15} />
                解除定稿
              </button>
            )}

            <button
              type="button"
              className="event-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await navigator.clipboard.writeText(reportBriefText(activeDocument, draftNotes));
                  setNotice('飞书简报已复制（不含底部长明细，可直接粘贴到飞书群）');
                })
              }
            >
              <Clipboard size={15} />
              复制飞书简报
            </button>

            <button
              type="button"
              className="event-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await navigator.clipboard.writeText(reportMarkdown(activeDocument, draftNotes));
                  setNotice('完整 Markdown 已复制（粘贴到飞书云文档可自动生成标题与表格）');
                })
              }
            >
              <FileText size={15} />
              复制 Markdown
            </button>

            <button
              type="button"
              className="event-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const { reportWord } = await import('@/lib/report-word');
                  const url = URL.createObjectURL(await reportWord(activeDocument, draftNotes));
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `IvorySQL 运营报告 ${key}.docx`;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  setTimeout(() => URL.revokeObjectURL(url), 10000);
                })
              }
            >
              <Download size={15} />
              导出 Word
            </button>

            <button
              type="button"
              className="event-button"
              disabled={busy}
              onClick={() => window.print()}
              title="调用浏览器打印或另存为排版好的 PDF 报告"
            >
              <Printer size={15} />
              导出 PDF / 打印
            </button>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="event-error mb-3 report-no-print">
          {error}{' '}
          <button
            type="button"
            className="underline ml-2"
            onClick={() => {
              setError('');
              setReload(n => n + 1);
            }}
          >
            重新加载
          </button>
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="report-no-print mb-4 rounded-md border border-[var(--card-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent-text)]"
        >
          {notice}
        </p>
      )}
      {!report && !error && (
        <p className="event-empty" role="status">
          正在汇总报告…
        </p>
      )}

      {report && activeDocument && (
        <article className="min-w-0 break-words space-y-5">
          {/* Header & Status Pill */}
          <header className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-xl font-semibold text-primary">
                    {activeDocument.period.label}社区运营
                    {kind === 'month' ? '月报' : kind === 'quarter' ? '季报' : '年报'}
                  </h2>
                  <span
                    className={`event-badge report-no-print ${
                      report.finalized_at
                        ? 'event-stage-completed'
                        : report.revision
                          ? ''
                          : 'event-stage-recorded'
                    }`}
                  >
                    {statusLabel}
                  </span>
                  {!activeDocument.period.closed && (
                    <span className="event-badge event-stage-intent">周期进行中</span>
                  )}
                </div>
                <small className="mt-1.5">
                  统计范围：{activeDocument.period.start} 至 {activeDocument.period.end}
                  {' · '}数据快照生成于{' '}
                  {new Date(activeDocument.generatedAt).toLocaleString('zh-CN', {
                    timeZone: 'Asia/Shanghai',
                    hour12: false,
                  })}
                  {report.finalized_at &&
                    ` · 定稿于 ${new Date(report.finalized_at).toLocaleString('zh-CN', {
                      timeZone: 'Asia/Shanghai',
                      hour12: false,
                    })}`}
                </small>
              </div>
            </div>

            {/* Jump TOC */}
            <nav className="event-inline mt-4 pt-3 border-t border-[var(--card-border)] report-no-print" aria-label="报告目录">
              <a href="#report-kpis" className="event-text-button text-xs">
                核心指标
              </a>
              <span className="text-muted">·</span>
              <a href="#report-notes" className="event-text-button text-xs">
                补充点评
              </a>
              <span className="text-muted">·</span>
              <a href="#report-summary" className="event-text-button text-xs">
                运营摘要
              </a>
              {activeDocument.sections.map((section, i) => (
                <span key={section.title} className="inline-flex items-center gap-2">
                  <span className="text-muted">·</span>
                  <a href={`#report-section-${i}`} className="event-text-button text-xs">
                    {section.title}
                  </a>
                </span>
              ))}
            </nav>
          </header>

          {/* Live vs Draft Visual Diff Summary Banner */}
          {isDiffMode && (
            <section
              role="status"
              aria-label="实时数据对比提示"
              className="report-no-print card p-4 border-[var(--accent-text)] bg-[var(--accent-soft)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-[var(--accent-text)] font-medium">
                  <Sparkles size={15} className="shrink-0" />
                  {diffCount > 0 ? (
                    <span>
                      检测到最新看板数据与已存草稿有 <strong>{diffCount}</strong> 处差异，下方已用{' '}
                      <span className="underline">草稿值 → 最新值</span> 高亮标出。
                    </span>
                  ) : (
                    <span>当前已存草稿与最新实时看板数据完全一致，没有任何指标差异。</span>
                  )}
                </div>
                {diffCount > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => postAction('generate', true))}
                    className="event-button event-primary"
                  >
                    <RefreshCw size={13} />
                    确认并刷新到草稿
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Pre-report Health Checkup Banner (Admin workflow loop) */}
          {!report.finalized_at && (
            <section aria-label="报前数据体检" className="card p-4 report-no-print">
              {checks.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-[var(--accent-emerald)]">
                  <CheckCircle2 size={16} className="shrink-0" />
                  <span>报前数据体检通过：本期文章阅读量、活动成果、布道日期与 GitHub 快照均已完整。</span>
                </div>
              ) : (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2 text-sm font-medium text-[var(--accent-amber)]">
                      <AlertCircle size={16} className="shrink-0" />
                      <span>报前数据体检（发现 {checks.length} 项待补齐记录，补录后点击“刷新草稿数据”即可同步）</span>
                    </div>
                  </div>
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {checks.map(item => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-md border border-[var(--card-border)] bg-[var(--field-bg)] px-3 py-2 text-xs"
                      >
                        <span className="text-secondary">{item.label}</span>
                        <Link
                          href={item.href}
                          className="inline-flex items-center gap-1 shrink-0 font-medium text-[var(--accent-text)] hover:underline"
                        >
                          {item.actionLabel}
                          <ArrowUpRight size={13} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* 5-Card Executive KPI Overview (with live diff highlights when comparing) */}
          <section id="report-kpis" aria-label="核心指标概览" className="scroll-mt-24">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {kpis.map((kpi, idx) => {
                const draftKpi = draftKpis[idx];
                const changed = Boolean(isDiffMode && draftKpi && draftKpi.value !== kpi.value);
                return (
                  <div
                    key={kpi.label}
                    className={`card p-4 flex flex-col justify-between ${
                      changed ? 'ring-1 ring-[var(--accent-emerald)]' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-secondary">{kpi.label}</span>
                      {kpi.delta && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            kpi.tone === 'positive'
                              ? 'bg-emerald-500/15 text-[var(--accent-emerald)]'
                              : kpi.tone === 'negative'
                                ? 'bg-red-500/15 text-[var(--accent-red)]'
                                : 'bg-[var(--field-bg)] text-muted'
                          }`}
                        >
                          {kpi.delta}
                        </span>
                      )}
                    </div>
                    {changed && draftKpi ? (
                      <div className="my-2">
                        <div className="text-xs line-through text-muted tabular-nums">草稿：{draftKpi.value}</div>
                        <div className="text-2xl font-bold tabular-nums text-[var(--accent-emerald)]">
                          → {kpi.value}
                        </div>
                      </div>
                    ) : (
                      <div className="my-2 text-2xl font-bold tabular-nums text-primary">{kpi.value}</div>
                    )}
                    <div className="text-xs text-muted">{kpi.sub}</div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Manual Operational Commentary & Highlights */}
          {(hasReportNotes(draftNotes) || !report.finalized_at) && (
            <section
              id="report-notes"
              className={`card p-5 scroll-mt-24 ${!hasReportNotes(draftNotes) ? 'report-no-print' : ''}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <PenLine size={16} className="text-[var(--accent-text)]" />
                  <h3 className="text-[15px] font-semibold text-primary">运营补充点评</h3>
                  {notesDirty && (
                    <span className="event-badge event-stage-intent report-no-print">有未保存修改</span>
                  )}
                </div>
                {!report.finalized_at && (
                  <div className="event-inline report-no-print">
                    <button
                      type="button"
                      className="event-button"
                      onClick={() => setNotesExpanded(v => !v)}
                    >
                      {notesExpanded ? '收起编辑框' : hasReportNotes(draftNotes) ? '编辑点评' : '添加人工点评'}
                    </button>
                    {(notesExpanded || notesDirty) && (
                      <button
                        type="button"
                        className="event-button event-primary"
                        disabled={busy || !notesDirty}
                        onClick={() => void run(() => postAction('save_notes', true))}
                      >
                        <Save size={14} />
                        保存点评
                      </button>
                    )}
                  </div>
                )}
              </div>

              {!report.finalized_at && notesExpanded ? (
                <div className="mt-3 space-y-3 report-no-print">
                  <p className="text-xs text-muted">
                    此处填写的重点与点评单独保存，后续点击“刷新草稿数据”更新统计数字时不会被覆盖，并会自动包含在飞书简报、Markdown、Word 和打印 PDF 中。
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <label className="event-field">
                      <span>本期亮点</span>
                      <textarea
                        rows={3}
                        value={draftNotes.highlights}
                        onChange={e => setDraftNotes(prev => ({ ...prev, highlights: e.target.value }))}
                        placeholder="例如：配合新版本发布完成多渠道宣发；某场联合直播互动创近期新高…"
                      />
                    </label>
                    <label className="event-field">
                      <span>运营补充说明</span>
                      <textarea
                        rows={3}
                        value={draftNotes.commentary}
                        onChange={e => setDraftNotes(prev => ({ ...prev, commentary: e.target.value }))}
                        placeholder="补充机器统计之外的背景说明、外部大号转发情况或跨团队协作进展…"
                      />
                    </label>
                    <label className="event-field">
                      <span>下期重点推进</span>
                      <textarea
                        rows={3}
                        value={draftNotes.nextFocus}
                        onChange={e => setDraftNotes(prev => ({ ...prev, nextFocus: e.target.value }))}
                        placeholder="例如：启动新年度布道者招募、跟进重点技术专题约稿与线下活动筹备…"
                      />
                    </label>
                  </div>
                </div>
              ) : null}

              {hasReportNotes(draftNotes) ? (
                <div className={`mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 ${!report.finalized_at && notesExpanded ? 'hidden print:grid' : ''}`}>
                  {draftNotes.highlights.trim() && (
                    <div className="rounded-md border border-[var(--card-border)] bg-[var(--field-bg)] p-3">
                      <div className="text-xs font-semibold text-[var(--accent-text)] mb-1">本期亮点</div>
                      <p className="text-sm whitespace-pre-wrap text-primary">{draftNotes.highlights}</p>
                    </div>
                  )}
                  {draftNotes.commentary.trim() && (
                    <div className="rounded-md border border-[var(--card-border)] bg-[var(--field-bg)] p-3">
                      <div className="text-xs font-semibold text-[var(--accent-text)] mb-1">运营补充说明</div>
                      <p className="text-sm whitespace-pre-wrap text-primary">{draftNotes.commentary}</p>
                    </div>
                  )}
                  {draftNotes.nextFocus.trim() && (
                    <div className="rounded-md border border-[var(--card-border)] bg-[var(--field-bg)] p-3">
                      <div className="text-xs font-semibold text-[var(--accent-text)] mb-1">下期重点推进</div>
                      <p className="text-sm whitespace-pre-wrap text-primary">{draftNotes.nextFocus}</p>
                    </div>
                  )}
                </div>
              ) : !notesExpanded ? (
                <p className="mt-2 text-xs text-muted report-no-print">
                  暂未填写人工补充点评，可点击右上角“添加人工点评”补充本期亮点、背景说明或下期重点。
                </p>
              ) : null}
            </section>
          )}

          {/* Main Report Sections inside clean Card */}
          <div className="card p-5">
            <section className="scroll-mt-24" id="report-summary">
              <h3 className="text-[15px] font-semibold mb-3">运营摘要</h3>
              <ul className="list-disc space-y-2 pl-5">
                {activeDocument.summary.map((item, i) => {
                  const summaryChanged = Boolean(
                    isDiffMode && draftDocument && draftDocument.summary[i] !== item,
                  );
                  return (
                    <li key={i}>
                      {item}
                      {summaryChanged && (
                        <span className="ml-2 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-emerald)] report-no-print">
                          有更新
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            {activeDocument.sections.map((section, i) => {
              const draftSection =
                isDiffMode && draftDocument
                  ? draftDocument.sections.find(s => s.title === section.title)
                  : undefined;
              const draftRowMap = new Map(
                (draftSection?.table?.rows ?? []).map(r => [r[0], r.slice(1)]),
              );

              return (
                <section
                  className="event-band scroll-mt-24"
                  id={`report-section-${i}`}
                  key={section.title}
                >
                  <h3>{section.title}</h3>
                  <ul className="list-disc space-y-2 pl-5">
                    {section.lines.map((row, lineIdx) => (
                      <li key={lineIdx}>
                        {row.text}
                        {row.links?.map(({ label, url }, j) => (
                          <a
                            key={j}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="event-text-button ml-2 underline"
                          >
                            {label}
                          </a>
                        ))}
                      </li>
                    ))}
                  </ul>

                  {/* Visual Mini-Charts */}
                  {section.table && section.title.startsWith('期内趋势') && (
                    <ReportTrendChart table={section.table} />
                  )}
                  {section.table && section.title === '内容表现分析' && (
                    <ReportChannelShareChart table={section.table} />
                  )}

                  {section.table && (
                    <div
                      className="mt-3 max-w-full overflow-x-auto rounded-md border border-[var(--card-border)]"
                      role="region"
                      aria-label={section.title + '明细'}
                      tabIndex={0}
                    >
                      <table
                        className="w-full min-w-[580px] border-collapse text-left text-sm tabular-nums"
                        aria-label={section.title + '表'}
                      >
                        <thead>
                          <tr className="border-b border-[var(--card-border)] bg-[var(--field-bg)]">
                            {section.table.columns.map((column, colIdx) => (
                              <th
                                key={column}
                                scope="col"
                                className={`px-3 py-2 font-medium text-secondary ${colIdx ? 'text-right' : ''}`}
                              >
                                {column}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {section.table.rows.map(([label, ...values], rowIdx) => {
                            const draftVals = isDiffMode ? draftRowMap.get(label) : undefined;
                            const isNewRow = Boolean(isDiffMode && draftSection?.table && !draftVals);
                            return (
                              <tr
                                key={rowIdx}
                                className={`border-b border-[var(--card-border)] last:border-b-0 ${
                                  isNewRow ? 'bg-emerald-500/10' : ''
                                }`}
                              >
                                <th scope="row" className="px-3 py-2 font-medium text-primary">
                                  {label}
                                  {isNewRow && (
                                    <span className="ml-1.5 rounded bg-emerald-500/15 px-1 py-0.5 text-[10px] text-[var(--accent-emerald)]">
                                      新增
                                    </span>
                                  )}
                                </th>
                                {values.map((value, valIdx) => {
                                  const prevVal = draftVals?.[valIdx];
                                  const cellChanged = Boolean(
                                    isDiffMode && prevVal !== undefined && prevVal !== value,
                                  );
                                  return (
                                    <td key={valIdx} className="px-3 py-2 text-right text-primary">
                                      {cellChanged ? (
                                        <span>
                                          <span className="line-through text-muted mr-1">{prevVal}</span>
                                          <span className="font-semibold text-[var(--accent-emerald)]">
                                            → {value}
                                          </span>
                                        </span>
                                      ) : (
                                        value
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {!!section.appendix?.length && (
                    <div className="report-no-print">
                      <ReportAppendix
                        key={`${activeDocument.generatedAt}-${section.title}`}
                        rows={section.appendix}
                        title={section.title}
                      />
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </article>
      )}
    </div>
  );
}
