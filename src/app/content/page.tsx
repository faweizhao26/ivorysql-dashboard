'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Check, RefreshCw, X } from 'lucide-react';
import { ContentPlatformCards } from '@/components/ContentPlatformCards';
import { ContentDateFilter } from '@/components/ContentDateFilter';
import { PublicationCalendar } from '@/components/PublicationCalendar';
import { useContentOverview } from '@/lib/use-content-overview';
import { CONTENT_PLATFORMS, contentDateQuery, publicationRangeQuery, resolveContentPlatform, type ContentPlatformKey } from '@/lib/content-overview';
import { parseArticleDateRange, type ArticleDateRange } from '@/lib/article-query';
import { useAuth } from '@/app/auth-provider';
import LastUpdated from '@/components/LastUpdated';
import { ARTICLE_CATEGORIES, ARTICLE_SOURCES } from '@/lib/article-taxonomy';
import { getPlatformLabel } from '@/lib/platform-labels';
import { formatArticleMetric } from '@/lib/content-values.mjs';

interface ArticleDetail {
  id?: number;
  date: string;
  published_date?: string;
  platform: string;
  article_title: string;
  article_url?: string;
  views: number | null;
  likes: number;
  comments: number;
  content_category?: string;
  content_source?: string;
}

const categories = ARTICLE_CATEGORIES;

export default function ContentPage() {
  return <Suspense fallback={<div className="py-24 text-center text-slate-400">加载中...</div>}><ContentPageRoute /></Suspense>;
}

function ContentPageRoute() {
  const params = useSearchParams();
  const { accessLevel } = useAuth();
  const [calendar, setCalendar] = useState(false);
  let dateRange: ArticleDateRange | undefined;
  let invalidRange = false;
  try {
    dateRange = parseArticleDateRange(params);
  } catch {
    invalidRange = true;
  }
  const tabs = accessLevel === 'admin' && <nav className="event-tabs" aria-label="内容视图">
    <button aria-pressed={!calendar} onClick={() => setCalendar(false)}>内容阅读量</button>
    <button aria-pressed={calendar} onClick={() => setCalendar(true)}>发布日历</button>
  </nav>;
  if (calendar && accessLevel === 'admin') return <>{tabs}<PublicationCalendar /></>;
  if (invalidRange) return <>{tabs}<div role="alert" className="space-y-3 text-sm text-red-400"><p>发布日期范围无效，请选择有效的开始和结束日期。</p><Link href="/content" className="text-indigo-300">查看全部日期</Link></div></>;
  return <>{tabs}<ContentPageContent dateRange={dateRange} /></>;
}

