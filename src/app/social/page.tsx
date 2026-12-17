'use client';

import { useEffect, useState } from 'react';
import { Monitor } from 'lucide-react';
import { getBeijingDate } from '@/lib/date';
import { fetchMetricPeriods } from '@/lib/metric-periods';
import { TimeRangeSelector, type DateRange } from '@/components/TimeRangeSelector';
import { PlatformIcon } from '@/components/PlatformIcon';
import { downloadCSV } from '@/lib/csv-utils';
import LastUpdated from '@/components/LastUpdated';
import { getLatestUpdatedAt, type DataSlice } from '@/lib/data-slices';
import type { SocialStats } from '@/lib/db';
import type { SocialPlatformMetric } from '@/lib/social-metrics';
import { PlatformMetrics } from './PlatformMetrics';

interface SocialData {
  social: SocialStats[];
  freshness?: Record<string, DataSlice<SocialStats>>;
  metrics?: Record<string, SocialPlatformMetric>;
}

interface PlatformCardData {
  key: string;
  name: string;
  accent: string;
  description: string;
}

const socialPlatforms: PlatformCardData[] = [
  { key: 'wechat', name: '公众号', accent: '#07C160', description: '微信公众平台' },
  { key: 'shipinhao', name: '视频号', accent: '#fa9d3b', description: '微信视频号' },
  { key: 'twitter', name: 'Twitter', accent: '#1b8ef2', description: '海外社交媒体' },
  { key: 'bilibili', name: 'B站', accent: '#00A1D6', description: '视频社区' },
  { key: 'youtube', name: 'YouTube', accent: '#FF0000', description: '视频平台' },
];

export default function SocialPage() {
  const [dateRange, setDateRange] = useState<DateRange>(() => {
    const today = getBeijingDate();
    return { start: today, end: today, isSingleDay: true };
  });
  const [data, setData] = useState<SocialData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function fetchData() {
      setLoading(true);
      setError(null);
      try {
        const result = await fetchMetricPeriods<SocialData>('/api/social', dateRange, undefined, controller.signal);
        if (controller.signal.aborted) return;
        setData(result.current);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '数据加载失败');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    fetchData();
    return () => controller.abort();
  }, [dateRange]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-12 card" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="card p-8 h-48">
              <div className="h-4 w-24 loading-skeleton mb-4" />
              <div className="h-10 w-32 loading-skeleton mb-3" />
              <div className="grid grid-cols-2 gap-3">
                <div className="h-12 loading-skeleton" />
                <div className="h-12 loading-skeleton" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const visible = error ? null : data;
  const currentPeriod = `${dateRange.start} ~ ${dateRange.end}`;
  const lastUpdated = getLatestUpdatedAt(Object.values(visible?.freshness || {}));

  return (
    <div className="space-y-6">
      <div className="card p-6">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <Monitor size={20} aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-primary">社交媒体</h1>
              <p className="text-muted text-sm">手工粉丝快照 · 净增按所选时段计算 · 公众号文章与阅读来自内容明细</p>
              <p className="mt-1 text-xs text-muted"><LastUpdated value={lastUpdated} /></p>
            </div>
          </div>
          <button
            disabled={loading || Boolean(error) || !visible?.metrics}
            onClick={() => exportSocialData(visible?.metrics, currentPeriod)}
            className="px-4 py-2 border border-slate-600 text-slate-300 rounded-lg hover:bg-slate-700 text-sm font-medium transition-colors"
          >
            导出 CSV
          </button>
        </div>
      </div>

      <TimeRangeSelector allowComparison={false} onRangeChange={(range) => {
        setDateRange({ start: range.start, end: range.end, isSingleDay: range.isSingleDay });
      }} />

      <div className="text-sm text-slate-500">{currentPeriod}</div>
      {loading && <p role="status" className="text-sm text-slate-400">正在更新数据…</p>}
      {error && <p role="alert" className="text-sm text-amber-400">{error}</p>}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {socialPlatforms.map(({ key, name, accent, description }, index) => (
          <div key={key} className="card p-8 relative overflow-hidden group" style={{ animationDelay: `${index * 0.1}s` }}>
            <div className="absolute top-0 right-0 w-32 h-32 opacity-5 rounded-full blur-2xl -translate-y-1/2 translate-x-1/2 group-hover:opacity-10 transition-opacity" style={{ backgroundColor: accent }} />
            <div className="relative">
              <div className="flex items-center gap-4 mb-6">
                <div className="w-12 h-12 rounded-2xl flex items-center justify-center" style={{ backgroundColor: `${accent}15` }}>
                  <PlatformIcon platform={key} size={28} />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-100">{name}</h2>
                  <p className="text-slate-500 text-xs">{description}</p>
                </div>
              </div>
              <PlatformMetrics metric={visible?.metrics?.[key]} accent={accent} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function exportSocialData(metrics: SocialData['metrics'], period: string) {
  if (!metrics) return;
  const rows = socialPlatforms.map(({ key, name }) => {
    const metric = metrics[key];
    return {
      平台: name,
      粉丝: metric?.followers ?? '',
      截至日期: metric?.as_of ?? '',
      净增粉丝: metric?.net_new_followers ?? '',
      已过期: metric ? (metric.stale ? '是' : '否') : '',
      时段内有快照: metric ? (metric.in_period ? '是' : '否') : '',
      ...(key === 'wechat' ? {
        文章数: metric?.articles?.article_count ?? '',
        阅读: metric?.articles?.total_views ?? '',
        阅读量缺失篇数: metric?.articles?.missing_views ?? '',
      } : {}),
      时间段: period,
    };
  });
  downloadCSV(rows, `ivorysql-social-${period.replace(/[~ ]/g, '_')}`);
}
