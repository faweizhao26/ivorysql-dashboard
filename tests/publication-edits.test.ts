import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBatchPublications, parsePublicationEdits } from '../src/lib/publication';
import { ArticleConflictError, ArticleNotFoundError, mutateArticles } from '../src/lib/manual-articles';
import type { withDbTransaction } from '../src/lib/db';

const today = '2026-12-27';
const entries = [{ id: 8, revision: '4' }, { id: 3, revision: '5' }];
const parse = (changes: object, targets: unknown[] = entries) =>
  parsePublicationEdits({ entries: targets, changes }, today);

test('批量修改只传指定字段，链接按记录修改，不能写入阅读量', () => {
  const edits = parse({ title: ' 新标题 ', planId: null, views: 0 }, [
    { ...entries[0], url: 'https://example.org/new' }, entries[1],
  ]);
  assert.deepEqual(edits[0].article, { article_title: '新标题', article_url: 'https://example.org/new', publication_plan_id: null });
  assert.deepEqual(edits[1].article, { article_title: '新标题', publication_plan_id: null });
  assert.equal(parse({ planId: '23' })[0].article.publication_plan_id, 23);
  for (const invalid of [{ date: '2026-12-28' }, { date: '2026-02-29' }, { title: '' }, { platform: 'wechat' }, { views: 2 }]) {
    assert.throws(() => parse(invalid), RangeError);
  }
  for (const invalid of [[], [entries[0], entries[0]], [{ id: 3 }], [{ ...entries[0], url: 'javascript:1' }]]) {
    assert.throws(() => parse({ title: '文章' }, invalid), RangeError);
  }
});

const old = [
  { ...entries[0], platform: 'wechat', date: today, published_date: today, views: 50 },
  { ...entries[1], platform: 'csdn', date: '2026-12-26', published_date: today, views: 0 },
];

test('独立稿一次登记只计一条，有公众号时不额外计入，单条编辑可撤销', async () => {
  const batch = { title: '独立文章', date: today, independent_article: true,
    entries: ['csdn','zhihu'].map(platform => ({ platform, url: 'https://example.org/' + platform })) };
  assert.equal(parseBatchPublications(batch, today).filter(a => a.independent_article).length, 1);
  batch.entries.push({ platform: 'wechat', url: 'https://example.org/wx' });
  assert.equal(parseBatchPublications(batch, today).filter(a => a.independent_article).length, 0);
  assert.throws(() => parse({ independent_article: true }), RangeError);
  const tx = transaction();
  await mutateArticles(parse({ independent_article: false }, [entries[1]]), tx.run);
  const write = tx.calls.find(c => c.sql.includes('UPDATE article_details'))!;
  assert.match(write.sql, /independent_article/);
  assert.deepEqual(write.args, [false, 3]);
  assert.ok(!tx.calls.some(c => /updated_at|reminder_settings|article_stats/.test(c.sql)));
  await assert.rejects(mutateArticles(parse({ independent_article: true }, [entries[0]]), tx.run), ArticleConflictError);
});

function transaction(rows = old) {
  const calls: { sql: string; args: unknown[] }[] = [];
  const run: typeof withDbTransaction = operation => operation({ query: async (sql: string, args: unknown[]) => {
    calls.push({ sql, args });
    return { rows: sql.includes('FOR UPDATE') || sql.includes('DISTINCT platform')
      ? rows.filter(row => (args[0] as number[]).includes(row.id)) : [] };
  } } as never);
  return { run, calls };
}

test('跨月、改渠道后旧新统计都重算，不写阅读量和排期表', async () => {
  const tx = transaction();
  await mutateArticles(parse({ date: '2026-11-30', platform: 'official', planId: '7' }, [entries[0]]), tx.run);
  const write = tx.calls.find(c => c.sql.includes('UPDATE article_details'))!;
  assert.match(write.sql, /publication_plan_id/);
  assert.doesNotMatch(write.sql, /views|likes|comments/);
  assert.ok(!tx.calls.some(c => c.sql.includes('content_publication_plans')));
  const stats = tx.calls.filter(c => c.sql.includes('DELETE FROM article_stats')).map(c => c.args);
  assert.deepEqual(stats, [['official', '2026-11-30'], ['wechat', today]]);
});

test('批量日期修正保留独立统计日期，按 ID 顺序加锁', async () => {
  const tx = transaction();
  await mutateArticles(parse({ date: '2026-12-20' }), tx.run);
  assert.deepEqual(tx.calls.slice(0, 2).map(c => c.args[0]), ['article-manual:3', 'article-manual:8']);
  const writes = tx.calls.filter(c => c.sql.includes('UPDATE article_details'));
  assert.equal(writes.length, 2);
  assert.match(writes[0].sql, /SET date =/);
  assert.match(writes[1].sql, /SET published_date =/);
});

test('任一记录变更或删除时整批拒绝，删除也校验版本', async () => {
  const tx = transaction();
  const stale = { ...entries[1], revision: '1' };
  await assert.rejects(mutateArticles(parse({ title: '更新' }, [entries[0], stale]), tx.run), ArticleConflictError);
  await assert.rejects(mutateArticles([{ type: 'delete', ...stale }], tx.run), ArticleConflictError);
  assert.ok(tx.calls.every(c => c.sql.startsWith('SELECT')));
  await assert.rejects(mutateArticles(parse({ title: '更新' }), transaction([]).run), ArticleNotFoundError);
  await mutateArticles([{ type: 'delete', ...entries[0] }], tx.run);
  assert.deepEqual(tx.calls.find(c => c.sql.includes('DELETE FROM article_details'))?.args, [8]);
});
