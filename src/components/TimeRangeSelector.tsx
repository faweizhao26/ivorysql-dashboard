'use client';

import { useState } from 'react';
import { getBeijingDate, shiftDate } from '@/lib/date';
import { isArticleDate } from '@/lib/content-values.mjs';

type PresetRange = 'today' | '7d' | '30d' | '90d' | '180d' | '365d' | 'custom';

interface DateRange {
  start: string;
  end: string;
  isSingleDay?: boolean;
}

interface Comparison {
  enabled: boolean;
  mode: 'previous' | 'year-over-year' | 'custom';
  customRange?: DateRange;
}

interface TimeRangeSelectorProps {
  onRangeChange: (range: { start: string; end: string; comparison?: Comparison; isSingleDay?: boolean }) => void;
  allowComparison?: boolean;
}

const presetOptions = [
  { key: 'today' as const, label: '今天' },
  { key: '7d' as const, label: '最近 7 天' },
  { key: '30d' as const, label: '最近 30 天' },
  { key: '90d' as const, label: '最近 90 天' },
  { key: '180d' as const, label: '最近 180 天' },
  { key: '365d' as const, label: '最近 365 天' },
  { key: 'custom' as const, label: '自定义' },
];

export function getDateRange(preset: PresetRange): DateRange {
  const end = getBeijingDate();
  if (preset === 'today') {
    return { start: end, end, isSingleDay: true };
  }
  const days = preset === 'custom' ? 30 : Number.parseInt(preset, 10);
  return { start: shiftDate(end, 1 - days), end };
}

