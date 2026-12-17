import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import { Pool } from 'pg';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GET } from '../src/app/api/social/route';
import { PlatformMetrics } from '../src/app/social/PlatformMetrics';
import { TimeRangeSelector } from '../src/components/TimeRangeSelector';
import type { SocialStats } from '../src/lib/db';
import type { SocialPlatformMetric } from '../src/lib/social-metrics';

function snapshot(platform: string, date: string, followers: number, extra: Partial<SocialStats> = {}): SocialStats {
  return {
    platform, date, followers, subscribers: 0, posts: 0, views: 0,
    video_views: 0, likes: 0, shares: 0, comments: 0, ...extra,
  };
}

function mockSnapshots(t: TestContext, rows: SocialStats[], articles: Record<string, unknown>[] = []) {
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async () => ({ rows: [] }), release() {},
  }));
  t.mock.method(Pool.prototype, 'query', async (sql: string, values: unknown[] = []) => {
    if (sql.includes('FROM article_details')) return { rows: articles };
    if (sql.includes('SELECT DISTINCT platform')) {
      return { rows: [...new Set(rows.map(row => row.platform))].map(platform => ({ platform })) };
    }
    if (sql.includes('FROM social_stats') && sql.includes('date <= $1')) {
      const end = String(values[0]);
      const platform = values.length > 1 ? String(values[1]) : undefined;
      return { rows: rows.filter(row => row.date <= end && (!platform || row.platform === platform)) };
    }
    throw new Error(`unexpected sql: ${sql}`);
  });
}

async function period(start: string, end: string) {
  const response = await GET(new Request(`http://localhost/api/social?start=${start}&end=${end}`));
  assert.equal(response.status, 200);
  return await response.json() as {
    social: SocialStats[];
    freshness: Record<string, { has_exact_data: boolean; data_date: string | null }>;
    metrics: Record<string, SocialPlatformMetric>;
  };
}

function renderMetrics(metric: SocialPlatformMetric) {
  return renderToStaticMarkup(createElement(PlatformMetrics, { metric, accent: '#07C160' }));
}

test('a period with no new follower snapshot is not labeled as in-period data', async (t) => {
  const old = snapshot('wechat', '2026-11-08', 120);
  const partial = snapshot('wechat', '2026-11-20', 0, { posts: 3, views: 0 });
  const first = snapshot('youtube', '2026-11-09', 80);
  const second = snapshot('youtube', '2026-11-22', 80);
  mockSnapshots(t, [old, partial, first, second], [
    { platform: 'wechat', article_count: 4, total_views: 1500, measured_articles: 3, missing_views: 1, data_date: '2026-11-20', updated_at: '2026-11-20T00:00:00.000Z' },
  ]);

  const previous = await period('2026-11-09', '2026-11-15');
  assert.deepEqual(previous.social.map(row => [row.platform, row.date]), [['youtube', '2026-11-09']]);
  assert.equal(previous.freshness.wechat.has_exact_data, false);
  assert.equal(previous.freshness.wechat.data_date, '2026-11-08');
  assert.equal(previous.metrics.wechat.in_period, false);
  assert.equal(previous.metrics.wechat.net_new_followers, null);
  assert.equal(previous.metrics.wechat.followers, 120);
  assert.deepEqual(previous.metrics.wechat.articles, { article_count: 4, total_views: 1500, missing_views: 1 });

  const current = await period('2026-11-16', '2026-11-22');
  assert.deepEqual(current.social.map(row => [row.platform, row.date]), [
    ['wechat', '2026-11-20'],
    ['youtube', '2026-11-22'],
  ]);
  assert.equal(current.freshness.wechat.has_exact_data, false);
  assert.equal(current.metrics.wechat.as_of, '2026-11-08');
  assert.equal(current.metrics.wechat.followers, 120);
  assert.equal(current.metrics.youtube.in_period, true);
  assert.equal(current.metrics.youtube.net_new_followers, 0);
  assert.equal(current.metrics.bilibili.articles, undefined);

  const stale = renderMetrics(current.metrics.wechat);
  assert.match(stale, /120/);
  assert.match(stale, /所选时段内无新快照，粉丝数截至 2026-11-08/);
  assert.match(stale, /文章/);
  assert.match(stale, /1,500/);
  assert.match(stale, /1 篇未获取阅读量/);
  assert.doesNotMatch(stale, /%/);
  assert.doesNotMatch(stale, /帖子|点赞|评论|分享|播放/);

  const flat = renderMetrics(current.metrics.youtube);
  assert.match(flat, />0</);
  assert.match(flat, /粉丝数截至 2026-11-22/);
  assert.doesNotMatch(flat, /文章|%/);
});

test('the social card does not render engagement, play counts, or period percentages', () => {
  const source = readFileSync(new URL('../src/app/social/PlatformMetrics.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /likes|comments|shares|video_views|posts|metricChange|环比|同比/);
  const selector = renderToStaticMarkup(createElement(TimeRangeSelector, {
    allowComparison: false,
    onRangeChange() {},
  }));
  assert.doesNotMatch(selector, /开启对比|去年同期/);
  const missing = renderMetrics({
    platform: 'shipinhao',
    followers: null,
    as_of: null,
    in_period: false,
    stale: false,
    net_new_followers: null,
    updated_at: null,
  });
  assert.match(missing, /—/);
  assert.doesNotMatch(missing, />0</);
});
