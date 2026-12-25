'use client';

import { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { BarChart3, CheckCircle2, CircleDot, Clock, Eye, FileText, GitFork, GitMerge, GitPullRequest, PenLine, RefreshCw, Rocket, Sparkles, Sprout, Star, Users } from 'lucide-react';
import { getBeijingDate } from '@/lib/date';
import { StatCard } from '@/components/StatCard';
import { metricChange } from '@/lib/metric-periods';
import { useAuth } from '@/app/auth-provider';
import { TimeRangeSelector, DateRange } from '@/components/TimeRangeSelector';
import { TrendChart } from '@/components/Charts';
import { ActivityTimeline, formatTimelineDate } from '@/components/Timeline';
import { contributionDisplay, contributorCalendarMonths, isCurrentContributionMonth, normalizeMonthlyContributorActivity, type MainRepoContributor } from '@/lib/contributor-activity';

type Card = { title: string; value: number | string; icon: LucideIcon; change?: number; changeLabel?: string };

function renderCard({ icon: Icon, ...props }: Card) {
  return <StatCard key={props.title} {...props} icon={<Icon size={18} aria-hidden="true" />} />;
}

interface GitHubPageData {
  rangeKey: string;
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
      date: string;
      main_repo_issue_creators?: number;
      main_repo_pr_creators?: number;
      main_repo_unique_creators?: number;
      main_repo_issue_count?: number;
      main_repo_pr_count?: number;
      main_repo_merged_pr_count?: number;
      main_repo_unmerged_pr_count?: number;
      main_repo_merged_pr_creators?: number;
      main_repo_unmerged_pr_creators?: number;
      main_repo_activity_since?: string;
      main_repo_code_contributors?: number;
      main_repo_monthly_activity?: Parameters<typeof normalizeMonthlyContributorActivity>[0];
      main_repo_top_contributors?: MainRepoContributor[];
    } | null;
  };
  events: Array<{
    date: string;
    source: string;
    title: string;
    description: string;
    url: string;
    event_type: string;
  }>;
  homeTrends?: {
    githubHistory: Array<{
      date: string;
      stars: number;
      forks: number;
      contributors: number;
    }>;
  };
}

