'use client';

import type { ReactNode } from 'react';
import { format, parseISO } from 'date-fns';
import { Calendar, CircleDot, FileText, GitPullRequest, Newspaper, Pin, Rocket } from 'lucide-react';

interface Event {
  date: string;
  source: string;
  title: string;
  description: string;
  url: string;
  event_type: string;
}

interface ActivityTimelineProps {
  events: Event[];
  title?: string;
}

const typeIcons: Record<string, ReactNode> = {
  github_issue: <CircleDot size={18} aria-hidden="true" />,
  github_pr: <GitPullRequest size={18} aria-hidden="true" />,
  release: <Rocket size={18} aria-hidden="true" />,
  blog: <FileText size={18} aria-hidden="true" />,
  event: <Calendar size={18} aria-hidden="true" />,
  news: <Newspaper size={18} aria-hidden="true" />,
  default: <Pin size={18} aria-hidden="true" />
};

const typeColors: Record<string, string> = {
  github_issue: 'bg-blue-500/15 text-blue-400 border border-blue-500/30',
  github_pr: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
  release: 'bg-purple-500/15 text-purple-400 border border-purple-500/30',
  blog: 'bg-amber-500/15 text-amber-400 border border-amber-500/30',
  event: 'bg-pink-500/15 text-pink-400 border border-pink-500/30',
  news: 'bg-slate-500/15 text-secondary border border-slate-500/30',
  default: 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30'
};

export function formatTimelineDate(date: string) {
  return date.includes('T') || date.includes(':') ? format(parseISO(date), 'MM/dd HH:mm') : date;
}

export function ActivityTimeline({ events, title = '社区动态' }: ActivityTimelineProps) {
  if (!events || events.length === 0) {
    return (
      <div className="card p-5">
        <h3 className="text-lg font-semibold text-primary mb-4">{title}</h3>
        <div className="text-muted text-center py-8">暂无动态</div>
      </div>
    );
  }

  return (
    <div className="card p-5">
      <h3 className="text-lg font-semibold text-primary mb-4">{title}</h3>
      <div className="space-y-4 max-h-96 overflow-y-auto">
        {events.map((event, index) => (
          <div key={index} className="flex gap-3">
            <div className="flex flex-col items-center">
              <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                typeColors[event.event_type] || typeColors.default
              }`}>
                {typeIcons[event.event_type] || typeIcons.default}
              </div>
              {index < events.length - 1 && (
                <div className="w-px h-full bg-[var(--card-border)] mt-2" />
              )}
            </div>
            <div className="flex-1 pb-4 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className={`text-xs px-2 py-0.5 rounded-full ${
                  typeColors[event.event_type] || typeColors.default
                }`}>
                  {event.source}
                </span>
                <span className="text-xs text-muted tabular-nums">
                  {formatTimelineDate(event.date)}
                </span>
              </div>
              <a
                href={event.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-primary hover:text-[var(--accent-text)] block"
              >
                {event.title}
              </a>
              {event.description && (
                <p className="text-xs text-secondary mt-1 line-clamp-2">
                  {event.description}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
