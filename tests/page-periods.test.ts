import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('home requests comparison periods and social cancels stale requests without percentage comparisons', () => {
  const home = readFileSync(new URL('../src/app/page.tsx', import.meta.url), 'utf8');
  assert.match(home, /fetchMetricPeriods/);
  assert.match(home, /controller\.abort\(\)/);
  assert.match(home, /previous/);
  const social = readFileSync(new URL('../src/app/social/page.tsx', import.meta.url), 'utf8');
  assert.match(social, /fetchMetricPeriods/);
  assert.match(social, /controller\.abort\(\)/);
  assert.match(social, /allowComparison=\{false\}/);
  assert.doesNotMatch(social, /fetch\('\/api\/content'/);
  assert.doesNotMatch(social, /metricChange/);
});

test('content and GitHub filters discard superseded responses and surface failures', () => {
  for (const page of ['src/app/content/page.tsx', 'src/app/github/page.tsx']) {
    const source = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.match(source, /AbortController/);
    assert.match(source, /\.abort\(\)/);
    assert.match(source, /role="alert"/);
  }
});

test('writes refresh the active content filters instead of their captured old callback', () => {
  const source = readFileSync(new URL('../src/app/content/page.tsx', import.meta.url), 'utf8');
  const writesStart = source.indexOf('async function saveEdit');
  const writesEnd = source.indexOf('\n  if (loading', writesStart);
  assert.ok(writesStart >= 0 && writesEnd > writesStart);
  const writes = source.slice(writesStart, writesEnd);
  assert.doesNotMatch(writes, /loadArticles\(\)/);
  assert.match(writes, /setListVersion/);
});

test('home uses the selected publication range for current content reads without daily snapshot comparisons', () => {
  const source = readFileSync(new URL('../src/app/page.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('previous?.freshness?.social[key]'));
  assert.ok(source.includes('useContentOverview'));
  assert.ok(source.includes('useContentOverview(dateRange)'));
  assert.equal(source.includes('previous?.freshness?.articles[key]'), false);
});
