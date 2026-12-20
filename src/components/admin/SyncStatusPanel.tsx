'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/app/auth-provider';
import type { AccessLevel } from '@/lib/auth';
import type { SyncPlatformStatus } from '@/lib/sync-runs';
import { syncFreshness } from '@/lib/sync-freshness';
import { contentUpdateMode } from '@/lib/content-overview';
import { getPlatformLabel } from '@/lib/platform-labels';

const retryRoutes: Record<string, string> = {
  github: '/api/github/sync',
  itpub: '/api/itpub/sync',
  csdn: '/api/csdn/sync',
  cnblogs: '/api/cnblogs/sync',
  modb: '/api/modb/sync',
  sf: '/api/sf/sync',
  events: '/api/events/sync',
};

const STALE_RUNNING_MS = 30 * 60_000;

function isStaleRunning(item: SyncPlatformStatus): boolean {
  return item.status === 'running' && Date.now() - Date.parse(item.started_at) > STALE_RUNNING_MS;
}

export function canRetrySync(accessLevel: AccessLevel | null, platform: string): boolean {
  return accessLevel === 'admin' && Boolean(retryRoutes[platform]);
}

function formatTime(value: string | null): string {
  if (!value) return '-';
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value));
}

export default function SyncStatusPanel() {
  const { accessLevel } = useAuth();
  const [items, setItems] = useState<SyncPlatformStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [retryingPlatforms, setRetryingPlatforms] = useState<Set<string>>(() => new Set());
  const [message, setMessage] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    const response = await fetch('/api/sync-status', { cache: 'no-store' });
    if (!response.ok) throw new Error('同步状态加载失败');
    const data = await response.json();
    setItems(data.platforms || []);
  }, []);

  useEffect(() => {
    loadStatus().catch(error => setMessage(error.message)).finally(() => setLoading(false));
  }, [loadStatus]);

  async function retry(platform: string) {
    if (!canRetrySync(accessLevel, platform)) return;
    setRetryingPlatforms(prev => new Set(prev).add(platform));
    setMessage(null);
    const label = getPlatformLabel(platform);
    try {
      const response = await fetch(retryRoutes[platform], { method: 'POST' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.success === false) {
        throw new Error(result.error || `${label} 同步失败`);
      }
      setMessage(`${label} 已完成同步`);
      await loadStatus();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '同步失败');
      await loadStatus().catch(() => undefined);
    } finally {
      setRetryingPlatforms(prev => {
        const next = new Set(prev);
        next.delete(platform);
        return next;
      });
    }
  }

  if (loading) return <p className="py-8 text-center text-sm text-slate-500">正在加载同步状态...</p>;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-100">数据同步状态</h2>
      </div>

      {message && <div className="rounded border border-slate-600 bg-slate-900/60 px-3 py-2 text-sm text-slate-300">{message}</div>}

      {items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">暂无同步记录</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-700">
          <table className="w-full min-w-[960px] whitespace-nowrap text-sm">
            <thead className="bg-slate-900/60 text-slate-400">
              <tr>
                <th className="px-4 py-3 text-left">平台</th>
                <th className="px-4 py-3 text-left">状态</th>
                <th className="px-4 py-3 text-left">上次采集</th>
                <th className="px-4 py-3 text-left">上次成功采集</th>
                <th className="px-4 py-3 text-left">数据时效</th>
                <th className="px-4 py-3 text-right">上次读取 / 写入</th>
                <th className="px-4 py-3 text-left">详情</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => {
                const retryable = canRetrySync(accessLevel, item.platform);
                const isRetrying = retryingPlatforms.has(item.platform);
                const mode = contentUpdateMode(item.platform);
                const automatic = mode === 'automatic';
                const freshness = automatic ? syncFreshness(item.platform, item.last_success_at) : null;
                const staleRunning = isStaleRunning(item);
                const lastResult = item.status === 'success' ? '成功' : item.status === 'failed' ? '失败' : '未结束';
                const statusLabel = !automatic
                  ? (mode === 'manual' ? '手动更新' : '历史保留')
                  : item.status === 'success'
                    ? '成功'
                    : item.status === 'failed'
                      ? '失败'
                      : staleRunning
                        ? '上次未完成'
                        : '进行中';
                return (
                  <tr key={item.platform} className="border-t border-slate-700/70">
                    <td className="px-4 py-3 font-medium text-slate-200">{getPlatformLabel(item.platform)}</td>
                    <td className="px-4 py-3">
                      <span className={!automatic ? 'text-slate-500' : item.status === 'success' ? 'text-emerald-400' : item.status === 'failed' ? 'text-red-400' : 'text-amber-400'}>
                        {statusLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-400">{formatTime(item.finished_at || item.started_at)}</td>
                    <td className="px-4 py-3 text-slate-400">{formatTime(item.last_success_at)}</td>
                    <td className={`whitespace-nowrap px-4 py-3 ${!automatic ? 'text-slate-500' : freshness === 'fresh' ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {!automatic ? '不监测' : freshness === 'fresh' ? '正常' : freshness === 'stale' ? '已过期' : '尚未成功同步'}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-400">{item.records_seen} / {item.records_written}</td>
                    <td className="max-w-xs whitespace-normal break-words px-4 py-3 text-slate-400">
                      {automatic ? item.error_message || (retryable ? '可在此手动执行' : '-') : `自动采集已停用；历史采集结果：${lastResult}${item.error_message ? `（${item.error_message}）` : ''}`}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {retryable ? (
                        <button
                          type="button"
                          disabled={isRetrying}
                          onClick={() => retry(item.platform)}
                          className="text-indigo-400 hover:text-indigo-300 disabled:cursor-wait disabled:opacity-50"
                        >
                          {isRetrying ? '同步中...' : '重新同步'}
                        </button>
                      ) : <span className="text-slate-600">-</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
