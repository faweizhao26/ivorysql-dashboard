import { shiftDate } from '../date';
import type { MainRepoContributor, MainRepoMonthlyActivity } from '../contributor-activity';
import { getToday, query } from './client';

export interface GitHubStats {
  date: string;
  stars: number;
  forks: number;
  watchers: number;
  subscribers: number;
  open_issues: number;
  open_prs: number;
  contributors: number;
  releases_count: number;
}

export interface ContributorStatsData {
  date: string;
  total_contributors: number;
  contributors_before_2026: number;
  new_contributors_daily: number;
  new_contributors_weekly: number;
  new_contributors_monthly: number;
  new_contributors_quarterly: number;
  cumulative_2026: number;
  main_repo_issue_creators?: number;
  main_repo_pr_creators?: number;
  main_repo_unique_creators?: number;
  main_repo_issue_count?: number;
  main_repo_pr_count?: number;
  main_repo_merged_pr_count?: number;
  main_repo_unmerged_pr_count?: number;
  main_repo_merged_pr_creators?: number;
  main_repo_unmerged_pr_creators?: number;
  main_repo_top_contributors?: MainRepoContributor[];
  main_repo_activity_since?: string;
  main_repo_code_contributors?: number;
  main_repo_monthly_activity?: MainRepoMonthlyActivity[];
}

export interface DownloadStatsHistory {
  date: string;
  github_total: number;
  docker_total: number;
}

const contributorSummaryColumns = 'date, total_contributors, contributors_before_2026, new_contributors_daily, new_contributors_weekly, new_contributors_monthly, new_contributors_quarterly, cumulative_2026, main_repo_code_contributors, updated_at';

export async function saveGitHubStats(stats: GitHubStats): Promise<void> {
  await query(`
    INSERT INTO github_stats 
    (date, stars, forks, watchers, subscribers, open_issues, open_prs, contributors, releases_count)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (date) DO UPDATE SET
      stars = EXCLUDED.stars,
      forks = EXCLUDED.forks,
      watchers = EXCLUDED.watchers,
      subscribers = EXCLUDED.subscribers,
      open_issues = EXCLUDED.open_issues,
      open_prs = EXCLUDED.open_prs,
      contributors = EXCLUDED.contributors,
      releases_count = EXCLUDED.releases_count,
      updated_at = CURRENT_TIMESTAMP
  `, [stats.date, stats.stars, stats.forks, stats.watchers, stats.subscribers,
      stats.open_issues, stats.open_prs, stats.contributors, stats.releases_count]);
}

export async function saveContributorStats(stats: ContributorStatsData): Promise<void> {
  await query(`
    INSERT INTO contributor_stats 
    (date, total_contributors, contributors_before_2026, new_contributors_daily, 
     new_contributors_weekly, new_contributors_monthly, new_contributors_quarterly, cumulative_2026)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (date) DO UPDATE SET
      total_contributors = EXCLUDED.total_contributors,
      contributors_before_2026 = EXCLUDED.contributors_before_2026,
      new_contributors_daily = EXCLUDED.new_contributors_daily,
      new_contributors_weekly = EXCLUDED.new_contributors_weekly,
      new_contributors_monthly = EXCLUDED.new_contributors_monthly,
      new_contributors_quarterly = EXCLUDED.new_contributors_quarterly,
      cumulative_2026 = EXCLUDED.cumulative_2026,
      updated_at = CURRENT_TIMESTAMP
  `, [stats.date, stats.total_contributors, stats.contributors_before_2026,
      stats.new_contributors_daily, stats.new_contributors_weekly,
      stats.new_contributors_monthly, stats.new_contributors_quarterly, stats.cumulative_2026]);
}

export async function saveMainRepoContributorStats(
  date: string,
  stats: {
    issue_creators: number;
    pr_creators: number;
    unique_creators: number;
    issue_count: number;
    pr_count: number;
    merged_pr_count: number;
    unmerged_pr_count: number;
    merged_pr_creators: number;
    unmerged_pr_creators: number;
    top_contributors: MainRepoContributor[];
    code_contributors?: number;
    monthly_activity?: MainRepoMonthlyActivity[];
  },
  since: string,
): Promise<void> {
  await query(`
    INSERT INTO contributor_stats
    (date, main_repo_issue_creators, main_repo_pr_creators, main_repo_unique_creators,
     main_repo_issue_count, main_repo_pr_count, main_repo_merged_pr_count, main_repo_unmerged_pr_count,
     main_repo_merged_pr_creators, main_repo_unmerged_pr_creators, main_repo_top_contributors, main_repo_activity_since,
     main_repo_code_contributors, main_repo_monthly_activity)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14::jsonb)
    ON CONFLICT (date) DO UPDATE SET
      main_repo_issue_creators = EXCLUDED.main_repo_issue_creators,
      main_repo_pr_creators = EXCLUDED.main_repo_pr_creators,
      main_repo_unique_creators = EXCLUDED.main_repo_unique_creators,
      main_repo_issue_count = EXCLUDED.main_repo_issue_count,
      main_repo_pr_count = EXCLUDED.main_repo_pr_count,
      main_repo_merged_pr_count = EXCLUDED.main_repo_merged_pr_count,
      main_repo_unmerged_pr_count = EXCLUDED.main_repo_unmerged_pr_count,
      main_repo_merged_pr_creators = EXCLUDED.main_repo_merged_pr_creators,
      main_repo_unmerged_pr_creators = EXCLUDED.main_repo_unmerged_pr_creators,
      main_repo_top_contributors = EXCLUDED.main_repo_top_contributors,
      main_repo_activity_since = EXCLUDED.main_repo_activity_since,
      main_repo_code_contributors = EXCLUDED.main_repo_code_contributors,
      main_repo_monthly_activity = EXCLUDED.main_repo_monthly_activity,
      updated_at = CURRENT_TIMESTAMP
  `, [date, stats.issue_creators, stats.pr_creators, stats.unique_creators,
      stats.issue_count, stats.pr_count, stats.merged_pr_count, stats.unmerged_pr_count,
      stats.merged_pr_creators, stats.unmerged_pr_creators,
      JSON.stringify(stats.top_contributors), since,
      stats.code_contributors ?? null,
      JSON.stringify(stats.monthly_activity ?? [])]);
}

