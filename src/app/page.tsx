'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, AtSign, GitFork, MessageCircle, RefreshCw, Star, Users } from 'lucide-react';
import { getBeijingDate } from '@/lib/date';
import { fetchMetricPeriods, metricChange } from '@/lib/metric-periods';
import { ComparisonStatCard, PlatformCard } from '@/components/StatCard';
import { TimeRangeSelector, DateRange, Comparison } from '@/components/TimeRangeSelector';
import { TrendChart } from '@/components/Charts';
import { ActivityTimeline } from '@/components/Timeline';
import { downloadCSV } from '@/lib/csv-utils';
import LastUpdated from '@/components/LastUpdated';
import { formatFreshnessLabel, getLatestUpdatedAt, type DataSlice } from '@/lib/data-slices';
import { ContentPlatformCards } from '@/components/ContentPlatformCards';
import { useContentOverview } from '@/lib/use-content-overview';
import { contentDateQuery, contentOverviewExportRows, type ContentOverview } from '@/lib/content-overview';
import type { ArticleDateRange } from '@/lib/article-query';
import type { SocialPlatformMetric } from '@/lib/social-metrics';
import type { ContributorTrendSeries } from '@/app/api/dashboard/route';

type FreshnessMap = Record<string, DataSlice<unknown>>;

interface DashboardData {
  github: {
    latest: {
      stars: number;
      forks: number;
      watchers: number;
      open_issues: number;
      open_prs: number;
      contributors: number;
      releases_count: number;
    } | null;
    history: Array<{
      date: string;
      stars: number;
      forks: number;
      contributors: number;
    }>;
  };
  contributors: {
    latest: {
      total_contributors: number;
      contributors_before_2026: number;
      cumulative_2026: number;
      new_contributors_monthly: number;
      main_repo_code_contributors?: number;
    } | null;
    history: Array<{
      date: string;
      cumulative_2026: number;
      new_contributors_daily: number;
    }>;
  };
  social: Array<{
    platform: string;
    followers: number;
    views: number;
    date?: string;
  }>;
  socialMetrics?: Record<string, SocialPlatformMetric>;
  homeTrends?: {
    githubTitle: string;
    githubHistory: Array<{
      date: string;
      stars: number;
      forks: number;
      contributors: number;
    }>;
    contributorTrend: ContributorTrendSeries;
    recentEvents: Array<{
      date: string;
      source: string;
      title: string;
      description: string;
      url: string;
      event_type: string;
    }>;
  };
  articles: Array<{
    platform: string;
    article_count: number;
    total_views: number;
  }>;
  events: Array<{
    date: string;
    source: string;
    title: string;
    description: string;
    url: string;
    event_type: string;
  }>;
  downloads?: Array<{
    date: string;
    github_total: number;
    docker_total: number;
  }>;
  freshness: {
    github: DataSlice<unknown>;
    contributors: DataSlice<unknown>;
    social: FreshnessMap;
    articles: FreshnessMap;
  };
}

const socialPlatforms: Record<string, { name: string }> = {
  wechat: { name: '公众号' },
  shipinhao: { name: '视频号' },
  twitter: { name: 'Twitter' },
  bilibili: { name: 'B站' },
  youtube: { name: 'YouTube' },
};

