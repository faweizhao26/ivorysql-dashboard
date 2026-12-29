'use client';

import { useEffect, useState } from 'react';
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, parseISO, startOfWeek } from 'date-fns';
import { CalendarPlus, ChevronLeft, ChevronRight, Download, FilePlus2 } from 'lucide-react';
import { publicationChannels, type PublicationPlan } from '@/lib/publication';
import { ARTICLE_CATEGORIES, ARTICLE_SOURCES } from '@/lib/article-taxonomy';
import { getBeijingDate } from '@/lib/date';
import { PublicationRecords } from './PublicationRecords';

const endpoint = '/api/content/calendar';
const blank = (): PublicationPlan => ({ id: 0, title: '', planned_date: null, channels: ['wechat', 'official'] });
const allChannelKeys = publicationChannels.map(c => c.key);
const channelPresets = [
  { label: '仅主渠道', channels: blank().channels },
  { label: '全渠道', channels: allChannelKeys },
  { label: 'PG 日报', channels: ['wechat', 'csdn', 'modb', 'oschina', 'sf', 'itpub'] },
];

async function request(method = 'GET', body?: object, search = '') {
  const r = await fetch(endpoint + search, {
    method,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || '请求失败');
  return data;
}

export function PublicationCalendar() {
  const today = getBeijingDate();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [plans, setPlans] = useState<PublicationPlan[]>([]);
  const [mode, setMode] = useState<'calendar' | 'edit' | 'register'>('calendar');
  const [recordsMonth, setRecordsMonth] = useState(today.slice(0, 7));
  const [recordsVersion, setRecordsVersion] = useState(0);
  const [draft, setDraft] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [reload, setReload] = useState(0);

  // Multi-channel batch registration state
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [title, setTitle] = useState('');
  const [regDate, setRegDate] = useState(today);
  const [contentCategory, setContentCategory] = useState('');
  const [contentSource, setContentSource] = useState('');
  const [visibleChannels, setVisibleChannels] = useState<string[]>(allChannelKeys);
  const [channelUrls, setChannelUrls] = useState<Record<string, string>>({});
  const [independent, setIndependent] = useState(false);
  const [receipt, setReceipt] = useState<{ date: string; platforms: string[] } | null>(null);

  const [allYears, setAllYears] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function downloadCsv() {
    if (exporting) return;
    const sheet = mode === 'register' ? 'actual' : 'plan';
    const scope = allYears ? '历年' : (mode === 'register' ? recordsMonth : month).slice(0, 4);
    const params = new URLSearchParams({ sheet });
    if (!allYears) params.set('year', scope);
    setExporting(true);
    setError('');
    try {
      const res = await fetch(endpoint + '/export?' + params, { cache: 'no-store' });
      if (!res.ok || !res.headers.get('content-type')?.startsWith('text/csv'))
        throw new Error('导出失败，请检查登录状态后重试');
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = scope + ' IvorySQL 内容' + (sheet === 'plan' ? '发布排期' : '实际发布') + '.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setError(e instanceof Error ? e.message : '导出失败');
    } finally {
      setExporting(false);
    }
  }

  useEffect(() => {
    let live = true;
    request()
      .then(rows => {
        if (live) {
          setPlans(rows);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (live) setError('排期加载失败，请重试');
      });
    return () => {
      live = false;
    };
  }, [reload]);

  const first = parseISO(month + '-01');
  const days = eachDayOfInterval({
    start: startOfWeek(first, { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(first), { weekStartsOn: 1 }),
  });
  const monthly = plans.filter(p => p.planned_date?.startsWith(month));

  function change(next: typeof mode) {
    setMode(next);
    setError('');
    setReceipt(null);
  }
  function edit(p: PublicationPlan) {
    setDraft(p);
    change('edit');
  }
  function openRegister() {
    setSelectedPlanId('');
    setTitle('');
    setRegDate(today);
    setContentCategory('');
    setContentSource('');
    setVisibleChannels(allChannelKeys);
    setChannelUrls({});
    setIndependent(false);
    change('register');
  }
  function entry(p: PublicationPlan) {
    return (
      <button key={p.id} className="event-calendar-item block w-full text-left" onClick={() => edit(p)}>
        {p.title}
        <small>
          {p.channels.length === publicationChannels.length
            ? '全渠道'
            : publicationChannels
                .filter(c => p.channels.includes(c.key))
                .map(c => c.name)
                .join(' · ')}
        </small>
      </button>
    );
  }
  async function save(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    setReceipt(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
    } finally {
      setBusy(false);
    }
  }
  function refresh() {
    setLoaded(false);
    setReload(i => i + 1);
  }

  const filledEntries = publicationChannels
    .filter(c => visibleChannels.includes(c.key) && (channelUrls[c.key] || '').trim() !== '')
    .map(c => ({ platform: c.key, url: channelUrls[c.key].trim() }));
  const canCountSeparately = filledEntries.length > 0 && !filledEntries.some(e => e.platform === 'wechat');

  function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(async () => {
      const res = await request('POST', {
        action: 'register',
        planId: selectedPlanId || null,
        date: regDate,
        title,
        content_category: contentCategory || null,
        content_source: contentSource || null,
        entries: filledEntries,
        independent_article: canCountSeparately && independent,
      });
      const registeredPlatforms: string[] = Array.isArray(res.platforms)
        ? res.platforms
        : filledEntries.map(e => e.platform);
      setReceipt({ date: regDate, platforms: registeredPlatforms });
      setRecordsMonth(regDate.slice(0, 7));
      setRecordsVersion(version => version + 1);
      setChannelUrls({});
      setIndependent(false);
    });
  }

  const linkedPlan = selectedPlanId ? plans.find(p => p.id === Number(selectedPlanId)) : null;

  return (
    <section className="event-workspace">
      <header className="event-heading">
        <h1>
          {mode === 'register'
            ? '发布登记'
            : mode === 'edit'
              ? draft.id
                ? '编辑排期'
                : '新增排期'
              : '内容发布日历'}
        </h1>
        <div className="event-inline">
          {mode !== 'edit' && (
            <>
              <select
                aria-label="导出范围"
                value={allYears ? 'all' : 'year'}
                onChange={e => setAllYears(e.target.value === 'all')}
              >
                <option value="year">{(mode === 'register' ? recordsMonth : month).slice(0, 4)} 年</option>
                <option value="all">{mode === 'calendar' ? '全部年份（含待排期）' : '全部年份'}</option>
              </select>
              <button type="button" className="event-button" disabled={exporting} onClick={downloadCsv}>
                <Download size={16} />
                {exporting ? '导出中…' : mode === 'register' ? '导出实际发布 CSV' : '导出排期 CSV'}
              </button>
            </>
          )}
          {mode === 'calendar' ? (
            <>
              <button className="event-button" onClick={openRegister}>
                <FilePlus2 size={16} />
                发布登记
              </button>
              <button className="event-button event-primary" onClick={() => edit(blank())}>
                <CalendarPlus size={16} />
                新增排期
              </button>
            </>
          ) : (
            <button className="event-button" disabled={busy} onClick={() => change('calendar')}>
              返回日历
            </button>
          )}
        </div>
      </header>

      {error && (
        <p role="alert" className="event-error">
          {error}{' '}
          {!loaded && (
            <button
              onClick={() => {
                setError('');
                refresh();
              }}
            >
              重试
            </button>
          )}
        </p>
      )}

      {mode === 'calendar' && (
        <>
          <div className="event-toolbar">
            <div className="event-inline">
              <button
                className="event-icon"
                aria-label="上个月"
                onClick={() => setMonth(format(addMonths(first, -1), 'yyyy-MM'))}
              >
                <ChevronLeft />
              </button>
              <h2>{format(first, 'yyyy 年 M 月')}</h2>
              <button
                className="event-icon"
                aria-label="下个月"
                onClick={() => setMonth(format(addMonths(first, 1), 'yyyy-MM'))}
              >
                <ChevronRight />
              </button>
            </div>
            <small>{loaded ? '本月计划 ' + monthly.length + ' 篇' : '加载中…'}</small>
          </div>
          <div className="event-month-calendar">
            <div className="event-week">
              {Array.from('一二三四五六日', s => (
                <span key={s}>周{s}</span>
              ))}
            </div>
            <div className="event-month-grid">
              {days.map(day => {
                const d = format(day, 'yyyy-MM-dd');
                return (
                  <div key={d} className={'event-day ' + (d.startsWith(month) ? '' : 'event-outside')}>
                    <button
                      className="event-day-number"
                      aria-label={d + ' 新增排期'}
                      onClick={() => edit({ ...blank(), planned_date: d })}
                    >
                      {day.getDate()}
                    </button>
                    {plans.filter(p => p.planned_date === d).map(entry)}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="event-mobile-agenda">
            {monthly.length ? (
              [...monthly].reverse().map(p => (
                <div key={p.id}>
                  <small>{p.planned_date}</small>
                  {entry(p)}
                </div>
              ))
            ) : (
              <p className="event-muted">本月暂无排期</p>
            )}
          </div>
          <div className="event-band">
            <h3>待排期选题</h3>
            {plans.some(p => !p.planned_date) ? (
              plans.filter(p => !p.planned_date).map(entry)
            ) : (
              <p className="event-muted">暂无待排期选题</p>
            )}
          </div>
        </>
      )}

      {mode === 'edit' && (
        <form
          onSubmit={e => {
            e.preventDefault();
            void save(async () => {
              await request('POST', { ...draft, id: draft.id || null, action: 'plan' });
              if (draft.planned_date) setMonth(draft.planned_date.slice(0, 7));
              change('calendar');
              refresh();
            });
          }}
        >
          <fieldset disabled={busy}>
            <div className="event-fields">
              <label className="event-field">
                选题标题
                <input
                  required
                  maxLength={200}
                  value={draft.title}
                  onChange={e => setDraft({ ...draft, title: e.target.value })}
                />
              </label>
              <label className="event-field">
                计划日期（可留空）
                <input
                  type="date"
                  value={draft.planned_date || ''}
                  onChange={e => setDraft({ ...draft, planned_date: e.target.value || null })}
                />
              </label>
            </div>
            <h3>计划发布渠道</h3>
            <div className="event-inline">
              {channelPresets.map(({ label, channels }) => (
                <button
                  key={label}
                  type="button"
                  className="event-button"
                  aria-pressed={
                    draft.channels.length === channels.length && channels.every(key => draft.channels.includes(key))
                  }
                  onClick={() => setDraft({ ...draft, channels: [...channels] })}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="event-inline">
              {publicationChannels.map(c => (
                <label className="event-check" key={c.key}>
                  <input
                    type="checkbox"
                    checked={draft.channels.includes(c.key)}
                    onChange={e =>
                      setDraft({
                        ...draft,
                        channels: e.target.checked
                          ? [...draft.channels, c.key]
                          : draft.channels.filter(k => k !== c.key),
                      })
                    }
                  />
                  {c.name}
                </label>
              ))}
            </div>
            <div className="event-inline">
              <button className="event-button event-primary" disabled={!draft.channels.length}>
                保存排期
              </button>
              {!!draft.id && (
                <button
                  className="event-button"
                  type="button"
                  onClick={() => {
                    if (confirm('取消此排期？已发布的文章不受影响。'))
                      void save(async () => {
                        await request('DELETE', undefined, '?id=' + draft.id);
                        change('calendar');
                        refresh();
                      });
                  }}
                >
                  取消排期
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}

      {mode === 'register' && (
        <>
          <form onSubmit={register}>
            <fieldset disabled={busy} className="space-y-4">
              <div className="event-fields">
                <label className="event-field">
                  关联排期（可选）
                  <select
                    value={selectedPlanId}
                    onChange={e => {
                      const nextId = e.target.value;
                      setSelectedPlanId(nextId);
                      setIndependent(false);
                      const p = plans.find(plan => plan.id === Number(nextId));
                      if (p) {
                        setTitle(p.title);
                        if (p.planned_date && p.planned_date <= today) setRegDate(p.planned_date);
                        setVisibleChannels(p.channels.length ? p.channels : allChannelKeys);
                      } else {
                        setVisibleChannels(allChannelKeys);
                      }
                    }}
                  >
                    <option value="">独立登记（不关联排期）</option>
                    {plans.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.planned_date || '待排期'} · {p.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="event-field">
                  实际发布日期
                  <input
                    type="date"
                    value={regDate}
                    max={today}
                    required
                    onChange={e => setRegDate(e.target.value)}
                  />
                </label>

                <label className="event-field event-full">
                  实际文章标题
                  <input
                    required
                    maxLength={200}
                    value={title}
                    placeholder="填写发布标题（一次填写同步应用到下方各已填链接渠道）"
                    onChange={e => setTitle(e.target.value)}
                  />
                </label>

                <label className="event-field">
                  内容分类（可选，同步带入各渠道）
                  <select value={contentCategory} onChange={e => setContentCategory(e.target.value)}>
                    <option value="">-- 不设置 --</option>
                    {ARTICLE_CATEGORIES.map(item => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="event-field">
                  内容来源（可选，同步带入各渠道）
                  <select value={contentSource} onChange={e => setContentSource(e.target.value)}>
                    <option value="">-- 不设置 --</option>
                    {ARTICLE_SOURCES.map(item => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div>
                    <h3 className="text-sm font-semibold">各渠道实际发布链接</h3>
                    <small>已发布哪个平台就填哪个链接，未发布的留空即可，支持一次提交多个渠道。</small>
                  </div>
                  <div className="event-inline">
                    {linkedPlan && (
                      <button
                        type="button"
                        className="event-button"
                        aria-pressed={
                          visibleChannels.length === linkedPlan.channels.length &&
                          linkedPlan.channels.every(k => visibleChannels.includes(k))
                        }
                        onClick={() => setVisibleChannels([...linkedPlan.channels])}
                      >
                        仅排期渠道（{linkedPlan.channels.length}）
                      </button>
                    )}
                    {channelPresets.map(({ label, channels }) => (
                      <button
                        key={label}
                        type="button"
                        className="event-button"
                        aria-pressed={
                          visibleChannels.length === channels.length &&
                          channels.every(k => visibleChannels.includes(k))
                        }
                        onClick={() => setVisibleChannels([...channels])}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="event-fields">
                  {publicationChannels
                    .filter(c => visibleChannels.includes(c.key))
                    .map(c => (
                      <label key={c.key} className="event-field">
                        <span>{c.name}</span>
                        <input
                          type="url"
                          value={channelUrls[c.key] || ''}
                          placeholder={`https://...（${c.name}文章链接，未发留空）`}
                          onChange={e =>
                            setChannelUrls(prev => ({
                              ...prev,
                              [c.key]: e.target.value,
                            }))
                          }
                        />
                      </label>
                    ))}
                </div>
              </div>

              {canCountSeparately && (
                <label className="event-check">
                  <input type="checkbox" checked={independent} onChange={e => setIndependent(e.target.checked)} />
                  未发公众号的独立稿（运营报告计 1 篇）
                </label>
              )}
              <div className="event-inline">
                <button className="event-button event-primary" disabled={filledEntries.length === 0}>
                  {filledEntries.length > 0 ? `批量保存 ${filledEntries.length} 条发布记录` : '请至少填写 1 个渠道链接'}
                </button>
              </div>
            </fieldset>

            {receipt && (
              <p role="status" className="mt-3 text-sm text-[var(--accent-emerald)]">
                已成功登记{' '}
                {receipt.platforms
                  .map(k => publicationChannels.find(c => c.key === k)?.name || k)
                  .join('、')}{' '}
                共 {receipt.platforms.length} 条记录（阅读量待补录）。{' '}
                <a
                  className="event-text-button ml-2 underline"
                  href={`/content?start=${receipt.date}&end=${receipt.date}&missingViews=1`}
                >
                  去内容页统一补录阅读量 →
                </a>
              </p>
            )}
          </form>

          <PublicationRecords
            key={recordsMonth + ':' + recordsVersion}
            plans={plans}
            onSaved={date => {
              setReceipt(null);
              if (date) setRecordsMonth(date.slice(0, 7));
            }}
            month={recordsMonth}
            latestMonth={today.slice(0, 7)}
            onMonthChange={setRecordsMonth}
          />
        </>
      )}
    </section>
  );
}
