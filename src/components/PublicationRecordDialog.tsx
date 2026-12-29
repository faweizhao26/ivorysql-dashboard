'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ARTICLE_CATEGORIES, ARTICLE_SOURCES } from '@/lib/article-taxonomy';
import { getBeijingDate } from '@/lib/date';
import { publicationChannels, type PublicationPlan, type PublicationRecord } from '@/lib/publication';

interface Props {
  items: PublicationRecord[];
  remove?: boolean;
  plans: PublicationPlan[];
  platformName: (key: string) => string;
  onClose: () => void;
  onSaved: (date?: string, platform?: string) => void;
}

const mixed = '__different__';
function shared(items: PublicationRecord[], key: keyof PublicationRecord) {
  return items.every(item => item[key] === items[0][key]) ? String(items[0][key] ?? '') : mixed;
}

export function PublicationRecordDialog({ items, remove, plans, platformName, onClose, onSaved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const first = items[0];
  const batch = items.length > 1;
  const [platform, setPlatform] = useState(first.platform);
  const [independent, setIndependent] = useState(!!first.independent_article);
  const [urls, setUrls] = useState(() => items.map(item => item.url ?? ''));
  const [changes, setChanges] = useState<Record<string, string>>({});
  const initial = {
    title: shared(items, 'title'), date: shared(items, 'date'), planId: shared(items, 'planId'),
    content_category: shared(items, 'content_category'), content_source: shared(items, 'content_source'),
  };
  function field(key: keyof typeof initial) {
    const value = changes[key] ?? initial[key];
    return {
      value: value === mixed && (key === 'date' || key === 'title') ? '' : value,
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const next = { ...changes, [key]: event.target.value };
        const keepDifferent = initial[key] === mixed && (key === 'date' || key === 'title') && !next[key];
        if (next[key] === initial[key] || keepDifferent) delete next[key];
        setChanges(next);
      },
    };
  }
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  const edits: Record<string, string | boolean | null> = { ...changes };
  if (!batch && platform !== 'wechat' && independent !== !!first.independent_article)
    edits.independent_article = independent;
  if (edits.planId === '') edits.planId = null;
  if (platform !== first.platform) edits.platform = platform;
  const entries = items.map(({ id, revision, url }, index) => ({
    id, revision, ...(urls[index].trim() !== (url ?? '') ? { url: urls[index].trim() } : {}),
  })).filter(item => Object.keys(edits).length || item.url !== undefined);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || (!remove && !entries.length)) return;
    setError('');
    setBusy(true);
    try {
      const response = await fetch('/api/content/calendar/records', {
        method: remove ? 'DELETE' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(remove ? { id: first.id, revision: first.revision } : { entries, changes: edits }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || '保存失败，请重试');
      onSaved(changes.date, platform !== first.platform ? platform : undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败，请重试');
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="event-drawer event-editor" aria-labelledby="publication-edit-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="event-editor-header">
      <h2 id="publication-edit-title">{remove ? '删除发布记录' : batch ? '批量修改发布记录（' + items.length + '）' : '编辑发布记录'}</h2>
      <button type="button" className="event-icon" aria-label="关闭" disabled={busy} onClick={onClose}><X size={17} /></button>
    </header>
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="min-w-0">
        {remove ? <div className="mb-6 space-y-3">
          <p className="event-muted">{first.date} · {platformName(first.platform)}</p>
          <p className="font-medium [overflow-wrap:anywhere]">{first.title}</p>
          <p>该渠道的文章记录和阅读数据{first.views != null ? '（' + first.views.toLocaleString() + ' 次阅读）' : ''}将一并删除，无法撤销。其他渠道和原排期不受影响。</p>
        </div> : <>
          <div className="event-fields">
            <label className="event-field event-full">实际文章标题
              <input {...field('title')} maxLength={200} required={initial.title !== mixed}
                placeholder={initial.title === mixed ? '标题不同，留空保留各自标题' : '填写实际文章标题'} />
            </label>
            <label className="event-field">实际发布日期{initial.date === mixed && '（留空不变）'}
              <input type="date" {...field('date')} max={getBeijingDate()} required={initial.date !== mixed} />
            </label>
            {!batch && <label className="event-field">发布渠道
              <select value={platform} onChange={event => setPlatform(event.target.value)}>
                {!publicationChannels.some(p => p.key === first.platform) && <option value={first.platform}>{platformName(first.platform)}</option>}
                {publicationChannels.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}
              </select>
            </label>}
            <label className={'event-field' + (batch ? '' : ' event-full')}>关联排期
              <select {...field('planId')}>
                {initial.planId === mixed && <option value={mixed}>保留各自排期</option>}
                <option value="">独立登记（不关联排期）</option>
                {initial.planId && initial.planId !== mixed && !plans.some(p => String(p.id) === initial.planId) &&
                  <option value={initial.planId}>{first.plan_title}</option>}
                {plans.map(p => <option key={p.id} value={p.id}>{p.planned_date || '待排期'} · {p.title}</option>)}
              </select>
            </label>
            {(['content_category', 'content_source'] as const).map(key => {
              const options: readonly string[] = key === 'content_category' ? ARTICLE_CATEGORIES : ARTICLE_SOURCES;
              return <label key={key} className="event-field">{key === 'content_category' ? '内容分类' : '内容来源'}
                <select {...field(key)}>
                  {initial[key] === mixed && <option value={mixed}>保留各自设置</option>}
                  <option value="">未设置</option>
                  {initial[key] && initial[key] !== mixed && !options.includes(initial[key]) && <option>{initial[key]}</option>}
                  {options.map(value => <option key={value}>{value}</option>)}
                </select>
              </label>;
            })}
          </div>
          {!batch && platform !== 'wechat' && (
            <label className="event-check mb-4">
              <input type="checkbox" checked={independent} onChange={e => setIndependent(e.target.checked)} />
              未发公众号的独立稿（同一篇只标记一个渠道）
            </label>
          )}
          <div className="mb-5 space-y-3">
            {items.map((item, index) => <label key={item.id} className="event-field">
              {batch ? <span className="[overflow-wrap:anywhere]">{platformName(item.platform)} · {item.date} · {item.title}</span> : '文章链接'}
              <input type="url" required={!!item.url} value={urls[index]} placeholder="https://"
                onChange={e => setUrls(urls.map((url, i) => i === index ? e.target.value : url))} />
            </label>)}
          </div>
        </>}
        <div className="sticky bottom-0 bg-[var(--card-bg)] py-3">
          {error && <p className="event-error mb-3" role="alert">{error}</p>}
          <div className="event-inline justify-end">
            <button type="button" className="event-button" onClick={onClose}>取消</button>
            <button type="submit" className="event-button event-primary" style={remove ? { background: 'var(--accent-red)' } : undefined}
              disabled={!remove && !entries.length}>
              {busy ? '处理中…' : remove ? '确认删除' : batch ? '保存修改（' + entries.length + '）' : '保存修改'}
            </button>
          </div>
        </div>
      </fieldset>
    </form>
  </dialog>;
}
