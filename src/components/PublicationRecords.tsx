'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, RefreshCw } from 'lucide-react';
import { CONTENT_PLATFORMS } from '@/lib/content-overview';
import type { PublicationRecord } from '@/lib/publication';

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

export function PublicationRecords({ month, latestMonth, onMonthChange }: {
  month: string;
  latestMonth: string;
  onMonthChange: (month: string) => void;
}) {
  const [records, setRecords] = useState<PublicationRecord[] | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [platform, setPlatform] = useState('');
  const [page, setPage] = useState(1);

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
        <select aria-label="筛选发布渠道" value={platform} onChange={e => { setPlatform(e.target.value); setPage(1); }}>
          <option value="">全部渠道</option>
          {channels.map(key => <option key={key} value={key}>{platformName(key)}</option>)}
        </select>
        <button type="button" className="event-icon" title="刷新发布记录" aria-label="刷新发布记录"
          disabled={!records && !error} onClick={refresh}><RefreshCw size={16} /></button>
      </div>
      {records && <small role="status">{matching.length} 条渠道发布记录</small>}
    </div>
    {error ? <p className="event-error" role="alert">{error}</p> : !records ? <p className="event-empty" role="status">正在加载发布记录…</p>
      : !rows.length ? <p className="event-empty">{platform ? '所选渠道本月暂无发布记录' : '本月暂无发布记录'}</p>
      : <div className="event-table-wrap" role="region" aria-label="实际发布记录表" tabIndex={0}>
        <table className="w-full min-w-[32rem] text-left text-sm">
          <thead className="event-muted"><tr className="border-b border-[var(--card-border)]">
            <th scope="col" className="px-3 py-2 font-medium">发布日期</th>
            <th scope="col" className="px-3 py-2 font-medium">渠道</th>
            <th scope="col" className="px-3 py-2 font-medium">文章</th>
            <th scope="col" className="px-3 py-2 font-medium">关联排期</th>
          </tr></thead>
          <tbody>{rows.map(row => {
            const href = articleLink(row.url);
            return <tr key={row.id} className="border-b border-[var(--card-border)] align-top">
              <td className="whitespace-nowrap px-3 py-3 tabular-nums">{row.date}</td>
              <td className="whitespace-nowrap px-3 py-3">{platformName(row.platform)}</td>
              <td className="px-3 py-3 [overflow-wrap:anywhere]">{href
                ? <a className="text-[var(--accent-text)] hover:underline" href={href} target="_blank" rel="noopener noreferrer">{row.title}<ExternalLink className="ml-1 inline" size={13} aria-hidden="true" /></a>
                : row.title}</td>
              <td className="event-muted px-3 py-3 [overflow-wrap:anywhere]">{row.plan_title ?? '—'}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
    {totalPages > 1 && <div className="event-pagination">
      <button type="button" className="event-icon" title="上一页" aria-label="上一页" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>
      <span>{currentPage} / {totalPages}</span>
      <button type="button" className="event-icon" title="下一页" aria-label="下一页" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button>
    </div>}
  </section>;
}
