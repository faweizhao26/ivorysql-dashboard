import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildContributorTrendSeries,
  filterValidSocialSnapshots,
} from '../src/app/api/dashboard/route';
import { parseArticleListParams } from '../src/lib/article-query';
import { getArticleCategories } from '../src/lib/article-taxonomy';
import { fetchMetricPeriods } from '../src/lib/metric-periods';
import { parseBatchPublications } from '../src/lib/publication';
import { buildOperationsReport, type ReportSources } from '../src/lib/operations-report';
import { reportPeriod } from '../src/lib/report-period';
import {
  buildReportWebhookPayload,
  formatScheduledReportNotification,
  isSafeReportWebhookUrl,
  sendScheduledReportNotifications,
} from '../src/lib/report-webhook';

test('buildContributorTrendSeries handles 2026 YTD, 2027 YTD, and monotonic cross-year windows', () => {
  const rows = [
    { date: '2026-12-30', cumulative_2026: 44, new_contributors_daily: 1 },
    { date: '2026-12-31', cumulative_2026: 46, new_contributors_daily: 2 },
    { date: '2027-01-01', cumulative_2026: 46, new_contributors_daily: 1 },
    { date: '2027-01-02', cumulative_2026: 46, new_contributors_daily: 3 },
    { date: '2027-01-10', cumulative_2026: 46, new_contributors_daily: 2 },
  ];

  // Pure 2026 window uses cumulative_2026
  const in2026 = buildContributorTrendSeries(rows, '2026-12-30', '2026-12-31', false);
  assert.equal(in2026.seriesLabel, '2026 累计新增');
  assert.deepEqual(in2026.points.map(p => p.cumulative), [44, 46]);

  // Pure 2027 window computes 2027 YTD from 2027-01-01 (even if window starts later in Jan)
  const in2027 = buildContributorTrendSeries(rows, '2027-01-02', '2027-01-10', false);
  assert.equal(in2027.seriesLabel, '2027 累计新增');
  assert.match(in2027.title, /2027 累计新增贡献者趋势/);
  assert.deepEqual(in2027.points.map(p => p.cumulative), [4, 6]);

  // Cross-year 30-day window stays monotonically non-decreasing across New Year's Day
  const crossYear = buildContributorTrendSeries(rows, '2026-12-30', '2027-01-02', true);
  assert.equal(crossYear.seriesLabel, '期内累计新增');
  assert.match(crossYear.title, /近 30 天/);
  assert.deepEqual(crossYear.points.map(p => p.cumulative), [1, 3, 4, 7]);
});

test('filterValidSocialSnapshots excludes pre-2026-04-13 demo rows and default-zero partial rows', () => {
  const cleaned = filterValidSocialSnapshots([
    { date: '2026-03-10', platform: 'twitter', followers: 8888, subscribers: 0, posts: 1, views: 0, video_views: 0, likes: 0, shares: 0, comments: 0 },
    { date: '2026-10-01', platform: 'twitter', followers: 120, subscribers: 0, posts: 5, views: 0, video_views: 0, likes: 0, shares: 0, comments: 0 },
    { date: '2026-10-05', platform: 'twitter', followers: 0, subscribers: 0, posts: 6, views: 500, video_views: 0, likes: 0, shares: 0, comments: 0 },
    { date: '2026-10-06', platform: 'youtube', followers: 0, subscribers: 95, posts: 3, views: 0, video_views: 400, likes: 0, shares: 0, comments: 0 },
  ]);

  assert.equal(cleaned.length, 2);
  assert.deepEqual(
    cleaned.map(r => ({ platform: r.platform, date: r.date, followers: r.followers })),
    [
      { platform: 'twitter', date: '2026-10-01', followers: 120 },
      { platform: 'youtube', date: '2026-10-06', followers: 95 },
    ],
  );
});

test('parseArticleListParams supports missingViews=1 and cross-platform platform=all without altering default return shape', () => {
  assert.deepEqual(
    parseArticleListParams(new URLSearchParams('platform=wechat&missingViews=1')),
    { platform: 'wechat', page: 1, pageSize: 10, search: undefined, category: undefined, missingViews: true },
  );
  assert.deepEqual(
    parseArticleListParams(new URLSearchParams('platform=all&missingViews=1')),
    { platform: 'all', page: 1, pageSize: 10, search: undefined, category: undefined, missingViews: true },
  );
  assert.throws(() => parseArticleListParams(new URLSearchParams('platform=all')), /platform/);
  const withoutFlag = parseArticleListParams(new URLSearchParams('platform=wechat'));
  assert.equal('missingViews' in withoutFlag, false);
});

test('getArticleCategories automatically includes HOW conference tags up to the reference year', () => {
  const cats2026 = getArticleCategories(2026);
  assert.equal(cats2026.includes('HOW 2026 演讲整理'), true);
  assert.equal(cats2026.includes('HOW 2027 演讲整理'), false);

  const cats2027 = getArticleCategories(2027);
  assert.equal(cats2027.includes('HOW 2027 演讲整理'), true);
  assert.equal(cats2027.includes('HOW 2026 演讲整理'), true);
  assert.equal(cats2027.includes('HOW 2025 演讲整理'), true);
});

