'use client';

import { useEffect, useRef, useState } from 'react';
import { getBeijingDate } from '@/lib/date';
import EvangelistAvatar from '@/components/EvangelistAvatar';
import EvangelistAvatarPicker from '@/components/admin/EvangelistAvatarPicker';
import { getAvailableEvangelistAvatar, getEvangelistAvatar } from '@/lib/evangelist-avatar';
import { EVANGELIST_CATEGORIES, EVANGELIST_RULES_VERSION, evangelistContributionTypes, getEvangelistRule, getContributionBudget, getArticleKey, mapLegacyContribution, isHistoricalScorePreserved } from '@/lib/evangelist-rules';
import type { ContributionLimitRecord } from '@/lib/evangelist-contribution-limit';

interface EvangelistContributionRecord extends ContributionLimitRecord {
  participant_id: number;
  category?: string;
  title?: string;
  url?: string;
  notes?: string;
  rules_version?: string;
  article_key?: string | null;
}

interface EvangelistParticipantDraft {
  id?: number;
  name: string;
  avatar_url?: string | null;
  title?: string | null;
  bio?: string | null;
  joined_date?: string | null;
  program_year?: number;
}

interface EvangelistParticipant extends EvangelistParticipantDraft {
  id: number;
  total_points?: number | string;
}

interface SavedEvangelistContribution extends EvangelistContributionRecord {
  id: number;
}

