'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Award, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import { getBeijingDate } from '@/lib/date';
import { COMMUNITY_EVANGELIST_POINTS } from '@/lib/evangelist-milestone';
import { mapLegacyContribution } from '@/lib/evangelist-rules';
import { downloadCSV } from '@/lib/csv-utils';
import { useAuth } from '@/app/auth-provider';
import EvangelistAvatar from '@/components/EvangelistAvatar';

interface Participant {
  id: number;
  name: string;
  avatar_url: string | null;
  title: string | null;
  bio: string | null;
  joined_date: string | null;
  program_year?: number;
  total_points: number;
  first_qualified_on: string | null;
}

interface Contribution {
  id: number;
  participant_id: number;
  category: string;
  type: string;
  title: string | null;
  url: string | null;
  points: number;
  date: string | null;
  notes: string | null;
}

const levelBadge = (points: number) => points >= 300
  ? { label: '高级布道者', color: 'bg-amber-500/20 text-amber-400 border border-amber-500/30' }
  : points >= COMMUNITY_EVANGELIST_POINTS
  ? { label: '社区布道者', color: 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30' }
  : { label: '新星', color: 'bg-slate-500/20 text-slate-400 border border-slate-500/30' };

const categoryColors: Record<string, string> = {
  '内容创作': 'bg-blue-500/15 text-blue-300 border-blue-500/40',
  '活动参与': 'bg-green-500/15 text-green-300 border-green-500/40',
  '社区贡献': 'bg-purple-500/15 text-purple-300 border-purple-500/40',
  '宣传': 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  '其他': 'bg-slate-500/15 text-slate-300 border-slate-500/40',
};

function qualificationLabel(member: Participant) {
  return member.first_qualified_on ?? (member.total_points >= COMMUNITY_EVANGELIST_POINTS ? '日期待确认' : '未达标');
}

function safeExternalUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password ? parsed.href : null;
  } catch {
    return null;
  }
}

function MonthlyQualifications({ participants, selectedYear, isAdmin }: { participants: Participant[]; selectedYear: string; isAdmin: boolean }) {
  const today = getBeijingDate();
  const currentYear = today.slice(0, 4);
  const qualified = participants.filter(p => p.first_qualified_on);
  const dated = qualified.filter(p => p.first_qualified_on!.startsWith(selectedYear + '-'))
    .sort((a, b) => a.first_qualified_on!.localeCompare(b.first_qualified_on!) || a.name.localeCompare(b.name, 'zh-CN'));
  const months = selectedYear === currentYear
    ? Math.max(Number(today.slice(5, 7)), ...dated.map(p => Number(p.first_qualified_on!.slice(5, 7))))
    : selectedYear > currentYear
    ? Math.max(1, ...dated.map(p => Number(p.first_qualified_on!.slice(5, 7))))
    : 12;
  const pending = participants.filter(p => !p.first_qualified_on && p.total_points >= COMMUNITY_EVANGELIST_POINTS);
  return <section aria-labelledby="monthly-qualifications">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h2 id="monthly-qualifications" className="text-lg font-semibold">每月新增社区布道者</h2>
      <div className="flex items-center gap-3 text-sm"><span>{selectedYear} 年已确认 {dated.length} 人</span></div>
    </div>
    <p className="mb-3 text-xs text-slate-400">按贡献发生日期累计，首次达到 100 分的当月计入一次。</p>
    <table className="w-full text-sm"><thead><tr className="border-b border-slate-700 text-left text-slate-400">
      <th className="w-16 px-2 py-2">月份</th><th className="w-20 px-2">新增人数</th><th className="px-2">姓名 · 达标日期</th>
    </tr></thead><tbody>
      {Array.from({ length: months }, (_, i) => months - i).map(month => {
        const group = dated.filter(p => Number(p.first_qualified_on!.slice(5, 7)) === month);
        return <tr key={month} className="border-b border-slate-700/50">
          <th scope="row" className="px-2 py-2 text-left font-normal">{month} 月</th>
          <td className="px-2 tabular-nums">{group.length}</td>
          <td className="px-2 py-1"><div className="flex flex-wrap gap-x-4 gap-y-1">{group.length ? group.map(p =>
            <span key={p.id}>{p.name} <time className="text-xs text-slate-400" dateTime={p.first_qualified_on!}>{p.first_qualified_on!.slice(5)}</time></span>) : '—'}</div></td>
        </tr>;
      })}
    </tbody></table>
    {pending.length > 0 && (
      <p className="mt-3 text-sm text-amber-400">
        已达标，日期待确认（不计入月份）：{pending.map(p => p.name).join('、')}。{isAdmin ? '请在后台补全缺失的贡献日期。' : ''}
      </p>
    )}
  </section>;
}