export default function GitHubPage() {
  const { accessLevel } = useAuth();
  const isAdmin = accessLevel === 'admin';
  const [dateRange, setDateRange] = useState<DateRange>(() => {
    const today = getBeijingDate();
    return {
      start: today,
      end: today,
      isSingleDay: true
    };
  });
  const [data, setData] = useState<GitHubPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncVer, setSyncVer] = useState(0);
  const [preferredYear, setPreferredYear] = useState<number | null>(null);
  const monthList = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);

  const isSingleDay = dateRange.start === dateRange.end;

  async function handleSync() {
    setSyncing(true);
    setSyncError(null);
    try {
      const res = await fetch('/api/github/sync', {
        method: 'POST',
        credentials: 'include'
      });
      if (res.ok) {
        setSyncVer(v => v + 1);
      } else {
        const body = await res.json().catch(() => null);
        setSyncError(body?.error || `同步失败（${res.status}）`);
      }
    } catch (err) {
      console.error(err);
      setSyncError('无法连接同步服务');
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    async function fetchData() {
      setLoading(true); setLoadError(null);
      try {
        const params = new URLSearchParams({
          start: dateRange.start,
          end: dateRange.end,
          include: 'contributors,githubActivity,homeTrends',
        });
        const res = await fetch(`/api/dashboard?${params}`, {
          credentials: 'include', signal: controller.signal,
        });
        if (!res.ok) throw new Error('GitHub 数据加载失败，请重试');
        const json = await res.json();
        if (!controller.signal.aborted) setData({ ...json, rangeKey: dateRange.start + '/' + dateRange.end });
      } catch (err) {
        if (!controller.signal.aborted) setLoadError(err instanceof Error ? err.message : 'GitHub 数据加载失败');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    fetchData();
    return () => controller.abort();
  }, [dateRange, syncVer]);

  const pending = loading || data?.rangeKey !== dateRange.start + '/' + dateRange.end;
  const skeleton = (
      <div className="space-y-6">

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="card p-6">
              <div className="h-4 w-20 loading-skeleton mb-4"></div>
              <div className="h-8 w-24 loading-skeleton mb-2"></div>
              <div className="h-3 w-16 loading-skeleton"></div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="card p-5 h-72 flex flex-col">
            <div className="h-6 w-32 loading-skeleton mb-4"></div>
            <div className="flex-1 loading-skeleton"></div>
          </div>
          <div className="card p-5 h-72 flex flex-col">
            <div className="h-6 w-32 loading-skeleton mb-4"></div>
            <div className="flex-1 loading-skeleton"></div>
          </div>
        </div>
      </div>
    );

  const github = data?.github;
  const contributors = data?.contributors;
  const events = (data?.events || []).filter(
    e => e.event_type === 'github_issue' || e.event_type === 'github_pr'
  );

  const githubHistory = github?.history || [];
  const trendGithubHistory =
    isSingleDay && (data?.homeTrends?.githubHistory?.length ?? 0) > 0
      ? data!.homeTrends!.githubHistory
      : githubHistory;

  const latestGitHub = github?.latest;
  const latestContributors = contributors?.latest;
  const mainRepoContributors = latestContributors?.main_repo_top_contributors || [];
  const storedMonthlyActivity = latestContributors?.main_repo_monthly_activity || [];
  const normalizedMonthlyActivity = normalizeMonthlyContributorActivity(storedMonthlyActivity);
  const years = [...new Set(normalizedMonthlyActivity.map(row => Number(row.month.slice(0, 4))))].sort((a,b) => b-a);
  const year = preferredYear !== null && years.includes(preferredYear) ? preferredYear : years[0];
  const monthlyActivity = year && latestContributors ? contributorCalendarMonths(normalizedMonthlyActivity, year, latestContributors.date) : [];
  const annualContributors = new Set(monthlyActivity.flatMap(month => month.contributors.map(contributor => contributor.login)));
  const annualYearFirstContributors = monthlyActivity.reduce((sum, month) => sum + month.year_first_contributor_count, 0);
  const annualHistoricalNewContributors = monthlyActivity.reduce((sum, month) => sum + month.new_contributor_count, 0);
  const annualIssues = monthlyActivity.reduce((sum, month) => sum + month.issue_count, 0);
  const annualPrs = monthlyActivity.reduce((sum, month) => sum + month.pr_count, 0);
  const annualMergedPrs = monthlyActivity.reduce((sum, month) => sum + month.merged_pr_count, 0);
  const annualUnmergedPrs = monthlyActivity.reduce((sum, month) => sum + month.unmerged_pr_count, 0);
  const prevGitHub = trendGithubHistory.length > 1 ? trendGithubHistory[0] : null;

  const currentPeriod = `${dateRange.start} ~ ${dateRange.end}`;
  const trendPeriodLabel =
    isSingleDay && trendGithubHistory.length > 1
      ? `近 30 天：${trendGithubHistory[0].date} ~ ${trendGithubHistory[trendGithubHistory.length - 1].date}`
      : currentPeriod;
  const displayDate = isSingleDay ? dateRange.start : currentPeriod;
  const comparison = prevGitHub ? `较 ${prevGitHub.date}` : undefined;
  const repositoryCards: Card[] = [
    { title: 'Stars', value: latestGitHub?.stars ?? '-', icon: Star, change: metricChange(latestGitHub?.stars, prevGitHub?.stars), changeLabel: comparison },
    { title: 'Forks', value: latestGitHub?.forks ?? '-', icon: GitFork, change: metricChange(latestGitHub?.forks, prevGitHub?.forks), changeLabel: comparison },
    { title: 'Watchers', value: latestGitHub?.watchers ?? 0, icon: Eye },
    { title: 'Open Issues', value: latestGitHub?.open_issues ?? 0, icon: CircleDot },
    { title: 'Open PRs', value: latestGitHub?.open_prs ?? 0, icon: GitPullRequest },
    { title: 'Releases', value: latestGitHub?.releases_count ?? 0, icon: Rocket },
  ];
  const codeCard = { title: '主分支代码贡献者', value: latestContributors?.main_repo_code_contributors ?? latestGitHub?.contributors ?? 0, icon: Users };
  const communityPeriod = `${latestContributors?.main_repo_activity_since || '待同步'} 至 ${latestContributors?.date || '待同步'}`;
  const communityCards: Card[] = [
    { title: '去重参与者', value: latestContributors?.main_repo_unique_creators ?? 0, icon: Users },
    { title: 'Issue 创建数', value: latestContributors?.main_repo_issue_count ?? 0, icon: CircleDot },
    { title: 'PR 提交数', value: latestContributors?.main_repo_pr_count ?? 0, icon: GitPullRequest },
    { title: '已合并 PR', value: latestContributors?.main_repo_merged_pr_count ?? 0, icon: CheckCircle2 },
    { title: '未合并 PR', value: latestContributors?.main_repo_unmerged_pr_count ?? 0, icon: Clock },
    { title: 'Issue 创建者', value: latestContributors?.main_repo_issue_creators ?? 0, icon: FileText },
    { title: 'PR 提交者', value: latestContributors?.main_repo_pr_creators ?? 0, icon: PenLine },
    { title: '已合并 PR 贡献者', value: latestContributors?.main_repo_merged_pr_creators ?? 0, icon: GitMerge },
    { title: '未合并 PR 提交者', value: latestContributors?.main_repo_unmerged_pr_creators ?? 0, icon: Clock },
  ];
  const annualCards: Card[] = monthlyActivity.length ? [
    { title: `${year} 贡献者`, value: annualContributors.size, icon: Users },
    { title: `${year} 年首次贡献者`, value: annualYearFirstContributors, icon: Sparkles },
    { title: '历史首次贡献者', value: annualHistoricalNewContributors, icon: Sprout },
    { title: 'Issue', value: annualIssues, icon: CircleDot },
    { title: 'PR 记录', value: annualPrs, icon: GitPullRequest },
    { title: '已合并 PR', value: annualMergedPrs, icon: CheckCircle2 },
    { title: '未合并 PR', value: annualUnmergedPrs, icon: Clock },
  ] : [];
  const timeline = events.slice(0, 50);
  const timelineTitle = `IvorySQL Issue/PR 动态 · ${displayDate}（${events.length > 50 ? '最近 50 / ' : ''}${events.length} 条）`;

  async function exportPage() {
    if (pending || loadError || exporting) return;
    const openMonths = new Set(Array.from(monthList.current?.querySelectorAll('details[open]') ?? [], el => el.getAttribute('data-month')));
    setExporting(true);
    setExportError(false);
    try {
      const { buildGitHubWorkbook } = await import('@/lib/github-workbook');
      const buffer = await buildGitHubWorkbook({
        displayDate, communityPeriod, repositoryCards, codeCard, communityCards, annualCards,
        top: mainRepoContributors, months: monthlyActivity, year, snapshot: latestContributors?.date,
        expanded: monthlyActivity.filter(m => openMonths.has(m.month)),
        history: githubHistory, timelineTitle,
        events: timeline.map(e => ({ ...e, date: formatTimelineDate(e.date) })),
      });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      link.download = `IvorySQL-GitHub-${displayDate.replace(' ~ ', '_')}${monthlyActivity.length ? '-' + year + '年贡献' : ''}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    } catch (error) {
      console.error('GitHub export failed', error);
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div className="flex items-center gap-3">
          <BarChart3 size={24} className="text-[var(--accent-text)]" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-primary">GitHub 数据</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {displayDate && (
            <span className="px-3 py-1 bg-amber-500/20 text-amber-400 rounded-full text-sm font-medium border border-amber-500/30">
              {displayDate}
            </span>
          )}
          <button
            onClick={exportPage}
            disabled={pending || Boolean(loadError) || exporting}
            title="导出当前页面，包含已展开月份的贡献明细"
            className="px-4 py-2 border border-slate-600 text-slate-300 rounded-lg hover:bg-slate-700 text-sm font-medium transition-colors"
          >
            {exporting ? '导出中…' : '导出 Excel'}
          </button>
          {isAdmin && (
            <button
              onClick={handleSync}
              disabled={syncing}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-500 text-sm font-medium disabled:opacity-50 transition-colors"
            >
              {syncing ? '同步中...' : '同步数据'}
            </button>
          )}
        </div>
      </div>

      <TimeRangeSelector allowComparison={false} onRangeChange={(range) => {
        setPreferredYear(null);
        setDateRange({ start: range.start, end: range.end, isSingleDay: range.isSingleDay });
      }} />

      <div className="text-sm text-slate-400">
        当前时间段: <span className="font-medium text-slate-200">{currentPeriod}</span>
      </div>

      {exportError && <p role="alert" className="text-sm text-red-400">Excel 导出失败，请重试</p>}
      {syncError && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          GitHub 同步失败：{syncError}
        </div>
      )}

      {loadError ? (
        <div role="alert" className="card p-6 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-red-400">{loadError}</p>
          <button type="button" onClick={() => setSyncVer(value => value + 1)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-600 text-sm text-secondary hover:bg-[var(--hover-bg)]">
            <RefreshCw size={14} aria-hidden="true" />重试
          </button>
        </div>
      ) : pending ? skeleton : <>
      <div>
        <h2 className="text-lg font-semibold text-primary mb-4">仓库基础指标</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {repositoryCards.map(renderCard)}
        </div>
      </div>

      <div>
        <h2 className="text-lg font-semibold text-primary mb-4">主仓库主分支代码贡献者</h2>
        <div className="max-w-xs">
          {renderCard(codeCard)}
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-baseline gap-3 mb-4">
          <h2 className="text-lg font-semibold text-primary">社区 Issue / PR 参与者</h2>
          <span className="text-xs text-muted">
            {communityPeriod} · 创建 Issue/PR 即计入参与
          </span>
        </div>
        <p className="text-xs text-muted mb-4">
          PR 是否合并不影响社区参与统计；已合并 PR 单独计入有效代码贡献参考，未合并 PR 保留为社区贡献记录。
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {communityCards.map(renderCard)}
        </div>
        {mainRepoContributors.length > 0 && (
          <div className="card p-5 mt-4">
            <h3 className="text-base font-semibold text-slate-100 mb-3">Issue/PR 提交者 Top 10</h3>
            <div className="divide-y divide-slate-700/60">
              {mainRepoContributors.map((contributor, index) => (
                <div key={contributor.login} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-slate-300">{index + 1}. {contributor.login}</span>
                  <span className="text-slate-400">
                    Issue {contributor.issue_count} · PR {contributor.pr_count} · 已合并 {contributor.merged_pr_count} · 未合并 {contributor.unmerged_pr_count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {monthlyActivity.length > 0 && (
        <div>
          <div className="flex flex-wrap items-baseline gap-3 mb-4">
            <h2 className="text-lg font-semibold text-slate-100">{year} 年主仓库贡献明细</h2>
            <select aria-label="贡献明细年份" value={year} onChange={e => setPreferredYear(Number(e.target.value))}
              className="rounded border border-slate-600 bg-slate-800 px-2 py-1 text-sm text-slate-200">
              {years.map(option => <option key={option} value={option}>{option} 年</option>)}
            </select>
            <span className="text-xs text-slate-400">快照：{latestContributors?.date}。创建 Issue 或合并 PR 计为有效贡献；年内首次（往年已贡献）与历史首次互不重复。已合并 PR 按合并月归档。</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-4 mb-4">
            {annualCards.map(renderCard)}
          </div>
          <div className="space-y-3" ref={monthList}>
            {monthlyActivity.map(month => (
              <details
                key={month.month}
                data-month={month.month}
                className="card overflow-hidden"
                open={isCurrentContributionMonth(month.month)}
              >
                <summary className="cursor-pointer list-none px-5 py-4 hover:bg-slate-800/50">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-semibold text-slate-100">{month.month}</span>
                    <span className="text-sm text-slate-400">
                      全部 {month.contributor_count} 人 · {year} 年首次 {month.year_first_contributor_count} 人 · 历史首次 {month.new_contributor_count} 人 · Issue {month.issue_count} · PR {month.pr_count}（合并 {month.merged_pr_count} / 未合并 {month.unmerged_pr_count}）
                    </span>
                  </div>
                </summary>
                <div className="border-t border-slate-700/60 p-5 space-y-6">
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                    <ContributorBreakdown
                      title={`${year} 年首次贡献者`}
                      description={`${year} 年前已有贡献，本月是其年内首次有效贡献`}
                      contributors={month.contributors}
                      names={month.year_first_contributors}
                      count={month.year_first_contributor_count}
                      tone="indigo"
                    />
                    <ContributorBreakdown
                      title="历史首次贡献者"
                      description="新贡献者：本月是其在 IvorySQL 仓库的第一次有效贡献"
                      contributors={month.contributors}
                      names={month.new_contributors}
                      count={month.new_contributor_count}
                      tone="emerald"
                    />
                  </div>

                  <div className="border-t border-slate-700/60 pt-5 grid grid-cols-1 xl:grid-cols-2 gap-6">
                    <section>
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <h3 className="text-sm font-semibold text-slate-100">本月贡献者（全部）</h3>
                        <span className="text-xs font-medium text-slate-400">{month.contributor_count} 人</span>
                      </div>
                      {month.contributors.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5">
                          {month.contributors.map(contributor => (
                            <div key={contributor.login} className="py-2 border-b border-slate-700/50 min-w-0">
                              <div className="text-sm font-medium text-slate-200 break-all">{contributor.login}</div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                Issue {contributor.issue_count} · 合并 PR {contributor.merged_pr_count}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-slate-500">本月暂无有效贡献者</p>
                      )}
                    </section>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-200 mb-3">具体贡献</h3>
                      <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                        {month.contributions.map(contribution => {
                          const item = contributionDisplay(contribution);
                          return (
                            <div key={`${contribution.type}-${contribution.number}`} className="text-sm">
                              <a
                                href={contribution.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-indigo-300 hover:text-indigo-200"
                              >
                                {item.type} #{contribution.number} · {item.title}
                              </a>
                              <div className="text-xs text-slate-500">{contribution.author} · {item.date} · {item.status}</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </details>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {trendGithubHistory.length > 0 && (
          <TrendChart
            title={`Stars 趋势 (${trendPeriodLabel})`}
            data={trendGithubHistory.map(h => ({ date: h.date, stars: h.stars }))}
            dataKey="stars"
            seriesLabel="Stars"
            color="#6366F1"
          />
        )}
        {trendGithubHistory.length > 0 && (
          <TrendChart
            title={`Forks 趋势 (${trendPeriodLabel})`}
            data={trendGithubHistory.map(h => ({ date: h.date, forks: h.forks }))}
            dataKey="forks"
            seriesLabel="Forks"
            color="#22D3EE"
          />
        )}
      </div>

      <ActivityTimeline events={timeline} title={timelineTitle} />
      </>}
    </div>
  );
}

function ContributorBreakdown({
  title,
  description,
  contributors,
  names,
  count,
  tone,
}: {
  title: string;
  description: string;
  contributors: MainRepoContributor[];
  names: string[];
  count: number;
  tone: 'indigo' | 'emerald';
}) {
  const nameSet = new Set(names);
  const selectedContributors = contributors.filter(contributor => nameSet.has(contributor.login));
  const toneClasses = tone === 'emerald'
    ? 'border-emerald-500 text-emerald-300'
    : 'border-indigo-500 text-indigo-300';

  return (
    <section className={`border-l-2 pl-4 ${toneClasses}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="text-xs text-slate-500 mt-1">{description}</p>
        </div>
        <span className="text-xs font-medium text-slate-400">{count} 人</span>
      </div>
      {selectedContributors.length > 0 ? (
        <div className="max-h-72 overflow-y-auto pr-2 divide-y divide-slate-700/50">
          {selectedContributors.map(contributor => (
            <div key={contributor.login} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
              <span className="min-w-0 break-all text-sm font-medium text-slate-200">{contributor.login}</span>
              <span className="shrink-0 text-xs text-slate-400">
                Issue {contributor.issue_count} · 合并 PR {contributor.merged_pr_count}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-500">本月暂无此类贡献者</p>
      )}
    </section>
  );
}