export default function EvangelistSection() {
  const currentYear = Number(getBeijingDate().slice(0, 4));
  const [programYear, setProgramYear] = useState<number>(currentYear);
  const [availableYears, setAvailableYears] = useState<number[]>(() =>
    Array.from(new Set([currentYear + 1, currentYear, 2026])).sort((a, b) => b - a)
  );
  const [participants, setParticipants] = useState<EvangelistParticipant[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [importSourceYear, setImportSourceYear] = useState<number>(currentYear - 1 >= 2026 ? currentYear - 1 : 2026);
  const [importCandidates, setImportCandidates] = useState<EvangelistParticipant[]>([]);
  const [importSelectedIds, setImportSelectedIds] = useState<number[]>([]);
  const [importing, setImporting] = useState(false);
  const [editingPerson, setEditingPerson] = useState<EvangelistParticipantDraft | null>(null);
  const [editingCont, setEditingCont] = useState<EvangelistContributionRecord | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [contributions, setContributions] = useState<SavedEvangelistContribution[]>([]);
  const [contributionParticipantId, setContributionParticipantId] = useState<number | null>(null);
  const [loadingContributions, setLoadingContributions] = useState(false);
  const [contributionLoadError, setContributionLoadError] = useState('');
  const [savingPerson, setSavingPerson] = useState(false);
  const [savingContribution, setSavingContribution] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'form' | 'history'>('form');
  const savingPersonRef = useRef(false);
  const savingContributionRef = useRef(false);
  const contributionRequestRef = useRef(0);
  const personFormRef = useRef<HTMLDivElement>(null);

  function openPerson(person?: EvangelistParticipant) {
    setEditingPerson(person
      ? { ...person, avatar_url: getEvangelistAvatar(person.id, person.avatar_url).url }
      : { name: '', title: '', bio: '', joined_date: getBeijingDate(), avatar_url: getAvailableEvangelistAvatar(participants), program_year: programYear });
    requestAnimationFrame(() => personFormRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }

  useEffect(() => {
    fetch('/api/evangelist?meta=years', { credentials: 'include', cache: 'no-store' })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (Array.isArray(data?.years) && data.years.length > 0) setAvailableYears(data.years);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    clearContributionSelection();
    setEditingPerson(null);
    closeContributionDrawer();
    setImportOpen(false);
    void fetchParticipants(programYear);
  }, [programYear]);

  const isContributionDrawerOpen = editingCont !== null;
  const activeParticipantName = participants.find(
    participant => participant.id === editingCont?.participant_id
  )?.name || '未选择成员';
  const contributionBudget = editingCont ? getContributionBudget(contributions, editingCont) : null;
  const selectedRule = getEvangelistRule(editingCont?.type);
  const historicalPointsKept = editingCont ? isHistoricalScorePreserved(editingCont, contributions.find(row => row.id === editingCont.id)) : false;
  const contributionHistoryReady = !loadingContributions && !contributionLoadError && contributionParticipantId === editingCont?.participant_id;
  const articleGroups = Array.from(new Map(contributions.filter(row => row.id !== editingCont?.id && getEvangelistRule(row.type)?.articlePath && getArticleKey(row)).map(row => [getArticleKey(row), row])).entries());

  function closeContributionDrawer() {
    setEditingCont(null);
    setDrawerTab('form');
  }

  useEffect(() => {
    if (!isContributionDrawerOpen) return;

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeContributionDrawer();
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isContributionDrawerOpen]);

  async function fetchParticipants(targetYear = programYear) {
    const res = await fetch(`/api/evangelist?year=${targetYear}`, { credentials: 'include', cache: 'no-store' });
    if (res.ok) setParticipants(await res.json());
  }

  async function openImportModal() {
    const defaultFrom = availableYears.find(y => y < programYear) ?? (programYear - 1);
    setImportSourceYear(defaultFrom);
    setImportOpen(true);
    await loadImportCandidates(defaultFrom);
  }

  async function loadImportCandidates(sourceYear: number) {
    const res = await fetch(`/api/evangelist?year=${sourceYear}`, { credentials: 'include', cache: 'no-store' });
    if (res.ok) {
      const rows = (await res.json()) as EvangelistParticipant[];
      setImportCandidates(rows);
      const existingNames = new Set(participants.map(p => p.name.trim().toLowerCase()));
      setImportSelectedIds(rows.filter(r => !existingNames.has(r.name.trim().toLowerCase())).map(r => r.id));
    }
  }

  async function submitImportYear() {
    if (importing || importSelectedIds.length === 0) return;
    setImporting(true);
    try {
      const res = await fetch('/api/evangelist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'import_year',
          from_year: importSourceYear,
          to_year: programYear,
          participant_ids: importSelectedIds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '导入失败');
      setImportOpen(false);
      await fetchParticipants(programYear);
    } catch (error) {
      alert('导入失败: ' + (error instanceof Error ? error.message : '请稍后重试'));
    } finally {
      setImporting(false);
    }
  }

  async function fetchContributions(pid: number) {
    const requestId = ++contributionRequestRef.current;
    setSelectedId(pid);
    setContributionParticipantId(pid);
    setContributions([]);
    setContributionLoadError('');
    setLoadingContributions(true);

    try {
      const res = await fetch('/api/evangelist?participant_id=' + pid, { credentials: 'include', cache: 'no-store' });
      if (!res.ok) throw new Error('贡献记录加载失败');
      const data = await res.json();
      if (requestId === contributionRequestRef.current) {
        setContributions((data.contributions || []).map(mapLegacyContribution));
      }
    } catch (error) {
      if (requestId === contributionRequestRef.current) {
        setContributionLoadError(error instanceof Error ? error.message : '贡献记录加载失败');
      }
    } finally {
      if (requestId === contributionRequestRef.current) {
        setLoadingContributions(false);
      }
    }
  }

  function clearContributionSelection() {
    contributionRequestRef.current += 1;
    setSelectedId(null);
    setContributionParticipantId(null);
    setContributions([]);
    setLoadingContributions(false);
  }

  function openNewContribution(participantId: number) {
    setDrawerTab('form');
    setEditingCont({ participant_id: participantId, category:'', type:'', title:'', url:'', points:0, date:getBeijingDate(), notes:'', rules_version: EVANGELIST_RULES_VERSION });
    void fetchContributions(participantId);
  }

  function openExistingContribution(contribution: EvangelistContributionRecord) {
    setSelectedId(contribution.participant_id);
    setDrawerTab('form');
    setEditingCont(contribution);
    if (contributionParticipantId !== contribution.participant_id) {
      void fetchContributions(contribution.participant_id);
    }
  }

  async function savePerson(e: React.FormEvent) {
    e.preventDefault();
    if (savingPersonRef.current || !editingPerson) return;
    savingPersonRef.current = true;
    setSavingPerson(true);
    try {
      const m = editingPerson.id ? 'PUT' : 'POST';
      const res = await fetch('/api/evangelist', { method: m, headers: {'Content-Type':'application/json'}, body: JSON.stringify(editingPerson), credentials: 'include' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '请稍后重试');
      }
      setEditingPerson(null);
      await fetchParticipants().catch(() => alert('保存成功，但成员列表刷新失败，请刷新页面'));
    } catch (error) {
      alert('保存失败: ' + (error instanceof Error ? error.message : '请稍后重试'));
    } finally {
      savingPersonRef.current = false;
      setSavingPerson(false);
    }
  }

  async function saveContribution(e: React.FormEvent) {
    e.preventDefault();
    if (savingContributionRef.current || !editingCont) return;
    if (!editingCont.participant_id) { alert('请先选择成员'); return; }
    if (!editingCont.category || !editingCont.type) { alert('请选择类别和类型'); return; }
    savingContributionRef.current = true;
    setSavingContribution(true);
    try {
      const m = editingCont.id ? 'PUT' : 'POST';
      const res = await fetch('/api/evangelist', { method: m, headers: {'Content-Type':'application/json'}, body: JSON.stringify(editingCont), credentials: 'include' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '请稍后重试');
      }
      closeContributionDrawer();
      await Promise.all([
        fetchContributions(editingCont.participant_id),
        fetchParticipants(),
      ]).catch(() => alert('保存成功，但贡献或成员列表刷新失败，请刷新页面'));
    } catch (error) {
      alert('保存失败: ' + (error instanceof Error ? error.message : '请稍后重试'));
    } finally {
      savingContributionRef.current = false;
      setSavingContribution(false);
    }
  }

  async function deletePerson(id: number) {
    if (!confirm('确定删除？')) return;
    try {
      const res = await fetch('/api/evangelist?id=' + id, { method: 'DELETE', credentials: 'include' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '请稍后重试');
      }
      if (selectedId === id) clearContributionSelection();
      if (editingPerson?.id === id) setEditingPerson(null);
      if (editingCont?.participant_id === id) closeContributionDrawer();
      await fetchParticipants().catch(() => alert('删除成功，但成员列表刷新失败，请刷新页面'));
    } catch (error) {
      alert('删除失败: ' + (error instanceof Error ? error.message : '请稍后重试'));
    }
  }

  async function deleteContribution(id: number) {
    if (!confirm('确定删除？')) return;
    try {
      const res = await fetch('/api/evangelist?id=' + id + '&type=contribution', { method: 'DELETE', credentials: 'include' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '请稍后重试');
      }
      await Promise.all([
        selectedId ? fetchContributions(selectedId) : Promise.resolve(),
        fetchParticipants(),
      ]);
    } catch (error) {
      alert('删除失败: ' + (error instanceof Error ? error.message : '请稍后重试'));
    }
  }

  const categories = EVANGELIST_CATEGORIES;

  // Ensure current value is in options
  function getCategoryOptions() {
    const opts = [...categories];
    if (editingCont?.category && !opts.includes(editingCont.category)) opts.push(editingCont.category);
    return opts;
  }
  function getTypeOptions() {
    const opts = [...(evangelistContributionTypes[editingCont?.category ?? ''] || [])];
    if (editingCont?.id && editingCont.type && !opts.includes(editingCont.type)) opts.push(editingCont.type);
    return opts;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/50 rounded-xl p-4 border border-slate-700">
        <div className="flex items-center gap-3">
          <label className="text-sm font-medium text-slate-300" htmlFor="evangelist-admin-year">布道计划年度</label>
          <select
            id="evangelist-admin-year"
            value={programYear}
            onChange={e => setProgramYear(Number(e.target.value))}
            className="px-3 py-1.5 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 text-sm"
          >
            {availableYears.map(y => (
              <option key={y} value={y}>{y} 年度</option>
            ))}
          </select>
          <span className="text-xs text-slate-400">每年独立成员名单与积分（新年度从 0 开始）</span>
        </div>
        <button
          type="button"
          onClick={() => void openImportModal()}
          className="px-3 py-1.5 text-sm border border-slate-600 text-slate-200 rounded-lg hover:bg-slate-800"
        >
          从往年导入成员
        </button>
      </div>

      {importOpen && (
        <div className="bg-slate-900/50 rounded-xl p-4 border border-indigo-500/40 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-slate-100">从往年导入成员到 {programYear} 年度（积分从 0 开始）</h3>
            <button type="button" onClick={() => setImportOpen(false)} className="text-xs text-slate-400 hover:text-slate-200">关闭</button>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-sm text-slate-300" htmlFor="evangelist-import-source">来源年度</label>
            <select
              id="evangelist-import-source"
              value={importSourceYear}
              onChange={e => {
                const next = Number(e.target.value);
                setImportSourceYear(next);
                void loadImportCandidates(next);
              }}
              className="px-3 py-1.5 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 text-sm"
            >
              {availableYears.filter(y => y !== programYear).map(y => (
                <option key={y} value={y}>{y} 年度</option>
              ))}
            </select>
          </div>
          {importCandidates.length === 0 ? (
            <p className="text-sm text-slate-500">{importSourceYear} 年度暂无成员可导入</p>
          ) : (
            <>
              <div className="max-h-56 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {importCandidates.map(member => {
                  const alreadyInTarget = participants.some(p => p.name.trim().toLowerCase() === member.name.trim().toLowerCase());
                  const checked = importSelectedIds.includes(member.id);
                  return (
                    <label key={member.id} className={`flex items-center gap-2 rounded-lg border p-2 text-sm ${alreadyInTarget ? 'border-slate-700 opacity-50' : 'border-slate-700 bg-slate-800/50 cursor-pointer'}`}>
                      <input
                        type="checkbox"
                        disabled={alreadyInTarget}
                        checked={checked}
                        onChange={e => setImportSelectedIds(prev => e.target.checked ? [...prev, member.id] : prev.filter(id => id !== member.id))}
                      />
                      <span className="truncate text-slate-200">{member.name}</span>
                      {alreadyInTarget && <span className="ml-auto text-xs text-slate-500">已存在</span>}
                    </label>
                  );
                })}
              </div>
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => setImportOpen(false)} className="px-3 py-1.5 text-sm text-slate-400">取消</button>
                <button
                  type="button"
                  disabled={importing || importSelectedIds.length === 0}
                  onClick={() => void submitImportYear()}
                  className="px-4 py-1.5 bg-indigo-600 text-white rounded-lg text-sm hover:bg-indigo-500 disabled:opacity-50"
                >
                  {importing ? '导入中…' : `导入选中的 ${importSelectedIds.length} 人`}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Person Form */}
      <div ref={personFormRef} className="scroll-mt-36 bg-slate-900/50 rounded-xl p-4 border border-slate-700">
        <div className="flex justify-between mb-2">
          <h2 className="font-semibold text-slate-100">{editingPerson ? (editingPerson.id ? '编辑成员' : `新建 ${programYear} 年度成员`) : `${programYear} 年度成员管理`}</h2>
          <div className="flex gap-2">
            {editingPerson && <button onClick={() => setEditingPerson(null)} className="text-sm text-slate-400 hover:bg-slate-700 px-3 py-1 rounded-lg">取消</button>}
            {!editingPerson && <button type="button" onClick={() => openPerson()} className="px-4 py-2 bg-amber-600 text-white rounded-lg text-sm hover:bg-amber-500">+ 新增成员</button>}
          </div>
        </div>
        {!editingPerson ? (
          <p className="text-sm text-slate-500">点击「+ 新增成员」按钮开始添加，或点击上方「从往年导入成员」快速初始化本年度名单</p>
        ) : (
        <form onSubmit={savePerson} className="space-y-2">
          <div className="flex items-center gap-3 pb-2">
            <EvangelistAvatar participantId={editingPerson.id || 0} name={editingPerson.name || '新成员'} avatarUrl={editingPerson.avatar_url} size="large" />
            <span className="text-sm text-slate-300">{editingPerson.name || '新成员'}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input required placeholder="姓名" value={editingPerson?.name || ''} onChange={e => setEditingPerson({...editingPerson, name: e.target.value})} className="px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 text-sm" />
            <input placeholder="头衔" value={editingPerson?.title || ''} onChange={e => setEditingPerson({...editingPerson, title: e.target.value})} className="px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 text-sm" />
            <input type="date" aria-label="加入日期" title="加入日期" value={editingPerson?.joined_date || ''} onChange={e => setEditingPerson({...editingPerson, joined_date: e.target.value})} className="px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 text-sm" />
          </div>
          <input placeholder="简介" value={editingPerson?.bio || ''} onChange={e => setEditingPerson({...editingPerson, bio: e.target.value})} className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-slate-200 text-sm" />
          <EvangelistAvatarPicker value={editingPerson.avatar_url || ''} onChange={avatar_url => setEditingPerson({ ...editingPerson, avatar_url })} members={participants} participantId={editingPerson.id} />
          <button type="submit" disabled={savingPerson} aria-busy={savingPerson} className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50">{savingPerson ? '保存中...' : editingPerson?.id ? '更新' : '添加'}</button>
        </form>
        )}
      </div>

      {/* Members List */}
      <div className="bg-slate-900/50 rounded-xl p-4 border border-slate-700">
        <h2 className="font-semibold text-slate-100 mb-3">成员列表（{participants.length}人）</h2>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-slate-700">
            <th className="text-left py-2 px-2 text-slate-400">姓名</th>
            <th className="text-right py-2 px-2 text-slate-400 w-16">积分</th>
            <th className="text-right py-2 px-2 text-slate-400 w-32">操作</th>
          </tr></thead>
          <tbody>
            {participants.map((p) => (
              <tr key={p.id} className={`border-b border-slate-700/50 ${selectedId === p.id ? 'bg-indigo-500/10' : 'hover:bg-slate-700/30'}`}>
                <td className="py-2 px-2">
                  <button onClick={() => { if (selectedId === p.id) { clearContributionSelection(); } else void fetchContributions(p.id); }} className="text-slate-200 hover:text-indigo-400 text-left">
                    <span className="inline-flex items-center gap-2"><EvangelistAvatar participantId={p.id} name={p.name} avatarUrl={p.avatar_url} size="small" />{p.name}</span>
                    {selectedId === p.id && <span className="ml-2 text-xs text-indigo-400">▼</span>}
                  </button>
                </td>
                <td className="py-2 px-2 text-right font-bold text-slate-200">{p.total_points || 0}</td>
                <td className="py-2 px-2 text-right text-xs whitespace-nowrap space-x-0.5">
                  <button onClick={() => openPerson(p)} className="text-indigo-400 hover:text-indigo-300 px-1.5 py-0.5 rounded hover:bg-indigo-500/10">编辑</button>
                  <button onClick={() => deletePerson(p.id)} className="text-red-400 hover:text-red-300 px-1.5 py-0.5 rounded hover:bg-red-500/10">删除</button>
                  <button onClick={() => openNewContribution(p.id)} className="text-amber-400 hover:text-amber-300 px-1.5 py-0.5 rounded hover:bg-amber-500/10">+贡献</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Contribution Details */}
      {selectedId && (
        <div className="bg-slate-900/50 rounded-xl p-4 border border-slate-700">
          <h2 className="font-semibold text-slate-100 mb-3">贡献记录（{contributions.length}条）</h2>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-700">
              <th className="text-left py-2 px-2 text-slate-400">日期</th>
              <th className="text-left py-2 px-2 text-slate-400">类别</th>
              <th className="text-left py-2 px-2 text-slate-400">类型</th>
              <th className="text-left py-2 px-2 text-slate-400">标题</th>
              <th className="text-right py-2 px-2 text-slate-400 w-16">积分</th>
              <th className="text-right py-2 px-2 text-slate-400 w-16">操作</th>
            </tr></thead>
            <tbody>
              {contributions.map((c) => (
                <tr key={c.id} className="border-b border-slate-700/50 hover:bg-slate-700/30">
                  <td className="py-2 px-2 text-slate-400">{c.date || '-'}</td>
                  <td className="py-2 px-2 text-slate-300">{c.category}</td>
                  <td className="py-2 px-2 text-slate-300">{c.type}</td>
                  <td className="py-2 px-2 text-slate-200 max-w-xs truncate">
                    {c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-indigo-400 hover:underline">{c.title || c.url}</a> : (c.title || '-')}
                  </td>
                  <td className="py-2 px-2 text-right font-bold text-slate-200">{c.points}</td>
                  <td className="py-2 px-2 text-right">
                    <button onClick={() => openExistingContribution(c)} className="text-indigo-400 text-xs mr-1">编辑</button>
                    <button onClick={() => deleteContribution(c.id)} className="text-red-400 text-xs">删</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editingCont && (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            aria-label="关闭贡献编辑"
            onClick={closeContributionDrawer}
            className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="contribution-drawer-title"
            data-contribution-drawer
            className="absolute inset-y-0 right-0 z-10 flex w-full max-w-[960px] flex-col border-l border-slate-700 bg-slate-900 shadow-2xl"
          >
            <header className="flex shrink-0 items-start justify-between border-b border-slate-700 px-5 py-4 sm:px-6">
              <div className="min-w-0">
                <h2 id="contribution-drawer-title" className="text-lg font-semibold text-slate-100">
                  {editingCont.id ? '编辑贡献' : '添加贡献'}
                </h2>
                <p className="mt-1 truncate text-sm text-slate-400">当前成员：{activeParticipantName}</p>
              </div>
              <button
                type="button"
                aria-label="关闭"
                title="关闭"
                onClick={closeContributionDrawer}
                className="ml-4 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-2xl leading-none text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
              >
                ×
              </button>
            </header>

            <div className="grid shrink-0 grid-cols-2 border-b border-slate-700 p-1 md:hidden" role="tablist" aria-label="贡献编辑视图">
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'form'}
                onClick={() => setDrawerTab('form')}
                className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${drawerTab === 'form' ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}
              >
                {editingCont.id ? '编辑贡献' : '新增贡献'}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'history'}
                onClick={() => setDrawerTab('history')}
                className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${drawerTab === 'history' ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}
              >
                已有贡献（{contributions.length}）
              </button>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(280px,0.85fr)_minmax(0,1.15fr)]">
              <aside
                data-contribution-history
                className={`${drawerTab === 'history' ? 'flex' : 'hidden'} min-h-0 flex-col md:flex md:border-r md:border-slate-700`}
              >
                <div className="flex shrink-0 items-center justify-between border-b border-slate-700/80 px-5 py-3">
                  <h3 className="font-medium text-slate-200">已有贡献</h3>
                  <span className="text-xs text-slate-500">{contributions.length} 条</span>
                </div>
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                  {loadingContributions ? (
                    <div className="py-10 text-center text-sm text-slate-500">正在加载该成员的贡献...</div>
                  ) : contributionLoadError ? (
                    <div role="alert" className="py-10 text-center text-sm text-red-400">
                      {contributionLoadError}
                      <button type="button" onClick={() => void fetchContributions(editingCont.participant_id)} className="ml-2 underline text-indigo-400">重试</button>
                    </div>
                  ) : contributions.length === 0 ? (
                    <div className="py-10 text-center text-sm text-slate-500">该成员暂无贡献记录</div>
                  ) : contributions.map((contribution) => {
                    const isSameType = Boolean(editingCont.type) && contribution.type === editingCont.type;
                    const isCurrentRecord = contribution.id === editingCont.id;
                    return (
                      <article
                        key={contribution.id}
                        data-contribution-history-item
                        className={`rounded-lg border p-3 transition-colors ${isCurrentRecord ? 'border-amber-500/70 bg-amber-500/10' : isSameType ? 'border-indigo-500/60 bg-indigo-500/10' : 'border-slate-700 bg-slate-800/50'}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs text-slate-500">{contribution.date || '日期未填写'} · {contribution.category}</div>
                            <div className="mt-1 text-sm font-medium text-slate-200">{contribution.type}</div>
                          </div>
                          <span className="shrink-0 text-sm font-semibold text-amber-400">+{contribution.points || 0}</span>
                        </div>
                        {contribution.title && <div className="mt-2 break-words text-sm text-slate-300">{contribution.title}</div>}
                        {contribution.notes && <div className="mt-2 break-words border-t border-slate-700/70 pt-2 text-xs text-slate-500">备注：{contribution.notes}</div>}
                        {isCurrentRecord && <div className="mt-2 text-xs font-medium text-amber-400">当前正在编辑</div>}
                      </article>
                    );
                  })}
                </div>
              </aside>

              <form
                data-contribution-form
                onSubmit={saveContribution}
                className={`${drawerTab === 'form' ? 'flex' : 'hidden'} min-h-0 flex-col md:flex`}
              >
                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="space-y-1.5 text-sm text-slate-300">
                      <span>贡献类别</span>
                      <select
                        required
                        autoFocus
                        value={editingCont.category || ''}
                        disabled={!contributionHistoryReady}
                        onChange={e => setEditingCont({...editingCont, category: e.target.value, type: '', points: 0, article_key: null})}
                        className="w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-slate-200"
                      >
                        <option value="">选择类别</option>
                        {getCategoryOptions().map(c => <option key={c}>{c}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1.5 text-sm text-slate-300">
                      <span>贡献类型</span>
                      <select
                        required
                        value={editingCont.type || ''}
                        onChange={e => {
                          const draft = { ...editingCont, type: e.target.value, article_key: null };
                          setEditingCont({ ...draft, points: getContributionBudget(contributions, draft).suggestedPoints });
                        }}
                        className="w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-slate-200 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={!editingCont.category || !contributionHistoryReady}
                      >
                        <option value="">选择类型</option>
                        {getTypeOptions().map(t => <option key={t} value={t}>{t}{getEvangelistRule(t)?.points != null ? `（${getEvangelistRule(t)?.points} 分）` : ''}</option>)}
                      </select>
                    </label>
                  </div>

                  {selectedRule && <div className="space-y-2 border-l-2 border-indigo-500/60 pl-3 text-sm text-slate-400" data-contribution-budget>
                    <p>{selectedRule.description}</p>
                    {contributionBudget?.limits.map(limit => <p key={limit.scope} className="text-xs">{limit.label}：已计 {limit.currentPoints} / {limit.limit} 分</p>)}
                    {!historicalPointsKept && Number.isFinite(contributionBudget?.availablePoints) && <p className="text-xs text-indigo-300">本次最多可计 {contributionBudget?.availablePoints} 分</p>}
                  </div>}
                  {historicalPointsKept && <p className="text-xs text-amber-300">历史已审核积分保留：{editingCont.points} 分；仅调整分类名称或补充说明，不追溯重算。</p>}
                  {selectedRule?.articlePath && <label className="block space-y-1.5 text-sm text-slate-300">
                    <span>归属文章</span>
                    <select aria-label="归属文章" value={editingCont.article_key || ''} onChange={e => {
                      const draft = { ...editingCont, article_key: e.target.value || null };
                      setEditingCont({ ...draft, points: getContributionBudget(contributions, draft).suggestedPoints });
                    }} className="w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-slate-200">
                      <option value="">按本条文章标题归组</option>
                      {editingCont.article_key && !articleGroups.some(([key]) => key === editingCont.article_key) && <option value={editingCont.article_key}>当前文章：{editingCont.title || editingCont.article_key}</option>}
                      {articleGroups.map(([key, article]) => <option key={key} value={key}>{article.title || key}</option>)}
                    </select>
                  </label>}

                  <label className="block space-y-1.5 text-sm text-slate-300">
                    <span>标题 <span className="text-slate-500">{selectedRule?.articlePath && !editingCont.article_key && !historicalPointsKept ? '（必填）' : '（可选）'}</span></span>
                    <input
                      required={!!selectedRule?.articlePath && !editingCont.article_key && !historicalPointsKept}
                      value={editingCont.title || ''}
                      onChange={e => {
                        const draft = { ...editingCont, title: e.target.value };
                        setEditingCont(!draft.id && selectedRule?.articlePath ? { ...draft, points: getContributionBudget(contributions, draft).suggestedPoints } : draft);
                      }}
                      className="w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-slate-200"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="space-y-1.5 text-sm text-slate-300">
                      <span>积分</span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        max={!historicalPointsKept && Number.isFinite(contributionBudget?.availablePoints) ? contributionBudget?.availablePoints : undefined}
                        required
                        value={editingCont.points ?? ''}
                        onChange={e => setEditingCont({...editingCont, points: parseInt(e.target.value) || 0})}
                        className="w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-slate-200"
                      />
                    </label>
                    <label className="space-y-1.5 text-sm text-slate-300">
                      <span>日期</span>
                      <input
                        type="date"
                        required={!historicalPointsKept}
                        value={editingCont.date || ''}
                        onChange={e => {
                          const draft = { ...editingCont, date: e.target.value };
                          setEditingCont(!draft.id && selectedRule?.points != null ? { ...draft, points: getContributionBudget(contributions, draft).suggestedPoints } : draft);
                        }}
                        className="w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-slate-200"
                      />
                    </label>
                  </div>

                  {!historicalPointsKept && contributionBudget && Number(editingCont.points) > contributionBudget.availablePoints && (
                    <div data-contribution-limit-warning role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm leading-6 text-amber-300">
                      本次最多可计 {contributionBudget.availablePoints} 分，保存后将超出 {Number(editingCont.points) - contributionBudget.availablePoints} 分，请调整积分。
                    </div>
                  )}

                  <label className="block space-y-1.5 text-sm text-slate-300">
                    <span>链接 <span className="text-slate-500">（可选）</span></span>
                    <input
                      type="url"
                      placeholder="https://"
                      value={editingCont.url || ''}
                      onChange={e => setEditingCont({...editingCont, url: e.target.value})}
                      className="w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-slate-200"
                    />
                  </label>

                  <label className="block space-y-1.5 text-sm text-slate-300">
                    <span>备注 <span className="text-slate-500">{selectedRule?.category === '其他' && !historicalPointsKept ? '（必填）' : '（可选）'}</span></span>
                    <textarea
                      rows={4}
                      required={selectedRule?.category === '其他' && !historicalPointsKept}
                      value={editingCont.notes || ''}
                      onChange={e => setEditingCont({...editingCont, notes: e.target.value})}
                      className="w-full resize-y rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-slate-200"
                    />
                  </label>
                </div>

                <footer className="flex shrink-0 justify-end gap-3 border-t border-slate-700 bg-slate-900 px-5 py-4 sm:px-6">
                  <button
                    type="button"
                    onClick={closeContributionDrawer}
                    className="rounded-lg border border-slate-600 px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={savingContribution || !contributionHistoryReady}
                    aria-busy={savingContribution}
                    className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {savingContribution ? '保存中...' : editingCont.id ? '更新贡献' : '添加贡献'}
                  </button>
                </footer>
              </form>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