export default function EvangelistPage() {
  const { accessLevel } = useAuth();
  const isAdmin = accessLevel === 'admin';
  const currentYear = Number(getBeijingDate().slice(0, 4));
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [availableYears, setAvailableYears] = useState<number[]>(() =>
    Array.from(new Set([currentYear + 1, currentYear, 2026])).sort((a, b) => b - a)
  );
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [contributions, setContributions] = useState<Record<number, Contribution[]>>({});
  const [loadingContributionId, setLoadingContributionId] = useState<number | null>(null);
  const [contributionError, setContributionError] = useState<string | null>(null);
  const contributionRequestRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/evangelist?meta=years', { credentials: 'include', cache: 'no-store', signal: controller.signal })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (!controller.signal.aborted && Array.isArray(data?.years) && data.years.length > 0) {
          setAvailableYears(data.years);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const fetchData = useCallback(async (signal?: AbortSignal) => {
    setFailed(false);
    setLoading(true);
    setExpandedId(null);
    setContributions({});
    setContributionError(null);
    try {
      const res = await fetch(`/api/evangelist?year=${selectedYear}`, { credentials: 'include', cache: 'no-store', signal });
      if (!res.ok) throw new Error('参与者名单加载失败');
      const data = await res.json();
      if (!signal?.aborted) setParticipants(data);
    } catch {
      if (!signal?.aborted) setFailed(true);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [selectedYear]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchData(controller.signal);
    return () => controller.abort();
  }, [fetchData]);

  async function loadContributions(pid: number) {
    const requestId = ++contributionRequestRef.current;
    setLoadingContributionId(pid);
    setContributionError(null);
    try {
      const res = await fetch(`/api/evangelist?participant_id=${pid}`, { credentials: 'include', cache: 'no-store' });
      if (!res.ok) throw new Error('贡献记录加载失败');
      const data = await res.json();
      if (requestId === contributionRequestRef.current) {
        setContributions(prev => ({ ...prev, [pid]: (data.contributions || []).map(mapLegacyContribution) }));
      }
    } catch (e) {
      if (requestId === contributionRequestRef.current) {
        setContributionError(e instanceof Error ? e.message : '贡献记录加载失败，请重试');
      }
    } finally {
      if (requestId === contributionRequestRef.current) {
        setLoadingContributionId(null);
      }
    }
  }

  async function toggleExpand(pid: number) {
    contributionRequestRef.current += 1;
    setContributionError(null);
    if (expandedId === pid) {
      setExpandedId(null);
      setLoadingContributionId(null);
      return;
    }
    setExpandedId(pid);
    await loadContributions(pid);
  }

  function handleExport() {
    const rows = participants.map((p, i) => ({
      年度: selectedYear,
      排名: i + 1,
      姓名: p.name,
      头衔: p.title || '',
      积分: p.total_points,
      等级: levelBadge(p.total_points).label,
      首次达100分日期: qualificationLabel(p),
      加入日期: p.joined_date || '',
      简介: p.bio || '',
    }));
    downloadCSV(rows, `ivorysql-evangelist-${selectedYear}`);
  }

  const seniorCount = participants.filter(p => p.total_points >= 300).length;
  const qualifiedCount = participants.filter(p => p.total_points >= COMMUNITY_EVANGELIST_POINTS).length;

  if (loading) {
    return <div className="space-y-6"><div className="card p-8 h-48 animate-pulse" /></div>;
  }

  const top3 = participants.slice(0, 3);
  if (failed) {
    return (
      <div role="alert" className="card p-6 flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-red-400">布道者数据加载失败。</p>
        <button type="button" onClick={() => void fetchData()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-600 text-sm text-secondary hover:bg-[var(--hover-bg)]">
          <RefreshCw size={14} aria-hidden="true" />重试
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="card p-6">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <Award size={20} aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-primary">布道者计划 {selectedYear}</h1>
              <p className="text-muted text-sm">
                共 {participants.length} 人参与 · 已达标布道者 {qualifiedCount} 位（其中高级布道者 {seniorCount} 位）
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="布道者计划年度"
              value={selectedYear}
              onChange={e => setSelectedYear(Number(e.target.value))}
              className="rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-primary"
            >
              {availableYears.map(y => (
                <option key={y} value={y}>{y} 年度</option>
              ))}
            </select>
            <button
              onClick={handleExport}
              disabled={participants.length === 0}
              className="px-4 py-2 border border-slate-600 text-secondary rounded-lg hover:bg-[var(--hover-bg)] text-sm transition-colors disabled:opacity-40"
            >
              导出 CSV
            </button>
          </div>
        </div>
      </div>

      {participants.length === 0 ? (
        <div className="card p-10 text-center space-y-2">
          <p className="text-base font-medium text-primary">{selectedYear} 年度布道者计划尚未录入成员</p>
          <p className="text-sm text-muted">
            {isAdmin ? '可前往「后台 → 布道者计划」切换至该年度新增成员或从往年一键导入（积分自动从 0 开始）。' : '请切换上方年度查看往年榜单，或等待管理员更新本年度名单。'}
          </p>
        </div>
      ) : (
        <>
          {/* Top 3 */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {top3.map((p, i) => (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                aria-expanded={expandedId === p.id}
                onClick={() => toggleExpand(p.id)}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void toggleExpand(p.id); } }}
                className="card p-6 text-center relative cursor-pointer"
              >
                <div className="absolute top-3 left-3 text-xs font-bold px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] tabular-nums">#{i + 1}</div>
                <div className="absolute top-3 right-3">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${levelBadge(p.total_points).color}`}>{levelBadge(p.total_points).label}</span>
                </div>
                <div className="mx-auto mb-3">
                  <EvangelistAvatar participantId={p.id} name={p.name} avatarUrl={p.avatar_url} size="large" />
                </div>
                <div className="font-bold text-lg text-primary mb-1">{p.name}</div>
                {p.title && <div className="text-secondary text-sm mb-2">{p.title}</div>}
                <div className="text-3xl font-bold text-amber-400 tabular-nums">{p.total_points} <span className="text-sm text-muted">分</span></div>
              </div>
            ))}
          </div>

          {/* Full List */}
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="text-left py-3 px-4 font-medium text-slate-400 w-12">#</th>
                  <th className="text-left py-3 px-4 font-medium text-slate-400">姓名</th>
                  <th className="text-left py-3 px-4 font-medium text-slate-400 hidden md:table-cell">头衔</th>
                  <th className="text-right py-3 px-4 font-medium text-slate-400 w-20">积分</th>
                  <th className="text-left py-3 px-4 font-medium text-slate-400 hidden md:table-cell">首次达 100 分</th>
                  <th className="text-left py-3 px-4 font-medium text-slate-400 hidden md:table-cell">等级</th>
                </tr>
              </thead>
              <tbody>
                {participants.map((p, i) => {
                  const level = levelBadge(p.total_points);
                  const isExpanded = expandedId === p.id;
                  const memberContributions = contributions[p.id] || [];
                  const contribTotal = memberContributions.reduce((s, c) => s + (c.points || 0), 0);
                  return (
                    <Fragment key={p.id}>
                      <tr
                        key={p.id}
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpand(p.id)}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void toggleExpand(p.id); } }}
                        className={`border-b border-slate-700/50 hover:bg-slate-700/30 cursor-pointer transition-colors ${isExpanded ? 'bg-indigo-500/10 border-l-2 border-l-indigo-500' : ''}`}
                      >
                        <td className="py-3 px-4 text-slate-500 font-mono">{i + 1}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <EvangelistAvatar participantId={p.id} name={p.name} avatarUrl={p.avatar_url} size="small" />
                            <span className="font-medium text-slate-200">
                              {p.name}
                            </span>
                            <span className={`inline-flex items-center gap-0.5 text-xs px-2 py-0.5 rounded-full transition-colors ${isExpanded ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-500'}`}>
                              {isExpanded ? <><ChevronUp size={12} aria-hidden="true" />收起</> : <><ChevronDown size={12} aria-hidden="true" />明细</>}
                            </span>
                          </div>
                          <small className="mt-1 block text-slate-400 md:hidden">首次达标：{qualificationLabel(p)}</small>
                        </td>
                        <td className="py-3 px-4 text-slate-400 hidden md:table-cell">{p.title || '-'}</td>
                        <td className="py-3 px-4 text-right font-bold text-slate-200">{p.total_points}</td>
                        <td className="py-3 px-4 text-slate-400 hidden md:table-cell">{qualificationLabel(p)}</td>
                        <td className="py-3 px-4 hidden md:table-cell">
                          <span className={`text-xs px-2 py-0.5 rounded-full ${level.color}`}>{level.label}</span>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${p.id}-detail`}>
                          <td colSpan={6} className="p-0">
                            <div className="mx-4 mb-3 rounded-lg bg-slate-900 border border-slate-600 overflow-x-auto">
                              {loadingContributionId === p.id ? (
                                <div className="text-slate-400 text-center py-6">加载中...</div>
                              ) : contributionError ? (
                                <div role="alert" className="text-red-400 text-center py-6 text-sm">
                                  {contributionError}
                                  <button type="button" onClick={() => void loadContributions(p.id)} className="ml-3 underline text-indigo-400">重试</button>
                                </div>
                              ) : memberContributions.length === 0 ? (
                                <div className="text-slate-500 text-center py-6">暂无贡献记录</div>
                              ) : (
                                <div className="min-w-[540px]">
                                  {memberContributions.map((c) => {
                                    const href = safeExternalUrl(c.url);
                                    return (
                                      <div key={c.id} className="flex items-center gap-4 px-5 py-3 border-b border-slate-700/50 last:border-b-0 hover:bg-slate-800/30 transition-colors">
                                        <span className="text-xs text-slate-500 w-20 shrink-0">{c.date || '—'}</span>
                                        <span className={`shrink-0 px-2 py-0.5 rounded text-xs font-medium border ${categoryColors[c.category] || categoryColors['其他']}`}>
                                          {c.category}
                                        </span>
                                        <span className="text-sm text-slate-300 shrink-0 w-40 truncate" title={c.type}>{c.type}</span>
                                        <span className="text-sm text-slate-200 flex-1 min-w-0 truncate">
                                          {href ? (
                                            <a href={href} target="_blank" rel="noopener noreferrer" className="text-indigo-400 hover:text-indigo-300 hover:underline">
                                              {c.title || href}
                                            </a>
                                          ) : (c.title || '—')}
                                        </span>
                                        <span className="shrink-0 text-sm font-semibold text-amber-400 w-16 text-right">+{c.points}</span>
                                      </div>
                                    );
                                  })}
                                  <div className="flex justify-between items-center px-5 py-3 bg-slate-800/60 border-t border-slate-600">
                                    <span className="text-sm text-slate-400">共 <span className="text-slate-200 font-medium">{memberContributions.length}</span> 条</span>
                                    <span className="text-sm text-slate-200">合计 <span className="text-amber-400 font-bold text-base ml-1">{contribTotal}</span> 分</span>
                                  </div>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <MonthlyQualifications participants={participants} selectedYear={String(selectedYear)} isAdmin={isAdmin} />
        </>
      )}
    </div>
  );
}
