import { getBeijingDate } from './date';

export function getArticleCategories(
  referenceYear = Number(getBeijingDate().slice(0, 4)),
): readonly string[] {
  const maxYear = Math.max(2026, Number.isInteger(referenceYear) ? referenceYear : 2026);
  const howCategories: string[] = [];
  for (let y = maxYear; y >= 2025; y -= 1) {
    howCategories.push(`HOW ${y} 演讲整理`);
  }
  return [
    'PG 技术日志',
    '社区活动相关',
    '社区新闻动态',
    '发版公告',
    'IvorySQL 技术文章-研发供稿',
    'IvorySQL 技术文章-来自社区',
    'PG 技术文章-非翻译',
    'PG 技术文章-翻译',
    ...howCategories,
    '节日祝福',
    '其他',
  ];
}

export const ARTICLE_CATEGORIES: readonly string[] = getArticleCategories();

export const ARTICLE_SOURCES = [
  '研发供稿',
  '布道者投稿',
  '活动演讲',
  'PGnexus 邮件',
  '社区',
  'PGWeekly',
  '其他',
] as const;
