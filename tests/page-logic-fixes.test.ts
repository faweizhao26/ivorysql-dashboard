import assert from 'node:assert/strict';
import test from 'node:test';
import { Pool } from 'pg';
import { NextRequest } from 'next/server';
import { safeReturnPath } from '../src/lib/session-response';
import { articlePlatforms } from '../src/components/admin/constants';
import { platforms } from '../src/lib/manual-data';
import { getPlatformLabel } from '../src/lib/platform-labels';
import { toDashboardSocialSummary } from '../src/lib/dashboard-summary';
import {
  isHistoricalScorePreserved,
  LEGACY_REPRINT,
  prepareEvangelistContribution,
} from '../src/lib/evangelist-rules';
import { GET as getManual } from '../src/app/api/manual/route';
import { GET as getEvangelist, POST as postEvangelist } from '../src/app/api/evangelist/route';
import { proxy } from '../src/proxy';
import { createAccessToken, getAccessTokenSecret } from '../src/lib/auth';

test('safeReturnPath prevents viewer bounce loop on admin-only routes', () => {
  assert.equal(safeReturnPath('/admin', 'viewer'), '/');
  assert.equal(safeReturnPath('/admin?tab=manual', 'viewer'), '/');
  assert.equal(safeReturnPath('/reports', 'viewer'), '/');
  assert.equal(safeReturnPath('/reports/2026-10', 'viewer'), '/');
  assert.equal(safeReturnPath('/content?platform=wechat', 'viewer'), '/content?platform=wechat');
  assert.equal(safeReturnPath('/admin', 'admin'), '/admin');
  assert.equal(safeReturnPath('/reports', 'admin'), '/reports');
});

test('IFCLUB is retired from active entry options while keeping historical display label', () => {
  assert.equal(articlePlatforms.some(p => p.value === 'ifclub'), false);
  assert.equal(platforms.article.some(p => (p.value as string) === 'ifclub'), false);
  assert.equal(getPlatformLabel('ifclub'), 'IFCLUB');
  assert.equal(getPlatformLabel('juejin'), '掘金');
});

test('dashboard social summary normalizes subscribers and video_views', () => {
  const summary = toDashboardSocialSummary({
    date: '2026-10-17',
    platform: 'youtube',
    followers: 0,
    subscribers: 450,
    posts: 12,
    views: 0,
    video_views: 9800,
    likes: 0,
    shares: 0,
    comments: 0,
  });
  assert.deepEqual(summary, { date: '2026-10-17', platform: 'youtube', followers: 450, views: 9800 });
});

test('evangelist rules allow date backfill on legacy contributions and reject unsafe URLs', () => {
  const existing = {
    id: 7,
    participant_id: 1,
    category: '内容创作',
    type: LEGACY_REPRINT,
    title: '历史文章',
    url: null,
    points: 10,
    date: null,
    notes: null,
  };
  assert.equal(
    isHistoricalScorePreserved({ ...existing, date: '2026-08-15' }, existing),
    true,
  );
  assert.equal(
    isHistoricalScorePreserved({ ...existing, date: '2026-08-15', points: 20 }, existing),
    false,
  );
  assert.throws(
    () =>
      prepareEvangelistContribution(
        {
          participant_id: 1,
          category: '内容创作',
          type: '原创技术答疑',
          title: 'test',
          url: 'javascript:alert(1)',
          points: 10,
          date: '2026-10-17',
        },
        [],
      ),
    /HTTP|HTTPS/i,
  );
});

test('evangelist API supports annual cohort filtering and year import', async t => {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async (sql: string, values?: unknown[]) => {
      calls.push({ sql, values });
      if (/SELECT id, name, avatar_url, title, bio, joined_date FROM evangelist_participants/.test(sql)) {
        return {
          rows: [{ id: 1, name: 'Alice', avatar_url: null, title: 'DBA', bio: null, joined_date: '2026-03-01' }],
        };
      }
      if (/SELECT name FROM evangelist_participants WHERE program_year=\$1/.test(sql)) {
        return { rows: [] };
      }
      return { rows: [], rowCount: 1 };
    },
    release() {},
  }));
  t.mock.method(Pool.prototype, 'query', async (sql: string, values?: unknown[]) => {
    calls.push({ sql, values });
    if (/SELECT DISTINCT program_year/.test(sql)) {
      return { rows: [{ program_year: 2027 }, { program_year: 2026 }] };
    }
    return { rows: [] };
  });

  const yearsRes = await getEvangelist(new Request('http://localhost/api/evangelist?meta=years'));
  assert.equal(yearsRes.status, 200);
  const yearsBody = await yearsRes.json();
  assert.ok(Array.isArray(yearsBody.years));
  assert.ok(yearsBody.years.includes(2026));
  assert.ok(yearsBody.years.includes(2027));

  const listRes = await getEvangelist(new Request('http://localhost/api/evangelist?year=2027'));
  assert.equal(listRes.status, 200);
  const listCall = calls.find(c => /WHERE p\.program_year = \$1/.test(c.sql));
  assert.ok(listCall);
  assert.deepEqual(listCall.values, [2027]);

  const importRes = await postEvangelist(
    new Request('http://localhost/api/evangelist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'import_year', from_year: 2026, to_year: 2027 }),
    }),
  );
  assert.equal(importRes.status, 200);
  const importBody = await importRes.json();
  assert.equal(importBody.success, true);
  assert.equal(importBody.imported, 1);
  const insertCall = calls.find(c => /INSERT INTO evangelist_participants/.test(c.sql));
  assert.ok(insertCall);
  assert.equal(insertCall.values?.[5], 2027);
});

test('manual GET returns recent social_stats rows and proxy blocks viewer GET /api/manual', async t => {
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async () => ({ rows: [] }),
    release() {},
  }));
  t.mock.method(Pool.prototype, 'query', async (sql: string) => {
    assert.match(sql, /FROM social_stats/);
    return {
      rows: [
        { date: '2026-10-17', platform: 'wechat', followers: 520, views: 1300, posts: 0, likes: 0, shares: 0, comments: 0, subscribers: 0, video_views: 0 },
      ],
    };
  });

  const res = await getManual(new Request('http://localhost/api/manual?category=social&days=30'));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, [
    { date: '2026-10-17', category: 'social', platform: 'wechat', metric: 'followers', value: 520 },
    { date: '2026-10-17', category: 'social', platform: 'wechat', metric: 'views', value: 1300 },
  ]);

  const originalEnv = { ...process.env };
  try {
    process.env.ACCESS_PASSWORD = 'viewer-test';
    process.env.ADMIN_PASSWORD = 'admin-test';
    process.env.VIEWER_PASSWORD = 'full-viewer-test';
    const token = await createAccessToken(
      'viewer',
      getAccessTokenSecret('viewer-test', 'admin-test', 'full-viewer-test'),
    );
    const denied = await proxy(
      new NextRequest('https://dashboard.test/api/manual?category=social', {
        headers: { cookie: `access_level=${token}` },
      }),
    );
    assert.equal(denied.status, 403);
  } finally {
    process.env = originalEnv;
  }
});
