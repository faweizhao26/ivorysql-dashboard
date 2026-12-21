import ExcelJS from 'exceljs';
import { contributionDisplay, type MainRepoContributor, type MainRepoMonthlyActivity } from './contributor-activity';

interface Metric {
  title: string;
  value: number | string;
  change?: number;
  changeLabel?: string;
}

interface GitHubExport {
  displayDate: string;
  communityPeriod: string;
  repositoryCards: Metric[];
  codeCard: Metric;
  communityCards: Metric[];
  annualCards: Metric[];
  top: MainRepoContributor[];
  year?: number;
  snapshot?: string;
  months: MainRepoMonthlyActivity[];
  expanded: MainRepoMonthlyActivity[];
  history: { date: string; stars: number; forks: number }[];
  timelineTitle: string;
  events: { date: string; source: string; event_type: string; title: string; url: string; description: string }[];
}

function linkedTitle(text: string, url?: string) {
  return url && /^https?:\/\//i.test(url) ? { text, hyperlink: url } : text;
}

export async function buildGitHubWorkbook(view: GitHubExport) {
  const book = new ExcelJS.Workbook();
  book.creator = 'IvorySQL';
  function table(name: string, title: string, columns: [string, number][], rows: ExcelJS.CellValue[][]) {
    const sheet = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 2 }] });
    sheet.columns = columns.map(([, width]) => ({ width }));
    sheet.mergeCells(1, 1, 1, columns.length);
    sheet.getCell('A1').value = title;
    sheet.addRow(columns.map(([label]) => label));
    sheet.addRows(rows);
    if (rows.length && name !== '数据概览') {
      sheet.autoFilter = { from: 'A2', to: { row: sheet.rowCount, column: columns.length } };
    }
    sheet.eachRow((row, index) => {
      row.height = index === 1 ? 32 : 26;
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        cell.alignment = { vertical: 'middle', wrapText: index > 2 };
        cell.font = {
          name: 'Microsoft YaHei', size: index === 1 ? 13 : 11, bold: index <= 2,
          color: { argb: index === 1 ? 'FFFFFFFF' : cell.hyperlink ? 'FF165FBD' : 'FF19334C' },
          underline: Boolean(cell.hyperlink),
        };
        const color = index === 1 ? 'FF184C79' : index === 2 ? 'FFDDEDFC' : index % 2 ? 'FFFFFFFF' : 'FFF3F7FA';
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
        if (index > 2 && cell.text) {
          const lines = cell.text.split('\n').reduce((n, line) => {
            const width = line.replace(/[^\x00-\x7f]/g, 'xx').length;
            return n + Math.max(1, Math.ceil(width / (columns[col - 1][1] - 3)));
          }, 0);
          row.height = Math.min(409, Math.max(row.height, lines * 18 + 8));
        }
      });
    });
    return sheet;
  }

  const sections: [string, Metric[]][] = [
    ['仓库基础指标', view.repositoryCards],
    ['主仓库主分支代码贡献者', [view.codeCard]],
    ['社区 Issue / PR 参与者\n' + view.communityPeriod, view.communityCards],
    [view.year + ' 年主仓库贡献明细\n快照：' + view.snapshot, view.annualCards],
  ];
  const overview = table('数据概览', 'GitHub 数据 · ' + view.displayDate,
    [['板块', 38], ['指标', 28], ['数值', 16], ['变化', 16], ['对比日期', 21]],
    sections.flatMap(([section, cards]) => cards.map((card, i) => [
      i === 0 ? section : null, card.title, card.value, card.change === undefined ? null : card.change / 100,
      card.change === undefined ? null : card.changeLabel,
    ])));
  let first = 3;
  for (const [, cards] of sections) {
    if (!cards.length) continue;
    if (cards.length > 1) overview.mergeCells(first, 1, first + cards.length - 1, 1);
    const label = overview.getCell(first, 1);
    label.font = { ...label.font, bold: true };
    label.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    first += cards.length;
  }
  overview.getColumn(4).numFmt = '+0.0%;-0.0%;0.0%';
  if (view.top.length) {
    table('提交者 Top 10', 'Issue/PR 提交者 Top 10 · ' + view.communityPeriod,
      [['排名', 11], ['提交者', 30], ['Issue', 14], ['PR', 14], ['已合并 PR', 18], ['未合并 PR', 18]],
      view.top.map((c, i) => [i + 1, c.login, c.issue_count, c.pr_count, c.merged_pr_count, c.unmerged_pr_count]));
  }
  const annualTitle = view.year + ' 年主仓库贡献明细 · 快照：' + view.snapshot;
  if (view.months.length) {
    table('月度汇总', annualTitle,
      [['月份', 15], ['全部贡献者', 18], [view.year + ' 年首次贡献者', 25], ['历史首次贡献者', 22],
        ['Issue', 14], ['PR 记录', 15], ['已合并 PR', 17], ['未合并 PR', 17]],
      view.months.map(m => [m.month, m.contributor_count, m.year_first_contributor_count, m.new_contributor_count,
        m.issue_count, m.pr_count, m.merged_pr_count, m.unmerged_pr_count]));
  }
  if (view.expanded.length) {
    table('本月贡献者', annualTitle + ' · 本月贡献者（全部）',
      [['月份', 15], ['贡献者', 30], ['首次贡献类型', 26], ['Issue', 13], ['合并 PR', 16]],
      view.expanded.flatMap(m => m.contributors.length ? m.contributors.map(c => [
        m.month, c.login, m.new_contributors.includes(c.login) ? '历史首次贡献者'
          : m.year_first_contributors.includes(c.login) ? view.year + ' 年首次贡献者' : null,
        c.issue_count, c.merged_pr_count,
      ]) : [[m.month, '本月暂无有效贡献者']]));
    table('具体贡献', annualTitle + ' · 具体贡献',
      [['月份', 14], ['类型', 12], ['编号', 12], ['标题', 60], ['贡献者', 26], ['日期', 28], ['状态', 20]],
      view.expanded.flatMap(m => m.contributions.map(c => {
        const item = contributionDisplay(c);
        return [m.month, item.type, c.number, linkedTitle(item.title, c.url), c.author, item.date, item.status];
      })));
  }
  if (view.history.length) {
    table('仓库趋势', 'Stars / Forks 趋势 · ' + view.displayDate,
      [['日期', 25], ['Stars', 22], ['Forks', 22]], view.history.map(h => [h.date, h.stars, h.forks]));
  }
  table('Issue 与 PR 动态', view.timelineTitle,
    [['日期', 21], ['来源', 19], ['类型', 12], ['标题', 58], ['描述', 62]],
    view.events.length ? view.events.map(e => [e.date, e.source, e.event_type === 'github_issue' ? 'Issue' : 'PR',
      linkedTitle(e.title, e.url), e.description]) : [['暂无动态']]);
  return book.xlsx.writeBuffer();
}
