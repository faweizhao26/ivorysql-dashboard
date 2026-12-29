import { shiftDate } from '../date';
import type { ArticleDateRange } from '../article-query';
import { getToday, query } from './client';

export interface ArticleStats {
  date: string;
  platform: string;
  article_count: number;
  total_views: number;
  avg_views: number;
  likes: number;
  bookmarks: number;
  comments: number;
  followers: number;
  new_articles: number;
}

export interface ArticleDetails {
  id?: number;
  date: string;
  platform: string;
  article_title: string;
  article_url?: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  content_category?: string;
  content_source?: string;
  published_date?: string;
  publication_plan_id?: number | null;
  independent_article?: boolean;
}

export interface ArticlePlatformSummary {
  platform: string;
  article_count: number;
  total_views: number | null;
  measured_articles?: number;
  missing_views?: number;
  sync?: { status: 'running' | 'success' | 'failed'; last_success_at: string | null; last_attempt_at: string } | null;
  sync_unavailable?: boolean;
  data_date: string | null;
  updated_at: string | null;
}

export interface PagedArticleDetails {
  items: ArticleDetails[];
  total: number;
}

export interface SyncedArticleDetails {
  date: string;
  platform: string;
  article_title: string;
  article_url: string;
  views?: number;
  likes?: number;
  comments?: number;
}

export async function saveArticleStats(stats: ArticleStats): Promise<void> {
  await query(`
    INSERT INTO article_stats 
    (date, platform, article_count, total_views, avg_views, likes, bookmarks, comments, followers, new_articles)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (date, platform) DO UPDATE SET
      article_count = EXCLUDED.article_count,
      total_views = EXCLUDED.total_views,
      avg_views = EXCLUDED.avg_views,
      likes = EXCLUDED.likes,
      bookmarks = EXCLUDED.bookmarks,
      comments = EXCLUDED.comments,
      followers = EXCLUDED.followers,
      new_articles = EXCLUDED.new_articles,
      updated_at = CURRENT_TIMESTAMP
  `, [stats.date, stats.platform, stats.article_count, stats.total_views, stats.avg_views,
      stats.likes, stats.bookmarks, stats.comments, stats.followers, stats.new_articles]);
}

export async function getArticleStatsByPlatform(platform: string, days: number = 30): Promise<ArticleStats[]> {
  const since = shiftDate(getToday(), -days);
  const result = await query(
    'SELECT * FROM article_stats WHERE platform = $1 AND date >= $2 ORDER BY date ASC',
    [platform, since]
  );
  return result.rows;
}

export async function getLatestArticleStats(endDate?: string): Promise<ArticleStats[]> {
  const result = await query(`
    SELECT DISTINCT ON (platform) platform, a.*
    FROM article_stats a
    ${endDate ? 'WHERE date <= $1' : ''}
    ORDER BY platform, date DESC
  `, endDate ? [endDate] : undefined);
  return result.rows;
}

export async function getAllArticlePlatforms(): Promise<string[]> {
  const result = await query('SELECT DISTINCT platform FROM article_stats');
  return result.rows.map(r => r.platform);
}

export async function getArticleStatsByDateRange(startDate: string, endDate: string, platform?: string): Promise<ArticleStats[]> {
  if (platform) {
    const result = await query(
      'SELECT * FROM article_stats WHERE date >= $1 AND date <= $2 AND platform = $3 ORDER BY date ASC',
      [startDate, endDate, platform]
    );
    return result.rows;
  }
  const result = await query(
    'SELECT * FROM article_stats WHERE date >= $1 AND date <= $2 ORDER BY date ASC',
    [startDate, endDate]
  );
  return result.rows;
}

export async function getArticleStatsForDate(date: string): Promise<ArticleStats[]> {
  const result = await query('SELECT * FROM article_stats WHERE date = $1', [date]);
  return result.rows;
}

export async function insertManualArticle(article: ArticleDetails, execute = query): Promise<void> {
  await execute(`
    INSERT INTO article_details 
    (date, platform, article_title, article_url, views, likes, comments, content_category, content_source, published_date)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
  `, [article.date, article.platform, article.article_title, article.article_url || null,
    article.views, article.likes, article.comments,
    article.content_category || null, article.content_source || null, article.published_date || null]);
}

