import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { canonicalEventUrl, parseOfficialEventList, parseOfficialEventDetail, syncOfficialEvents } from '../src/lib/ivorysql-events-sync';
import { OFFICIAL_EVENT_TYPES } from '../src/lib/events-ui';
import { parseEventListParams } from '../src/lib/event-query';
const list = readFileSync(new URL('./fixtures/ivorysql-events-list.html', import.meta.url), 'utf8');
const detail = readFileSync(new URL('./fixtures/ivorysql-event-detail.html', import.meta.url), 'utf8');

test('official list recognizes new paths, dates, and safe pagination', () => {
  const parsed = parseOfficialEventList(list);
  assert.equal(parsed.events[0].event_date, '2026-04-27');
  assert.equal(parsed.events[0].event_type, 'conference');
  assert.equal(parsed.nextPage, 'https://ivorysql.org/zh/community/events?page=2');
  assert.equal(canonicalEventUrl('https://www.ivorysql.org/zh-cn/events/event-202604/'), parsed.events[0].source_url);
  assert.throws(() => parseOfficialEventList('<main>404</main>'), /No official events/);
});
test('official badges match the dashboard filters, independently of venue and online status', () => {
  const labels = ['校园行', '赛事挑战', '大会', '技术交流', '社区计划', '技术直播'];
  const english = ['Campus Tour', 'Competition', 'Conference', 'Meetup', 'Program', 'Webinar'];
  assert.deepEqual(OFFICIAL_EVENT_TYPES.map(t => t.label), labels);
  for (const names of [labels, english]) {
    const html = names.map((name, i) => `<a href="/zh/community/events/event-${i}">
      <h4>技术直播</h4><span class="rounded-full">已结束</span>
      <span><svg></svg>2026年12月23日</span><span><svg></svg>大会</span><span>Online</span>
      <span class="rounded-full border">${name}</span></a>`).join('');
    const { events } = parseOfficialEventList('<main>' + html + '</main>');
    assert.deepEqual(events.map(e => e.event_type), OFFICIAL_EVENT_TYPES.map(t => t.value));
    for (const event of events) {
      assert.equal(parseEventListParams(new URLSearchParams({ type: event.event_type })).type, event.event_type);
    }
  }
});

test('an unknown or missing category fails the sync before overwriting existing types', async () => {
  for (const badge of ['<span>新类别</span>', '']) {
    let writes = 0;
    await assert.rejects(syncOfficialEvents({
      fetchPage: async () => list.replace('<span>Conference</span>', badge),
      persistEvent: async () => ++writes,
    }), /官网活动类型无法识别/);
    assert.equal(writes, 0);
  }
});

test('detail extracts links, images, notes and rejects unsafe schemes', () => {
  const materials = parseOfficialEventDetail(detail, 'https://ivorysql.org/zh/community/events/event-202604');
  assert.equal(materials.filter(m => m.material_type === 'poster').length, 1);
  assert.equal(materials.filter(m => m.material_type === 'photo').length, 1);
  assert.equal(materials.filter(m => m.material_type === 'video').length, 1);
  assert.match(materials.find(m => m.material_type === 'ppt')!.access_note!, /HOW2026/);
  assert.equal(materials.some(m => m.url?.startsWith('javascript:')), false);
  assert.throws(() => parseOfficialEventDetail('<div>Loading...</div>', 'https://ivorysql.org/zh/community/events/event-202604'), /No official event body/);
});
test('sync parses all pages before persisting and reruns use stable sources', async () => {
  const urls: string[] = [];
  const sources = new Set<string>();
  const options = { fetchPage: async (url: string) => { urls.push(url); return url.includes('event-202604') ? detail : list.replace(/<a rel="next"[\s\S]*?<\/a>/, ''); }, persistEvent: async (event: { source_url: string }) => { const added = !sources.has(event.source_url); sources.add(event.source_url); return added ? 1 : 0; } };
  assert.equal((await syncOfficialEvents(options)).recordsWritten, 1);
  assert.equal((await syncOfficialEvents(options)).recordsWritten, 0);
  assert.equal(sources.size, 1);
  assert.equal(urls.length, 4);
});
