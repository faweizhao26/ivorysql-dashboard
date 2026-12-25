import { NextResponse } from 'next/server';
import {
  getLatestGitHubStats,
  getGitHubStatsByDateRange,
  getGitHubStatsForDate,
  getLatestContributorStats,
  getContributorStatsByDateRange,
  getContributorStatsForDate,
  getSocialStatsThrough,
  getLatestArticleStats,
  getArticleStatsForDate,
  getArticleStatsByDateRange,
  getEventsByDateRange,
  getEventsForDate,
  getArchivedGitHubEvents,
  getLatestGitHubActivityMonths,
  getDownloadStatsHistory,
  type SocialStats,
} from '@/lib/db';
import { createDataSlice, createPlatformFreshness, projectDataSlice, type DataSlice } from '@/lib/data-slices';
import { getDataRangeParams } from '@/lib/date-query';
import { githubTimeline } from '@/lib/github-timeline';
import { getBeijingDate, shiftDate } from '@/lib/date';
import {
  SOCIAL_PLATFORMS,
  buildSocialMetrics,
  isSuspectFollowerSnapshot,
  recordedFollowCount,
} from '@/lib/social-metrics';
import {
  toDashboardArticleSummary,
  toDashboardContributorSummary,
  selectDashboardContributor,
  toDashboardGitHubSummary,
  toDashboardSocialSummary,
  type DashboardRow,
} from '@/lib/dashboard-summary';

function projectFreshnessMap(
  values: Record<string, DataSlice<DashboardRow>>,
  project: (row: DashboardRow) => DashboardRow,
) {
  return Object.fromEntries(
    Object.entries(values).map(([platform, slice]) => [platform, projectDataSlice(slice, project)]),
  );
}

export interface ContributorTrendPoint {
  date: string;
  cumulative: number;
  daily_new: number;
}

export interface ContributorTrendSeries {
  title: string;
  seriesLabel: string;
  rangeLabel: string;
  points: ContributorTrendPoint[];
}

export function filterValidSocialSnapshots(rows: SocialStats[]): SocialStats[] {
  return rows.flatMap(row => {
    if (isSuspectFollowerSnapshot(row.platform, row.date)) return [];
    const followers = recordedFollowCount(row);
    if (followers === null) return [];
    return [{ ...row, followers }];
  });
}