export async function saveSyncedArticleDetails(article: SyncedArticleDetails): Promise<void> {
  await query(`
    INSERT INTO article_details
    (date, platform, article_title, article_url, views, likes, comments)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    ON CONFLICT (platform, article_url)
      WHERE article_url IS NOT NULL AND article_url <> ''
    DO UPDATE SET
      date = EXCLUDED.date,
      article_title = EXCLUDED.article_title,
      views = COALESCE(EXCLUDED.views, article_details.views),
      likes = COALESCE(EXCLUDED.likes, article_details.likes),
      comments = COALESCE(EXCLUDED.comments, article_details.comments),
      updated_at = CURRENT_TIMESTAMP
  `, [
    article.date,
    article.platform,
    article.article_title,
    article.article_url,
    article.views ?? null,
    article.likes ?? null,
    article.comments ?? null,
  ]);
}

export async function saveSyncedArticleDetailsBatch(articles: SyncedArticleDetails[]): Promise<void> {
  if (articles.length === 0) return;

  await query(`
    INSERT INTO article_details
    (date, platform, article_title, article_url, views, likes, comments)
    SELECT * FROM UNNEST(
      $1::text[],
      $2::text[],
      $3::text[],
      $4::text[],
      $5::integer[],
      $6::integer[],
      $7::integer[]
    )
    ON CONFLICT (platform, article_url)
      WHERE article_url IS NOT NULL AND article_url <> ''
    DO UPDATE SET
      date = EXCLUDED.date,
      article_title = EXCLUDED.article_title,
      views = COALESCE(EXCLUDED.views, article_details.views),
      likes = COALESCE(EXCLUDED.likes, article_details.likes),
      comments = COALESCE(EXCLUDED.comments, article_details.comments),
      updated_at = CURRENT_TIMESTAMP
  `, [
    articles.map(article => article.date),
    articles.map(article => article.platform),
    articles.map(article => article.article_title),
    articles.map(article => article.article_url),
    articles.map(article => article.views ?? null),
    articles.map(article => article.likes ?? null),
    articles.map(article => article.comments ?? null),
  ]);
}

export async function deleteArticleDetailsByDate(platform: string, date: string): Promise<void> {
  await query('DELETE FROM article_details WHERE platform = $1 AND date = $2', [platform, date]);
}

export async function getArticleDetailsByPlatform(platform: string, days: number = 30): Promise<ArticleDetails[]> {
  const since = shiftDate(getToday(), -days);
  const result = await query(
    'SELECT * FROM article_details WHERE platform = $1 AND date >= $2 ORDER BY date DESC, views DESC',
    [platform, since]
  );
  return result.rows;
}

export async function getAllArticleDetailsByPlatform(platform: string): Promise<ArticleDetails[]> {
  const result = await query(
    `SELECT * FROM article_details
     WHERE platform = $1
     ORDER BY COALESCE(NULLIF(published_date, ''), date) DESC, id DESC`,
    [platform]
  );
  return result.rows;
}

export async function getRecentArticleDetailsByPlatform(
  platform: string,
  limit: number = 50,
): Promise<ArticleDetails[]> {
  const result = await query(
    `SELECT * FROM article_details
     WHERE platform = $1 AND article_url IS NOT NULL AND article_url <> ''
     ORDER BY COALESCE(published_date, date) DESC, id DESC
     LIMIT $2`,
    [platform, limit],
  );
  return result.rows;
}

export async function getArticleDetailsForDate(date: string): Promise<ArticleDetails[]> {
  const result = await query(
    'SELECT * FROM article_details WHERE date = $1 ORDER BY views DESC',
    [date]
  );
  return result.rows;
}

export async function getArticleDetailsByDateRange(startDate: string, endDate: string): Promise<ArticleDetails[]> {
  const result = await query(
    'SELECT * FROM article_details WHERE date >= $1 AND date <= $2 ORDER BY date DESC, views DESC',
    [startDate, endDate]
  );
  return result.rows;
}

export async function getLatestArticleDetails(platform: string): Promise<ArticleDetails[]> {
  const result = await query(
    'SELECT * FROM article_details WHERE platform = $1 AND date = (SELECT MAX(date) FROM article_details WHERE platform = $1) ORDER BY views DESC',
    [platform]
  );
  return result.rows;
}

