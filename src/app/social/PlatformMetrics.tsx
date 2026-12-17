import type { SocialPlatformMetric } from '@/lib/social-metrics';

const MISSING = '—';

function formatCount(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('zh-CN') : MISSING;
}

function formatNetNew(value: number | null): string {
  if (value === null) return MISSING;
  const formatted = value.toLocaleString('zh-CN');
  return value > 0 ? `+${formatted}` : formatted;
}

function asOfLabel(metric: SocialPlatformMetric): string {
  if (!metric.as_of) return '暂无粉丝快照';
  const prefix = metric.in_period ? '粉丝数截至' : '所选时段内无新快照，粉丝数截至';
  return `${prefix} ${metric.as_of}`;
}

export function PlatformMetrics({ metric, accent }: { metric?: SocialPlatformMetric; accent: string }) {
  const articles = metric?.articles;
  const netNew = metric?.net_new_followers ?? null;
  const netClass = netNew === null || netNew === 0 ? 'text-slate-100' : netNew > 0 ? 'text-emerald-400' : 'text-red-400';

  return (
    <>
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="p-4 rounded-xl" style={{ backgroundColor: `${accent}08`, border: `1px solid ${accent}15` }}>
          <div className="text-slate-400 text-xs font-medium mb-1">粉丝 / 关注</div>
          <div className="text-3xl font-bold tabular-nums text-slate-100">{formatCount(metric?.followers)}</div>
        </div>
        <div className="p-4 rounded-xl bg-slate-900/50">
          <div className="text-slate-400 text-xs font-medium mb-1">本期净增</div>
          <div className={`text-3xl font-bold tabular-nums ${netClass}`}>{formatNetNew(netNew)}</div>
          <div className="mt-1 text-xs text-slate-500">人</div>
        </div>
      </div>
      <p className="text-xs text-slate-500">
        {metric ? asOfLabel(metric) : '暂无粉丝快照'}
        {metric?.stale && <span className="ml-2 text-amber-400">已过期</span>}
      </p>
      {articles && (
        <div className="mt-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-slate-900/50 rounded-xl p-4 text-center">
              <div className="text-slate-500 text-xs mb-1">文章</div>
              <div className="text-xl font-bold tabular-nums text-slate-200">{formatCount(articles.article_count)}</div>
            </div>
            <div className="bg-slate-900/50 rounded-xl p-4 text-center">
              <div className="text-slate-500 text-xs mb-1">阅读</div>
              <div className="text-xl font-bold tabular-nums text-slate-200">{formatCount(articles.total_views)}</div>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-500">按发布日期 · 当前累计阅读</p>
          {articles.missing_views > 0 && (
            <p className="mt-1 text-xs text-amber-400">{articles.missing_views} 篇未获取阅读量</p>
          )}
        </div>
      )}
    </>
  );
}