export function getComparisonRange(range: DateRange, mode: Comparison['mode']): DateRange | null {
  if (!createCustomDateRange(range.start, range.end)) return null;
  if (mode === 'previous') {
    const start = new Date(`${range.start}T00:00:00Z`);
    const end = new Date(`${range.end}T00:00:00Z`);
    const diff = end.getTime() - start.getTime();
    
    const prevEnd = new Date(start);
    prevEnd.setUTCDate(prevEnd.getUTCDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setTime(prevEnd.getTime() - diff);
    
    return {
      start: prevStart.toISOString().split('T')[0],
      end: prevEnd.toISOString().split('T')[0]
    };
  }
  
  if (mode === 'year-over-year') {
    const shiftYear = (iso: string) => {
      const [y, m, d] = iso.split('-').map(Number);
      const targetYear = y - 1;
      const lastDay = new Date(Date.UTC(targetYear, m, 0)).getUTCDate();
      const clampedDay = Math.min(d, lastDay);
      return `${String(targetYear).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
    };
    return {
      start: shiftYear(range.start),
      end: shiftYear(range.end)
    };
  }
  
  return null;
}

export function createCustomDateRange(start: string, end: string): DateRange | null {
  if (!isArticleDate(start) || !isArticleDate(end) || start > end) return null;
  return { start, end, isSingleDay: start === end };
}

export function TimeRangeSelector({ onRangeChange, allowComparison = true }: TimeRangeSelectorProps) {
  const [preset, setPreset] = useState<PresetRange>('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [comparisonEnabled, setComparisonEnabled] = useState(false);
  const [comparisonMode, setComparisonMode] = useState<Comparison['mode']>('previous');
  const validCustomRange = createCustomDateRange(customStart, customEnd);

  const handlePresetChange = (newPreset: PresetRange) => {
    setPreset(newPreset);
    
    if (newPreset === 'custom') {
      if (validCustomRange) {
        const comparison = comparisonEnabled
          ? { enabled: true, mode: comparisonMode, customRange: getComparisonRange(validCustomRange, comparisonMode) ?? undefined }
          : undefined;
        onRangeChange({ ...validCustomRange, comparison });
      }
      return;
    }
    
    const range = getDateRange(newPreset);
    const comparison = comparisonEnabled 
      ? { enabled: true, mode: comparisonMode, customRange: getComparisonRange(range, comparisonMode) ?? undefined }
      : undefined;
    
    onRangeChange({ ...range, comparison });
  };

  const handleCustomDateChange = (nextStart: string, nextEnd: string) => {
    const range = createCustomDateRange(nextStart, nextEnd);
    if (range) {
      const comparison = comparisonEnabled 
        ? { enabled: true, mode: comparisonMode, customRange: getComparisonRange(range, comparisonMode) ?? undefined }
        : undefined;
      
      onRangeChange({ ...range, comparison });
    }
  };

  const handleComparisonChange = () => {
    const newEnabled = !comparisonEnabled;
    if (newEnabled && preset === 'custom' && !validCustomRange) return;
    setComparisonEnabled(newEnabled);
    
    const range = preset === 'custom' 
      ? (validCustomRange ?? getDateRange('today'))
      : getDateRange(preset);
    if (preset === 'custom' && !validCustomRange) {
      onRangeChange({ ...range, comparison: undefined });
      return;
    }
    
    const comparison = newEnabled 
      ? { enabled: true, mode: comparisonMode, customRange: getComparisonRange(range, comparisonMode) ?? undefined }
      : undefined;
    
    onRangeChange({ ...range, comparison });
  };

  const handleComparisonModeChange = (mode: Comparison['mode']) => {
    setComparisonMode(mode);
    
    if (comparisonEnabled && (preset !== 'custom' || validCustomRange)) {
      const range = preset === 'custom' ? validCustomRange! : getDateRange(preset);
      const comparison = { enabled: true, mode, customRange: getComparisonRange(range, mode) ?? undefined };
      onRangeChange({ ...range, comparison });
    }
  };

  return (
    <div className="bg-slate-800/50 rounded-xl p-4 border border-slate-700/50">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-slate-300">时间范围:</span>
          <div className="flex flex-wrap bg-slate-900/80 rounded-lg p-1">
            {presetOptions.map(opt => (
              <button
                key={opt.key}
                aria-pressed={preset === opt.key}
                onClick={() => handlePresetChange(opt.key)}
                className={`whitespace-nowrap px-3 py-1 text-sm rounded-md transition-colors ${
                  preset === opt.key
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={customStart}
              onChange={(e) => {
                const nextStart = e.target.value;
                setCustomStart(nextStart);
                handleCustomDateChange(nextStart, customEnd);
              }}
              className="px-3 py-1 bg-slate-900 border border-slate-600 rounded-lg text-sm text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
            <span className="text-slate-500">至</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => {
                const nextEnd = e.target.value;
                setCustomEnd(nextEnd);
                handleCustomDateChange(customStart, nextEnd);
              }}
              className="px-3 py-1 bg-slate-900 border border-slate-600 rounded-lg text-sm text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
          </div>
        )}

        {allowComparison && <div className="flex items-center gap-3 border-l border-slate-600 pl-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={comparisonEnabled}
              disabled={preset === 'custom' && !validCustomRange && !comparisonEnabled}
              onChange={handleComparisonChange}
              className="w-4 h-4 text-indigo-600 rounded border-slate-600 bg-slate-900 focus:ring-indigo-500"
            />
            <span className="text-sm font-medium text-slate-300">开启对比</span>
          </label>

          {comparisonEnabled && (
            <div className="flex bg-slate-900/80 rounded-lg p-1">
              <button
                onClick={() => handleComparisonModeChange('previous')}
                className={`px-3 py-1 text-sm rounded-md transition-colors ${
                  comparisonMode === 'previous'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                vs 上期
              </button>
              <button
                onClick={() => handleComparisonModeChange('year-over-year')}
                className={`px-3 py-1 text-sm rounded-md transition-colors ${
                  comparisonMode === 'year-over-year'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                vs 去年同期
              </button>
            </div>
          )}
        </div>}
      </div>

      {preset === 'custom' && customStart && customEnd && !validCustomRange && (
        <p role="alert" className="mt-2 text-sm text-red-400">开始日期不能晚于结束日期</p>
      )}

      {allowComparison && comparisonEnabled && (preset !== 'custom' || validCustomRange) && (
        <div className="mt-3 text-sm text-slate-400">
          对比时间段: 
          {(() => {
            const range = preset === 'custom' ? validCustomRange! : getDateRange(preset);
            const comp = getComparisonRange(range, comparisonMode);
            return comp ? ` ${comp.start} ~ ${comp.end}` : '';
          })()}
        </div>
      )}
    </div>
  );
}

export type { DateRange, Comparison };