export async function deleteArticleDetails(id: number): Promise<void> {
  const article = await query('SELECT platform, date FROM article_details WHERE id = $1', [id]);
  await query('DELETE FROM article_details WHERE id = $1', [id]);
  if (article.rows[0]) {
    await recalculateArticleStatsForDate(article.rows[0].platform, article.rows[0].date);
  }
}

export async function getArticleDetailsById(id: number): Promise<ArticleDetails | null> {
  const result = await query('SELECT * FROM article_details WHERE id = $1', [id]);
  return result.rows[0] || null;
}

export async function getAllArticleDetailsPlatforms(): Promise<string[]> {
  const result = await query('SELECT DISTINCT platform FROM article_details');
  return result.rows.map(r => r.platform);
}

const articlePublicationDate = "COALESCE(NULLIF(published_date, ''), date)";

function articleDetailFilter(range?: ArticleDateRange, platform?: string) {
  const conditions: string[] = [];
  const values: unknown[] = [];
  if (platform && platform !== 'all') {
    values.push(platform);
    conditions.push(`platform = $${values.length}`);
  }
  if (range) {
    values.push(range.start, range.end);
    conditions.push(`${articlePublicationDate} >= $${values.length - 1} AND ${articlePublicationDate} <= $${values.length}`);
  }
  return { conditions, values };
}

export async function getArticlePlatformSummaries(range?: ArticleDateRange): Promise<ArticlePlatformSummary[]> {
  const { conditions, values } = articleDetailFilter(range);
  const result = await query(`
    SELECT platform,
           COUNT(*)::integer AS article_count,
           SUM(views)::bigint AS total_views,
           COUNT(views)::integer AS measured_articles,
           SUM(CASE WHEN views IS NULL THEN 1 ELSE 0 END)::integer AS missing_views,
           MAX(${articlePublicationDate}) AS data_date,
           MAX(updated_at) AS updated_at
    FROM article_details
    ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
    GROUP BY platform
    ORDER BY platform
  `, values);
  return result.rows.map(row => ({
    ...row,
    total_views: row.total_views === null ? null : Number(row.total_views),
    measured_articles: Number(row.measured_articles),
    missing_views: Number(row.missing_views),
    updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
  }));
}

