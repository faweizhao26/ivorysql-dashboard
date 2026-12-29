import { normalizeMonthlyContributorActivity, type MainRepoMonthlyActivity } from './contributor-activity';
import { EVENT_TYPES } from './events-ui';
import { contributorDetails, platformName, publicationDetails, reportLink as link } from './report-details';
import { COMMUNITY_EVANGELIST_POINTS, firstQualificationDate } from './evangelist-milestone';
import { isArticleDate } from './content-values.mjs';
import { EVENT_STAGES, promotionSummary, readWorkspace } from './event-workspace';
import { shiftDate } from './date';
import { compareReportPeriod, type ReportPeriod, type ReportRange } from './report-period';
import { analyzeOperations, median, reportNumber as number } from './operations-analysis';

export type ReportLine = { text: string; tags?: string[]; links?: { label: string; url: string }[] };
export type ReportTable = { columns: string[]; rows: string[][] };
export type ReportSection = { title: string; lines: ReportLine[]; table?: ReportTable; appendix?: ReportLine[] };

export interface ReportKpi {
  label: string;
  value: string;
  sub: string;
  delta?: string;
  tone?: 'neutral' | 'positive' | 'negative';
}

export interface ReportCheckItem {
  id: string;
  label: string;
  actionLabel: string;
  href: string;
}

export interface ReportManualNotes {
  highlights: string;
  commentary: string;
  nextFocus: string;
}

export type ReportDocument = {
  period: ReportPeriod;
  generatedAt: string;
  summary: string[];
  sections: ReportSection[];
  kpis?: ReportKpi[];
  checks?: ReportCheckItem[];
};

type Counter = { date: string; value: number | null };
export type ReportSources = {
  articles: {
    platform: string;
    article_title: string;
    article_url: string | null;
    publication_plan_id?: number | null;
    independent_article?: boolean;
    views: number | null;
    date: string;
    content_category?: string | null;
    content_source?: string | null;
  }[];
  github: { date: string; months: MainRepoMonthlyActivity[] } | null;
  counters: { label: string; start: Counter | null; end: Counter | null }[];
  activities: {
    id: number;
    event_name: string;
    event_date: string;
    event_type?: string;
    location?: string;
    participants?: number;
    registrations?: number;
    online_viewers?: number;
    collected_data?: unknown;
  }[];
  materials: { event_id: number; title: string; url: string }[];
  members: { id: number; name: string }[];
  contributions: {
    participant_id: number;
    category: string;
    type: string;
    title: string | null;
    date: string | null;
    points: number;
    url: string | null;
  }[];
};

const MAX_NOTE_LENGTH = 2000;

export function normalizeReportNotes(raw: unknown): ReportManualNotes {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { highlights: '', commentary: '', nextFocus: '' };
  }
  const obj = raw as Record<string, unknown>;
  const clean = (val: unknown) =>
    typeof val === 'string' ? val.replace(/\0/g, '').trim().slice(0, MAX_NOTE_LENGTH) : '';
  return {
    highlights: clean(obj.highlights),
    commentary: clean(obj.commentary),
    nextFocus: clean(obj.nextFocus),
  };
}

export function hasReportNotes(notes?: Partial<ReportManualNotes> | null): boolean {
  if (!notes) return false;
  return Boolean(notes.highlights?.trim() || notes.commentary?.trim() || notes.nextFocus?.trim());
}

export function normalizeArticleTitleKey(title: string): string {
  return title.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

type Publication = ReportSources['articles'][number];

function productionRecords(rows: Publication[]) {
  const outputs = rows.filter(a => a.platform === 'wechat');
  const edition = (a: Publication) => a.date + ':' + normalizeArticleTitleKey(a.article_title);
  const seen = new Set(outputs.map(edition));
  const plans = new Set(outputs.map(a => a.publication_plan_id));
  // Resolve actual releases before slicing into periods, including cross-month distributions.
  const extras = rows.filter(a => a.independent_article && a.platform !== 'wechat')
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const a of extras) {
    if (seen.has(edition(a)) || (a.publication_plan_id != null && plans.has(a.publication_plan_id))) continue;
    seen.add(edition(a));
    plans.add(a.publication_plan_id);
    outputs.push(a);
  }
  return outputs;
}