export function buildContributorTrendSeries(
  rows: Array<{ date: string; cumulative_2026?: number; new_contributors_daily?: number }>,
  windowStart: string,
  windowEnd: string,
  isSingleDayContext = false,
): ContributorTrendSeries {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const startYear = windowStart.slice(0, 4);
  const endYear = windowEnd.slice(0, 4);
  const rangeLabel = `${windowStart} ~ ${windowEnd}`;
  const suffix = isSingleDayContext ? `近 30 天：${rangeLabel}` : rangeLabel;

  // Same calendar year: display YTD cumulative new contributors for that year (2026, 2027, etc.)
  if (startYear === endYear) {
    if (endYear === '2026') {
      const points = sorted
        .filter(r => r.date >= windowStart && r.date <= windowEnd)
        .map(r => ({
          date: r.date,
          cumulative: Number(r.cumulative_2026) || 0,
          daily_new: Number(r.new_contributors_daily) || 0,
        }));
      return {
        title: `2026 累计新增贡献者趋势 (${suffix})`,
        seriesLabel: '2026 累计新增',
        rangeLabel,
        points,
      };
    }

    const yearStart = `${endYear}-01-01`;
    let runningYtd = 0;
    const points: ContributorTrendPoint[] = [];
    for (const row of sorted) {
      if (row.date < yearStart || row.date > windowEnd) continue;
      const daily = Number(row.new_contributors_daily) || 0;
      runningYtd += daily;
      if (row.date >= windowStart) {
        points.push({ date: row.date, cumulative: runningYtd, daily_new: daily });
      }
    }
    return {
      title: `${endYear} 累计新增贡献者趋势 (${suffix})`,
      seriesLabel: `${endYear} 累计新增`,
      rangeLabel,
      points,
    };
  }

  // Multi-year window (e.g. Dec 2026 -> Jan 2027): monotonic cumulative new contributors within window
  let runningWindow = 0;
  const points: ContributorTrendPoint[] = [];
  for (const row of sorted) {
    if (row.date < windowStart || row.date > windowEnd) continue;
    const daily = Number(row.new_contributors_daily) || 0;
    runningWindow += daily;
    points.push({ date: row.date, cumulative: runningWindow, daily_new: daily });
  }
  return {
    title: `期内累计新增贡献者趋势 (${suffix})`,
    seriesLabel: '期内累计新增',
    rangeLabel,
    points,
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const { startDate, endDate, isSingleDay } = getDataRangeParams(searchParams);
    const includes = (searchParams.get('include') || '').split(',').map(s => s.trim()).filter(Boolean);
    const includeDownloads = includes.includes('downloads');
    const githubActivity = includes.includes('githubActivity');
    const includeContributors = githubActivity || includes.includes('contributors');
    const includeHomeTrends = includes.includes('homeTrends');

    let githubData: {
      latest: Awaited<ReturnType<typeof getLatestGitHubStats>>;
      history: Awaited<ReturnType<typeof getGitHubStatsByDateRange>>;
      isArchive: boolean;
      archiveDate?: string | null;
    };
    let contributorData: {
      latest: Awaited<ReturnType<typeof getLatestContributorStats>>;
      history: Awaited<ReturnType<typeof getContributorStatsByDateRange>>;
      isArchive: boolean;
      archiveDate?: string | null;
    };
    let socialData: SocialStats[];
    let articleData: Awaited<ReturnType<typeof getLatestArticleStats>>;
    let events: Awaited<ReturnType<typeof getEventsForDate>>;
    let freshness: Record<string, unknown>;
    let allSocialThroughEnd: SocialStats[] = [];

    if (isSingleDay) {
      const [
        githubForDate,
        contributorForDate,
        socialThrough,
        articleForDate,
        eventsForDate,
        githubLatest,
        contributorLatest,
        articleLatest,
      ] = await Promise.all([
        getGitHubStatsForDate(startDate),
        getContributorStatsForDate(startDate, includeContributors),
        getSocialStatsThrough(endDate),
        getArticleStatsForDate(startDate),
        githubActivity ? getArchivedGitHubEvents(startDate, endDate) : getEventsForDate(startDate),
        getLatestGitHubStats(endDate),
        getLatestContributorStats(endDate, includeContributors),
        getLatestArticleStats(endDate),
      ]);

      allSocialThroughEnd = socialThrough;
      const validSocial = filterValidSocialSnapshots(socialThrough);
      const socialForDate = validSocial.filter(row => row.date === startDate);
      const latestByPlatform = new Map<string, SocialStats>();
      for (const row of validSocial) {
        latestByPlatform.set(row.platform, row);
      }
      const socialLatest = [...latestByPlatform.values()];

      const githubSlice = createDataSlice(startDate, githubForDate, githubLatest);
      const contributorSlice = createDataSlice(startDate, contributorForDate, contributorLatest);

      githubData = {
        latest: githubSlice.data,
        history: githubSlice.data ? [githubSlice.data] : [],
        isArchive: !githubSlice.has_exact_data,
        archiveDate: githubSlice.data_date,
      };
      contributorData = {
        latest: contributorSlice.data,
        history: contributorSlice.data ? [contributorSlice.data] : [],
        isArchive: !contributorSlice.has_exact_data,
        archiveDate: contributorSlice.data_date,
      };
      const socialPlatforms = Array.from(new Set([...SOCIAL_PLATFORMS, ...socialLatest.map(row => row.platform)]));
      const articlePlatforms = Array.from(new Set(articleLatest.map(row => row.platform)));
      const socialFreshness = createPlatformFreshness(socialPlatforms, startDate, socialForDate, socialLatest);
      const articleFreshness = createPlatformFreshness(articlePlatforms, startDate, articleForDate, articleLatest);
      socialData = Object.values(socialFreshness).flatMap(slice => (slice.data ? [slice.data] : []));
      articleData = Object.values(articleFreshness).flatMap(slice => (slice.data ? [slice.data] : []));
      events = eventsForDate;
      freshness = {
        github: githubSlice,
        contributors: contributorSlice,
        social: socialFreshness,
        articles: articleFreshness,
      };
    } else {
      const [
        githubLatest,
        githubHistory,
        contributorLatest,
        contributorHistory,
        socialThrough,
        articleStats,
        eventsData,
        articleLatest,
      ] = await Promise.all([
        getLatestGitHubStats(endDate),
        getGitHubStatsByDateRange(startDate, endDate),
        getLatestContributorStats(endDate, includeContributors),
        getContributorStatsByDateRange(startDate, endDate),
        getSocialStatsThrough(endDate),
        getArticleStatsByDateRange(startDate, endDate),
        githubActivity ? getArchivedGitHubEvents(startDate, endDate) : getEventsByDateRange(startDate, endDate, 20),
        getLatestArticleStats(endDate),
      ]);

      allSocialThroughEnd = socialThrough;
      const validSocial = filterValidSocialSnapshots(socialThrough);
      const socialStats = validSocial.filter(row => row.date >= startDate && row.date <= endDate);
      const latestByPlatform = new Map<string, SocialStats>();
      for (const row of validSocial) {
        latestByPlatform.set(row.platform, row);
      }
      const socialLatest = [...latestByPlatform.values()];

      githubData = {
        latest: githubLatest,
        history: githubHistory,
        isArchive: githubHistory.length === 0 && Boolean(githubLatest),
      };
      contributorData = {
        latest: contributorLatest,
        history: contributorHistory,
        isArchive: contributorHistory.length === 0 && Boolean(contributorLatest),
      };
      events = eventsData;
      const socialPlatforms = Array.from(new Set([...SOCIAL_PLATFORMS, ...socialLatest.map(row => row.platform)]));
      const socialFreshness = createPlatformFreshness(
        socialPlatforms,
        undefined,
        socialStats,
        socialLatest,
      );
      const articleFreshness = createPlatformFreshness(
        Array.from(new Set(articleLatest.map(row => row.platform))),
        undefined,
        articleStats,
        articleLatest,
      );
      socialData = Object.values(socialFreshness).flatMap(slice => (slice.data ? [slice.data] : []));
      articleData = Object.values(articleFreshness).flatMap(slice => (slice.data ? [slice.data] : []));
      freshness = {
        github: createDataSlice(undefined, githubHistory.at(-1) || null, githubLatest),
        contributors: createDataSlice(undefined, contributorHistory.at(-1) || null, contributorLatest),
        social: socialFreshness,
        articles: articleFreshness,
      };
    }

    if (githubActivity) {
      // A morning snapshot can miss actions later that day; reconstruct history from synced actions.
      const snapshot = contributorData.latest;
      const months =
        snapshot?.date === getBeijingDate() && Array.isArray(snapshot.main_repo_monthly_activity)
          ? snapshot.main_repo_monthly_activity
          : await getLatestGitHubActivityMonths();
      events = githubTimeline(months, events, startDate, endDate);
    }
    const downloadHistory = includeDownloads ? await getDownloadStatsHistory(365) : [];

    // Home view opt-in enrichment: 30-day trends & 7-day recent activity on single-day view + dynamic-year contributor series
    let homeTrends:
      | {
          githubTitle: string;
          githubHistory: Array<DashboardRow | null>;
          contributorTrend: ContributorTrendSeries;
          recentEvents: Awaited<ReturnType<typeof getEventsByDateRange>>;
        }
      | undefined;

    if (includeHomeTrends) {
      const windowStart = isSingleDay ? shiftDate(endDate, -29) : startDate;
      const endYear = endDate.slice(0, 4);
      const contributorFetchStart =
        windowStart.slice(0, 4) === endYear && endYear !== '2026' && `${endYear}-01-01` < windowStart
          ? `${endYear}-01-01`
          : windowStart;

      const [trendGithubRows, trendContributorRows, recentEventsRows] = await Promise.all([
        isSingleDay ? getGitHubStatsByDateRange(windowStart, endDate) : Promise.resolve(githubData.history),
        isSingleDay || contributorFetchStart < startDate
          ? getContributorStatsByDateRange(contributorFetchStart, endDate)
          : Promise.resolve(contributorData.history),
        isSingleDay ? getEventsByDateRange(shiftDate(endDate, -6), endDate, 20) : Promise.resolve([]),
      ]);

      const rangeSuffix = isSingleDay ? `近 30 天：${windowStart} ~ ${endDate}` : `${windowStart} ~ ${endDate}`;
      homeTrends = {
        githubTitle: `Stars 趋势 (${rangeSuffix})`,
        githubHistory: trendGithubRows.map(row => toDashboardGitHubSummary({ ...row })),
        contributorTrend: buildContributorTrendSeries(trendContributorRows, windowStart, endDate, isSingleDay),
        recentEvents: recentEventsRows,
      };
    }

    const socialMetrics = buildSocialMetrics({
      platforms: [...SOCIAL_PLATFORMS],
      rows: allSocialThroughEnd,
      start: startDate,
      end: endDate,
    });

    const typedFreshness = freshness as {
      github: DataSlice<DashboardRow>;
      contributors: DataSlice<DashboardRow>;
      social: Record<string, DataSlice<DashboardRow>>;
      articles: Record<string, DataSlice<DashboardRow>>;
    };

    const response: Record<string, unknown> = {
      github: {
        ...githubData,
        latest: toDashboardGitHubSummary(githubData.latest ? { ...githubData.latest } : null),
        history: githubData.history.map(row => toDashboardGitHubSummary({ ...row })),
      },
      contributors: {
        ...contributorData,
        latest: selectDashboardContributor(
          contributorData.latest ? { ...contributorData.latest } : null,
          includeContributors,
        ),
        history: contributorData.history.map(row => toDashboardContributorSummary({ ...row })),
      },
      social: socialData.map(row => toDashboardSocialSummary({ ...row })),
      socialMetrics,
      articles: articleData.map(row => toDashboardArticleSummary({ ...row })),
      events,
      freshness: {
        github: projectDataSlice(typedFreshness.github, row => toDashboardGitHubSummary(row) || {}),
        contributors: projectDataSlice(typedFreshness.contributors, row => toDashboardContributorSummary(row) || {}),
        social: projectFreshnessMap(typedFreshness.social, toDashboardSocialSummary),
        articles: projectFreshnessMap(typedFreshness.articles, toDashboardArticleSummary),
      },
    };
    if (includeDownloads) response.downloads = downloadHistory;
    if (homeTrends) response.homeTrends = homeTrends;

    return NextResponse.json(response);
  } catch (error) {
    if (error instanceof RangeError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error fetching dashboard data:', error);
    return NextResponse.json({ error: 'Failed to fetch data' }, { status: 500 });
  }
}
