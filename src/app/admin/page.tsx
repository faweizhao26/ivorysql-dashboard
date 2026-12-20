'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Settings } from 'lucide-react';
import SyncStatusPanel from '@/components/admin/SyncStatusPanel';
import EventManager from '@/components/admin/EventManager';
import ManualDataSection from '@/components/admin/ManualDataSection';
import ArticleSection from '@/components/admin/ArticleSection';
import ReminderSection from '@/components/admin/ReminderSection';
import EvangelistSection from '@/components/admin/EvangelistSection';
import { getPlatformLabel } from '@/lib/platform-labels';

type TabType = 'manual' | 'articles' | 'reminders' | 'sync' | 'events' | 'evangelist';

interface StalePlatform {
  platform: string;
  daysSinceUpdate: number | null;
  updateFrequency: number;
}

const adminTabs: Array<{ id: TabType; label: string }> = [
  { id: 'manual', label: '手动录入' },
  { id: 'articles', label: '文章详情' },
  { id: 'reminders', label: '提醒设置' },
  { id: 'sync', label: '同步状态' },
  { id: 'events', label: '活动管理' },
  { id: 'evangelist', label: '布道者计划' },
];

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState<TabType>('manual');
  const [stalePlatforms, setStalePlatforms] = useState<StalePlatform[]>([]);
  const [hasStaleData, setHasStaleData] = useState(false);

  const fetchReminderStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/reminders');
      if (res.ok) {
        const data = await res.json();
        setStalePlatforms(data.stalePlatforms || []);
        setHasStaleData(data.hasStaleData || false);
      }
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/reminders', { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!data || controller.signal.aborted) return;
        setStalePlatforms(data.stalePlatforms || []);
        setHasStaleData(data.hasStaleData || false);
      })
      .catch(error => { if (!controller.signal.aborted) console.error(error); });
    return () => controller.abort();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Settings size={24} className="text-[var(--accent-text)]" aria-hidden="true" />
        <h1 className="text-2xl font-bold text-primary">数据管理后台</h1>
      </div>

      {hasStaleData && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle size={20} className="text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="font-semibold text-amber-400">数据更新提醒</h3>
              <p className="text-sm text-amber-300/80 mt-1">
                以下平台的数据已经超过设定时间未更新：
              </p>
              <ul className="mt-2 space-y-1">
                {stalePlatforms.map(p => (
                  <li key={p.platform} className="text-sm text-amber-300/80">
                    • {getPlatformLabel(p.platform)} - {p.daysSinceUpdate === null ? '暂无更新记录' : `已 ${p.daysSinceUpdate} 天未更新`}（建议 {p.updateFrequency} 天内更新）
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="border-b border-slate-700">
          <nav className="flex -mb-px overflow-x-auto [&>button]:shrink-0 [&>button]:whitespace-nowrap">
            {adminTabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === tab.id
                    ? 'border-indigo-500 text-indigo-400'
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="p-6">
          {activeTab === 'manual' && <ManualDataSection onDataChange={fetchReminderStatus} />}
          {activeTab === 'articles' && <ArticleSection onDataChange={fetchReminderStatus} />}
          {activeTab === 'reminders' && <ReminderSection onSettingsChange={fetchReminderStatus} />}
          {activeTab === 'sync' && <SyncStatusPanel />}
          {activeTab === 'events' && <EventManager />}
          {activeTab === 'evangelist' && <EvangelistSection />}
        </div>
      </div>
    </div>
  );
}
