import assert from 'node:assert/strict';
import test from 'node:test';
import { shiftDate } from '../src/lib/date';
import {
  FOLLOWER_STALE_AFTER_DAYS,
  SUSPECT_FOLLOWER_SNAPSHOT_BEFORE,
  buildSocialMetrics,
  recordedFollowCount,
  summarizeFollowerPeriod,
  followerPoints,
  type SocialFollowRow,
} from '../src/lib/social-metrics';

function row(platform: string, date: string, followers: number, subscribers = 0): SocialFollowRow {
  return { platform, date, followers, subscribers };
}

test('a default zero is not a recorded follower count', () => {
  assert.equal(recordedFollowCount({ followers: 0, subscribers: 0 }), null);
  assert.equal(recordedFollowCount({ followers: null, subscribers: null }), null);
  assert.equal(recordedFollowCount({ followers: 0, subscribers: 81 }), 81);
  assert.equal(recordedFollowCount({ followers: 22, subscribers: 80 }), 22);
});

test('net new is the signed difference of two real snapshots inside the selected period', () => {
  const points = followerPoints([
    row('wechat', '2026-11-01', 100),
    row('wechat', '2026-11-20', 0),
    row('wechat', '2026-12-01', 112),
  ], 'wechat', '2026-12-16');
  const week = summarizeFollowerPeriod(points, '2026-12-10', '2026-12-16');
  assert.equal(week.followers, 112);
  assert.equal(week.as_of, '2026-12-01');
  assert.equal(week.in_period, false);
  assert.equal(week.net_new_followers, null);

  const month = summarizeFollowerPeriod(points, '2026-11-20', '2026-12-16');
  assert.equal(month.in_period, true);
  assert.equal(month.net_new_followers, 12);
  assert.equal(month.followers, 112);

  const day = summarizeFollowerPeriod(points, '2026-12-01', '2026-12-01');
  assert.equal(day.net_new_followers, 12);
  assert.equal(day.in_period, true);
});

test('a loss between two recorded snapshots stays a negative count of people', () => {
  const points = followerPoints([
    row('twitter', '2026-05-01', 90),
    row('twitter', '2026-06-01', 81),
  ], 'twitter', '2026-06-30');
  assert.equal(summarizeFollowerPeriod(points, '2026-05-15', '2026-06-30').net_new_followers, -9);
});

test('demo snapshots before 2026-04-13 do not create a fake follower loss', () => {
  const rows = [
    row('bilibili', '2026-04-12', 3620),
    row('bilibili', '2026-04-13', 257),
    row('bilibili', '2026-11-01', 300),
    row('twitter', '2026-04-01', 5311),
    row('twitter', '2026-04-13', 81),
    row('youtube', '2026-03-01', 2927),
    row('youtube', '2026-04-13', 22),
  ];
  const metrics = buildSocialMetrics({
    platforms: ['bilibili', 'twitter', 'youtube', 'shipinhao'],
    rows,
    start: '2026-01-01',
    end: '2026-12-16',
    wechatArticles: null,
  });
  assert.equal(SUSPECT_FOLLOWER_SNAPSHOT_BEFORE, '2026-04-13');
  assert.equal(metrics.bilibili.followers, 300);
  assert.equal(metrics.bilibili.net_new_followers, 43);
  assert.equal(metrics.twitter.followers, 81);
  assert.equal(metrics.twitter.net_new_followers, null);
  assert.equal(metrics.youtube.followers, 22);
  assert.equal(metrics.youtube.net_new_followers, null);
  assert.equal(metrics.shipinhao.followers, null);
  assert.equal(metrics.shipinhao.articles, undefined);

  const acrossCutoff = buildSocialMetrics({
    platforms: ['bilibili'],
    rows,
    start: '2026-04-01',
    end: '2026-04-20',
  });
  assert.equal(acrossCutoff.bilibili.followers, 257);
  assert.equal(acrossCutoff.bilibili.net_new_followers, null);

  const beforeReal = buildSocialMetrics({
    platforms: ['bilibili', 'twitter', 'youtube'],
    rows,
    start: '2026-01-01',
    end: '2026-04-12',
  });
  assert.equal(beforeReal.bilibili.followers, null);
  assert.equal(beforeReal.twitter.followers, null);
  assert.equal(beforeReal.youtube.followers, null);
});

test('follower staleness follows the period end and the exported day threshold', () => {
  const points = followerPoints([row('youtube', '2026-10-11', 22)], 'youtube', '2026-11-25');
  const exact = summarizeFollowerPeriod(points, '2026-01-01', '2026-11-25');
  assert.equal(shiftDate('2026-10-11', FOLLOWER_STALE_AFTER_DAYS), '2026-11-25');
  assert.equal(exact.stale, false);
  assert.equal(summarizeFollowerPeriod(points, '2026-01-01', '2026-11-26').stale, true);
  assert.equal(summarizeFollowerPeriod(points, '2026-01-01', '2026-11-26', FOLLOWER_STALE_AFTER_DAYS + 30).stale, false);
});

test('shipinhao play counts are not a follower snapshot, and WeChat articles come from the content summary', () => {
  const metrics = buildSocialMetrics({
    platforms: ['wechat', 'shipinhao'],
    rows: [
      row('wechat', '2026-11-01', 100),
      row('wechat', '2026-11-20', 0),
      row('shipinhao', '2026-05-01', 10),
      row('shipinhao', '2026-06-01', 0),
    ],
    start: '2026-11-01',
    end: '2026-11-30',
    wechatArticles: { article_count: 4, total_views: 1500, missing_views: 1 },
  });
  assert.equal(metrics.wechat.followers, 100);
  assert.equal(metrics.wechat.as_of, '2026-11-01');
  assert.equal(metrics.wechat.net_new_followers, null);
  assert.deepEqual(metrics.wechat.articles, { article_count: 4, total_views: 1500, missing_views: 1 });
  assert.equal(metrics.shipinhao.followers, 10);
  assert.equal(metrics.shipinhao.in_period, false);
  assert.equal(metrics.shipinhao.net_new_followers, null);
  assert.equal(metrics.shipinhao.articles, undefined);
});

test('an empty WeChat period reports zero articles, while unmeasured reads stay missing', () => {
  const empty = buildSocialMetrics({
    platforms: ['wechat'],
    rows: [],
    start: '2026-11-01',
    end: '2026-11-30',
    wechatArticles: null,
  });
  assert.deepEqual(empty.wechat.articles, { article_count: 0, total_views: 0, missing_views: 0 });

  const unmeasured = buildSocialMetrics({
    platforms: ['wechat'],
    rows: [],
    start: '2026-11-01',
    end: '2026-11-30',
    wechatArticles: { article_count: 2, total_views: null, missing_views: 2 },
  });
  assert.equal(unmeasured.wechat.articles?.total_views, null);
  assert.equal(unmeasured.wechat.articles?.article_count, 2);
});
