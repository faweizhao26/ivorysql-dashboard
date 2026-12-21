import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { aggregateMonthlyContributorActivity } from '../src/lib/contributor-activity';
import { buildGitHubWorkbook } from '../src/lib/github-workbook';

const months = aggregateMonthlyContributorActivity([
  { type: 'issue', number: 1, author: 'returning', created_at: '2025-11-12', status: 'closed' },
  { type: 'issue', number: 2, author: 'jan', created_at: '2026-01-01', status: 'open', title: '隐藏月份' },
  { type: 'pr', number: 3, author: 'returning', created_at: '2026-01-25', merged_at: '2026-02-01',
    status: 'merged', title: '修复', url: 'https://github.com/IvorySQL/IvorySQL/pull/3' },
  { type: 'issue', number: 4, author: 'new', created_at: '2026-02-02', status: 'closed' },
  { type: 'pr', number: 5, author: 'pending', created_at: '2026-02-03', status: 'open' },
], 2026);

async function readExport(expanded: typeof months) {
  const bytes = await buildGitHubWorkbook({
    displayDate: '2026-02-01 ~ 2026-02-07', communityPeriod: '2021-01-01 至 2026-02-07',
    repositoryCards: [{ title: 'Stars', value: 101, change: 1, changeLabel: '较 2026-02-01' }, { title: 'Forks', value: 0 }],
    codeCard: { title: '主分支代码贡献者', value: 42 }, communityCards: [{ title: '去重参与者', value: 123 }],
    annualCards: [{ title: '2026 贡献者', value: 3 }], year: 2026, snapshot: '2026-02-07',
    months, expanded, top: months[1].contributors, history: [{ date: '2026-02-01', stars: 100, forks: 0 }],
    timelineTitle: 'IvorySQL Issue/PR 动态', events: [
      { date: '02/02 11:00', source: 'GitHub', event_type: 'github_issue', title: '=literal', description: '内容', url: 'https://github.com/IvorySQL/IvorySQL/issues/4' },
    ],
  });
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  return book;
}

test('GitHub export includes all monthly totals but only open month names and actions', async () => {
  const book = await readExport([months[1]]);
  assert.deepEqual(book.worksheets.map(s => s.name), [
    '数据概览', '提交者 Top 10', '月度汇总', '本月贡献者', '具体贡献', '仓库趋势', 'Issue 与 PR 动态',
  ]);
  const overview = book.getWorksheet('数据概览')!;
  assert.equal(overview.getCell('D3').value, 0.01);
  assert.equal(overview.getCell('C4').value, 0);
  assert.equal(overview.getCell('C5').value, 42);
  assert.equal(book.getWorksheet('月度汇总')!.rowCount, 4);
  const people = book.getWorksheet('本月贡献者')!;
  assert.equal(people.rowCount, 4);
  assert.equal(people.getCell('A3').text, '2026-02');
  assert.equal(people.getCell('C3').text, '历史首次贡献者');
  assert.equal(people.getCell('C4').text, '2026 年首次贡献者');
  const actions = book.getWorksheet('具体贡献')!;
  assert.equal(actions.rowCount, 5);
  assert.equal(actions.getCell('F3').text, '2026-02-01');
  assert.equal(actions.getCell('D3').hyperlink, 'https://github.com/IvorySQL/IvorySQL/pull/3');
  assert.equal(actions.getCell('G4').text, '已关闭');
  assert.equal(actions.getCell('E5').text, 'pending');
  assert.equal(book.getWorksheet('仓库趋势')!.columnCount, 3);
  const event = book.getWorksheet('Issue 与 PR 动态')!.getCell('D3');
  assert.equal(event.text, '=literal');
  assert.equal(event.formula, undefined);
});

test('collapsing all months omits both detail sheets but keeps summary and timeline', async () => {
  const book = await readExport([]);
  assert.deepEqual(book.worksheets.map(s => s.name), ['数据概览', '提交者 Top 10', '月度汇总', '仓库趋势', 'Issue 与 PR 动态']);
});