export async function getPagedArticleDetails(options: {
  platform: string;
  page: number;
  pageSize: number;
  search?: string;
  category?: string;
  missingViews?: boolean;
  range?: ArticleDateRange;
}): Promise<PagedArticleDetails> {
  const { conditions, values } = articleDetailFilter(options.range, options.platform);
  if (options.search) {
    const escaped = options.search.replace(/[\\%_]/g, '\\$&');
    values.push(`%${escaped}%`);
    conditions.push(`article_title ILIKE $${values.length} ESCAPE '\\'`);
  }
  if (options.category) {
    values.push(options.category);
    conditions.push(`content_category = $${values.length}`);
  }
  if (options.missingViews) {
    conditions.push('views IS NULL');
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countResult = await query(`SELECT COUNT(*)::integer AS total FROM article_details ${where}`, values);
  values.push(options.pageSize, (options.page - 1) * options.pageSize);
  const rows = await query(
    `SELECT * FROM article_details ${where}
     ORDER BY ${articlePublicationDate} DESC, platform ASC, id DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return { items: rows.rows, total: Number(countResult.rows[0]?.total || 0) };
}

export async function getAllArticleDetailsForExport(platform?: string, range?: ArticleDateRange): Promise<ArticleDetails[]> {
  const { conditions, values } = articleDetailFilter(range, platform);
  const result = await query(`SELECT * FROM article_details ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
    ORDER BY platform, ${articlePublicationDate} DESC, id DESC`, values);
  return result.rows;
}

export async function updateArticleDetails(id: number, article: Partial<ArticleDetails>, execute = query): Promise<void> {
  const fields: string[] = [];
  const values: unknown[] = [];
  
  if (article.date !== undefined) { fields.push('date = $' + (fields.length + 1)); values.push(article.date); }
  if (article.platform !== undefined) { fields.push('platform = $' + (fields.length + 1)); values.push(article.platform); }
  if (article.article_title !== undefined) { fields.push('article_title = $' + (fields.length + 1)); values.push(article.article_title); }
  if (article.article_url !== undefined) { fields.push('article_url = $' + (fields.length + 1)); values.push(article.article_url); }
  if (article.views !== undefined) { fields.push('views = $' + (fields.length + 1)); values.push(article.views); }
  if (article.likes !== undefined) { fields.push('likes = $' + (fields.length + 1)); values.push(article.likes); }
  if (article.comments !== undefined) { fields.push('comments = $' + (fields.length + 1)); values.push(article.comments); }
  if (article.content_category !== undefined) { fields.push('content_category = $' + (fields.length + 1)); values.push(article.content_category); }
  if (article.content_source !== undefined) { fields.push('content_source = $' + (fields.length + 1)); values.push(article.content_source); }
  if (article.published_date !== undefined) { fields.push('published_date = $' + (fields.length + 1)); values.push(article.published_date || null); }
  if (article.publication_plan_id !== undefined) { fields.push('publication_plan_id = $' + (fields.length + 1)); values.push(article.publication_plan_id); }
  if (article.independent_article !== undefined || article.platform === 'wechat') {
    fields.push('independent_article = $' + (fields.length + 1));
    values.push(article.platform !== 'wechat' && article.independent_article === true);
  }
  
  if (fields.length === 0) return;
  
  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);
  await execute(`UPDATE article_details SET ${fields.join(', ')} WHERE id = $${values.length}`, values);
}

export async function recalculateArticleStatsForDate(platform: string, date: string, execute = query): Promise<void> {
  const articles = await execute(
    'SELECT * FROM article_details WHERE platform = $1 AND date = $2',
    [platform, date]
  );
  
  if (articles.rows.length === 0) {
    await execute(`DELETE FROM article_stats WHERE platform = $1 AND date = $2
      AND COALESCE(followers, 0) = 0 AND COALESCE(bookmarks, 0) = 0`, [platform, date]);
    await execute(`UPDATE article_stats
      SET article_count = 0, total_views = 0, avg_views = 0, likes = 0, comments = 0,
          new_articles = 0, updated_at = CURRENT_TIMESTAMP
      WHERE platform = $1 AND date = $2`, [platform, date]);
    return;
  }
  
  const total_views = articles.rows.reduce((sum, a) => sum + (a.views || 0), 0);
  const likes = articles.rows.reduce((sum, a) => sum + (a.likes || 0), 0);
  const comments = articles.rows.reduce((sum, a) => sum + (a.comments || 0), 0);
  const article_count = articles.rows.length;
  const avg_views = Math.round(total_views / article_count);
  
  await execute(`
    INSERT INTO article_stats 
    (date, platform, article_count, total_views, avg_views, likes, bookmarks, comments, followers, new_articles)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (date, platform) DO UPDATE SET
      article_count = EXCLUDED.article_count,
      total_views = EXCLUDED.total_views,
      avg_views = EXCLUDED.avg_views,
      likes = EXCLUDED.likes,
      bookmarks = article_stats.bookmarks,
      comments = EXCLUDED.comments,
      followers = article_stats.followers,
      new_articles = EXCLUDED.new_articles,
      updated_at = CURRENT_TIMESTAMP
  `, [date, platform, article_count, total_views, avg_views, likes, 0, comments, 0, article_count]);
}

export async function recalculateArticleStatsForDates(platform: string, dates: string[]): Promise<void> {
  if (dates.length === 0) return;

  await query(`
    INSERT INTO article_stats
    (date, platform, article_count, total_views, avg_views, likes, bookmarks, comments, followers, new_articles)
    SELECT
      date,
      platform,
      COUNT(*)::integer,
      COALESCE(SUM(views), 0)::integer,
      ROUND(COALESCE(SUM(views), 0)::numeric / COUNT(*))::integer,
      COALESCE(SUM(likes), 0)::integer,
      0,
      COALESCE(SUM(comments), 0)::integer,
      0,
      COUNT(*)::integer
    FROM article_details
    WHERE platform = $1 AND date = ANY($2::text[])
    GROUP BY date, platform
    ON CONFLICT (date, platform) DO UPDATE SET
      article_count = EXCLUDED.article_count,
      total_views = EXCLUDED.total_views,
      avg_views = EXCLUDED.avg_views,
      likes = EXCLUDED.likes,
      bookmarks = article_stats.bookmarks,
      comments = EXCLUDED.comments,
      followers = article_stats.followers,
      new_articles = EXCLUDED.new_articles,
      updated_at = CURRENT_TIMESTAMP
  `, [platform, dates]);
}
