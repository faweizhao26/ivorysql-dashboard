'use client';

import { useCallback, useEffect, useState } from 'react';
import { getBeijingDate } from '@/lib/date';
import { getManualSelection, isDataCategory, MAX_STATS_VALUE, metricsByCategory, platforms } from '@/lib/manual-data';

interface DataEntry {
  id?: number;
  date: string;
  category: string;
  platform?: string;
  metric: string;
  value: number;
  notes?: string;
}

function formatRecordLabels(record: DataEntry): { platformLabel: string; metricLabel: string } {
  const category = isDataCategory(record.category) ? record.category : null;
  let platformKey = record.platform || '';
  let metricKey = record.metric || '';
  if (category === 'activity' && !platformKey && metricKey.includes('_')) {
    const idx = metricKey.indexOf('_');
    platformKey = metricKey.slice(0, idx);
    metricKey = metricKey.slice(idx + 1);
  }
  const platformLabel = category
    ? (platforms[category].find(p => p.value === platformKey)?.label || platformKey || record.category)
    : (platformKey || record.category);
  const metricLabel = category
    ? (metricsByCategory[category].find(m => m.value === metricKey)?.label || metricKey)
    : metricKey;
  return { platformLabel, metricLabel };
}

export default function ManualDataSection({ onDataChange }: { onDataChange?: () => void } = {}) {
  const [selection, setSelection] = useState(() => getManualSelection('social'));
  const { category, platform, metric } = selection;
  const [date, setDate] = useState(getBeijingDate);
  const [value, setValue] = useState('');
  const [notes, setNotes] = useState('');
  const [records, setRecords] = useState<DataEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchRecords = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch(`/api/manual?category=${category}`, { signal });
      if (!res.ok) throw new Error('Failed to fetch');
      const data = await res.json();
      if (!signal?.aborted) setRecords(data);
    } catch (err) {
      if (!signal?.aborted) console.error(err);
    }
  }, [category]);

  useEffect(() => {
    const controller = new AbortController();
    fetchRecords(controller.signal);
    return () => controller.abort();
  }, [fetchRecords]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      const res = await fetch('/api/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date,
          category,
          platform,
          metric,
          value: Number(value),
          notes
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || '保存失败，请重试');
      }

      setMessage({ type: 'success', text: '数据保存成功！' });
      setValue('');
      setNotes('');
      fetchRecords();
      onDataChange?.();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : '保存失败，请重试' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-slate-900/50 rounded-xl p-4 border border-slate-700">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">录入新数据</h2>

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
              <label className="block text-sm font-medium text-slate-300 mb-1">数据类型</label>
              <select
                value={category}
                onChange={(e) => {
                  if (isDataCategory(e.target.value)) setSelection(getManualSelection(e.target.value));
                }}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              >
                <option value="social">社交媒体</option>
                <option value="article">内容平台</option>
                <option value="activity">活动数据</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">平台</label>
              <select
                value={platform}
                onChange={(e) => setSelection({ ...selection, platform: e.target.value })}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              >
                {(platforms[category] || []).map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">指标</label>
              <select
                value={metric}
                onChange={(e) => setSelection({ ...selection, metric: e.target.value })}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              >
                {(metricsByCategory[category] || []).map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">日期</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">数值</label>
              <input
                type="number"
                min={0}
                step={1}
                max={category === 'activity' ? Number.MAX_SAFE_INTEGER : MAX_STATS_VALUE}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="输入数值"
                required
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-300 mb-1">备注</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={category === 'activity' ? '可选备注' : '仅活动数据保存备注'}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? '保存中...' : '保存数据'}
          </button>
        </form>
      </div>

      <div className="bg-slate-900/50 rounded-xl p-4 border border-slate-700">
        <h2 className="text-lg font-semibold text-slate-100 mb-4">最近录入数据</h2>

        {records.length === 0 ? (
          <div className="text-slate-500 text-center py-8">暂无数据</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="text-left py-2 px-3 font-medium text-slate-400">日期</th>
                  <th className="text-left py-2 px-3 font-medium text-slate-400">平台</th>
                  <th className="text-left py-2 px-3 font-medium text-slate-400">指标</th>
                  <th className="text-right py-2 px-3 font-medium text-slate-400">数值</th>
                  <th className="text-left py-2 px-3 font-medium text-slate-400">备注</th>
                </tr>
              </thead>
              <tbody>
                {records.slice(0, 20).map((record, index) => {
                  const { platformLabel, metricLabel } = formatRecordLabels(record);
                  return (
                    <tr key={record.id ?? `${record.date}-${record.platform || record.category}-${record.metric}-${index}`} className="border-b border-slate-700/50">
                      <td className="py-2 px-3 text-slate-300">{record.date}</td>
                      <td className="py-2 px-3 text-slate-300">{platformLabel}</td>
                      <td className="py-2 px-3 text-slate-300">{metricLabel}</td>
                      <td className="py-2 px-3 text-right font-medium text-slate-200">{record.value.toLocaleString()}</td>
                      <td className="py-2 px-3 text-slate-500">{record.notes || '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
