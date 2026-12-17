import { shiftDate } from './date';

/** Platforms shown on the social page. Follower counts stay manually entered. */
export const SOCIAL_PLATFORMS = ['wechat', 'shipinhao', 'twitter', 'bilibili', 'youtube'] as const;

/**
 * A follower number is marked 已过期 when its as-of date is more than this many
 * days before the end of the selected period. Change this constant to retune it.
 */
export const FOLLOWER_STALE_AFTER_DAYS = 45;

/**
 * Bilibili, Twitter, and YouTube rows before this date are demo snapshots that
 * were mixed into production (counts fell from the thousands to the real small
 * numbers on this date). They stay in the database and are ignored here.
 */
export const SUSPECT_FOLLOWER_SNAPSHOT_BEFORE = '2026-04-13';
export const SUSPECT_FOLLOWER_PLATFORMS = ['bilibili', 'twitter', 'youtube'] as const;

export interface SocialFollowRow {
  date: string;
  platform: string;
  followers: number | null;
  subscribers: number | null;
  updated_at?: string | Date | null;
}

export interface SocialArticlePeriod {
  article_count: number;
  total_views: number | null;
  missing_views: number;
}

export interface SocialPlatformMetric {
  platform: string;
  followers: number | null;
  as_of: string | null;
  in_period: boolean;
  stale: boolean;
  net_new_followers: number | null;
  updated_at: string | null;
  articles?: SocialArticlePeriod;
}

interface FollowerPoint {
  date: string;
  count: number;
  updated_at: string | null;
}

/**
 * Partial manual inserts leave the other columns at their default of 0.
 * Zero is therefore indistinguishable from "not recorded" and is not a follower count.
 * A positive subscribers value counts only when followers itself was not recorded.
 */
export function recordedFollowCount(row: { followers: number | null; subscribers: number | null }): number | null {
  const followers = positiveCount(row.followers);
  if (followers !== null) return followers;
  return positiveCount(row.subscribers);
}

export function isSuspectFollowerSnapshot(platform: string, date: string): boolean {
  return (SUSPECT_FOLLOWER_PLATFORMS as readonly string[]).includes(platform)
    && date < SUSPECT_FOLLOWER_SNAPSHOT_BEFORE;
}

export function followerPoints(rows: SocialFollowRow[], platform: string, end: string): FollowerPoint[] {
  const byDate = new Map<string, FollowerPoint>();
  for (const row of rows) {
    if (row.platform !== platform || row.date > end || isSuspectFollowerSnapshot(row.platform, row.date)) continue;
    const count = recordedFollowCount(row);
    if (count === null) continue;
    byDate.set(row.date, { date: row.date, count, updated_at: timestamp(row.updated_at) });
  }
  return [...byDate.values()].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}

/**
 * Net new is the signed difference between two recorded follower snapshots.
 * The closing snapshot is the latest real count on or before the period end.
 * Its baseline is the latest earlier count on or before the period start, or,
 * when every earlier row is missing or ignored, the earliest later snapshot
 * inside the period. One snapshot is not enough, and a closing snapshot from
 * before the period is not a measurement for that period.
 */
export function summarizeFollowerPeriod(
  points: FollowerPoint[],
  start: string,
  end: string,
  staleAfterDays = FOLLOWER_STALE_AFTER_DAYS,
): Omit<SocialPlatformMetric, 'platform' | 'articles'> {
  const eligible = points.filter(point => point.date <= end).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const closing = eligible.at(-1) ?? null;
  if (!closing) {
    return { followers: null, as_of: null, in_period: false, stale: false, net_new_followers: null, updated_at: null };
  }
  const inPeriod = closing.date >= start;
  const opening = inPeriod
    ? eligible.filter(point => point.date <= start && point.date < closing.date).at(-1)
      ?? eligible.find(point => point.date >= start && point.date < closing.date)
      ?? null
    : null;
  return {
    followers: closing.count,
    as_of: closing.date,
    in_period: inPeriod,
    stale: shiftDate(closing.date, staleAfterDays) < end,
    net_new_followers: opening ? closing.count - opening.count : null,
    updated_at: closing.updated_at,
  };
}

export function buildSocialMetrics(input: {
  platforms: string[];
  rows: SocialFollowRow[];
  start: string;
  end: string;
  wechatArticles?: SocialArticlePeriod | null;
}): Record<string, SocialPlatformMetric> {
  return Object.fromEntries(input.platforms.map(platform => {
    const summary = summarizeFollowerPeriod(followerPoints(input.rows, platform, input.end), input.start, input.end);
    const metric: SocialPlatformMetric = { platform, ...summary };
    if (platform === 'wechat') {
      const articles = input.wechatArticles;
      metric.articles = {
        article_count: articles?.article_count ?? 0,
        total_views: articles ? articles.total_views : 0,
        missing_views: articles?.missing_views ?? 0,
      };
    }
    return [platform, metric];
  }));
}

function positiveCount(value: unknown): number | null {
  const count = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN;
  if (!Number.isFinite(count) || count <= 0) return null;
  return count;
}

function timestamp(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
}