export async function getLatestGitHubStats(endDate?: string): Promise<GitHubStats | null> {
  const result = endDate
    ? await query('SELECT * FROM github_stats WHERE date <= $1 ORDER BY date DESC LIMIT 1', [endDate])
    : await query('SELECT * FROM github_stats ORDER BY date DESC LIMIT 1');
  return result.rows[0] || null;
}

export async function getGitHubStatsHistory(days: number = 30): Promise<GitHubStats[]> {
  const since = shiftDate(getToday(), -days);
  const result = await query(
    'SELECT * FROM github_stats WHERE date >= $1 ORDER BY date ASC',
    [since]
  );
  return result.rows;
}

export async function getGitHubStatsByDateRange(startDate: string, endDate: string): Promise<GitHubStats[]> {
  const result = await query(
    'SELECT * FROM github_stats WHERE date >= $1 AND date <= $2 ORDER BY date ASC',
    [startDate, endDate]
  );
  return result.rows;
}

export async function getGitHubStatsForDate(date: string): Promise<GitHubStats | null> {
  const result = await query('SELECT * FROM github_stats WHERE date = $1', [date]);
  return result.rows[0] || null;
}

export async function getLatestContributorStats(endDate?: string, includeDetails: boolean = true): Promise<ContributorStatsData | null> {
  const columns = includeDetails ? '*' : contributorSummaryColumns;
  const result = endDate
    ? await query(`SELECT ${columns} FROM contributor_stats WHERE date <= $1 ORDER BY date DESC LIMIT 1`, [endDate])
    : await query(`SELECT ${columns} FROM contributor_stats ORDER BY date DESC LIMIT 1`);
  return result.rows[0] || null;
}

export async function getContributorStatsHistory(days: number = 365): Promise<ContributorStatsData[]> {
  const since = shiftDate(getToday(), -days);
  const result = await query(
    `SELECT ${contributorSummaryColumns} FROM contributor_stats WHERE date >= $1 ORDER BY date ASC`,
    [since]
  );
  return result.rows;
}

export async function getContributorStatsByDateRange(startDate: string, endDate: string): Promise<ContributorStatsData[]> {
  const result = await query(
    `SELECT ${contributorSummaryColumns} FROM contributor_stats WHERE date >= $1 AND date <= $2 ORDER BY date ASC`,
    [startDate, endDate]
  );
  return result.rows;
}

export async function getContributorStatsForDate(date: string, includeDetails: boolean = true): Promise<ContributorStatsData | null> {
  const columns = includeDetails ? '*' : contributorSummaryColumns;
  const result = await query(`SELECT ${columns} FROM contributor_stats WHERE date = $1`, [date]);
  return result.rows[0] || null;
}

export async function getLatestGitHubActivityMonths(): Promise<MainRepoMonthlyActivity[]> {
  const result = await query(`SELECT main_repo_monthly_activity FROM contributor_stats
    WHERE jsonb_typeof(main_repo_monthly_activity) = 'array' ORDER BY date DESC LIMIT 1`);
  return result.rows[0]?.main_repo_monthly_activity ?? [];
}

export async function saveDownloadStats(date: string, githubTotal: number, dockerTotal: number): Promise<void> {
  await query(
    'INSERT INTO download_stats (date, github_total, docker_total) VALUES ($1, $2, $3) ON CONFLICT (date) DO UPDATE SET github_total = $2, docker_total = $3, updated_at = CURRENT_TIMESTAMP',
    [date, githubTotal, dockerTotal]
  );
}

export async function getDownloadStatsHistory(days: number = 90): Promise<DownloadStatsHistory[]> {
  const since = shiftDate(getToday(), -days);
  const result = await query(
    'SELECT * FROM download_stats WHERE date >= $1 ORDER BY date ASC',
    [since]
  );
  return result.rows;
}