export default function HomePage() {
  const [dateRange, setDateRange] = useState<DateRange>(() => {
    const today = getBeijingDate();
    return {
      start: today,
      end: today,
      isSingleDay: true
    };
  });
  const { overview: contentOverview, loading: contentLoading, error: contentError, refresh: refreshContent } = useContentOverview(dateRange);
  const [comparison, setComparison] = useState<Comparison | undefined>(undefined);
  const [data, setData] = useState<DashboardData | null>(null);
  const [previous, setPrevious] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [comparisonError, setComparisonError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const isSingleDay = dateRange.start === dateRange.end;

  useEffect(() => {
    const controller = new AbortController();
    async function fetchData() {
      setLoading(true);
      setError(null);
      setPrevious(null);
      setComparisonError(null);
      try {
        const result = await fetchMetricPeriods<DashboardData>('/api/dashboard?include=homeTrends', dateRange,
          comparison?.enabled ? comparison.customRange : undefined, controller.signal);
        if (controller.signal.aborted) return;
        setData(result.current);
        setPrevious(result.previous);
        setComparisonError(result.comparisonError);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '数据加载失败');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    fetchData();
    return () => controller.abort();
  }, [dateRange, comparison, reloadKey]);

  if (loading && !data) {
    return (
      <div className="min-h-[60vh] bg-background flex items-center justify-center">
        <div className="text-muted">加载中...</div>
      </div>
    );
  }

  const visible = loading || error ? null : data;
  const github = visible?.github;
  const contributors = visible?.contributors;
  const social = visible?.social || [];
  const events = visible?.events || [];

  const currentPeriod = `${dateRange.start} ~ ${dateRange.end}`;
  const githubHistory = visible?.homeTrends?.githubHistory ?? github?.history ?? [];
  const githubChartTitle = visible?.homeTrends?.githubTitle ?? `Stars 趋势 (${currentPeriod})`;
  const contributorTrend = visible?.homeTrends?.contributorTrend;
  const contributorChartData = contributorTrend
    ? contributorTrend.points.map(pt => ({ date: pt.date, cumulative: pt.cumulative }))
    : (contributors?.history || []).map(h => ({ date: h.date, cumulative: h.cumulative_2026 }));
  const contributorChartTitle = contributorTrend?.title ?? `${dateRange.end.slice(0, 4)} 累计新增贡献者趋势 (${currentPeriod})`;
  const contributorSeriesLabel = contributorTrend?.seriesLabel ?? `${dateRange.end.slice(0, 4)} 累计新增`;
  const recentFallbackEvents = isSingleDay && events.length === 0 ? (visible?.homeTrends?.recentEvents || []) : [];
  const timelineEvents = events.length > 0 ? events : recentFallbackEvents;
  const timelineTitle = isSingleDay && events.length === 0 && recentFallbackEvents.length > 0 ? '最新动态（近 7 天）' : '最新动态';

  const latestGitHub = github?.latest;
  const displayDate = isSingleDay ? dateRange.start : null;
  const freshnessSlices = visible?.freshness
    ? [
        visible.freshness.github,
        visible.freshness.contributors,
        ...Object.values(visible.freshness.social),
      ]
    : [];
  const dashboardUpdated = getLatestUpdatedAt(freshnessSlices);
  const lastUpdated = [dashboardUpdated, contentOverview?.updated_at ?? null]
    .filter((v): v is string => Boolean(v))
    .sort()
    .at(-1) ?? null;

  let comparePeriod = '';
  if (comparison?.enabled && comparison.customRange) {
    comparePeriod = `${comparison.customRange.start} ~ ${comparison.customRange.end}`;
  }
  const periodLabel = comparePeriod ? (comparison?.mode === 'year-over-year' ? 'vs 去年同期' : 'vs 上期') : undefined;

  const socialData = social.reduce((acc, item) => {
    acc[item.platform] = item;
    return acc;
  }, {} as Record<string, { followers: number; views: number; date?: string }>);

  const canCompareSlice = (cur?: DataSlice<unknown>, prev?: DataSlice<unknown>) =>
    Boolean(cur?.has_exact_data && prev?.has_exact_data && cur.data_date && prev.data_date && cur.data_date !== prev.data_date);

  const previousSocial = Object.fromEntries((previous?.social || []).map(item => [item.platform, item]));
  const canCompareGitHub = canCompareSlice(visible?.freshness?.github, previous?.freshness?.github);
  const canCompareContributors = canCompareSlice(visible?.freshness?.contributors, previous?.freshness?.contributors);
  const previousGitHub = canCompareGitHub ? previous?.github.latest : undefined;
  const previousContributors = canCompareContributors
    ? (previous?.contributors.latest?.main_repo_code_contributors ?? previous?.github.latest?.contributors)
    : undefined;
  const currentContributors = contributors?.latest?.main_repo_code_contributors ?? latestGitHub?.contributors;
  const comparableSocial = (key: string) =>
    canCompareSlice(visible?.freshness?.social[key], previous?.freshness?.social[key]) ? previousSocial[key] : undefined;

  return (
    <div className="space-y-6">
      <div className="card p-6 md:p-8">
        <div className="flex justify-between items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-primary mb-2">IvorySQL 社区数据中心</h1>
            <p className="text-secondary text-sm max-w-md">追踪 GitHub、社交媒体、内容平台的运营数据，助力社区增长决策。</p>
            <p className="mt-2 text-xs text-muted"><LastUpdated value={lastUpdated} /></p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {displayDate && (
              <span className="px-3 py-1 bg-amber-500/15 text-amber-400 rounded-full text-sm font-medium border border-amber-500/30 hidden sm:inline-flex">
                {displayDate}
              </span>
            )}
            <button
              disabled={loading || Boolean(error) || !data}
              onClick={() => exportDashboardData(visible, currentPeriod, contentOverview, dateRange)}
              className="px-3 sm:px-4 py-2 border border-slate-600 text-secondary rounded-lg hover:bg-[var(--hover-bg)] text-sm font-medium transition-colors"
            >
              导出 CSV
            </button>
          </div>
        </div>
      </div>

      <div className="flex justify-between items-center">
        <TimeRangeSelector onRangeChange={(range) => {
          setDateRange({ start: range.start, end: range.end, isSingleDay: range.isSingleDay });
          setComparison(range.comparison);
        }} />
      </div>

      <div className="text-sm text-slate-400">
        当前时间段: <span className="font-medium text-slate-200">{currentPeriod}</span>
        {comparePeriod && (
          <>
            {' | 对比: '}<span className="font-medium text-slate-200">{comparePeriod}</span>
          </>
        )}
      </div>

      {loading && <p role="status" className="text-sm text-slate-400">正在更新数据…</p>}
      {(error || comparisonError) && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-amber-400">
          <span>{error || comparisonError}</span>
          <button type="button" onClick={() => setReloadKey(k => k + 1)} className="inline-flex items-center gap-1 text-secondary hover:text-primary">
            <RefreshCw size={14} aria-hidden="true" />重试
          </button>
        </div>
      )}

      {isSingleDay && visible?.freshness && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
          <span>GitHub：{formatFreshnessLabel(visible.freshness.github)}</span>
          <span>贡献者：{formatFreshnessLabel(visible.freshness.contributors)}</span>
        </div>
      )}

      {!loading && previous?.freshness && <p className="text-xs text-slate-500">对比期 GitHub：{formatFreshnessLabel(previous.freshness.github)}；贡献者：{formatFreshnessLabel(previous.freshness.contributors)}</p>}

      <div>
        <h2 className="text-lg font-semibold text-primary mb-4">核心指标</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          <div className="animate-fade-in stagger-1"><ComparisonStatCard title="GitHub Stars" current={latestGitHub?.stars ?? '-'} previous={previousGitHub?.stars} change={metricChange(latestGitHub?.stars, previousGitHub?.stars)} periodLabel={periodLabel} icon={<Star size={18} aria-hidden="true" />} /></div>
          <div className="animate-fade-in stagger-2"><ComparisonStatCard title="GitHub Forks" current={latestGitHub?.forks ?? '-'} previous={previousGitHub?.forks} change={metricChange(latestGitHub?.forks, previousGitHub?.forks)} periodLabel={periodLabel} icon={<GitFork size={18} aria-hidden="true" />} /></div>
          <div className="animate-fade-in stagger-3"><ComparisonStatCard title="公众号关注" current={visible?.socialMetrics?.wechat?.followers ?? socialData.wechat?.followers ?? '-'} previous={comparableSocial('wechat')?.followers} change={metricChange(visible?.socialMetrics?.wechat?.followers ?? socialData.wechat?.followers, comparableSocial('wechat')?.followers)} periodLabel={periodLabel} icon={<MessageCircle size={18} aria-hidden="true" />} /></div>
          <div className="animate-fade-in stagger-4"><ComparisonStatCard title="Twitter 粉丝" current={visible?.socialMetrics?.twitter?.followers ?? socialData.twitter?.followers ?? '-'} previous={comparableSocial('twitter')?.followers} change={metricChange(visible?.socialMetrics?.twitter?.followers ?? socialData.twitter?.followers, comparableSocial('twitter')?.followers)} periodLabel={periodLabel} icon={<AtSign size={18} aria-hidden="true" />} /></div>
          <div className="animate-fade-in stagger-5"><ComparisonStatCard title="贡献者数" current={currentContributors ?? '-'} previous={previousContributors} change={metricChange(currentContributors, previousContributors)} periodLabel={periodLabel} icon={<Users size={18} aria-hidden="true" />} /></div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {githubHistory.length > 0 && (
          <TrendChart
            title={githubChartTitle}
            data={githubHistory.map(h => ({ date: h.date, stars: h.stars, forks: h.forks }))}
            dataKey="stars"
            seriesLabel="Stars"
            color="#6366F1"
          />
        )}
        {contributorChartData.length > 0 && (
          <TrendChart
            title={contributorChartTitle}
            data={contributorChartData}
            dataKey="cumulative"
            seriesLabel={contributorSeriesLabel}
            color="#A855F7"
          />
        )}
      </div>

      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <h2 className="text-lg font-semibold text-primary">社交媒体</h2>
          <Link href="/social" className="inline-flex items-center gap-1 text-sm text-indigo-300">查看净增详情<ArrowRight size={16} /></Link>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {Object.entries(socialPlatforms).map(([key, { name }]) => {
            const metric = visible?.socialMetrics?.[key];
            const currentFollowers = metric ? metric.followers : (socialData[key]?.followers ?? null);
            return (
              <div key={key} className="space-y-1">
                <PlatformCard
                  name={name}
                  platform={key}
                  followers={currentFollowers}
                  netNew={!isSingleDay ? (metric?.net_new_followers ?? null) : undefined}
                  change={metricChange(currentFollowers ?? undefined, comparableSocial(key)?.followers)}
                  changePeriod={periodLabel}
                />
                <p className="px-1 text-xs text-slate-500">{formatFreshnessLabel(visible?.freshness?.social[key])}</p>
                {!loading && comparison?.enabled && <p className="px-1 text-xs text-slate-500">对比期：{formatFreshnessLabel(previous?.freshness?.social[key])}</p>}
              </div>
            );
          })}
        </div>
      </div>

      <section className="space-y-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-lg font-semibold text-slate-100">技术内容平台</h2><p className="mt-1 text-xs text-slate-500">发布日期：{dateRange.start} ~ {dateRange.end} · 当前累计阅读</p><p className="mt-1 text-xs text-slate-500"><LastUpdated value={contentOverview?.updated_at ?? null} /></p></div>
          <Link href={`/content?${contentDateQuery(dateRange)}`} className="inline-flex items-center gap-1 text-sm text-indigo-300">查看内容<ArrowRight size={16} /></Link>
        </header>
        {contentLoading && <p role="status" className="text-sm text-slate-400">正在更新内容汇总…</p>}
        {contentError && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-400"><span>{contentError}</span><button type="button" onClick={() => { void refreshContent(); }} className="inline-flex items-center gap-1 text-slate-300"><RefreshCw size={14} />重试</button></div>}
        <ContentPlatformCards summaries={contentOverview?.platforms || []} loading={contentLoading} dateRange={dateRange} />
      </section>

      <div>
        <ActivityTimeline events={timelineEvents} title={timelineTitle} />
      </div>
    </div>
  );
}

function exportDashboardData(data: DashboardData | null, period: string, contentOverview: ContentOverview | null, dateRange: ArticleDateRange) {
  if (!data) return;
  const rows: Record<string, unknown>[] = [];

  if (data.github.latest) {
    rows.push({ 指标: 'GitHub 概况', Stars: data.github.latest.stars, Forks: data.github.latest.forks, Watchers: data.github.latest.watchers, 'Open Issues': data.github.latest.open_issues, 'Open PRs': data.github.latest.open_prs, 贡献者: data.github.latest.contributors, Releases: data.github.latest.releases_count, 时间段: period });
  }

  if (data.contributors.latest) {
    rows.push({ 指标: '主仓库贡献者统计', '代码贡献者': data.contributors.latest.main_repo_code_contributors ?? data.github.latest?.contributors ?? 0, 时间段: period });
  }

  Object.entries(socialPlatforms).forEach(([key, { name }]) => {
    const metric = data.socialMetrics?.[key];
    const fallback = data.social.find(s => s.platform === key);
    rows.push({
      指标: '社交媒体',
      平台: name,
      数据日期: metric?.as_of || fallback?.date || '',
      粉丝: metric?.followers ?? fallback?.followers ?? '',
      净增粉丝: metric?.net_new_followers ?? '',
      时间段: period,
    });
  });

  rows.push(...contentOverviewExportRows(contentOverview?.platforms || [], dateRange));

  data.events.forEach(e => {
    rows.push({ 指标: '活动动态', 日期: e.date, 来源: e.source, 标题: e.title, 描述: e.description, 链接: e.url, 类型: e.event_type, 时间段: period });
  });

  const exportGithubHistory = data.homeTrends?.githubHistory ?? data.github.history;
  if (exportGithubHistory.length > 0) {
    rows.push(...exportGithubHistory.map(h => ({ 指标: 'GitHub 历史', 日期: h.date, Stars: h.stars, Forks: h.forks, 贡献者: h.contributors, 时间段: period })));
  }

  const exportContribTrend = data.homeTrends?.contributorTrend;
  if (exportContribTrend && exportContribTrend.points.length > 0) {
    rows.push(...exportContribTrend.points.map(pt => ({
      指标: '贡献者历史',
      日期: pt.date,
      [exportContribTrend.seriesLabel]: pt.cumulative,
      每日新增: pt.daily_new,
      时间段: exportContribTrend.rangeLabel,
    })));
  } else if (data.contributors.history.length > 0) {
    rows.push(...data.contributors.history.map(h => ({ 指标: '贡献者历史', 日期: h.date, 累计新增: h.cumulative_2026, 每日新增: h.new_contributors_daily, 时间段: period })));
  }

  downloadCSV(rows, `ivorysql-dashboard-${period.replace(/[~ ]/g, '_')}`);
}
