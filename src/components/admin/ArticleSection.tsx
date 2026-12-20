'use client';

import { useCallback, useEffect, useState } from 'react';
import { getBeijingDate } from '@/lib/date';
import { formatArticleMetric } from '@/lib/content-values.mjs';
import { ARTICLE_CATEGORIES, ARTICLE_SOURCES } from '@/lib/article-taxonomy';
import { articlePlatforms } from './constants';

interface ArticleEntry {
  id?: number;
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

export default function ArticleSection({ onDataChange }: { onDataChange: () => void }) {
  const [platform, setPlatform] = useState('wechat');
  const [date, setDate] = useState(getBeijingDate);
  const [articleTitle, setArticleTitle] = useState('');
  const [articleUrl, setArticleUrl] = useState('');
  const [views, setViews] = useState('');
  const [likes, setLikes] = useState('');
  const [comments, setComments] = useState('');
  const [contentCategory, setContentCategory] = useState('');
  const [contentSource, setContentSource] = useState('');
  const [articles, setArticles] = useState<ArticleEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [page, setPage] = useState(1);
  const [editingArticle, setEditingArticle] = useState<ArticleEntry | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const ARTICLES_PER_PAGE = 5;

  const fetchArticles = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch(`/api/articles?platform=${platform}&all=true`, { signal });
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      if (isEditing && editingArticle?.id) {
        const res = await fetch('/api/articles', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editingArticle.id,
            published_date: date,
            ...(!editingArticle.published_date || editingArticle.date === editingArticle.published_date ? { date } : {}),
            platform,
            article_title: articleTitle,
            article_url: articleUrl,
            views: views.trim() === '' ? undefined : views,
            likes: likes.trim() === '' ? undefined : likes,
            comments: comments.trim() === '' ? undefined : comments,
            content_category: contentCategory || null,
            content_source: contentSource || null
          })
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || '文章更新失败，请重试');
        setMessage({ type: 'success', text: '文章更新成功！' });
      } else {
        const res = await fetch('/api/articles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            date,
            platform,
            article_title: articleTitle,
            article_url: articleUrl,
            published_date: date,
            views: views.trim() === '' ? null : views,
            likes: likes.trim() === '' ? null : likes,
            comments: comments.trim() === '' ? null : comments,
            content_category: contentCategory || null,
            content_source: contentSource || null
          })
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || '文章保存失败，请重试');
        setMessage({ type: 'success', text: '文章数据保存成功！' });
      }

      resetForm();
      fetchArticles();
      onDataChange();
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : '保存失败，请重试' });
    } finally {
      setLoading(false);
    }
  }

  function resetForm() {
    setArticleTitle('');
    setArticleUrl('');
    setViews('');
    setLikes('');
    setComments('');
    setContentCategory('');
    setContentSource('');
    setDate(getBeijingDate());
    setIsEditing(false);
    setEditingArticle(null);
  }

  function handleEdit(article: ArticleEntry) {
    setEditingArticle(article);
    setIsEditing(true);
    setDate(article.published_date || article.date);
    setArticleTitle(article.article_title);
    setArticleUrl(article.article_url || '');
    setViews(article.views?.toString() ?? '');
    setLikes(article.likes?.toString() ?? '');
    setComments(article.comments?.toString() ?? '');
    setContentCategory(article.content_category || '');
    setContentSource(article.content_source || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleCancelEdit() {
    resetForm();
  }

  async function handleDelete(id: number) {
    if (!confirm('确定删除这篇文章吗？')) return;
    
    try {
      const res = await fetch(`/api/articles?id=${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || '文章删除失败，请重试');
      if (editingArticle?.id === id) {
        resetForm();
      }
      fetchArticles();
      onDataChange();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : '文章删除失败，请重试' });
    }
  }

  const totalPages = Math.ceil(articles.length / ARTICLES_PER_PAGE);
  const currentPage = Math.min(page, Math.max(1, totalPages));
  const displayedArticles = articles.slice((currentPage - 1) * ARTICLES_PER_PAGE, currentPage * ARTICLES_PER_PAGE);
  const platformLabel = articlePlatforms.find(p => p.value === platform)?.label || platform;

  return (
    <div className="space-y-6">
      <div className="bg-slate-900/50 rounded-xl p-4 border border-slate-700">
        <div className="flex justify-between items-start mb-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">
              {isEditing ? `编辑文章 - ${platformLabel}` : '录入文章数据'}
            </h2>
            <p className="text-sm text-slate-400">
              {isEditing ? '修改文章信息后保存' : '每篇文章需要单独录入，包括标题、链接和阅读量。公众号数据每周手动更新一次。'}
            </p>
          </div>
          {isEditing && (
            <button
              onClick={handleCancelEdit}
              className="px-4 py-2 text-sm text-slate-400 hover:text-slate-200 bg-slate-800 border border-slate-600 rounded-lg hover:bg-slate-700/30"
            >
              取消编辑
            </button>
          )}
        </div>

        {message && (
          <div className={`mb-4 p-3 rounded-lg text-sm ${
            message.type === 'success' ? 'bg-green-500/20 text-green-400 border border-green-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'
          }`}>
            {message.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">平台</label>
              <select
                value={platform}
                onChange={(e) => {
                  setPlatform(e.target.value);
                  setIsEditing(false);
                }}
                disabled={isEditing}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 disabled:bg-slate-800 disabled:cursor-not-allowed"
              >
                {articlePlatforms.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1" htmlFor="article-publication-date">发布日期</label>
              <input
                id="article-publication-date"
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

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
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

          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? '保存中...' : (isEditing ? '更新文章' : '保存文章')}
          </button>
        </form>
      </div>

      <div className="bg-slate-900/50 rounded-xl p-4 border border-slate-700">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold text-slate-100">
            {platformLabel} 文章列表
            <span className="ml-2 text-sm font-normal text-slate-400">
              (共 {articles.length} 篇)
            </span>
          </h2>
          <a 
            href={`/content?platform=${platform}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-indigo-400 hover:text-indigo-300 hover:underline"
          >
            查看详情 →
          </a>
        </div>

        {articles.length === 0 ? (
          <div className="text-slate-500 text-center py-8">暂无文章数据</div>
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
                          onClick={() => handleEdit(article)}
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
