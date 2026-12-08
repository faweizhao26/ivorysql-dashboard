import {
  getRecentArticleDetailsByPlatform,
  type SyncedArticleDetails,
} from './db';
import { persistArticleSyncBatch } from './article-sync-store';
import { prepareRecentArticles, type SyncedArticle } from './content-sync';
import { fetchSyncHtml } from './content-sync';

interface LegacyArticleSyncDependencies {
  saveBatch: (articles: SyncedArticleDetails[]) => Promise<void>;
  recalculateBatch: (platform: string, dates: string[]) => Promise<void>;
  markUpdated: (platform: string) => Promise<void>;
}

type ArticleSyncDependencies = LegacyArticleSyncDependencies | {
  persistBatch: (platform: string, articles: SyncedArticleDetails[]) => Promise<void>;
};

const defaultDependencies: ArticleSyncDependencies = {
  persistBatch: persistArticleSyncBatch,
};

export async function persistSyncedArticles(
  platform: string,
  articles: SyncedArticle[],
  dependencies: ArticleSyncDependencies = defaultDependencies,
): Promise<{ success: true; articles: number }> {
  const prepared = prepareRecentArticles(articles);
  if (prepared.length === 0) {
    throw new Error(`No valid ${platform} articles were returned`);
  }

  const syncedArticles = prepared.map(article => ({
    date: article.date,
    platform,
    article_title: article.title,
    article_url: article.url,
    views: article.views,
    likes: article.likes,
    comments: article.comments,
  }));
  if ('persistBatch' in dependencies) {
    await dependencies.persistBatch(platform, syncedArticles);
  } else {
    // Keep the original injected test adapter; production uses the atomic store.
    const dates = Array.from(new Set(prepared.map(article => article.date)));
    await dependencies.saveBatch(syncedArticles);
    await dependencies.recalculateBatch(platform, dates);
    await dependencies.markUpdated(platform);
  }

  return { success: true, articles: prepared.length };
}

const ALLOWED_REFRESH_HOSTS: Record<string, string[]> = {
  modb: ['modb.pro', 'www.modb.pro'],
  sf: ['segmentfault.com', 'www.segmentfault.com'],
};

function isAllowedRefreshUrl(platform: string, rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const allowed = ALLOWED_REFRESH_HOSTS[platform];
    if (!allowed) return false;
    const host = parsed.hostname.toLowerCase();
    return allowed.includes(host);
  } catch {
    return false;
  }
}

export async function refreshKnownArticleMetrics(
  platform: string,
  parser: (html: string, url: string) => SyncedArticle | null,
): Promise<{ success: true; articles: number; failed: number }> {
  const existing = await getRecentArticleDetailsByPlatform(platform);
  if (existing.length === 0) {
    throw new Error(`No existing ${platform} article URLs are available to refresh`);
  }

  const parsed: SyncedArticle[] = [];
  let failed = 0;
  const queue = [...existing];

  async function worker() {
    while (queue.length > 0) {
      const article = queue.shift();
      if (!article?.article_url) continue;
      if (!isAllowedRefreshUrl(platform, article.article_url)) {
        failed += 1;
        console.warn(`${platform} article refresh skipped disallowed URL:`, article.article_url);
        continue;
      }
      try {
        const html = await fetchSyncHtml(article.article_url);
        const current = parser(html, article.article_url);
        if (current) parsed.push(current);
        else failed += 1;
      } catch (error) {
        failed += 1;
        console.warn(`${platform} article refresh failed:`, article.article_url, error);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(5, queue.length) }, worker));
  const result = await persistSyncedArticles(platform, parsed);
  return { ...result, failed };
}
