import type { EventPromotion } from './event-workspace';
import type { PublicationRecord } from './publication';
import { getPlatformLabel } from './platform-labels';

export type PromotionArticle = Pick<PublicationRecord, 'id' | 'platform' | 'title' | 'url' | 'views'>;

export function promotionKey(url: string | null, articleId?: number) {
  if (!url) return 'record:' + articleId;
  const toutiao = url.match(/^https?:\/\/(?:www\.)?toutiao\.com\/(?:item|article)\/(\d+)\/?(?:[?#].*)?$/i)
    ?? url.match(/^https?:\/\/mp\.toutiao\.com\/preview_article\/?\?(?:[^#]*&)?pgc_id=(\d+)(?:[&#].*)?$/i);
  return toutiao ? 'toutiao:' + toutiao[1] : url;
}

export function promotionUrl(value: string | null) {
  const url = value?.trim() ?? '';
  if (!url || url.length > 2000) return '';
  try {
    const parsed = new URL(url);
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password ? url : '';
  } catch {
    return '';
  }
}

export function linkPromotion(p: Pick<EventPromotion, 'id' | 'kind'>, a: PromotionArticle, updated = ''): EventPromotion {
  return {
    id: p.id, kind: p.kind, articleId: a.id, title: a.title.trim().slice(0, 200),
    platform: getPlatformLabel(a.platform), url: promotionUrl(a.url), views: a.views,
    updated_at: updated, linked: true,
  };
}

export function groupPublications(records: PublicationRecord[]) {
  // A plan identifies a shared article even when channel headlines differ.
  const groups = new Map<string, PublicationRecord[]>();
  const seen = new Set<string>();
  for (const row of records) {
    const identity = promotionKey(row.url, row.id);
    if (seen.has(identity)) continue;
    seen.add(identity);
    const key = row.planId ? 'plan:' + row.planId : 'title:' + row.title.trim().replace(/\s+/g, ' ');
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()];
}
