import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultWorkspace, validateWorkspace, eventMatches, publicEvent, eventProgress, promotionSummary } from '../src/lib/event-workspace';

test('new plans are private and an absent date does not mark historical activity complete', () => {
  assert.equal(defaultWorkspace().visibility, 'internal');
  assert.equal(defaultWorkspace().status, 'intent');
  const legacy = { event_date: '2025-01-01', collected_data: {} };
  assert.equal(publicEvent(legacy)?.collected_data.workspace.status, 'recorded');
  assert.equal(publicEvent({ ...legacy, collected_data: { workspace: defaultWorkspace() } }), null);
});
test('rejects invalid dates, negative metrics, unsafe links and duplicate task identifiers', () => {
  assert.throws(() => validateWorkspace({ ...defaultWorkspace(), month: '2026-13' }), /月份/);
  assert.throws(() => validateWorkspace({ ...defaultWorkspace(), target_participants: -1 }), /人数/);
  assert.throws(() => validateWorkspace({ ...defaultWorkspace(), promotions: [{ id: 'a', kind: 'preview', url: 'javascript:alert(1)' }] }), /链接/);
  assert.throws(() => validateWorkspace({ ...defaultWorkspace(), tasks: [{ id: 'a', title: 'A' }, { id: 'a', title: 'B' }] }), /重复/);
});
test('进行中活动可单独筛选，公开且日期明确时查看账号可见', () => {
  const workspace = validateWorkspace({ status: 'ongoing', visibility: 'public' });
  const event = { event_name: '训练营', event_date: '2026-12-28', event_type: 'webinar', collected_data: { workspace } };
  assert.ok(eventMatches(event, { status: 'ongoing' }));
  assert.ok(!eventMatches(event, { status: 'completed' }));
  assert.equal(publicEvent(event)?.collected_data.workspace.status, 'ongoing');
  assert.equal(publicEvent({ ...event, event_date: '' }), null);
  workspace.visibility = 'internal';
  assert.equal(publicEvent(event), null);
});
test('date filters include cross-month events and keep unassigned plans separate', () => {
  const event = { event_name: '分享', event_date: '2026-11-30', event_type: 'webinar', collected_data: { workspace: { ...defaultWorkspace(), end_date: '2026-12-02' } } };
  assert.equal(eventMatches(event, { month: '2026-12' }), true);
  assert.equal(eventMatches({ ...event, event_date: '', collected_data: { workspace: defaultWorkspace() } }, { month: '2026-12' }), false);
});
test('活动系列统一多余空格，旧名称和新名称都能筛选到同一组活动', () => {
  const name = 'PG 30 周年系列直播';
  const variants = [name, 'PG  30 周年系列直播', ' PG\u300030\u00a0周年系列直播 '];
  for (const series of variants) {
    const event = { event_name: '第五期', event_date: '2026-07-29', event_type: 'webinar', collected_data: { workspace: { series } } };
    assert.equal(validateWorkspace({ series }).series, name);
    assert.ok(variants.every(filter => eventMatches(event, { series: filter })));
    assert.equal(eventMatches(event, { series: 'PG 19 技术解读系列直播' }), false);
  }
});
test('task progress and promotion readings count actual completed tasks and unique URLs', () => {
  const w = validateWorkspace({ ...defaultWorkspace(), tasks: [{ id: 'a', title: 'A', done: true }, { id: 'b', title: 'B' }], promotions: [{ id: 'a', kind: 'preview', url: 'https://example.com/a', views: 10 }, { id: 'b', kind: 'recap', url: 'https://example.com/a', views: 10 }, { id: 'c', kind: 'recap', url: 'https://example.com/b', views: null }] });
  assert.equal(eventProgress(w), 50);
  assert.deepEqual(promotionSummary([w]), { articles: 2, views: 10, missing: 1 });
});
