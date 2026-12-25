'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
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
  RefreshCw,
  Save,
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

function statusSuffix(status?: ReportPeriodStatus): string {
  if (status === 'finalized') return ' · 已定稿';
  if (status === 'draft') return ' · 草稿';
  return '';
}

export default function ReportsPage() {
  const today = getBeijingDate();
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));

  const [kind, setKind] = useState<ReportKind>('month');
  const [year, setYear] = useState(currentYear);
  const [index, setIndex] = useState(currentMonth);
  const limit =
    year < currentYear
      ? kind === 'month'
        ? 12
        : 4
      : kind === 'month'
        ? currentMonth
        : Math.ceil(currentMonth / 3);
  const part = Math.min(index, limit);
  const key = periodKeyFor(kind, year, part);

  const [response, setResponse] = useState<ReportApiPayload | null>(null);
  const [statuses, setStatuses] = useState<Record<string, ReportPeriodStatus>>({});
  const [draftNotes, setDraftNotes] = useState<ReportManualNotes>(EMPTY_NOTES);
  const [viewingLive, setViewingLive] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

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
  const activeDocument =
    report && viewingLive && report.liveDocument ? report.liveDocument : report?.document ?? null;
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
    setResponse(saved);
    if (saved.statuses) setStatuses(saved.statuses);
    setDraftNotes(normalizeReportNotes(saved.notes));
    if (action === 'finalize') setNotice('报告已定稿并锁定');
    else if (action === 'unfinalize') setNotice('已解除定稿，现在可以修改点评或刷新数据');
    else if (action === 'save_notes') setNotice('运营补充点评已保存');
    else setNotice(saved.finalized_at ? '这份报告已定稿' : '草稿数据已更新（补充点评已保留）');
  }

  const kpis = activeDocument ? deriveReportKpis(activeDocument) : [];
  const checks = activeDocument?.checks ?? [];
  const statusLabel = report?.finalized_at
    ? '已定稿'
    : viewingLive && report?.revision
      ? '最新实时预览（未覆盖草稿）'
      : report?.revision
        ? '已存草稿'
        : '实时预览';

  return (
    <div className="event-workspace">
      <header className="event-heading">
        <div>
          <h1>运营报告</h1>
          <small>支持自动汇总看板数据、报前缺口体检、人工补充点评，以及飞书简报 / Markdown / Word 导出</small>
        </div>
      </header>

      <nav aria-label="报告类型" className="event-tabs">
        {kinds.map(([value, label]) => (
          <button
            type="button"
            key={value}
            aria-pressed={kind === value}
            disabled={busy}
            onClick={() => {
              if (kind !== value) {
                resetPeriodState();
                setStatuses({});
                setKind(value);
                setIndex(value === 'quarter' ? Math.ceil(currentMonth / 3) : currentMonth);
              }
            }}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="event-toolbar">
        <div className="event-inline">
          <select
            aria-label="报告年份"
            value={year}
            disabled={busy}
            onChange={e => {
              const nextYear = Number(e.target.value);
              const nextLimit =
                nextYear < currentYear
                  ? kind === 'month'
                    ? 12
                    : 4
                  : kind === 'month'
                    ? currentMonth
                    : Math.ceil(currentMonth / 3);
              resetPeriodState();
              setStatuses({});
              setYear(nextYear);
              setIndex(prev => Math.min(prev, nextLimit));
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
                resetPeriodState();
                setIndex(Number(e.target.value));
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
                setNotice('');
                setError('');
                setViewingLive(v => !v);
              }}
              title="对比后台刚补录的最新实时数据与当前已存草稿"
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
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="event-error mb-3">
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
          className="mb-4 rounded-md border border-[var(--card-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent-text)]"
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
                    className={`event-badge ${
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
            <nav className="event-inline mt-4 pt-3 border-t border-[var(--card-border)]" aria-label="报告目录">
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

          {/* Pre-report Health Checkup Banner (Admin workflow loop) */}
          {!report.finalized_at && (
            <section aria-label="报前数据体检" className="card p-4">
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

          {/* 5-Card Executive KPI Overview */}
          <section id="report-kpis" aria-label="核心指标概览" className="scroll-mt-24">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {kpis.map(kpi => (
                <div key={kpi.label} className="card p-4 flex flex-col justify-between">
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
                  <div className="my-2 text-2xl font-bold tabular-nums text-primary">{kpi.value}</div>
                  <div className="text-xs text-muted">{kpi.sub}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Manual Operational Commentary & Highlights (Preserved across draft regenerations) */}
          <section id="report-notes" className="card p-5 scroll-mt-24">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PenLine size={16} className="text-[var(--accent-text)]" />
                <h3 className="text-[15px] font-semibold text-primary">运营补充点评</h3>
                {notesDirty && (
                  <span className="event-badge event-stage-intent">有未保存修改</span>
                )}
              </div>
              {!report.finalized_at && (
                <div className="event-inline">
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
              <div className="mt-3 space-y-3">
                <p className="text-xs text-muted">
                  此处填写的重点与点评单独保存，后续点击“刷新草稿数据”更新统计数字时不会被覆盖，并会自动包含在飞书简报、Markdown 和 Word 导出中。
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
            ) : hasReportNotes(draftNotes) ? (
              <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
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
            ) : (
              <p className="mt-2 text-xs text-muted">
                {report.finalized_at
                  ? '本期未填写人工补充点评（如需补充，可点击右上角“解除定稿”后编辑）。'
                  : '暂未填写人工补充点评，可点击右上角“添加人工点评”补充本期亮点、背景说明或下期重点。'}
              </p>
            )}
          </section>

          {/* Main Report Sections inside clean Card */}
          <div className="card p-5">
            <section className="scroll-mt-24" id="report-summary">
              <h3 className="text-[15px] font-semibold mb-3">运营摘要</h3>
              <ul className="list-disc space-y-2 pl-5">
                {activeDocument.summary.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </section>

            {activeDocument.sections.map((section, i) => (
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
                        {section.table.rows.map(([label, ...values], rowIdx) => (
                          <tr key={rowIdx} className="border-b border-[var(--card-border)] last:border-b-0">
                            <th scope="row" className="px-3 py-2 font-medium text-primary">
                              {label}
                            </th>
                            {values.map((value, valIdx) => (
                              <td key={valIdx} className="px-3 py-2 text-right text-primary">
                                {value}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {!!section.appendix?.length && (
                  <ReportAppendix
                    key={`${activeDocument.generatedAt}-${section.title}`}
                    rows={section.appendix}
                    title={section.title}
                  />
                )}
              </section>
            ))}
          </div>
        </article>
      )}
    </div>
  );
}
