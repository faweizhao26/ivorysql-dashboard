'use client';

import type { ReactNode } from 'react';
import { PlatformIcon } from './PlatformIcon';

interface StatCardProps {
  title: string;
  value: number | string;
  change?: number;
  changeLabel?: string;
  prefix?: string;
  suffix?: string;
  icon?: ReactNode;
}

export function StatCard({ title, value, change, changeLabel, prefix = '', suffix = '', icon }: StatCardProps) {
  return (
    <div className="card p-6">
      <div className="flex items-center gap-3 mb-3">
        {icon && (
          <div className="w-10 h-10 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center text-lg shrink-0">
            {icon}
          </div>
        )}
        <span className="text-sm text-secondary font-medium">{title}</span>
      </div>
      <div className="text-3xl lg:text-4xl font-bold text-primary tabular-nums mb-2">
        {prefix}{typeof value === 'number' ? value.toLocaleString() : value}{suffix}
      </div>
      {change !== undefined && (
        <div className={`text-sm font-medium ${change > 0 ? 'text-emerald-400' : change < 0 ? 'text-red-400' : 'text-muted'}`}>
          {change > 0 ? '↑' : change < 0 ? '↓' : '—'} {Math.abs(change).toFixed(1)}%{changeLabel && ` ${changeLabel}`}
        </div>
      )}
    </div>
  );
}

interface ComparisonStatCardProps {
  title: string;
  current: number | string;
  previous?: number | string;
  change?: number;
  prefix?: string;
  suffix?: string;
  icon?: ReactNode;
  periodLabel?: string;
}

export function ComparisonStatCard({
  title,
  current,
  previous,
  change,
  prefix = '',
  suffix = '',
  icon,
  periodLabel
}: ComparisonStatCardProps) {
  return (
    <div className="card p-5 stat-card">
      <div className="flex items-center gap-3 mb-3">
        {icon && (
          <div className="w-10 h-10 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center text-lg shrink-0">
            {icon}
          </div>
        )}
        <span className="text-sm text-secondary font-medium">{title}</span>
      </div>
      <div className="text-3xl font-bold text-primary tabular-nums mb-1">
        {prefix}{typeof current === 'number' ? current.toLocaleString() : current}{suffix}
      </div>
      {previous !== undefined && (
        <div className="text-xs text-muted mb-2 tabular-nums">
          对比期: {typeof previous === 'number' ? previous.toLocaleString() : previous}
          {periodLabel && <span className="ml-1.5 opacity-80">({periodLabel})</span>}
        </div>
      )}
      {change !== undefined && (
        <div className={`text-sm font-medium tabular-nums ${change > 0 ? 'text-emerald-400' : change < 0 ? 'text-red-400' : 'text-muted'}`}>
          {change > 0 ? '↑' : change < 0 ? '↓' : '—'} {Math.abs(change).toFixed(1)}%
        </div>
      )}
    </div>
  );
}

interface PlatformCardProps {
  name: string;
  icon?: ReactNode;
  platform?: string;
  followers?: number | null;
  netNew?: number | null;
  views?: number;
  articles?: number;
  change?: number;
  changePeriod?: string;
}

export function PlatformCard({ name, icon, platform, followers, netNew, views, articles, change, changePeriod }: PlatformCardProps) {
  return (
    <div className="card p-5">
      <div className="flex items-center gap-3 mb-4">
        {platform ? (
          <PlatformIcon platform={platform} className="w-8 h-8 text-sm" />
        ) : (
          <span className="text-2xl">{icon}</span>
        )}
        <span className="font-semibold text-primary">{name}</span>
      </div>
      <div className="space-y-3 text-sm">
        {followers !== undefined && (
          <div className="flex justify-between items-center">
            <span className="text-muted">粉丝</span>
            <span className="text-primary font-semibold tabular-nums">
              {followers === null ? '—' : followers.toLocaleString()}
            </span>
          </div>
        )}
        {netNew !== undefined && (
          <div className="flex justify-between items-center">
            <span className="text-muted">本期净增</span>
            <span className={`font-semibold tabular-nums ${
              netNew === null || netNew === 0 ? 'text-secondary' : netNew > 0 ? 'text-emerald-400' : 'text-red-400'
            }`}>
              {netNew === null ? '—' : `${netNew > 0 ? '+' : ''}${netNew.toLocaleString()}`}
            </span>
          </div>
        )}
        {views !== undefined && (
          <div className="flex justify-between items-center">
            <span className="text-muted">阅读/播放</span>
            <span className="text-primary font-semibold tabular-nums">{views.toLocaleString()}</span>
          </div>
        )}
        {articles !== undefined && (
          <div className="flex justify-between items-center">
            <span className="text-muted">文章</span>
            <span className="text-primary font-semibold tabular-nums">{articles.toLocaleString()}</span>
          </div>
        )}
      </div>
      {change !== undefined && (
        <div className={`text-xs mt-3 font-medium tabular-nums ${change > 0 ? 'text-emerald-400' : change < 0 ? 'text-red-400' : 'text-muted'}`}>
          {change > 0 ? '↑' : change < 0 ? '↓' : '—'} {Math.abs(change).toFixed(1)}%{changePeriod && ` ${changePeriod}`}
        </div>
      )}
    </div>
  );
}

function calculateChange(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return ((current - previous) / previous) * 100;
}

export { calculateChange };
