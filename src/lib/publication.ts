import { CONTENT_PLATFORMS } from './content-overview';
import { isArticleDate } from './content-values.mjs';
import { parseArticleId, parseArticleInput } from './article-input';
import { getDaysInMonth, parseISO } from 'date-fns';

export const publicationChannels = CONTENT_PLATFORMS.filter(p => p.key !== 'juejin');
export interface PublicationPlan {
  id: number;
  title: string;
  planned_date: string | null;
  channels: string[];
}

export interface PublicationRecord {
  id: number;
  date: string;
  platform: string;
  title: string;
  url: string | null;
  plan_title: string | null;
  independent_article?: boolean;
  planId: number | null;
  content_category: string | null;
  content_source: string | null;
  revision: string;
  views: number | null;
}

export const maxPublicationEdits = 30;

export function publicationTarget(value: unknown) {
  if (!value || typeof value !== 'object') throw new RangeError('请选择发布记录');
  const { id, revision } = value as Record<string, unknown>;
  if (typeof revision !== 'string' || !/^\d+$/.test(revision)) throw new RangeError('请刷新发布记录后重试');
  return { id: parseArticleId(id), revision };
}

export function parsePublicationEdits(body: unknown, today: string) {
  if (!body || typeof body !== 'object') throw new RangeError('请求格式无效');
  const { entries, changes } = body as Record<string, unknown>;
  if (!Array.isArray(entries) || !entries.length || entries.length > maxPublicationEdits)
    throw new RangeError(`每次可修改 1 至 ${maxPublicationEdits} 条记录`);
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new RangeError('修改内容无效');
  const fields = changes as Record<string, unknown>;
  const { date, title, platform, planId } = fields;
  if (fields.independent_article !== undefined && (entries.length !== 1 || typeof fields.independent_article !== 'boolean'))
    throw new RangeError('请单独编辑一条发布记录，确认是否为独立稿');
  if (platform !== undefined && (entries.length !== 1 || !publicationChannels.some(p => p.key === platform)))
    throw new RangeError('请单独编辑记录并选择有效渠道');
  if (title !== undefined && (typeof title !== 'string' || title.trim().length > 200))
    throw new RangeError('请填写 200 字以内的标题');
  const ids = new Set<number>();
  return entries.map(entry => {
    const target = publicationTarget(entry);
    if (ids.has(target.id)) throw new RangeError('不能重复选择同一条记录');
    ids.add(target.id);
    const article = date !== undefined || title !== undefined || platform !== undefined || entry.url !== undefined
      ? parseArticleInput({ published_date: date, article_title: title, platform, article_url: entry.url }, true)
      : {};
    if (date !== undefined && (!article.published_date || article.published_date > today))
      throw new RangeError('请选择不晚于今天的发布日期');
    if (entry.url !== undefined && !article.article_url) throw new RangeError('请填写文章链接');
    if (planId !== undefined) article.publication_plan_id = planId === null ? null : parseArticleId(planId);
    if (typeof fields.independent_article === 'boolean') article.independent_article = fields.independent_article;
    if (fields.content_category !== undefined) article.content_category = parseOptionalTag(fields.content_category, '内容分类') ?? '';
    if (fields.content_source !== undefined) article.content_source = parseOptionalTag(fields.content_source, '内容来源') ?? '';
    if (!Object.keys(article).length) throw new RangeError('没有要修改的内容');
    return { type: 'update' as const, ...target, article };
  });
}

export interface BatchPublicationItem {
  independent_article?: boolean;
  title: string;
  date: string;
  platform: string;
  url: string;
  planId: number | null;
  content_category: string | null;
  content_source: string | null;
}

export function publicationMonthRange(month: string) {
  const start = month + '-01';
  if (!isArticleDate(start) || month.startsWith('0000')) throw new RangeError('请选择有效的月份');
  return { start, end: month + '-' + getDaysInMonth(parseISO(start)) };
}

export function parsePlan(input: Record<string, unknown>): Omit<PublicationPlan, 'id'> {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const date = input.planned_date;
  if (!title || title.length > 200 || title.includes('\0')) throw new RangeError('请填写 200 字以内的标题');
  if (date != null && date !== '' && (typeof date !== 'string' || !isArticleDate(date) || date.startsWith('0000')))
    throw new RangeError('计划日期无效');
  if (
    !Array.isArray(input.channels) ||
    !input.channels.length ||
    !input.channels.every(k => publicationChannels.some(p => p.key === k))
  )
    throw new RangeError('请选择有效的计划渠道');
  return { title, planned_date: typeof date === 'string' && date ? date : null, channels: [...new Set<string>(input.channels)] };
}

export function parsePublication(input: Record<string, unknown>, today: string) {
  const a = parseArticleInput({
    platform: input.platform,
    article_title: input.title,
    date: input.date,
    article_url: input.url,
  });
  if (!a.article_url || !publicationChannels.some(p => p.key === a.platform))
    throw new RangeError('请填写发布渠道和文章链接');
  if (a.date > today) throw new RangeError('实际发布日期不能晚于今天');
  return {
    title: a.article_title,
    date: a.date,
    platform: a.platform,
    url: a.article_url,
    planId: input.planId == null || input.planId === '' ? null : parseArticleId(input.planId),
  };
}

function parseOptionalTag(value: unknown, label: string): string | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.includes('\0')) throw new RangeError(`${label}格式无效`);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 100) throw new RangeError(`${label}不能超过 100 字`);
  return trimmed;
}

export function parseBatchPublications(input: Record<string, unknown>, today: string): BatchPublicationItem[] {
  const content_category = parseOptionalTag(input.content_category, '内容分类');
  const content_source = parseOptionalTag(input.content_source, '内容来源');

  const rawEntries: Array<{ platform: unknown; url: unknown }> = Array.isArray(input.entries)
    ? input.entries
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map(item => ({ platform: item.platform, url: item.url }))
        .filter(item => typeof item.url === 'string' && item.url.trim() !== '')
    : [{ platform: input.platform, url: input.url }];

  if (rawEntries.length === 0) {
    throw new RangeError('请至少填写一个已发布渠道的文章链接');
  }

  const seenPlatforms = new Set<string>();
  const items: BatchPublicationItem[] = rawEntries.map(entry => {
    const parsed = parsePublication(
      {
        title: input.title,
        date: input.date,
        platform: entry.platform,
        url: entry.url,
        planId: input.planId,
      },
      today,
    );
    if (seenPlatforms.has(parsed.platform)) {
      throw new RangeError('同一渠道不能在单次登记中重复提交');
    }
    seenPlatforms.add(parsed.platform);
    return {
      ...parsed,
      content_category,
      content_source,
    };
  });
  if (input.independent_article !== undefined && typeof input.independent_article !== 'boolean')
    throw new RangeError('独立稿标记无效');
  // One registration represents one work, even if it has several distribution links.
  if (input.independent_article && !seenPlatforms.has('wechat')) items[0].independent_article = true;
  return items;
}