const line = (text: string): ReportLine => ({ text });
const inRange = (day: string | null | undefined, range: ReportRange) =>
  Boolean(day && day >= range.start && day <= range.end && isArticleDate(day));
const segments = (keys: string[]) =>
  [...Map.groupBy(keys, k => k)]
    .map(([label, rows]) => ({ label, count: rows.length }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-CN'));

function formatDeltaBadge(now: number | null, before: number | null, unit: string): Pick<ReportKpi, 'delta' | 'tone'> {
  if (now === null || before === null) return {};
  const diff = now - before;
  if (diff === 0) return { delta: '环比持平', tone: 'neutral' };
  return {
    delta: `较上期 ${diff > 0 ? '+' : ''}${number(diff)} ${unit}`,
    tone: diff > 0 ? 'positive' : 'negative',
  };
}

export function deriveReportKpis(doc: ReportDocument): ReportKpi[] {
  if (doc.kpis?.length) return doc.kpis;
  const rows = doc.sections.find(s => s.title === '数据对比')?.table?.rows ?? [];
  const val = (name: string) => rows.find(r => r[0] === name)?.[1] ?? '—';
  const chg = (name: string) => rows.find(r => r[0] === name)?.[3];
  const make = (label: string, rowName: string, unit: string, sub: string): ReportKpi => {
    const raw = val(rowName);
    const d = chg(rowName);
    return {
      label,
      value: raw === '—' ? '—' : `${raw} ${unit}`,
      sub,
      ...(d && d !== '—' ? { delta: `较上期 ${d} ${unit}`, tone: d.startsWith('+') ? 'positive' : d.startsWith('-') ? 'negative' : 'neutral' } : {}),
    };
  };
  return [
    make('渠道发布记录', '渠道发布记录（条）', '条', '跨渠道统计'),
    make('GitHub 贡献者', '有效贡献者（人）', '人', '主仓库有效贡献'),
    make('已完成活动', '已完成活动（场）', '场', '已确认举办'),
    make('活跃布道者', '有行为记录的布道成员（人）', '人', '有日期记录'),
  ];
}

export function buildOperationsReport(period: ReportPeriod, data: ReportSources, generatedAt: string): ReportDocument {
  const { start, end, plannedEnd, nextEnd } = period;
  const within = (day?: string | null) => inRange(day, period);
  const nextStart = shiftDate(plannedEnd, 1);
  const released = data.articles.filter(a => within(a.date));
  const outputs = productionRecords(data.articles);
  const produced = outputs.filter(a => within(a.date));
  const uniqueArticles = produced.length;
  const wechatCount = produced.filter(a => a.platform === 'wechat').length;
  const breakdown = `公众号 ${number(wechatCount)} 篇，其他渠道独立稿 ${number(uniqueArticles - wechatCount)} 篇`;
  const classified = publicationDetails(outputs, data.contributions, data.members);
  const articleDetails = publicationDetails(released, data.contributions, data.members, new Set(produced));
  const reportYear = start.slice(0, 4);
  const focusTags = ['技术文章', `HOW ${reportYear} 演讲整理`, '布道者投稿'];
  const articleFocus = (range: ReportRange) =>
    focusTags.map(label => ({
      label,
      count: classified.filter(a => inRange(a.date, range) && a.tags.includes(label)).length,
    }));
  const measured = released.filter(a => a.views !== null);
  const reads = measured.reduce((sum, row) => sum + (row.views ?? 0), 0);
  const channels = [...Map.groupBy(released, a => a.platform)].map(([platform, selected]) => {
    const readings = selected.flatMap(a => (a.views === null ? [] : [a.views]));
    return {
      label: platformName(platform),
      articles: selected.length,
      measured: readings.length,
      reads: readings.reduce((sum, views) => sum + views, 0),
      median: median(readings),
    };
  });

  // Only attach a distribution to an unambiguous work. Recurring headlines may have several editions.
  const byPlan = Map.groupBy(produced.filter(a => a.publication_plan_id != null), a => a.publication_plan_id);
  const byTitle = Map.groupBy(produced, a => normalizeArticleTitleKey(a.article_title));
  const topArticles = [...Map.groupBy(measured, a => {
    const plan = byPlan.get(a.publication_plan_id);
    if (plan?.length === 1) return plan[0];
    const title = normalizeArticleTitleKey(a.article_title);
    const editions = byTitle.get(title);
    if (editions?.length === 1) return editions[0];
    if (editions) return editions.find(item => item === a) ?? editions.find(item => item.date === a.date) ?? a;
    return a.publication_plan_id ?? (title || a);
  })]
    .map(([work, group]) => {
      const sortedByViews = [...group].sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
      const best = sortedByViews[0];
      const totalViews = group.reduce((sum, item) => sum + (item.views ?? 0), 0);
      const earliestDate = [...group].map(item => item.date).sort()[0] ?? best.date;
      const bestUrl = sortedByViews.find(item => link('阅读原文', item.article_url).length)?.article_url ?? best.article_url;
      const title = typeof work === 'object' ? work.article_title : best.article_title;
      const channelCount = new Set(group.map(a => a.platform)).size;
      return { group, best, totalViews, earliestDate, bestUrl, title, channelCount };
    })
    .sort((a, b) => b.totalViews - a.totalViews)
    .slice(0, 5)
    .map(({ group, best, totalViews, earliestDate, bestUrl, title, channelCount }) =>
      group.length === 1
        ? {
            text: `高阅读文章 · ${best.date} · ${platformName(best.platform)} · ${best.article_title} · ${number(best.views!)} 次`,
            links: link('阅读原文', bestUrl),
          }
        : {
            text: `高阅读文章 · ${earliestDate} · ${title} · ${channelCount} 个渠道合计 ${number(totalViews)} 次（${platformName(best.platform)}最高 ${number(best.views!)} 次）`,
            links: link('阅读原文', bestUrl),
          },
    );

  const github = data.github;
  const months = normalizeMonthlyContributorActivity(github?.months ?? []);
  const years = new Set(months.map(m => m.month.slice(0, 4)));
  // PRs live in their merge month, but submission counts use their creation date.
  const items = [...new Map(months.flatMap(m => m.contributions).map(c => [c.type + ':' + c.number, c])).values()];
  const firsts = months
    .flatMap(month => {
      const firstDate = new Map<string, string>();
      for (const item of month.contributions) {
        const date = item.type === 'issue' ? item.created_at : item.status === 'merged' ? item.merged_at : undefined;
        if (!date || date.slice(0, 7) !== month.month) continue;
        const day = date.slice(0, 10);
        if (!firstDate.has(item.author) || day < firstDate.get(item.author)!) firstDate.set(item.author, day);
      }
      const cohort = (names: string[], historical: boolean) =>
        names.flatMap(name => {
          const day = firstDate.get(name);
          return day ? [{ name, day, historical }] : [];
        });
      return [...cohort(month.new_contributors, true), ...cohort(month.year_first_contributors, false)];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const githubIn = (range: ReportRange) => {
    if (!github || github.date < range.start || !years.has(range.start.slice(0, 4))) return null;
    const observed = { start: range.start, end: github.date < range.end ? github.date : range.end };
    const issues = items.filter(c => c.type === 'issue' && inRange(c.created_at, observed));
    const merges = items.filter(c => c.type === 'pr' && c.status === 'merged' && inRange(c.merged_at, observed));
    const first = firsts.filter(c => inRange(c.day, observed));
    const names = (historical: boolean) => first.filter(c => c.historical === historical).map(c => `${c.name}（${c.day}）`);
    const newcomers = names(true),
      returning = names(false);
    return {
      people: new Set([...issues, ...merges].map(c => c.author)).size,
      issues: issues.length,
      merged: merges.length,
      submitted: items.filter(c => c.type === 'pr' && inRange(c.created_at, observed)).length,
      historical: newcomers.length,
      returning: returning.length,
      newcomers,
      returningNames: returning,
    };
  };
  const current = githubIn(period);
  const githubLines =
    current && github
      ? [
          line(`记录到 Issue 创建 ${current.issues} 条、PR 提交 ${current.submitted} 条、PR 合并 ${current.merged} 条。`),
          line(
            `有效贡献者 ${current.people} 人，历史首次 ${current.historical} 人，往年贡献过、本年首次 ${current.returning} 人。创建 Issue 或合并 PR 计为有效贡献，两类首次不重复，同一人跨月去重。`,
          ),
          ...(current.historical ? [line(`历史首次：${current.newcomers.join('、')}。`)] : []),
          ...(current.returning ? [line(`往年贡献过、本年首次：${current.returningNames.join('、')}。`)] : []),
          line(
            `来源：${github.date} 的主仓库月度快照。${github.date < end ? '快照早于统计截止日，本期数据可能不全。' : ''}PR 提交数以快照收录的明细为准。`,
          ),
        ]
      : [line('所选年份暂无可用的主仓库月度贡献明细，未估算人数或活动量。')];
  const counterLine = ({ label, start: a, end: b }: ReportSources['counters'][number]) => {
    if (!b || b.value == null) return line(`${label}：无期末快照。`);
    if (!a || a.value == null || a.date >= b.date)
      return line(`${label}：${number(b.value)}（${b.date}），缺少可比较的期初、期末快照。`);
    const change = b.value - a.value;
    return line(
      `${label}：${number(a.value)} → ${number(b.value)}，净变化 ${change > 0 ? '+' : ''}${number(change)}（${a.date} 至 ${b.date}${a.date !== shiftDate(start, -1) || b.date !== end ? '，快照未覆盖完整周期' : ''}）。`,
    );
  };

  const activities = data.activities.map(event => ({ ...event, detail: readWorkspace(event) }));
  const heldIn = (range: ReportRange) =>
    activities.filter(e => e.detail.status === 'completed' && inRange(e.detail.actual_date || e.event_date, range));
  const completed = heldIn(period);
  const ongoing = activities.filter(e => {
    const start = e.detail.actual_date || e.event_date;
    return e.detail.status === 'ongoing' && start && start <= period.end && (e.detail.end_date || start) >= period.start;
  });
  const archive = activities.filter(e => e.detail.status === 'recorded' && within(e.event_date));
  const upcoming = activities.filter(e => {
    const date = e.event_date || (e.detail.month ? e.detail.month + '-01' : '');
    return ['intent', 'preparing', 'confirmed'].includes(e.detail.status) && date >= nextStart && date <= nextEnd;
  });
  const promotions = promotionSummary(completed.map(e => e.detail));
  const materials = Map.groupBy(data.materials, m => m.event_id);
  const held = completed.sort((a, b) =>
    (a.detail.actual_date || a.event_date).localeCompare(b.detail.actual_date || b.event_date),
  );
  const eventType = (e: (typeof activities)[number]) => EVENT_TYPES.find(t => t.value === e.event_type)?.label || '未分类';
  const eventDetails = (e: (typeof activities)[number]): ReportLine => {
    const w = e.detail;
    const outcomes = [
      w.coverage && '覆盖 ' + w.coverage + ' 人',
      e.registrations && '报名 ' + number(e.registrations) + ' 人',
      e.participants && '参与 ' + number(e.participants) + ' 人',
      e.online_viewers && '线上观看 ' + number(e.online_viewers),
      w.leads != null && '留资 ' + number(w.leads) + ' 条',
    ].filter(Boolean);
    const tagged = eventType(e);
    return {
      tags: [tagged, EVENT_STAGES[w.status]],
      text: [
        w.status === 'recorded' ? e.event_date : w.actual_date || e.event_date,
        e.event_name,
        tagged,
        w.format,
        w.role,
        e.location,
        w.status === 'recorded' && '完成状态待核实',
        ...outcomes,
        !outcomes.length && '未录入成果数据',
      ]
        .filter(Boolean)
        .join(' · '),
      links: [
        ...(materials.get(e.id) ?? []).flatMap(m => link(m.title, m.url)),
        ...w.promotions.flatMap(p =>
          link(
            `${p.kind === 'preview' ? '预告' : '回顾'}${p.platform ? ' · ' + p.platform : ''}${p.title ? '：' + p.title : ''}${p.views == null ? '' : '（已登记阅读 ' + number(p.views) + '）'}`,
            p.url,
          ),
        ),
      ],
    };
  };

  const histories = Map.groupBy(data.contributions, c => c.participant_id);
  const milestones = new Map(data.members.map(m => [m.id, firstQualificationDate(histories.get(m.id) ?? [])]));
  const qualified: string[] = [],
    pending: string[] = [];
  const behavior: ReportLine[] = [];
  const active = new Set<number>();
  let actions = 0;
  for (const member of data.members) {
    const history = histories.get(member.id) ?? [];
    const throughEnd = history.filter(row => !row.date || !isArticleDate(row.date) || row.date <= end);
    const date = milestones.get(member.id);
    if (within(date)) qualified.push(`${member.name}（${date}）`);
    else if (!date && throughEnd.reduce((sum, c) => sum + c.points, 0) >= COMMUNITY_EVANGELIST_POINTS)
      pending.push(member.name);
    const rows = history.filter(row => within(row.date)).sort((a, b) => a.date!.localeCompare(b.date!));
    if (!rows.length) continue;
    active.add(member.id);
    actions += rows.length;
    behavior.push(
      ...rows.map(row => ({
        tags: [row.category],
        text: `${row.date} · ${member.name} · ${row.category} / ${row.type}${row.title ? ' · ' + row.title : ''} · ${row.points} 分`,
        links: link('成果链接', row.url),
      })),
    );
  }
  const undated = data.contributions.filter(row => !isArticleDate(row.date)).length;
  const count = (range: ReportRange) => {
    const local = data.contributions.filter(c => inRange(c.date, range));
    const publications = data.articles.filter(a => inRange(a.date, range));
    return {
      articles: publications.length,
      uniqueArticles: outputs.filter(a => inRange(a.date, range)).length,
      channels: segments(publications.map(a => platformName(a.platform))),
      events: heldIn(range).length,
      focus: articleFocus(range),
      advocates: new Set(local.map(c => c.participant_id)).size,
      actions: local.length,
      qualified: [...milestones.values()].filter(date => inRange(date, range)).length,
      github:
        github &&
        (github.date >= range.end ||
          (!period.closed && range.start === period.start && range.end === period.end && github.date >= range.start))
          ? githubIn(range)
          : null,
    };
  };

  const withMaterialsCount = held.filter(e => materials.get(e.id)?.some(m => link(m.title, m.url).length)).length;
  const withReachCount = held.filter(
    e => e.detail.coverage || (e.participants ?? 0) > 0 || (e.online_viewers ?? 0) > 0,
  ).length;
  const unassignedCount = activities.filter(
    e => ['intent', 'preparing', 'confirmed'].includes(e.detail.status) && !e.event_date && !e.detail.month,
  ).length;
  const incompleteCounters = data.counters
    .filter(
      c =>
        c.start?.value == null ||
        c.end?.value == null ||
        c.start.date !== shiftDate(start, -1) ||
        c.end.date !== end,
    )
    .map(c => c.label);
  const githubCurrent = Boolean(current && github && github.date >= end);

  const analysis = analyzeOperations(
    period,
    {
      uniqueArticles,
      channels,
      categories: segments(produced.map(a => a.content_category?.trim() || '未分类')),
      articleFocus: articleFocus(period),
      medianReads: median(measured.map(a => a.views!)),
      behaviors: segments(data.contributions.filter(c => within(c.date)).map(c => c.category)),
      active: active.size,
      actions,
      qualified: qualified.length,
      unknownDates: undated,
      completed: held.length,
      archived: archive.length,
      withMaterials: withMaterialsCount,
      withReach: withReachCount,
      upcoming: upcoming.length,
      unassigned: unassignedCount,
      incompleteCounters,
      githubCurrent,
    },
    count,
  );

  // Compute KPI overview cards with comparable period deltas
  const { current: compCurrent, prior: compPrior } = compareReportPeriod(period);
  const compNow = count(compCurrent);
  const compBefore = count(compPrior);
  const hasPrev = compBefore.articles + compBefore.events + compBefore.actions > 0;
  const kpis: ReportKpi[] = [
    {
      label: '内容产出',
      value: `${number(uniqueArticles)} 篇`,
      sub: breakdown,
      ...(hasPrev ? formatDeltaBadge(compNow.uniqueArticles, compBefore.uniqueArticles, '篇') : {}),
    },
    {
      label: '已知累计阅读',
      value: measured.length ? `${number(reads)} 次` : '—',
      sub: released.length
        ? `全渠道分发 ${number(released.length)} 次，${number(measured.length)} 条已录阅读`
        : '本期暂无发布记录',
    },
    {
      label: 'GitHub 有效贡献者',
      value: current ? `${number(current.people)} 人` : '—',
      sub: current
        ? `Issue ${current.issues} · 合并 PR ${current.merged}`
        : '暂无可用月度快照',
      ...(compNow.github && compBefore.github ? formatDeltaBadge(compNow.github.people, compBefore.github.people, '人') : {}),
    },
    {
      label: '已完成活动',
      value: `${number(held.length)} 场`,
      sub: upcoming.length
        ? `下期已排 ${upcoming.length} 场${archive.length ? ` · ${archive.length} 条待核实` : ''}`
        : archive.length
          ? `${archive.length} 条活动待核实`
          : '下期暂未排入活动',
      ...(hasPrev ? formatDeltaBadge(compNow.events, compBefore.events, '场') : {}),
    },
    {
      label: '活跃布道者',
      value: `${number(active.size)} 人`,
      sub: `${number(actions)} 项行为 · 首次达标 ${qualified.length} 人`,
      ...(hasPrev ? formatDeltaBadge(compNow.advocates, compBefore.advocates, '人') : {}),
    },
  ];

  // Actionable pre-report data health checkups with deep links
  const checks: ReportCheckItem[] = [];
  const missingReads = released.length - measured.length;
  if (missingReads > 0) {
    checks.push({
      id: 'missing-reads',
      label: `${missingReads} 条本期发布记录缺少阅读量`,
      actionLabel: '去内容页补录',
      href: `/content?start=${start}&end=${end}&missingViews=1`,
    });
  }
  if (archive.length > 0) {
    checks.push({
      id: 'unconfirmed-events',
      label: `${archive.length} 条历史活动尚未确认是否举办完成`,
      actionLabel: '去活动页核实',
      href: '/events',
    });
  }
  const missingEventOutcomes = Math.max(held.length - withReachCount, held.length - withMaterialsCount);
  if (missingEventOutcomes > 0) {
    checks.push({
      id: 'event-outcomes',
      label: `已完成活动中有 ${held.length - withReachCount} 场缺覆盖人数、${held.length - withMaterialsCount} 场缺素材`,
      actionLabel: '去活动页完善',
      href: '/events',
    });
  }
  if (undated > 0) {
    checks.push({
      id: 'undated-evangelist',
      label: `${undated} 条布道贡献缺少发生日期，未计入周期统计`,
      actionLabel: '去后台补日期',
      href: '/admin',
    });
  }
  if (unassignedCount > 0) {
    checks.push({
      id: 'unassigned-events',
      label: `${unassignedCount} 场筹备中活动尚未确定计划月份`,
      actionLabel: '去活动页排期',
      href: '/events',
    });
  }
  if (!githubCurrent) {
    checks.push({
      id: 'github-sync',
      label: 'GitHub 主仓库快照早于本期截止日，可能漏计近期贡献',
      actionLabel: '去 GitHub 页同步',
      href: '/github',
    });
  }

  return {
    period,
    generatedAt,
    kpis,
    checks,
    summary: [
      `本期内容产出 ${number(uniqueArticles)} 篇（${breakdown}），全渠道分发 ${number(released.length)} 次。${measured.length ? `有数据的 ${measured.length} 条截至生成日累计阅读 ${number(reads)} 次。` : '暂无可汇总的阅读量。'}`,
      ...(current ? [`主仓库快照记录到 ${current.people} 位有效贡献者，其中 ${current.historical} 位是历史首次贡献者。`] : []),
      `本期记录 ${completed.length} 场已完成活动。${archive.length ? `另有 ${archive.length} 条历史活动记录未确认完成状态。` : ''}`,
      `${active.size} 人完成了 ${actions} 项有日期的布道行为，${qualified.length} 人本期首次达到 100 分。`,
    ],
    sections: [
      ...analysis,
      {
        title: '内容运营',
        lines: [
          line('内容产出按公众号实际发布记录和手动标记的非公众号独立稿统计。其他渠道的转载或改标题分发不增加产出。'),
          line('每个渠道按实际发布日期计一次分发。阅读量为本期分发记录截至生成时的累计值，不是本期新增阅读。'),
          line('高阅读榜按关联排期或相同标题汇总已知阅读量，未关联的改标题转载可能单列。'),
          ...(!released.length ? [line('本期无发布记录。')] : []),
          ...topArticles,
          line('文章按渠道记录列示。投稿来自明确的来源标记或与布道者官方供稿记录匹配的文章链接；未把一般社区来稿推定为布道者投稿。'),
        ],
        appendix: articleDetails,
      },
      {
        title: 'GitHub 社区',
        lines: [...data.counters.slice(0, 2).map(counterLine), ...githubLines],
        appendix: current && github ? contributorDetails(items, day => within(day) && day! <= github.date) : [],
      },
      {
        title: '社区活动',
        lines: [
          line(`已完成活动 ${held.length} 场；参与人数按每场已填数据列示，不做跨活动人数去重。`),
          ...(held.length ? [line('已完成类型：' + segments(held.map(eventType)).map(t => t.label + ' ' + t.count + ' 场').join('、') + '。')] : []),
          ...(promotions.articles
            ? [
                line(
                  `活动宣传文章 ${promotions.articles} 篇（按链接去重），已知累计阅读 ${number(promotions.views)} 次，${promotions.missing} 篇待补录。`,
                ),
              ]
            : []),
          ...(ongoing.length ? [line(`进行中活动 ${ongoing.length} 场：${ongoing.map(e => e.event_name).join('、')}。`)] : []),
          ...(archive.length ? [line(`待核实活动（不计入已完成数）：${archive.map(e => e.event_name).join('、')}。`)] : []),
        ],
        appendix: [...held, ...ongoing, ...archive].map(eventDetails),
      },
      {
        title: '布道者成果',
        lines: [
          line(`首次达到 100 分：${qualified.length ? qualified.join('、') : '本期暂无'}。`),
          ...(pending.length ? [line(`达标日期待确认（不计入本期人数）：${pending.length ? pending.join('、') : ''}。`)] : []),
          ...(undated ? [line(`另有 ${undated} 条贡献缺少有效发生日期，不纳入本期行为统计。`)] : []),
          line(behavior.length ? `${active.size} 位成员有日期的布道行为 ${actions} 项，详见明细。` : '本期暂无已记录的布道行为。'),
        ],
        appendix: behavior,
      },
      { title: '社交与下载', lines: data.counters.slice(2).map(counterLine) },
      {
        title: '下期活动计划',
        lines: [
          line(`${nextStart} 至 ${nextEnd}，计划 ${upcoming.length} 场（不计入本期成果）。`),
          ...upcoming.map(e => line(`${e.event_date || e.detail.month + '（日期待定）'} · ${e.event_name}`)),
        ],
      },
    ],
  };
}

function formatManualNotesLines(notes?: Partial<ReportManualNotes> | null): string[] {
  if (!hasReportNotes(notes)) return [];
  const lines: string[] = ['', '运营补充点评'];
  if (notes?.highlights?.trim()) lines.push(`【本期亮点】\n${notes.highlights.trim()}`);
  if (notes?.commentary?.trim()) lines.push(`【补充说明】\n${notes.commentary.trim()}`);
  if (notes?.nextFocus?.trim()) lines.push(`【下期重点推进】\n${notes.nextFocus.trim()}`);
  return lines;
}

export function reportText(doc: ReportDocument, notes?: Partial<ReportManualNotes> | null): string {
  const rowText = (row: ReportLine) => [row.text, ...(row.links?.map(l => `${l.label}：${l.url}`) ?? [])].join('\n');
  return [
    `IvorySQL 社区运营报告 · ${doc.period.label}`,
    `${doc.period.start} 至 ${doc.period.end}${doc.period.closed ? '' : '（周期尚未结束）'}`,
    '生成于：' + reportGeneratedAt(doc.generatedAt),
    '',
    '运营摘要',
    ...doc.summary,
    ...formatManualNotesLines(notes),
    ...doc.sections.flatMap(s => [
      '',
      s.title,
      ...s.lines.map(rowText),
      ...(s.table ? [s.table.columns, ...s.table.rows].map(row => row.join(' | ')) : []),
      ...(s.appendix?.length ? ['明细（' + s.appendix.length + ' 条）', ...s.appendix.map(rowText)] : []),
    ]),
  ].join('\n');
}

export function reportBriefText(doc: ReportDocument, notes?: Partial<ReportManualNotes> | null): string {
  const kpis = deriveReportKpis(doc);
  const topContent = (doc.sections.find(s => s.title === '内容运营')?.lines ?? [])
    .filter(l => l.text.startsWith('高阅读文章'))
    .slice(0, 3)
    .map(l => `• ${l.text.replace(/^高阅读文章 · /, '')}`);
  const socialLines = (doc.sections.find(s => s.title === '社交与下载')?.lines ?? [])
    .filter(l => l.text.includes('→'))
    .map(l => `• ${l.text}`);
  const nextPlan = (doc.sections.find(s => s.title === '下期活动计划')?.lines ?? []).map((l, idx) =>
    idx === 0 ? l.text : `• ${l.text}`,
  );
  const nextSuggestions = (doc.sections.find(s => s.title === '下期建议')?.lines ?? []).map(l => `• ${l.text}`);

  const blocks: string[] = [
    `【IvorySQL 社区运营简报 · ${doc.period.label}】`,
    `统计周期：${doc.period.start} 至 ${doc.period.end}${doc.period.closed ? '' : '（进行中）'}`,
    '',
    '📊 核心指标',
    ...kpis.map(k => `• ${k.label}：${k.value}${k.delta ? `（${k.delta}）` : ''} — ${k.sub}`),
  ];

  if (notes?.highlights?.trim()) {
    blocks.push('', '✨ 本期亮点', notes.highlights.trim());
  }
  if (notes?.commentary?.trim()) {
    blocks.push('', '📝 运营补充说明', notes.commentary.trim());
  }

  blocks.push('', '📌 运营摘要', ...doc.summary.map(s => `• ${s}`));

  if (topContent.length > 0) {
    blocks.push('', '🔥 高阅读内容 Top 3', ...topContent);
  }
  if (socialLines.length > 0) {
    blocks.push('', '📈 粉丝与下载变化', ...socialLines);
  }
  if (nextPlan.length > 0) {
    blocks.push('', '📅 下期活动计划', ...nextPlan);
  }
  if (notes?.nextFocus?.trim()) {
    blocks.push('', '🎯 下期重点推进', notes.nextFocus.trim());
  } else if (nextSuggestions.length > 0) {
    blocks.push('', '💡 下期跟进建议', ...nextSuggestions.slice(0, 4));
  }

  return blocks.join('\n');
}

export function reportMarkdown(doc: ReportDocument, notes?: Partial<ReportManualNotes> | null): string {
  const escapeCell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const kpis = deriveReportKpis(doc);
  const mdLine = (row: ReportLine) => {
    const links = row.links?.length ? ' ' + row.links.map(l => `[${l.label}](${l.url})`).join(' ') : '';
    return `- ${row.text}${links}`;
  };
  const mdTable = (table: ReportTable) => [
    `| ${table.columns.map(escapeCell).join(' | ')} |`,
    `| ${table.columns.map((_, i) => (i === 0 ? ':---' : '---:')).join(' | ')} |`,
    ...table.rows.map(r => `| ${r.map(escapeCell).join(' | ')} |`),
  ];

  const out: string[] = [
    `# IvorySQL 社区运营报告 · ${doc.period.label}`,
    '',
    `> 统计周期：${doc.period.start} 至 ${doc.period.end}${doc.period.closed ? '' : '（周期尚未结束）'}  `,
    `> 生成时间：${reportGeneratedAt(doc.generatedAt)}`,
    '',
    '## 核心指标概览',
    '',
    '| 指标 | 本期数值 | 环比变化 | 口径说明 |',
    '| :--- | ---: | ---: | :--- |',
    ...kpis.map(k => `| ${escapeCell(k.label)} | ${escapeCell(k.value)} | ${escapeCell(k.delta || '—')} | ${escapeCell(k.sub)} |`),
  ];

  if (hasReportNotes(notes)) {
    out.push('', '## 运营补充点评');
    if (notes?.highlights?.trim()) out.push('', '### 本期亮点', '', notes.highlights.trim());
    if (notes?.commentary?.trim()) out.push('', '### 补充说明', '', notes.commentary.trim());
    if (notes?.nextFocus?.trim()) out.push('', '### 下期重点推进', '', notes.nextFocus.trim());
  }

  out.push('', '## 运营摘要', '', ...doc.summary.map(s => `- ${s}`));

  for (const section of doc.sections) {
    out.push('', `## ${section.title}`, '');
    if (section.lines.length > 0) {
      out.push(...section.lines.map(mdLine));
    }
    if (section.table) {
      out.push('', ...mdTable(section.table));
    }
    if (section.appendix?.length) {
      out.push('', `### ${section.title}明细（${section.appendix.length} 条）`, '', ...section.appendix.map(mdLine));
    }
  }

  return out.join('\n');
}

export function reportGeneratedAt(value: string) {
  return new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) + '（北京时间）';
}
