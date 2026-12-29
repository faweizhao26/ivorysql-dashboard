import { withDbTransaction, insertManualArticle, updateArticleDetails, recalculateArticleStatsForDate, type ArticleDetails } from './db';

export class ArticleNotFoundError extends Error {}
export class ArticleConflictError extends Error {}

type ArticleMutation = { type: 'create'; article: ArticleDetails }
  | { type: 'update'; id: number; revision?: string; article: Partial<ArticleDetails> }
  | { type: 'delete'; id: number; revision?: string };

export function mutateManualArticle(mutation: ArticleMutation) {
  return mutateArticles([mutation]);
}

type StoredArticle = ArticleDetails & { id: number; revision: string };

export async function mutateArticles(mutations: ArticleMutation[], transaction = withDbTransaction): Promise<void> {
  const ids = mutations.flatMap(m => m.type === 'create' ? [] : [m.id]).sort((a, b) => a - b);
  await transaction(async client => {
    const execute = (sql: string, values?: unknown[]) => client.query(sql, values);
    // Take all ID locks first, then platform locks in sync order, then lock rows.
    const platforms = new Set(mutations.flatMap(m => m.type !== 'delete' && m.article.platform ? [m.article.platform] : []));
    if (ids.length) {
      for (const id of ids) await execute('SELECT pg_advisory_xact_lock(hashtext($1))', ['article-manual:' + id]);
      const current = await execute('SELECT DISTINCT platform FROM article_details WHERE id = ANY($1::int[])', [ids]);
      for (const row of current.rows) platforms.add(row.platform);
    }
    for (const platform of [...platforms].sort()) {
      await execute('SELECT pg_advisory_xact_lock(hashtext($1))', ['article-sync:' + platform]);
    }
    const previous = new Map<number, StoredArticle>();
    if (ids.length) {
      const locked = await client.query<StoredArticle>(
        'SELECT *, xmin::text AS revision FROM article_details WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE', [ids],
      );
      for (const row of locked.rows) previous.set(row.id, row);
      for (const m of mutations) {
        if (m.type === 'create') continue;
        const row = previous.get(m.id);
        if (!row) throw new ArticleNotFoundError('文章不存在或已被删除，请刷新后重试');
        if (m.revision !== undefined && m.revision !== row.revision)
          throw new ArticleConflictError('记录已更新，请刷新后重新编辑');
        if (m.type === 'update' && m.article.independent_article && (m.article.platform ?? row.platform) === 'wechat')
          throw new ArticleConflictError('公众号文章已自动计入产出，无需标记独立稿');
      }
    }

    // Report-only edits must not reset reading-data freshness or reminders.
    const only = mutations[0];
    if (mutations.length === 1 && only.type === 'update' && only.article.independent_article !== undefined
      && Object.keys(only.article).length === 1) {
      await execute('UPDATE article_details SET independent_article = $1 WHERE id = $2', [only.article.independent_article, only.id]);
      return;
    }
    const affected = new Map<string, { platform: string; date: string }>();
    for (const row of previous.values()) affected.set(row.platform + ':' + row.date, row);
    for (const m of mutations) {
      if (m.type === 'delete') {
        await execute('DELETE FROM article_details WHERE id = $1', [m.id]);
        continue;
      }
      const article = { ...m.article };
      const old = m.type === 'update' ? previous.get(m.id) : undefined;
      // Historical imports sometimes use a separate statistics date.
      if (old && article.published_date && article.date === undefined && (!old.published_date || old.date === old.published_date)) {
        article.date = article.published_date;
      }
      if (m.type === 'create') await insertManualArticle(m.article, execute);
      else await updateArticleDetails(m.id, article, execute);
      const platform = article.platform ?? old!.platform;
      const date = article.date ?? old!.date;
      affected.set(platform + ':' + date, { platform, date });
    }
    for (const key of [...affected.keys()].sort()) {
      const { platform, date } = affected.get(key)!;
      await recalculateArticleStatsForDate(platform, date, execute);
    }
    for (const platform of platforms) {
      await execute('UPDATE reminder_settings SET last_data_updated = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE platform = $1', [platform]);
    }
  });
}
