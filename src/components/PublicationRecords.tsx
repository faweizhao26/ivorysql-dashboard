'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { CONTENT_PLATFORMS } from '@/lib/content-overview';
import { maxPublicationEdits, type PublicationPlan, type PublicationRecord } from '@/lib/publication';
import { PublicationRecordDialog } from './PublicationRecordDialog';

const pageSize = 15;
const platformNames = new Map<string, string>([
  ...CONTENT_PLATFORMS.map(p => [p.key, p.name] as const),
  ['ifclub', 'IFCLUB'],
  ['juejin', '掘金'],
]);
const platformName = (platform: string) => platformNames.get(platform) ?? platform;

function articleLink(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function PublicationRecords({ month, latestMonth, onMonthChange, plans, onSaved }: {
  month: string;
  latestMonth: string;
  onMonthChange: (month: string) => void;
  plans: PublicationPlan[];
  onSaved: (date?: string) => void;
}) {
  const [records, setRecords] = useState<PublicationRecord[] | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [platform, setPlatform] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [dialog, setDialog] = useState<{ items: PublicationRecord[]; remove?: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/content/calendar/records?' + new URLSearchParams({ month }), {
          cache: 'no-store', signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok || !Array.isArray(data.records)) throw new Error(data.error || '发布记录加载失败');
        if (!controller.signal.aborted) setRecords(data.records);
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : '发布记录加载失败');
      }
    }
    void load();
    return () => controller.abort();
  }, [month, version]);

  const channels = [...new Set((records ?? []).map(row => row.platform))];
  const matching = (records ?? []).filter(row => !platform || row.platform === platform);
  const totalPages = Math.max(1, Math.ceil(matching.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const rows = matching.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  function refresh() {
    setSelected([]);
    setRecords(null);
    setError('');
    setVersion(n => n + 1);
  }

  return <section className="event-band" aria-labelledby="publication-records-title">
    <h3 id="publication-records-title">实际发布记录</h3>
    <div className="event-toolbar">
      <div className="event-inline">
        <input aria-label="实发记录月份" type="month" value={month} max={latestMonth} onChange={e => {
          if (/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(e.target.value) && e.target.value <= latestMonth) onMonthChange(e.target.value);
        }} />
        <select aria-label="筛选发布渠道" value={platform} onChange={e => { setPlatform(e.target.value); setPage(1); setSelected([]); }}>
          <option value="">全部渠道</option>
          {channels.map(key => <option key={key} value={key}>{platformName(key)}</option>)}
        </select>
        <button type="button" className="event-icon" title="刷新发布记录" aria-label="刷新发布记录"
          disabled={!records && !error} onClick={refresh}><RefreshCw size={16} /></button>
      </div>
      <div className="event-inline">
        {selected.length > 0 && <button type="button" className="event-text-button" onClick={() => setSelected([])}>清空选择</button>}
        {records && <small role="status">{matching.length} 条渠道发布记录</small>}
        <button type="button" className="event-button" disabled={!selected.length}
          onClick={() => setDialog({ items: matching.filter(r => selected.includes(r.id)) })}>
          <Pencil size={15} />批量修改{selected.length ? '（' + selected.length + '）' : ''}
        </button>
      </div>
    </div>
    {error ? <p className="event-error" role="alert">{error}</p> : !records ? <p className="event-empty" role="status">正在加载发布记录…</p>
      : !rows.length ? <p className="event-empty">{platform ? '所选渠道本月暂无发布记录' : '本月暂无发布记录'}</p>
      : <div className="event-table-wrap" role="region" aria-label="实际发布记录表" tabIndex={0}>
        <table className="w-full text-left text-sm sm:min-w-[42rem] max-sm:block">
          <thead className="event-muted max-sm:sr-only"><tr className="border-b border-[var(--card-border)]">
            <th scope="col" className="w-10 pl-2">选择</th>
            <th scope="col" className="px-3 py-2 font-medium">发布日期</th>
            <th scope="col" className="px-3 py-2 font-medium">渠道</th>
            <th scope="col" className="px-3 py-2 font-medium">文章</th>
            <th scope="col" className="px-3 py-2 font-medium">关联排期</th>
            <th scope="col" className="sticky right-0 bg-[var(--card-bg)] px-2 py-2 text-center font-medium">操作</th>
          </tr></thead>
          <tbody className="max-sm:block">{rows.map(row => {
            const href = articleLink(row.url);
            const checked = selected.includes(row.id);
            const label = platformName(row.platform) + ' · ' + row.title;
            return <tr key={row.id} className="border-b border-[var(--card-border)] align-top max-sm:grid max-sm:grid-cols-[2rem_auto_1fr_auto] max-sm:items-center max-sm:pb-3">
              <td className="sm:pl-2"><label className="event-check">
                <input type="checkbox" aria-label={'选择 ' + label} checked={checked}
                  disabled={!checked && selected.length >= maxPublicationEdits}
                  onChange={() => setSelected(ids => checked ? ids.filter(id => id !== row.id) : [...ids, row.id])} />
              </label></td>
              <td className="whitespace-nowrap py-3 tabular-nums max-sm:text-xs sm:px-3">{row.date}</td>
              <td className="px-2 py-3 max-sm:text-xs sm:whitespace-nowrap sm:px-3">{platformName(row.platform)}</td>
              <td className="max-sm:col-span-full sm:px-3 sm:py-3 [overflow-wrap:anywhere]">{href
                ? <a className="text-[var(--accent-text)] hover:underline" href={href} target="_blank" rel="noopener noreferrer">{row.title}<ExternalLink className="ml-1 inline" size={13} aria-hidden="true" /></a>
                : row.title}
                {row.independent_article && row.platform !== 'wechat' && <span className="ml-2 text-xs text-[var(--accent-emerald)]">独立稿</span>}
              </td>
              <td className="event-muted max-sm:col-span-full sm:px-3 sm:py-3 [overflow-wrap:anywhere]">
                {row.plan_title ? <><span className="sm:hidden">排期：</span>{row.plan_title}</> : <span className="max-sm:hidden">—</span>}
              </td>
              <td className="py-1.5 max-sm:col-start-4 max-sm:row-start-1 sm:sticky sm:right-0 sm:w-24 sm:bg-[var(--card-bg)] sm:px-2">
                <div className="flex gap-1">
                  <button type="button" className="event-icon" title="编辑发布记录" aria-label={'编辑 ' + label}
                    onClick={() => setDialog({ items: [row] })}><Pencil size={15} /></button>
                  <button type="button" className="event-icon" title="删除发布记录" aria-label={'删除 ' + label}
                    onClick={() => setDialog({ items: [row], remove: true })}><Trash2 size={15} className="text-[var(--accent-red)]" /></button>
                </div>
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
    {totalPages > 1 && <div className="event-pagination">
      <button type="button" className="event-icon" title="上一页" aria-label="上一页" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>
      <span>{currentPage} / {totalPages}</span>
      <button type="button" className="event-icon" title="下一页" aria-label="下一页" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button>
    </div>}
    {dialog && <PublicationRecordDialog {...dialog} plans={plans} platformName={platformName}
      onClose={() => setDialog(null)} onSaved={(date, channel) => {
        setDialog(null);
        if (platform && channel) setPlatform(channel);
        else if (dialog.remove && matching.length === 1) setPlatform('');
        if (date || channel) setPage(1);
        refresh();
        onSaved(date);
      }} />}
  </section>;
}
