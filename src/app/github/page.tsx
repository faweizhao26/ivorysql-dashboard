'use client';

import { useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, CircleDot, Clock, Eye, FileText, GitFork, GitMerge, GitPullRequest, PenLine, RefreshCw, Rocket, Sparkles, Sprout, Star, Users } from 'lucide-react';
import { getBeijingDate } from '@/lib/date';
import { StatCard } from '@/components/StatCard';
import { metricChange } from '@/lib/metric-periods';
import { useAuth } from '@/app/auth-provider';
import { TimeRangeSelector, DateRange } from '@/components/TimeRangeSelector';
import { TrendChart } from '@/components/Charts';
import { ActivityTimeline } from '@/components/Timeline';
import { downloadCSV } from '@/lib/csv-utils';
import { contributorCalendarMonths, isCurrentContributionMonth, normalizeMonthlyContributorActivity, type MainRepoMonthlyActivity } from '@/lib/contributor-activity';

interface MonthlyContributor {
  login: string;
  issue_count: number;
  pr_count: number;
  merged_pr_count: number;
  unmerged_pr_count: number;
  total: number;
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
      total_contributors: number;
      contributors_before_2026: number;
      cumulative_2026: number;
      new_contributors_daily: number;
      new_contributors_weekly: number;
      new_contributors_monthly: number;
      new_contributors_quarterly: number;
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
      main_repo_monthly_activity?: Array<{
        month: string;
        contributor_count: number;
        year_first_contributor_count?: number;
        new_contributor_count: number;
        issue_count: number;
        pr_count: number;
        merged_pr_count: number;
        unmerged_pr_count: number;
        year_first_contributors?: string[];
        new_contributors: string[];
        contributors: MonthlyContributor[];
        contributions: Array<{
          number: number;
          type: 'issue' | 'pr';
          author: string;
          created_at: string;
          merged_at?: string;
          status: 'open' | 'closed' | 'merged';
          title?: string;
          url?: string;
        }>;
      }>;
      main_repo_top_contributors?: Array<{
        login: string;
        issue_count: number;
        pr_count: number;
        merged_pr_count: number;
        unmerged_pr_count: number;
        total: number;
      }>;
    } | null;
    history: Array<{
      date: string;
      cumulative_2026: number;
      new_contributors_daily: number;
    }>;
  };
  events: Array<{
    date: string;
    source: string;
    title: string;
    description: string;
    url: string;
    event_type: string;
  }>;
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
          include: 'contributors,githubActivity',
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
  const prevGitHub = githubHistory.length > 1 ? githubHistory[0] : null;

  const currentPeriod = `${dateRange.start} ~ ${dateRange.end}`;
  const displayDate = isSingleDay ? dateRange.start : currentPeriod;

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
            onClick={() => exportGitHubData(data, currentPeriod, monthlyActivity)}
            disabled={pending || Boolean(loadError)}
            className="px-4 py-2 border border-slate-600 text-slate-300 rounded-lg hover:bg-slate-700 text-sm font-medium transition-colors"
          >
            导出 CSV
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
          <StatCard
            title="Stars"
            value={latestGitHub?.stars ?? '-'}
            change={prevGitHub ? metricChange(latestGitHub?.stars, prevGitHub.stars) : undefined}
            changeLabel={prevGitHub ? `较 ${prevGitHub.date}` : undefined}
            icon={<Star size={18} aria-hidden="true" />}
          />
          <StatCard
            title="Forks"
            value={latestGitHub?.forks ?? '-'}
            change={prevGitHub ? metricChange(latestGitHub?.forks, prevGitHub.forks) : undefined}
            changeLabel={prevGitHub ? `较 ${prevGitHub.date}` : undefined}
            icon={<GitFork size={18} aria-hidden="true" />}
          />
          <StatCard
            title="Watchers"
            value={latestGitHub?.watchers || 0}
            icon={<Eye size={18} aria-hidden="true" />}
          />
          <StatCard
            title="Open Issues"
            value={latestGitHub?.open_issues || 0}
            icon={<CircleDot size={18} aria-hidden="true" />}
          />
          <StatCard
            title="Open PRs"
            value={latestGitHub?.open_prs || 0}
            icon={<GitPullRequest size={18} aria-hidden="true" />}
          />
          <StatCard
            title="Releases"
            value={latestGitHub?.releases_count || 0}
            icon={<Rocket size={18} aria-hidden="true" />}
          />
        </div>
      </div>

      <div>
        <h2 className="text-lg font-semibold text-primary mb-4">主仓库主分支代码贡献者</h2>
        <div className="max-w-xs">
          <StatCard
            title="主分支代码贡献者"
            value={latestContributors?.main_repo_code_contributors ?? latestGitHub?.contributors ?? 0}
            icon={<Users size={18} aria-hidden="true" />}
          />
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-baseline gap-3 mb-4">
          <h2 className="text-lg font-semibold text-primary">社区 Issue / PR 参与者</h2>
          <span className="text-xs text-muted">
            {latestContributors?.main_repo_activity_since || '待同步'} 至 {latestContributors?.date || '待同步'} · 创建 Issue/PR 即计入参与
          </span>
        </div>
        <p className="text-xs text-muted mb-4">
          PR 是否合并不影响社区参与统计；已合并 PR 单独计入有效代码贡献参考，未合并 PR 保留为社区贡献记录。
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <StatCard
            title="去重参与者"
            value={latestContributors?.main_repo_unique_creators ?? 0}
            icon={<Users size={18} aria-hidden="true" />}
          />
          <StatCard
            title="Issue 创建数"
            value={latestContributors?.main_repo_issue_count ?? 0}
            icon={<CircleDot size={18} aria-hidden="true" />}
          />
          <StatCard
            title="PR 提交数"
            value={latestContributors?.main_repo_pr_count ?? 0}
            icon={<GitPullRequest size={18} aria-hidden="true" />}
          />
          <StatCard
            title="已合并 PR"
            value={latestContributors?.main_repo_merged_pr_count ?? 0}
            icon={<CheckCircle2 size={18} aria-hidden="true" />}
          />
          <StatCard
            title="未合并 PR"
            value={latestContributors?.main_repo_unmerged_pr_count ?? 0}
            icon={<Clock size={18} aria-hidden="true" />}
          />
          <StatCard
            title="Issue 创建者"
            value={latestContributors?.main_repo_issue_creators ?? 0}
            icon={<FileText size={18} aria-hidden="true" />}
          />
          <StatCard
            title="PR 提交者"
            value={latestContributors?.main_repo_pr_creators ?? 0}
            icon={<PenLine size={18} aria-hidden="true" />}
          />
          <StatCard
            title="已合并 PR 贡献者"
            value={latestContributors?.main_repo_merged_pr_creators ?? 0}
            icon={<GitMerge size={18} aria-hidden="true" />}
          />
          <StatCard
            title="未合并 PR 提交者"
            value={latestContributors?.main_repo_unmerged_pr_creators ?? 0}
            icon={<Clock size={18} aria-hidden="true" />}
          />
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
            <StatCard title={`${year} 贡献者`} value={annualContributors.size} icon={<Users size={18} aria-hidden="true" />} />
            <StatCard title={`${year} 年首次贡献者`} value={annualYearFirstContributors} icon={<Sparkles size={18} aria-hidden="true" />} />
            <StatCard title="历史首次贡献者" value={annualHistoricalNewContributors} icon={<Sprout size={18} aria-hidden="true" />} />
            <StatCard title="Issue" value={annualIssues} icon={<CircleDot size={18} aria-hidden="true" />} />
            <StatCard title="PR 记录" value={annualPrs} icon={<GitPullRequest size={18} aria-hidden="true" />} />
            <StatCard title="已合并 PR" value={annualMergedPrs} icon={<CheckCircle2 size={18} aria-hidden="true" />} />
            <StatCard title="未合并 PR" value={annualUnmergedPrs} icon={<Clock size={18} aria-hidden="true" />} />
          </div>
          <div className="space-y-3">
            {monthlyActivity.map(month => (
              <details
                key={month.month}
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
                        {month.contributions.map(contribution => (
                          <div key={`${contribution.type}-${contribution.number}`} className="text-sm">
                            <a
                              href={contribution.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-indigo-300 hover:text-indigo-200"
                            >
                              {contribution.type === 'issue' ? 'Issue' : 'PR'} #{contribution.number} · {contribution.title || '未命名贡献'}
                            </a>
                            <div className="text-xs text-slate-500">{contribution.author} · {getContributionDate(contribution)} · {formatContributionStatus(contribution.status)}</div>
                          </div>
                        ))}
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
        {githubHistory.length > 0 && (
          <TrendChart
            title={`Stars 趋势 (${currentPeriod})`}
            data={githubHistory.map(h => ({ date: h.date, stars: h.stars }))}
            dataKey="stars"
            color="#6366F1"
          />
        )}
        {githubHistory.length > 0 && (
          <TrendChart
            title={`Forks 趋势 (${currentPeriod})`}
            data={githubHistory.map(h => ({ date: h.date, forks: h.forks }))}
            dataKey="forks"
            color="#22D3EE"
          />
        )}
      </div>

      <ActivityTimeline events={events.slice(0,50)} title={`IvorySQL Issue/PR 动态 · ${displayDate}（${events.length > 50 ? '最近 50 / ' : ''}${events.length} 条）`} />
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
  contributors: MonthlyContributor[];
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

function exportGitHubData(data: GitHubPageData | null, period: string, monthlyActivity: MainRepoMonthlyActivity[]) {
  if (!data) return;

  const rows: Record<string, unknown>[] = [];

  if (data.github.history.length > 0) {
    rows.push(...data.github.history.map(h => ({
      指标: 'GitHub 仓库',
      日期: h.date,
      Stars: h.stars,
      Forks: h.forks,
      贡献者: h.contributors,
      时间段: period,
    })));
  }

  if (data.contributors.history.length > 0) {
    rows.push(...data.contributors.history.map(h => ({
      指标: '贡献者快照',
      日期: h.date,
      '2026 累计新增': h.cumulative_2026,
      '每日新增': h.new_contributors_daily,
      时间段: period,
    })));
  }

  if (data.contributors.latest?.main_repo_unique_creators !== undefined) {
    rows.push({
      指标: '主仓库 Issue/PR 参与者',
      去重参与者: data.contributors.latest.main_repo_unique_creators,
      Issue创建数: data.contributors.latest.main_repo_issue_count,
      PR提交数: data.contributors.latest.main_repo_pr_count,
      已合并PR数: data.contributors.latest.main_repo_merged_pr_count,
      未合并PR数: data.contributors.latest.main_repo_unmerged_pr_count,
      已合并PR贡献者: data.contributors.latest.main_repo_merged_pr_creators,
      未合并PR提交者: data.contributors.latest.main_repo_unmerged_pr_creators,
      统计起点: data.contributors.latest.main_repo_activity_since,
      时间段: period,
    });
  }

  for (const month of monthlyActivity) {
    const year = month.month.slice(0, 4);
    rows.push({
      指标: `${year} 月度贡献汇总`,
      月份: month.month,
      本月贡献者: month.contributor_count,
      [`${year} 年首次贡献者数`]: month.year_first_contributor_count,
      [`${year} 年首次贡献者`]: month.year_first_contributors.join('、'),
      历史首次贡献者数: month.new_contributor_count,
      历史首次贡献者: month.new_contributors.join('、'),
      Issue: month.issue_count,
      PR: month.pr_count,
      '已合并 PR': month.merged_pr_count,
      '未合并 PR': month.unmerged_pr_count,
      时间段: period,
    });
    rows.push(...month.contributions.map(contribution => ({
      指标: '具体贡献',
      月份: month.month,
      类型: contribution.type === 'issue' ? 'Issue' : 'PR',
      编号: contribution.number,
      贡献者: contribution.author,
      标题: contribution.title,
      日期: getContributionDate(contribution),
      状态: formatContributionStatus(contribution.status),
      链接: contribution.url,
      时间段: period,
    })));
  }

  const filteredEvents = (data.events || []).filter(
    e => e.event_type === 'github_issue' || e.event_type === 'github_pr'
  );
  if (filteredEvents.length > 0) {
    rows.push(...filteredEvents.map(e => ({
      指标: 'Issue/PR 动态',
      日期: e.date,
      来源: e.source,
      标题: e.title,
      描述: e.description,
      链接: e.url,
      类型: e.event_type,
      时间段: period,
    })));
  }

  downloadCSV(rows, `ivorysql-github-${period.replace(/[~ ]/g, '_')}`);
}

function formatContributionStatus(status: 'open' | 'closed' | 'merged'): string {
  if (status === 'merged') return '已合并';
  if (status === 'open') return '开放中';
  return '已关闭未合并';
}

function getContributionDate(contribution: { type: 'issue' | 'pr'; created_at: string; merged_at?: string; status: 'open' | 'closed' | 'merged' }): string {
  if (contribution.type === 'pr' && contribution.status === 'merged') {
    return contribution.merged_at || contribution.created_at;
  }
  return contribution.created_at;
}
