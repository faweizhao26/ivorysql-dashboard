'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { getBeijingDate } from '@/lib/date';
import { formatArticleMetric } from '@/lib/content-values.mjs';
import { ARTICLE_CATEGORIES, ARTICLE_SOURCES } from '@/lib/article-taxonomy';
import { articlePlatforms } from './constants';

interface ArticleEntry {
  id: number;
  date: string;
  published_date?: string | null;
  platform: string;
  article_title: string;
  article_url?: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  content_category?: string;
  content_source?: string;
}

type EditTarget = { article: ArticleEntry; draft?: { views: string; category: string; source: string } };

function ArticleForm({ platform, articles, target, onEdit, onPlatformChange, onSaved, onCancel, refresh }: {
  platform: string;
  articles: ArticleEntry[];
  target?: EditTarget;
  onEdit: (target: EditTarget) => void;
  onPlatformChange: (platform: string) => void;
  onSaved: (message: string) => void;
  onCancel: () => void;
  refresh: () => Promise<void>;
}) {
  const original = target?.article;
  const dateId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [date, setDate] = useState(() => original?.published_date || original?.date || getBeijingDate());
  const [articleTitle, setArticleTitle] = useState(original?.article_title || '');
  const [articleUrl, setArticleUrl] = useState(original?.article_url || '');
  const [views, setViews] = useState(target?.draft?.views || original?.views?.toString() || '');
  const [contentCategory, setContentCategory] = useState(target?.draft?.category || original?.content_category || '');
  const [contentSource, setContentSource] = useState(target?.draft?.source || original?.content_source || '');
  const platformLabel = articlePlatforms.find(p => p.value === platform)?.label || platform;

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  const url = articleUrl.trim();
  const title = articleTitle.trim();
  const statsDate = original?.published_date && original.published_date !== original.date ? original.date : date;
  const conflict = articles.find(a => a.platform === platform && a.id !== original?.id && (url
    ? a.article_url === url
    : !a.article_url && a.article_title === title && a.date === statsDate));
  const sameArticle = conflict && !original && conflict.article_title === title &&
    (conflict.published_date || conflict.date) === date;

  async function submit(event: React.FormEvent, method: 'POST' | 'PUT') {
    event.preventDefault();
    if (pending.current || conflict) return;
    pending.current = true;
    setLoading(true);
    setMessage('');
    try {
      let payload;
      if (method === 'PUT') {
        if (!original?.id || original.platform !== platform) throw new Error('原记录无效，请刷新列表后重新编辑。');
        const changes: Partial<ArticleEntry> = {};
        if (date !== (original.published_date || original.date)) changes.published_date = date;
        if (title !== original.article_title) changes.article_title = title;
        if (url !== (original.article_url || '')) changes.article_url = url;
        if (contentCategory !== (original.content_category || '')) changes.content_category = contentCategory;
        if (contentSource !== (original.content_source || '')) changes.content_source = contentSource;
        if (views !== '' && Number(views) !== original.views) changes.views = Number(views);
        if (!Object.keys(changes).length) {
          setMessage('内容未变化，无需更新。');
          return;
        }
        payload = { id: original.id, ...changes };
      } else {
        payload = { date, published_date: date, platform, article_title: title, article_url: url,
          views: views === '' ? null : Number(views), content_category: contentCategory, content_source: contentSource };
      }
      const res = await fetch('/api/articles', {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!res.ok) {
        if (res.status === 409 || res.status === 404) await refresh();
        throw new Error((await res.json().catch(() => ({}))).error || '文章保存失败，请重试');
      }
      await refresh();
      onSaved(method === 'PUT' ? '文章更新成功！' : '文章新增成功！');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '保存失败，请重试');
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }

  const controls = (
    <fieldset className="min-w-0 space-y-4" disabled={loading}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1">平台</label>
          <select
            aria-label="平台"
            value={platform}
            onChange={e => onPlatformChange(e.target.value)}
            disabled={!!original}
            className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 disabled:bg-slate-800 disabled:cursor-not-allowed"
          >
            {articlePlatforms.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1" htmlFor={dateId}>发布日期</label>
          <input
            id={dateId}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-sm font-medium text-slate-300 mb-1">文章标题</label>
          <input
            type="text"
            value={articleTitle}
            onChange={(e) => setArticleTitle(e.target.value)}
            placeholder="输入文章标题"
            required
            className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
          />
        </div>
      </div>

      <div className={original ? 'grid grid-cols-1 gap-4 sm:grid-cols-3' : 'grid grid-cols-1 md:grid-cols-4 gap-4'}>
        <div className={original ? 'sm:col-span-3' : undefined}>
          <label className="block text-sm font-medium text-slate-300 mb-1">文章链接</label>
          <input
            type="url"
            value={articleUrl}
            onChange={(e) => setArticleUrl(e.target.value)}
            placeholder="https://..."
            className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1">阅读量</label>
          <input
            type="number"
            value={views}
            onChange={(e) => setViews(e.target.value)}
            min="0"
            max="2147483647"
            step="1"
            placeholder="阅读量"
            className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1">内容分类</label>
          <select value={contentCategory} onChange={(e) => setContentCategory(e.target.value)}
            className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500">
            <option value="">-- 不设置 --</option>
            {contentCategory && !ARTICLE_CATEGORIES.includes(contentCategory as typeof ARTICLE_CATEGORIES[number]) && (
              <option value={contentCategory}>{contentCategory}</option>
            )}
            {ARTICLE_CATEGORIES.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1">内容来源</label>
          <select value={contentSource} onChange={(e) => setContentSource(e.target.value)}
            className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500">
            <option value="">-- 不设置 --</option>
            {contentSource && !ARTICLE_SOURCES.includes(contentSource as typeof ARTICLE_SOURCES[number]) && (
              <option value={contentSource}>{contentSource}</option>
            )}
            {ARTICLE_SOURCES.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>
      </div>
      {conflict ? <div role="alert" className="space-y-2 rounded-md border border-[var(--card-border)] bg-[var(--accent-soft)] p-3 text-sm">
        <p className="font-medium">{url ? '该链接已被' + platformLabel + '的另一条记录使用' : '当天已有同名无链接文章'}，未保存更改。</p>
        <p className="[overflow-wrap:anywhere]">{conflict.published_date || conflict.date} · {conflict.article_title} · 阅读量 {formatArticleMetric(conflict.views)} · 来源：{conflict.content_source || '未设置'}</p>
        <div className="flex flex-wrap gap-3">
          {original ? <button type="button" className="text-[var(--accent-text)] underline"
            onClick={() => { setArticleUrl(original.article_url || ''); setMessage(''); }}>恢复原链接</button>
            : <button type="button" className="text-[var(--accent-text)] underline" onClick={() => onEdit({ article: conflict })}>编辑原记录</button>}
          {sameArticle && <button type="button" className="text-[var(--accent-text)] underline"
            onClick={() => onEdit({ article: conflict, draft: { views, category: contentCategory, source: contentSource } })}>
            保留已填内容并转为编辑
          </button>}
        </div>
      </div> : message && <p role="alert" className="text-sm text-[var(--accent-red)]">{message}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={loading || !!conflict}
          className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed">
          {loading ? '保存中...' : (original ? '更新文章' : '新增文章')}
        </button>
        {original && <button type="button" className="event-button" onClick={onCancel}>取消编辑</button>}
      </div>
    </fieldset>
  );

  if (original) return (
    <dialog ref={dialog} aria-labelledby="article-edit-title" className="m-auto w-[min(92vw,820px)] max-h-[90dvh] overflow-y-auto rounded-lg border border-[var(--card-border)] bg-[var(--card-bg)] p-5 text-[var(--text-primary)] backdrop:bg-black/50"
      onCancel={e => { e.preventDefault(); if (!pending.current) onCancel(); }}>
      <h2 id="article-edit-title" className="text-lg font-semibold">编辑文章 · {platformLabel}</h2>
      <p className="mb-4 break-all text-sm text-[var(--text-secondary)]">原链接：{original.article_url || '未填写'}</p>
      <form onSubmit={event => submit(event, 'PUT')} onChange={() => setMessage('')}>{controls}</form>
    </dialog>
  );

  return <form onSubmit={event => submit(event, 'POST')} onChange={() => setMessage('')}>{controls}</form>;
}

export default function ArticleSection({ onDataChange }: { onDataChange: () => void }) {
  const [platform, setPlatform] = useState('wechat');
  const [articles, setArticles] = useState<ArticleEntry[]>([]);
  const [message, setMessage] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [search, setSearch] = useState('');
  const [formKey, setFormKey] = useState(0);
  const ARTICLES_PER_PAGE = 5;

  const fetchArticles = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch(`/api/articles?platform=${platform}&all=true`, { signal, cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (!signal?.aborted) setArticles(data.data || []);
      }
    } catch (err) {
      if (!signal?.aborted) console.error(err);
    }
  }, [platform]);

  useEffect(() => {
    const controller = new AbortController();
    fetchArticles(controller.signal);
    setPage(1);
    return () => controller.abort();
  }, [fetchArticles]);

  async function handleDelete(id: number) {
    if (!confirm('确定删除这篇文章吗？')) return;
    try {
      const res = await fetch(`/api/articles?id=${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || '文章删除失败，请重试');
      await fetchArticles();
      onDataChange();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '文章删除失败，请重试');
    }
  }

  const keyword = search.trim().toLowerCase();
  const matching = articles.filter(a => a.article_title.toLowerCase().includes(keyword) || a.article_url?.toLowerCase().includes(keyword));
  const totalPages = Math.ceil(matching.length / ARTICLES_PER_PAGE);
  const currentPage = Math.min(page, Math.max(1, totalPages));
  const displayedArticles = matching.slice((currentPage - 1) * ARTICLES_PER_PAGE, currentPage * ARTICLES_PER_PAGE);
  const platformLabel = articlePlatforms.find(p => p.value === platform)?.label || platform;

  const formProps = {
    platform, articles, refresh: fetchArticles,
    onEdit: (target: EditTarget) => { setMessage(''); setEditing(target); },
    onCancel: () => setEditing(null),
    onPlatformChange: (next: string) => {
      setPlatform(next);
      setArticles([]);
      setSearch('');
      setMessage('');
    },
    onSaved: (text: string) => {
      if (!editing || editing.draft) setFormKey(n => n + 1);
      if (editing) setEditing(null);
      setMessage(text);
      onDataChange();
    },
  };

  return (
    <div className="space-y-6">
      <div className="bg-slate-900/50 rounded-xl p-4 border border-slate-700">
        <h2 className="mb-3 text-lg font-semibold text-slate-100">新增文章</h2>
        <ArticleForm key={formKey} {...formProps} />
      </div>
      {editing && <ArticleForm key={editing.article.id} {...formProps} target={editing} />}
      {message && <p role="status" className="text-sm">{message}</p>}

      <div className="bg-slate-900/50 rounded-xl p-4 border border-slate-700">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
          <h2 className="text-lg font-semibold text-slate-100">
            {platformLabel} 文章列表
            <span className="ml-2 text-sm font-normal text-slate-400">
              (共 {matching.length} 篇)
            </span>
          </h2>
          <input type="search" aria-label="搜索文章标题或链接" placeholder="搜索文章标题或链接"
            className="min-w-0 max-w-full rounded-md border border-slate-600 bg-slate-800 px-3 py-2 text-sm"
            value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
          <a 
            href={`/content?platform=${platform}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-indigo-400 hover:text-indigo-300 hover:underline"
          >
            查看详情 →
          </a>
        </div>

        {matching.length === 0 ? (
          <div className="text-slate-500 text-center py-8">{keyword ? '没有匹配的文章' : '暂无文章数据'}</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-700">
                    <th className="text-left py-2 px-3 font-medium text-slate-400">发布日期</th>
                    <th className="text-left py-2 px-3 font-medium text-slate-400">标题</th>
                    <th className="text-right py-2 px-3 font-medium text-slate-400">阅读</th>
                    <th className="text-left py-2 px-3 font-medium text-slate-400">分类</th>
                    <th className="text-left py-2 px-3 font-medium text-slate-400">来源</th>
                    <th className="text-left py-2 px-3 font-medium text-slate-400">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedArticles.map((article, index) => (
                    <tr key={article.id || index} className="border-b border-slate-700/50 hover:bg-slate-700/30">
                      <td className="py-2 px-3">{article.published_date || article.date}</td>
                      <td className="py-2 px-3 max-w-xs truncate">
                        {article.article_url ? (
                          <a 
                            href={article.article_url} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="text-indigo-400 hover:text-indigo-300 hover:underline"
                            title={article.article_title}
                          >
                            {article.article_title}
                          </a>
                        ) : (
                          <span className="text-slate-100" title={article.article_title}>
                            {article.article_title}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-medium">{formatArticleMetric(article.views)}</td>
                      <td className="py-2 px-3 text-slate-400 text-xs">{article.content_category || '-'}</td>
                      <td className="py-2 px-3 text-slate-400 text-xs">{article.content_source || '-'}</td>
                      <td className="py-2 px-3">
                        <button
                          onClick={() => formProps.onEdit({ article })}
                          className="text-indigo-400 hover:text-indigo-300 text-sm mr-3"
                        >
                          编辑
                        </button>
                        <button
                          onClick={() => article.id && handleDelete(article.id)}
                          className="text-red-600 hover:text-red-800 text-sm"
                        >
                          删除
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="flex justify-center items-center gap-2 mt-4">
                <button
                  onClick={() => setPage(Math.max(1, currentPage - 1))}
                  disabled={currentPage <= 1}
                  className="px-3 py-1 text-sm bg-slate-800 border border-slate-600 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-700/30"
                >
                  上一页
                </button>
                <span className="text-sm text-slate-400">
                  第 {currentPage} / {totalPages} 页
                </span>
                <button
                  onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                  disabled={currentPage >= totalPages}
                  className="px-3 py-1 text-sm bg-slate-800 border border-slate-600 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-700/30"
                >
                  下一页
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
