'use client';

import { useEffect, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { groupPublications, linkPromotion, promotionKey, promotionUrl } from '@/lib/event-promotions';
import { MAX_PROMOTIONS, type EventPromotion } from '@/lib/event-workspace';
import { getPlatformLabel } from '@/lib/platform-labels';
import type { PublicationRecord } from '@/lib/publication';

interface Props {
  kind: EventPromotion['kind'];
  month: string;
  existing: EventPromotion[];
  onAdd: (items: EventPromotion[]) => void;
  onClose: () => void;
}

export function PromotionPicker({ kind, month, existing, onAdd, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [period, setPeriod] = useState(month);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<PublicationRecord[]>([]);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ query: string; records: PublicationRecord[]; truncated?: boolean; error?: string }>();
  const keyword = search.trim();
  const query = new URLSearchParams(keyword ? { search: keyword } : { month: period }).toString();
  const current = result?.query === query ? result : null;
  const capacity = MAX_PROMOTIONS - existing.length;
  const groups = groupPublications(current?.records ?? []);
  const existingKeys = new Set(existing.map(p => promotionKey(p.url, p.articleId)));
  const linked = (row: PublicationRecord) => existingKeys.has(promotionKey(row.url, row.id)) || existing.some(p => p.articleId === row.id);
  const checked = (row: PublicationRecord) => selected.some(item => item.id === row.id);
  const selectedKeys = new Set(selected.map(r => promotionKey(r.url, r.id)));
  const duplicate = (row: PublicationRecord) => !checked(row) && selectedKeys.has(promotionKey(row.url, row.id));

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/content/calendar/records?' + query, {
          signal: controller.signal, cache: 'no-store',
        });
        const data = await response.json();
        if (!response.ok || !Array.isArray(data.records)) throw new Error(data.error || '加载发布记录失败');
        if (!controller.signal.aborted) setResult({ query, records: data.records, truncated: data.truncated });
      } catch (e) {
        if (!controller.signal.aborted) setResult({ query, records: [], error: e instanceof Error ? e.message : '加载失败' });
      }
    }, keyword ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, retry, keyword]);

  function toggle(rows: PublicationRecord[], remove: boolean) {
    if (remove) {
      const ids = new Set(rows.map(r => r.id));
      setSelected(selected.filter(item => !ids.has(item.id)));
      return;
    }
    const next = [...selected];
    for (const row of rows) {
      if (!linked(row) && !checked(row) && !duplicate(row)) next.push(row);
    }
    setSelected(next);
  }

  return <dialog ref={ref} className="promotion-picker" aria-labelledby="promotion-picker-title"
    onCancel={event => { event.stopPropagation(); event.preventDefault(); onClose(); }}
    onKeyDown={event => { if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault(); }}>
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold" id="promotion-picker-title">{kind === 'preview' ? '关联活动预告' : '关联活动总结'}</h2>
      <button type="button" className="event-icon" aria-label="关闭文章选择" onClick={onClose}><X size={17} /></button>
    </div>
    <div className="event-inline">
      <input type="search" className="flex-1" aria-label="搜索发布记录" placeholder="跨月搜索标题或链接"
        maxLength={200} value={search} onChange={event => setSearch(event.target.value)} />
      {keyword ? <button type="button" className="event-button" onClick={() => setSearch('')}>返回按月查看</button>
        : <input type="month" aria-label="文章发布月份" value={period}
          onChange={event => { if (event.target.value) setPeriod(event.target.value); }} />}
    </div>
    <div key={query} className="min-h-0 overflow-y-auto overscroll-contain">
      {!current ? <p className="event-empty" role="status">正在加载发布记录…</p>
        : current.error ? <p role="alert" className="event-error">{current.error} <button type="button" onClick={() => {
          setResult(undefined); setRetry(n => n + 1);
        }}>重试</button></p>
        : !groups.length ? <p className="event-empty">{keyword ? '没有匹配的发布记录' : '该月暂无发布记录'}</p>
        : groups.map(group => {
          const available = group.filter(r => !linked(r) && !duplicate(r));
          const all = available.length > 0 && available.every(checked);
          const title = group[0].title;
          return <div key={group[0].id} className="border-b border-[var(--card-border)] py-3">
            <div className="flex items-start justify-between gap-2">
              <strong className="font-medium [overflow-wrap:anywhere]">{title}</strong>
              {group.length > 1 && !!available.length && <button className="event-text-button shrink-0" type="button"
                onClick={() => toggle(available, all)}>{all ? '取消全选' : '全选渠道'}</button>}
            </div>
            {group.map(row => {
              const href = promotionUrl(row.url);
              const used = linked(row);
              const blocked = duplicate(row);
              return <div key={row.id} className="flex items-center gap-2">
                <label className="event-check min-w-0 flex-1">
                  <input type="checkbox" checked={used || checked(row)}
                    disabled={used || !!blocked || (!checked(row) && selected.length >= capacity)}
                    onChange={() => toggle([row], checked(row))} />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    {getPlatformLabel(row.platform)} <span className="event-muted">{row.date}</span>
                    {row.title !== title && <small>{row.title}</small>}
                  </span>
                  <span className="event-muted">{used ? '已关联' : blocked ? '同链接已选' : row.views == null ? '待补录' : row.views.toLocaleString() + ' 阅读'}</span>
                </label>
                {href && <a className="event-icon" href={href} target="_blank" rel="noopener noreferrer"
                  title="查看原文" aria-label={'查看原文 ' + getPlatformLabel(row.platform)}><ExternalLink size={14} /></a>}
              </div>;
            })}
          </div>;
        })}
      {current?.truncated && <p className="event-muted">仅显示最近 300 条匹配记录，请缩小搜索范围。</p>}
    </div>
    <div className="event-inline justify-between">
      {selected.length > capacity ? <span className="event-error" role="alert">最多还能关联 {capacity} 条</span>
        : <span className="event-muted">已选 {selected.length} 条发布记录</span>}
      <div className="event-inline">
        <button type="button" className="event-button" onClick={onClose}>取消</button>
        <button type="button" className="event-button event-primary" disabled={!selected.length || selected.length > capacity}
          onClick={() => onAdd(selected.map(row => linkPromotion({ id: crypto.randomUUID(), kind }, row)))}>确认关联</button>
      </div>
    </div>
  </dialog>;
}
