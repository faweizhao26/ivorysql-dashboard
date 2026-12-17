import { NextResponse } from 'next/server';
import { getSocialStatsThrough, getAllSocialPlatforms, getArticlePlatformSummaries, type SocialStats } from '@/lib/db';
import { createDataSlice, type DataSlice } from '@/lib/data-slices';
import { getDataRangeParams } from '@/lib/date-query';
import { SOCIAL_PLATFORMS, buildSocialMetrics, type SocialPlatformMetric } from '@/lib/social-metrics';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const { startDate, endDate } = getDataRangeParams(searchParams);
    const platform = searchParams.get('platform');
    const includeWechat = !platform || platform === 'wechat';

    const [platformRows, history, articleSummaries] = await Promise.all([
      platform ? Promise.resolve([platform]) : getAllSocialPlatforms(),
      getSocialStatsThrough(endDate, platform || undefined),
      includeWechat ? getArticlePlatformSummaries({ start: startDate, end: endDate }) : Promise.resolve([]),
    ]);
    const platforms = platform
      ? [platform]
      : [...new Set<string>([...SOCIAL_PLATFORMS, ...platformRows])];
    const wechatSummary = articleSummaries.find(row => row.platform === 'wechat') ?? null;
    const metrics = buildSocialMetrics({
      platforms,
      rows: history,
      start: startDate,
      end: endDate,
      wechatArticles: wechatSummary ? {
        article_count: wechatSummary.article_count,
        total_views: wechatSummary.total_views,
        missing_views: wechatSummary.missing_views ?? 0,
      } : null,
    });
    // Rows from this period only. An older follower snapshot is reported on
// `metrics` and `freshness` and is not copied into the period series.
const social = history.filter(row => row.date >= startDate && row.date <= endDate);
    const freshness = Object.fromEntries(platforms.map(key => [
      key,
      followerFreshness(metrics[key], history, startDate),
    ]));
    return NextResponse.json({
      ...(platform ? { platform } : {}),
      platforms,
      social,
      freshness,
      metrics,
    });
  } catch (error) {
    if (error instanceof RangeError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error fetching social data:', error);
    return NextResponse.json({ error: 'Failed to fetch data' }, { status: 500 });
  }
}

function followerFreshness(
  metric: SocialPlatformMetric,
  history: SocialStats[],
  startDate: string,
): DataSlice<SocialStats> {
  const row = metric.as_of
    ? history.find(item => item.platform === metric.platform && item.date === metric.as_of) ?? null
    : null;
  return createDataSlice(startDate, metric.in_period ? row : null, metric.in_period ? null : row);
}
