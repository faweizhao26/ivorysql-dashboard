import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { PublicationRecord } from '../src/lib/publication';
import { groupPublications, linkPromotion, promotionKey } from '../src/lib/event-promotions';
import { defaultWorkspace, promotionSummary, readWorkspace, validateWorkspace } from '../src/lib/event-workspace';
import { refreshEventPromotions, writeWorkspaceEvent } from '../src/lib/event-workspace-store';

const article: PublicationRecord = {
  id: 8, date: '2026-12-01', title: '直播预告', platform: 'wechat', url: null, views: null,
  planId: null, plan_title: null, content_category: null, content_source: null, revision: '1',
};
const promotion = linkPromotion({ id: 'preview-8', kind: 'preview' }, article);
const workspace = { ...defaultWorkspace(), promotions: [promotion] };

test('同标题或同排期聚合多渠道，头条别名不重复，无链接按发布记录区分', () => {
  const records = [
    article, { ...article, id: 9, platform: 'official' },
    { ...article, id: 10, platform: 'toutiao', url: 'https://www.toutiao.com/item/123/' },
    { ...article, id: 11, platform: 'toutiao', url: 'https://www.toutiao.com/article/123/' },
    { ...article, id: 12, title: '直播总结', planId: 7 }, { ...article, id: 13, title: '直播回顾', planId: 7 },
  ];
  assert.deepEqual(groupPublications(records).map(group => group.map(r => r.id)), [[8, 9, 10], [12, 13]]);
  assert.equal(promotionKey('https://mp.toutiao.com/preview_article/?pgc_id=123'), promotionKey(records[2].url));
  const promotions = records.map(a => linkPromotion({ id: String(a.id), kind: 'preview' }, a));
  assert.deepEqual(promotionSummary([validateWorkspace({ promotions })]), { articles: 5, views: 0, missing: 5 });
  assert.throws(() => validateWorkspace({ promotions: [promotion, { ...promotion, id: 'dup' }] }), /重复/);
});

test('改标题、链接和渠道后按 ID 同步，旧手填链接仍同步，缺失与零阅读分开', async () => {
  const manual = { ...promotion, id: 'legacy', articleId: undefined, url: 'https://example.org/old' };
  const event = { collected_data: JSON.stringify({ custom: 'ok', workspace: { promotions: [promotion, manual] } }) };
  const client = { query: async () => ({ rows: [
    { ...article, title: '新标题', url: 'https://example.org/new', platform: 'csdn', views: 0 },
    { ...article, id: 11, url: manual.url, views: 18 },
  ] }) } as unknown as PoolClient;
  await refreshEventPromotions(client, [event]);
  const w = readWorkspace(event);
  assert.equal(w.promotions[0].title, '新标题');
  assert.equal(w.promotions[0].url, 'https://example.org/new');
  assert.equal(w.promotions[0].platform, 'CSDN');
  assert.equal(w.promotions[0].views, 0);
  assert.equal(w.promotions[1].views, 18);
  assert.equal(w.promotions[1].articleId, undefined);
  assert.deepEqual(promotionSummary([w]), { articles: 2, views: 18, missing: 0 });
});

test('保存时由服务端读取发布记录，已删除的文章不能新关联', async () => {
  const input = { event_name: '活动', event_date: '2026-12-12', event_type: 'webinar', collected_data: { workspace } };
  let saved = '';
  const tx = (rows: PublicationRecord[]) => async <T>(run: (client: PoolClient) => Promise<T>) =>
    run({ query: async (sql: string, values: unknown[]) => {
      if (sql.includes('article_details')) return { rows };
      saved = String(values[8]); return { rows: [{ id: 1 }] };
    } } as unknown as PoolClient);
  await assert.rejects(writeWorkspaceEvent(input, undefined, tx([])), /已删除/);
  assert.equal(saved, '');
  await writeWorkspaceEvent(input, undefined, tx([{ ...article, views: 123 }]));
  assert.equal(JSON.parse(saved).workspace.promotions[0].views, 123);
});