function ContentPageContent({ dateRange }: { dateRange?: ArticleDateRange }) {
  const { accessLevel } = useAuth();
  const isAdmin = accessLevel === 'admin';
  const searchParams = useSearchParams();
  const explicitPlatform = searchParams.get('platform');
  const selectedPlatform = resolveContentPlatform(explicitPlatform);
  const missingViewsOnly = searchParams.get('missingViews') === '1' || searchParams.get('missingViews') === 'true';
  const isAllPlatformsView = missingViewsOnly && !explicitPlatform;
  const queryPlatform = isAllPlatformsView ? 'all' : selectedPlatform;
  const { overview, loading, error: summaryError, refresh: loadSummaries } = useContentOverview(dateRange);
  const start = dateRange?.start;
  const end = dateRange?.end;
  const [items, setItems] = useState<ArticleDetail[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [listLoading, setListLoading] = useState(false);
  const [editingArticle, setEditingArticle] = useState<ArticleDetail | null>(null);
  const [quickEditId, setQuickEditId] = useState<number | null>(null);
  const [quickEditViews, setQuickEditViews] = useState('');
  const [listError, setListError] = useState('');
  const [writeError, setWriteError] = useState('');
  const [saving, setSaving] = useState(false);
  const [listVersion, setListVersion] = useState(0);
  const articleController = useRef<AbortController | null>(null);
  const mutationPending = useRef(false);
  const pageSize = 10;

  const totalMissingAcrossPlatforms = (overview?.platforms || []).reduce(
    (sum, p) => sum + (p.missing_views || 0),
    0,
  );

  function selectPlatform(platform: ContentPlatformKey) {
    const query = new URLSearchParams(searchParams.toString());
    query.set('platform', platform);
    setPage(1);
    window.history.pushState(null, '', `/content?${query}`);
  }

  function showAllMissingPlatforms() {
    const query = new URLSearchParams(searchParams.toString());
    query.delete('platform');
    query.set('missingViews', '1');
    setPage(1);
    setQuickEditId(null);
    window.history.pushState(null, '', `/content?${query}`);
  }

  function toggleMissingViews(next: boolean) {
    const query = new URLSearchParams(searchParams.toString());
    if (next) {
      query.set('missingViews', '1');
      query.delete('platform');
    } else {
      query.delete('missingViews');
    }
    setPage(1);
    setQuickEditId(null);
    window.history.pushState(null, '', `/content${query.size ? `?${query}` : ''}`);
  }

  useEffect(() => {
    setPage(1);
    setQuickEditId(null);
  }, [queryPlatform]);

  useEffect(() => {
    if (!editingArticle) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) setEditingArticle(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingArticle, saving]);

  const loadArticles = useCallback(async () => {
    articleController.current?.abort();
    const controller = new AbortController();
    articleController.current = controller;
    setListLoading(true);
    setListError('');
    const query = new URLSearchParams({ platform: queryPlatform, page: String(page), pageSize: String(pageSize) });
    if (start && end) { query.set('start', start); query.set('end', end); }
    if (search.trim()) query.set('search', search.trim());
    if (category) query.set('category', category);
    if (missingViewsOnly) query.set('missingViews', '1');
    try {
      const response = await fetch(`/api/content/articles?${query}`, { credentials: 'include', signal: controller.signal });
      if (!response.ok) throw new Error('Failed to load articles');
      const data = await response.json();
      if (controller.signal.aborted) return;
      const lastPage = Math.max(1, Math.ceil((data.total || 0) / pageSize));
      if (page > lastPage) { setPage(lastPage); return; }
      setItems(data.items || []);
      setTotal(data.total || 0);
    } catch {
      if (!controller.signal.aborted) { setItems([]); setListError('文章加载失败，请重试'); }
    } finally {
      if (!controller.signal.aborted) setListLoading(false);
    }
  }, [queryPlatform, page, search, category, missingViewsOnly, start, end]);

  useEffect(() => {
    setListLoading(true);
    const timer = setTimeout(() => { void loadArticles(); }, 200);
    return () => { clearTimeout(timer); articleController.current?.abort(); };
  }, [loadArticles, listVersion]);

  const selectedName = isAllPlatformsView
    ? '全平台缺阅读量汇总'
    : CONTENT_PLATFORMS.find(item => item.key === selectedPlatform)?.name || selectedPlatform;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const exportQuery = contentDateQuery(dateRange);
  const platformExportQuery = new URLSearchParams(exportQuery);
  if (!isAllPlatformsView) platformExportQuery.set('platform', selectedPlatform);

  async function saveEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!editingArticle?.id || mutationPending.current) return;
    mutationPending.current = true; setSaving(true); setWriteError('');
    try {
      const response = await fetch('/api/articles', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: editingArticle.id,
        article_title: editingArticle.article_title,
        content_category: editingArticle.content_category,
        content_source: editingArticle.content_source,
        ...(editingArticle.views != null && editingArticle.views !== items.find(a => a.id === editingArticle.id)?.views ? { views: editingArticle.views } : {}),
      }),
    });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || '文章保存失败，请重试');
      }
      setEditingArticle(null);
      setListVersion(version => version + 1);
      await loadSummaries();
    } catch (error) { setWriteError(error instanceof Error ? error.message : '文章保存失败，请重试'); }
    finally { mutationPending.current = false; setSaving(false); }
  }

  async function saveQuickViews(article: ArticleDetail) {
    if (!article.id || mutationPending.current) return;
    const trimmed = quickEditViews.trim();
    const parsed = Number(trimmed);
    if (trimmed === '' || !Number.isInteger(parsed) || parsed < 0 || parsed > 2147483647) {
      setWriteError('阅读量必须为 0 到 2147483647 之间的整数');
      return;
    }
    mutationPending.current = true; setSaving(true); setWriteError('');
    try {
      const response = await fetch('/api/articles', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: article.id,
          article_title: article.article_title,
          content_category: article.content_category,
          content_source: article.content_source,
          views: parsed,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || '阅读量保存失败，请重试');
      }
      setQuickEditId(null);
      setQuickEditViews('');
      setListVersion(version => version + 1);
      await loadSummaries();
    } catch (error) {
      setWriteError(error instanceof Error ? error.message : '阅读量保存失败，请重试');
    } finally {
      mutationPending.current = false; setSaving(false);
    }
  }

  async function deleteArticle(article: ArticleDetail) {
    if (!article.id || mutationPending.current || !confirm('确定要删除这篇文章吗？')) return;
    mutationPending.current = true; setSaving(true); setWriteError('');
    try {
      const response = await fetch(`/api/articles?id=${article.id}`, { method: 'DELETE' });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || '文章删除失败');
      }
      setListVersion(version => version + 1);
      await loadSummaries();
    } catch (error) { setWriteError(error instanceof Error ? error.message : '文章删除失败，请重试'); }
    finally { mutationPending.current = false; setSaving(false); }
  }

  if (loading && !overview) return <div className="py-24 text-center text-slate-400">加载中...</div>;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">技术内容平台</h1>
          <p className="mt-1 text-xs text-slate-500">{dateRange ? `发布日期：${dateRange.start}${dateRange.start === dateRange.end ? '' : ` ~ ${dateRange.end}`}` : '全部日期'} · 当前累计阅读</p>
          <p className="mt-1 text-xs text-slate-500"><LastUpdated value={overview?.updated_at ?? null} /></p>
        </div>
        <div className="flex flex-wrap items-center gap-3">{dateRange && <Link href={`/content?platform=${selectedPlatform}`} className="text-sm text-indigo-300">全部日期</Link>}<a href={`/api/content/export${exportQuery.size ? `?${exportQuery}` : ''}`} className="px-4 py-2 border border-slate-600 text-slate-300 rounded-lg hover:bg-slate-800 text-sm">导出{dateRange ? '当前范围' : '全部'} CSV</a></div>
      </header>
      <ContentDateFilter dateRange={dateRange} onChange={range => {
        const query = publicationRangeQuery(new URLSearchParams(searchParams.toString()), range);
        setPage(1);
        window.history.pushState(null, '', `/content${query.size ? `?${query}` : ''}`);
      }} />
      {summaryError && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-400"><span>{summaryError}</span><button type="button" aria-label="重试平台汇总" onClick={() => { setListVersion(version => version + 1); void loadSummaries(); }} className="inline-flex items-center gap-1 text-slate-300"><RefreshCw size={14} />重试</button></div>}
      {writeError && !editingArticle && <div role="alert" className="text-sm text-red-400">{writeError}</div>}

      <section>
        <h2 className="mb-4 text-lg font-semibold text-slate-100">平台汇总</h2>
        <ContentPlatformCards summaries={overview?.platforms || []} selectedPlatform={isAllPlatformsView ? undefined : selectedPlatform} onSelect={selectPlatform} loading={loading} />
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-semibold text-slate-100">{selectedName}{isAllPlatformsView ? '' : ' 文章'}</h2>
              {missingViewsOnly && !isAllPlatformsView && (
                <button
                  type="button"
                  onClick={showAllMissingPlatforms}
                  className="text-xs text-indigo-400 hover:underline"
                >
                  切换为全站合并列表（共 {totalMissingAcrossPlatforms} 篇）→
                </button>
              )}
            </div>
            <p className="text-sm text-slate-500">共 {listLoading || listError ? '-' : total.toLocaleString()} 篇</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={missingViewsOnly}
              onClick={() => toggleMissingViews(!missingViewsOnly)}
              className={`px-3 py-2 rounded-lg border text-sm transition-colors ${
                missingViewsOnly
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-300 font-medium'
                  : 'border-slate-600 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              仅看缺阅读量{totalMissingAcrossPlatforms > 0 ? `（全站 ${totalMissingAcrossPlatforms}）` : ''}
            </button>
            <input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="搜索标题" className="w-44 px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-sm text-slate-200" />
            <select value={category} onChange={event => { setCategory(event.target.value); setPage(1); }} className="px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-sm text-slate-200">
              <option value="">全部分类</option>{categories.map(item => <option key={item}>{item}</option>)}
            </select>
            <a href={`/api/content/export?${platformExportQuery}`} className="px-3 py-2 border border-slate-600 rounded-lg text-sm text-slate-300 hover:bg-slate-800">导出</a>
          </div>
        </div>

        {listError && <div role="alert" className="mb-3 flex items-center gap-3 text-sm text-red-400"><span>{listError}</span><button type="button" aria-label="重试文章列表" onClick={() => { void loadArticles(); }} className="inline-flex items-center gap-1 text-slate-300"><RefreshCw size={14} />重试</button></div>}
        <div className="overflow-x-auto rounded-lg border border-slate-700 bg-slate-800/50">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="border-b border-slate-700 bg-slate-900/50">
              <th className="px-4 py-3 text-left text-slate-400">发布日期</th>
              {isAllPlatformsView && <th className="px-4 py-3 text-left text-slate-400">平台</th>}
              <th className="px-4 py-3 text-left text-slate-400">标题</th>
              <th className="px-4 py-3 text-left text-slate-400">分类</th><th className="px-4 py-3 text-left text-slate-400">来源</th>
              <th className="px-4 py-3 text-right text-slate-400">累计阅读</th>{isAdmin && <th className="px-4 py-3 text-left text-slate-400">操作</th>}
            </tr></thead>
            <tbody>
              {listLoading ? <tr><td colSpan={(isAdmin ? 6 : 5) + (isAllPlatformsView ? 1 : 0)} className="px-4 py-10 text-center text-slate-500">加载中...</td></tr> : items.length === 0 ? <tr><td colSpan={(isAdmin ? 6 : 5) + (isAllPlatformsView ? 1 : 0)} className="px-4 py-10 text-center text-slate-500">{listError ? '文章暂不可用' : '暂无匹配文章'}</td></tr> : items.map(article => (
                <tr key={article.id} className="border-b border-slate-700/50 last:border-0">
                  <td className="px-4 py-3 text-slate-400">{article.published_date || article.date}</td>
                  {isAllPlatformsView && (
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-300">
                      {getPlatformLabel(article.platform)}
                    </td>
                  )}
                  <td className="max-w-md px-4 py-3">
                    {article.article_url && /^https?:\/\//i.test(article.article_url) ? (
                      <a href={article.article_url} target="_blank" rel="noopener noreferrer" className="text-indigo-400 hover:underline">{article.article_title}</a>
                    ) : (
                      <span className="text-primary">{article.article_title}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-400">{article.content_category || '-'}</td><td className="px-4 py-3 text-slate-400">{article.content_source || '-'}</td>
                  <td className="px-4 py-3 text-right text-slate-200">
                    {isAdmin && article.id && quickEditId === article.id ? (
                      <div className="inline-flex items-center justify-end gap-1">
                        <input
                          type="number"
                          min={0}
                          max={2147483647}
                          step={1}
                          autoFocus
                          aria-label="快捷录入阅读量"
                          value={quickEditViews}
                          disabled={saving}
                          onChange={e => setQuickEditViews(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void saveQuickViews(article);
                            } else if (e.key === 'Escape' && !saving) {
                              setQuickEditId(null);
                            }
                          }}
                          className="w-24 rounded border border-indigo-500 bg-slate-900 px-2 py-1 text-right tabular-nums text-xs text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={saving}
                          title="保存阅读量"
                          aria-label="保存阅读量"
                          onClick={() => void saveQuickViews(article)}
                          className="rounded p-1 text-emerald-400 hover:bg-emerald-500/15"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          title="取消"
                          aria-label="取消快捷录入"
                          onClick={() => setQuickEditId(null)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-700/50"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : isAdmin && article.id ? (
                      <button
                        type="button"
                        disabled={saving}
                        title="点击直接填写或修改阅读量"
                        onClick={() => {
                          setWriteError('');
                          setQuickEditId(article.id!);
                          setQuickEditViews(article.views != null ? String(article.views) : '');
                        }}
                        className={
                          article.views === null
                            ? 'rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300 hover:bg-amber-500/20'
                            : 'tabular-nums hover:text-indigo-400 hover:underline'
                        }
                      >
                        {article.views === null ? '点击补录' : formatArticleMetric(article.views)}
                      </button>
                    ) : (
                      formatArticleMetric(article.views)
                    )}
                  </td>
                  {isAdmin && <td className="px-4 py-3"><button disabled={saving} onClick={() => { setWriteError(''); setEditingArticle({ ...article }); }} className="mr-3 text-indigo-400">编辑</button><button disabled={saving} onClick={() => deleteArticle(article)} className="text-red-400">删除</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <nav aria-label="文章分页" className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-slate-400">
          <div className="flex items-center gap-3">
            <button disabled={listLoading || Boolean(listError) || page <= 1} onClick={() => setPage(value => value - 1)} className="px-3 py-1.5 border border-slate-600 rounded disabled:opacity-40">上一页</button>
            <span aria-live="polite" className="whitespace-nowrap tabular-nums">第 {page} / {listLoading || listError ? '-' : totalPages} 页</span>
            <button disabled={listLoading || Boolean(listError) || page >= totalPages} onClick={() => setPage(value => value + 1)} className="px-3 py-1.5 border border-slate-600 rounded disabled:opacity-40">下一页</button>
          </div>
          {totalPages > 1 && <form key={JSON.stringify([selectedPlatform, search, category])} onSubmit={event => {
            event.preventDefault();
            if (listLoading || listError) return;
            const form = event.currentTarget;
            const target = Number(new FormData(form).get('page'));
            if (!Number.isInteger(target) || target < 1 || target > totalPages) return;
            setPage(target);
            form.reset();
          }}>
            <fieldset disabled={listLoading || Boolean(listError)} className="flex items-center gap-2 disabled:opacity-40">
              <input aria-label="跳转页码" name="page" type="number" inputMode="numeric" min={1} max={totalPages} step={1} required placeholder="页码"
                className="w-20 rounded border border-slate-600 bg-slate-900 px-2 py-1.5 text-center tabular-nums text-slate-200" />
              <button type="submit" className="rounded border border-slate-600 px-3 py-1.5 text-slate-200 hover:bg-slate-800">跳转</button>
            </fieldset>
          </form>}
        </nav>
      </section>

      {editingArticle && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={() => { if (!saving) setEditingArticle(null); }}>
          <form role="dialog" aria-modal="true" aria-labelledby="edit-article-title" onSubmit={saveEdit} onMouseDown={event => event.stopPropagation()} className="card w-full max-w-2xl p-5 space-y-4">
            <h3 id="edit-article-title" className="text-lg font-semibold text-primary">编辑文章</h3>
            <label className="block text-sm text-secondary">累计阅读量
              <input type="number" min="0" max="2147483647" step="1" placeholder={items.find(a => a.id === editingArticle.id)?.views != null ? '留空则保留原值' : '待补录'} value={editingArticle.views ?? ''} onChange={event => setEditingArticle({ ...editingArticle, views: event.target.value === '' ? null : Number(event.target.value) })} className="mt-1 w-full px-3 py-2 rounded" />
            </label>
            <label className="block text-sm text-secondary">文章标题
              <input required value={editingArticle.article_title} onChange={event => setEditingArticle({ ...editingArticle, article_title: event.target.value })} className="mt-1 w-full px-3 py-2 rounded" />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select aria-label="内容分类" value={editingArticle.content_category || ''} onChange={event => setEditingArticle({ ...editingArticle, content_category: event.target.value })} className="px-3 py-2 rounded">
                <option value="">未分类</option>
                {editingArticle.content_category && !categories.includes(editingArticle.content_category as typeof categories[number]) && (
                  <option value={editingArticle.content_category}>{editingArticle.content_category}</option>
                )}
                {categories.map(item => <option key={item} value={item}>{item}</option>)}
              </select>
              <select aria-label="内容来源" value={editingArticle.content_source || ''} onChange={event => setEditingArticle({ ...editingArticle, content_source: event.target.value })} className="px-3 py-2 rounded">
                <option value="">未设置来源</option>
                {editingArticle.content_source && !ARTICLE_SOURCES.includes(editingArticle.content_source as typeof ARTICLE_SOURCES[number]) && (
                  <option value={editingArticle.content_source}>{editingArticle.content_source}</option>
                )}
                {ARTICLE_SOURCES.map(item => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
            {writeError && <p role="alert" className="text-sm text-red-400">{writeError}</p>}
            <div className="flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setEditingArticle(null)} className="px-4 py-2 text-secondary">取消</button><button type="submit" disabled={saving} className="px-4 py-2 rounded btn-primary disabled:opacity-50">{saving ? '保存中…' : '保存'}</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