test('parseBatchPublications accepts multi-channel entries, skips blank URLs, and carries category/source', () => {
  const items = parseBatchPublications(
    {
      title: 'IvorySQL 4.0 新特性解读',
      date: '2026-12-20',
      planId: '5',
      content_category: '发版公告',
      content_source: '研发供稿',
      entries: [
        { platform: 'wechat', url: 'https://mp.weixin.qq.com/s/123' },
        { platform: 'csdn', url: '   ' }, // empty, skipped
        { platform: 'official', url: 'https://ivorysql.org/blog/4-0' },
      ],
    },
    '2026-12-25',
  );

  assert.equal(items.length, 2);
  assert.deepEqual(
    items.map(i => ({
      platform: i.platform,
      url: i.url,
      planId: i.planId,
      cat: i.content_category,
      src: i.content_source,
    })),
    [
      { platform: 'wechat', url: 'https://mp.weixin.qq.com/s/123', planId: 5, cat: '发版公告', src: '研发供稿' },
      { platform: 'official', url: 'https://ivorysql.org/blog/4-0', planId: 5, cat: '发版公告', src: '研发供稿' },
    ],
  );

  // Rejects when all URLs are empty
  assert.throws(
    () =>
      parseBatchPublications(
        { title: '标题', date: '2026-12-20', entries: [{ platform: 'wechat', url: '' }] },
        '2026-12-25',
      ),
    /至少填写一个/,
  );

  // Rejects duplicate channels in a single batch
  assert.throws(
    () =>
      parseBatchPublications(
        {
          title: '标题',
          date: '2026-12-20',
          entries: [
            { platform: 'wechat', url: 'https://mp.weixin.qq.com/s/1' },
            { platform: 'wechat', url: 'https://mp.weixin.qq.com/s/2' },
          ],
        },
        '2026-12-25',
      ),
    /重复提交/,
  );
});

test('fetchMetricPeriods appends start/end with & when endpoint already has query parameters', async () => {
  const seenUrls: string[] = [];
  await fetchMetricPeriods(
    '/api/dashboard?include=homeTrends',
    { start: '2026-12-25', end: '2026-12-25' },
    undefined,
    new AbortController().signal,
    (async url => {
      seenUrls.push(String(url));
      return Response.json({ ok: true });
    }) as typeof fetch,
  );
  assert.equal(seenUrls[0], '/api/dashboard?include=homeTrends&start=2026-12-25&end=2026-12-25');
});

test('scheduled report webhook formats Feishu, Slack, and Discord payloads and enforces HTTPS SSRF rules', async () => {
  assert.equal(isSafeReportWebhookUrl('https://open.feishu.cn/open-apis/bot/v2/hook/abc'), true);
  assert.equal(isSafeReportWebhookUrl('http://open.feishu.cn/open-apis/bot/v2/hook/abc'), false);
  assert.equal(isSafeReportWebhookUrl('https://127.0.0.1/hook'), false);
  assert.equal(isSafeReportWebhookUrl('https://192.168.1.10/hook'), false);

  assert.deepEqual(buildReportWebhookPayload('https://open.feishu.cn/open-apis/bot/v2/hook/1', 'hello'), {
    msg_type: 'text',
    content: { text: 'hello' },
  });
  assert.deepEqual(buildReportWebhookPayload('https://hooks.slack.com/services/T/B/X', 'hello'), {
    text: 'hello',
  });
  assert.deepEqual(buildReportWebhookPayload('https://discord.com/api/webhooks/1/2', 'hello'), {
    content: 'hello',
  });

  const emptySources: ReportSources = {
    articles: [{ platform: 'wechat', article_title: '测试文章', article_url: null, views: null, date: '2026-11-10' }],
    github: null,
    counters: [],
    activities: [],
    materials: [],
    members: [],
    contributions: [],
  };
  const doc = buildOperationsReport(
    reportPeriod('month', '2026-11', '2026-12-01'),
    emptySources,
    '2026-12-01T01:00:00Z',
  );
  const msg = formatScheduledReportNotification(doc, 'https://dashboard.ivorysql.org');
  assert.match(msg, /2026 年 11 月/);
  assert.match(msg, /⚠️ 报前待补齐提醒/);
  assert.match(msg, /https:\/\/dashboard\.ivorysql\.org\/reports\?kind=month&key=2026-11/);

  // Health check deep-links directly to missingViews=1
  const missingReadCheck = doc.checks?.find(c => c.id === 'missing-reads');
  assert.equal(missingReadCheck?.href, '/content?start=2026-11-01&end=2026-11-30&missingViews=1');

  const deliveries: Array<{ url: string; body: unknown }> = [];
  const count = await sendScheduledReportNotifications(
    doc,
    ['https://open.feishu.cn/open-apis/bot/v2/hook/test'],
    (async (url, init) => {
      deliveries.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response('ok', { status: 200 });
    }) as typeof fetch,
  );
  assert.equal(count, 1);
  assert.equal((deliveries[0].body as { msg_type: string }).msg_type, 'text');
});
