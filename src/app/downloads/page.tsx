'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MultiLineChart } from '@/components/Charts';
import { Download, GitFork, Container, Package, RefreshCw } from 'lucide-react';
import { useAuth } from '@/app/auth-provider';
import type { DownloadStatsHistory } from '@/lib/db';
import type { DownloadSummary } from '@/lib/download-stats';

export default function DownloadsPage() {
  const { accessLevel } = useAuth();
  const [downloads, setDownloads] = useState<DownloadSummary | null>(null);
  const [history, setHistory] = useState<DownloadStatsHistory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const activeControllerRef = useRef<AbortController | null>(null);

  const loadAll = useCallback(async (forceRefresh = false) => {
    activeControllerRef.current?.abort();
    const controller = new AbortController();
    activeControllerRef.current = controller;
    const options = { credentials: 'include' as const, signal: controller.signal };
    setRefreshing(true);
    setError(null);
    setHistoryError(false);

    const summaryTask = (async () => {
      try {
        const response = await fetch(forceRefresh ? '/api/downloads?refresh=1' : '/api/downloads', options);
        const value = await response.json().catch(() => null);
        // A partial (502) response can still contain usable totals and source status.
        if (!value?.github || !value?.docker) {
          throw new Error(value?.error || '下载统计暂时不可用，请稍后重试');
        }
        if (!controller.signal.aborted) setDownloads(value);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error && err.message ? err.message : '下载统计暂时不可用，请稍后重试');
        }
      }
    })();

    const historyTask = (async () => {
      try {
        const response = await fetch('/api/downloads/history', options);
        if (!response.ok) throw new Error('Download history unavailable');
        const value = await response.json();
        if (!Array.isArray(value?.downloads)) throw new Error('Missing download history');
        if (!controller.signal.aborted) setHistory(value.downloads);
      } catch {
        if (!controller.signal.aborted) setHistoryError(true);
      }
    })();

    await Promise.all([summaryTask, historyTask]);
    if (!controller.signal.aborted) setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadAll(false);
    return () => activeControllerRef.current?.abort();
  }, [loadAll]);

  const gh = downloads?.github;
  const dk = downloads?.docker;
  const dockerRepos = dk?.repos ?? [];
  const githubReleases = gh?.releases ?? [];
  const combinedTotal = typeof gh?.total === 'number' && typeof dk?.total === 'number' ? gh.total + dk.total : null;
  const allSourcesFailed = Boolean(downloads?.partial && gh?.status !== 'live' && dk?.status !== 'live');
  const alertMessage = error || (allSourcesFailed
    ? 'GitHub 与 Docker Hub 实时统计均获取失败，当前仅展示已保留的历史数据。'
    : '部分下载统计获取失败，其余来源或历史数据已保留。');
  function sourceLabel(source: typeof gh | typeof dk) {
    if (!downloads && !error) return '正在加载统计…';
    if (!source || source.status === 'unavailable') return '暂无可用数据';
    return source.status === 'stale' ? `获取失败，显示 ${source.data_date} 历史统计` : '实时统计';
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Download size={24} className="shrink-0 text-indigo-400" />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-100">下载统计</h1>
            <p className="text-slate-500 text-sm">GitHub Release + Docker Hub</p>
          </div>
        </div>
        {accessLevel === 'admin' && (
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadAll(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-700 disabled:cursor-wait disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
            {refreshing ? '刷新中…' : '刷新实时数据'}
          </button>
        )}
      </div>

      {(error || downloads?.partial) && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded border border-amber-600/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
          <span>{alertMessage}</span>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadAll(false)}
            className="rounded border border-amber-500/40 px-2.5 py-1 text-xs text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
          >
            {refreshing ? '重试中…' : '重新获取'}
          </button>
        </div>
      )}

      {/* Totals */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-6 text-center">
          <div className="text-slate-400 text-sm mb-2 inline-flex items-center gap-2"><GitFork size={16} />GitHub Release</div>
          <div className="text-3xl font-bold text-slate-900 dark:bg-gradient-to-r dark:from-slate-100 dark:to-slate-300 dark:bg-clip-text dark:[-webkit-background-clip:text] dark:[-webkit-text-fill-color:transparent] dark:text-transparent">
            {gh?.total?.toLocaleString() ?? '-'}
          </div>
          <p className="mt-2 text-xs text-slate-400">{sourceLabel(gh)}</p>
          {gh?.error && <p className="mt-1 break-words text-xs text-amber-400">{gh.error}</p>}
        </div>
        <div className="card p-6 text-center">
          <div className="text-slate-400 text-sm mb-2 inline-flex items-center gap-2"><Container size={16} />Docker Hub</div>
          <div className="text-3xl font-bold text-slate-900 dark:bg-gradient-to-r dark:from-slate-100 dark:to-slate-300 dark:bg-clip-text dark:[-webkit-background-clip:text] dark:[-webkit-text-fill-color:transparent] dark:text-transparent">
            {dk?.total?.toLocaleString() ?? '-'}
          </div>
          <p className="mt-2 text-xs text-slate-400">{sourceLabel(dk)}</p>
          {dk?.error && <p className="mt-1 break-words text-xs text-amber-400">{dk.error}</p>}
        </div>
        <div className="card p-6 text-center">
          <div className="text-slate-400 text-sm mb-2 inline-flex items-center gap-2"><Package size={16} />合计</div>
          <div className="text-3xl font-bold text-slate-900 dark:bg-gradient-to-r dark:from-slate-100 dark:to-slate-300 dark:bg-clip-text dark:[-webkit-background-clip:text] dark:[-webkit-text-fill-color:transparent] dark:text-transparent">
            {combinedTotal?.toLocaleString() ?? '-'}
          </div>
          {downloads?.partial && combinedTotal !== null && <p className="mt-2 text-xs text-amber-400">包含历史统计</p>}
        </div>
      </div>

      {/* Trend Chart */}
      {historyError ? (
        <p role="status" className="text-sm text-amber-400">历史趋势加载失败，请稍后重试</p>
      ) : history?.length ? (
        <MultiLineChart
          title="累计下载趋势（近 365 天）"
          data={history.map(d => ({ date: d.date, 'GitHub Release': d.github_total, 'Docker Hub': d.docker_total }))}
          dataKeys={['GitHub Release', 'Docker Hub']}
          colors={['var(--chart-primary)', 'var(--chart-secondary)']}
        />
      ) : (
        <p role="status" className="text-sm text-slate-400">{history ? '近 365 天暂无下载快照' : '正在加载下载趋势…'}</p>
      )}

      {/* Docker Repos Detail */}
      <div>
        <h2 className="text-lg font-semibold text-primary mb-4">Docker 镜像明细</h2>
        {dockerRepos.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {dockerRepos.map((r) => (
              <div key={r.name} className="card p-4 flex justify-between items-center">
                <span className="text-sm text-secondary">{r.name}</span>
                <span className="font-bold text-primary tabular-nums">{r.pulls.toLocaleString()}</span>
              </div>
            ))}
          </div>
        ) : (
          <p role="status" className="text-sm text-muted">
            {!downloads && !error
              ? '正在加载 Docker 镜像明细…'
              : dk?.status === 'stale'
                ? 'Docker Hub 实时获取失败，当前仅展示历史总计（无镜像明细）'
                : error || dk?.status === 'unavailable'
                  ? 'Docker 镜像明细获取失败，请稍后重试'
                  : '暂无 Docker 镜像下载明细'}
          </p>
        )}
      </div>

      {/* GitHub Releases Detail */}
      {githubReleases.length > 0 && (
        <div>
          <div className="flex flex-wrap items-baseline gap-2 mb-4">
            <h2 className="text-lg font-semibold text-slate-100">Release 版本下载</h2>
            {githubReleases.length > 15 && (
              <span className="text-xs text-slate-400">（仅展示最近 15 个 / 共 {githubReleases.length} 个版本）</span>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {githubReleases.slice(0, 15).map((r) => (
              <div key={r.tag} className="card p-4">
                <div className="text-sm font-bold text-slate-200 mb-1">{r.tag}</div>
                <div className="text-xs text-slate-500 mb-2">{r.date}</div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 text-xs">{r.assets?.length || 0} 个文件</span>
                  <span className="font-bold text-slate-200 text-sm">{r.total.toLocaleString()} 次</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
