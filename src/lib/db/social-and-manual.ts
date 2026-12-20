import { shiftDate } from '../date';
import { contentUpdateMode } from '../content-overview';
import { getToday, query } from './client';

export interface SocialStats {
  date: string;
  platform: string;
  followers: number;
  posts: number;
  views: number;
  likes: number;
  shares: number;
  comments: number;
  subscribers: number;
  video_views: number;
}

export interface CommunityEvent {
  date: string;
  source: string;
  title: string;
  description: string;
  url: string;
  event_type: string;
}

export interface ManualData {
  date: string;
  category: string;
  metric: string;
  value: number;
  notes?: string;
}

export interface ReminderSettings {
  id?: number;
  platform: string;
  update_frequency_days: number;
  reminder_enabled: number;
  webhook_url?: string;
  last_reminder_sent?: string;
  last_data_updated?: string;
}

export async function saveSocialStats(stats: SocialStats): Promise<void> {
  await query(`
    INSERT INTO social_stats 
    (date, platform, followers, posts, views, likes, shares, comments, subscribers, video_views)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (date, platform) DO UPDATE SET
      followers = EXCLUDED.followers,
      posts = EXCLUDED.posts,
      views = EXCLUDED.views,
      likes = EXCLUDED.likes,
      shares = EXCLUDED.shares,
      comments = EXCLUDED.comments,
      subscribers = EXCLUDED.subscribers,
      video_views = EXCLUDED.video_views,
      updated_at = CURRENT_TIMESTAMP
  `, [stats.date, stats.platform, stats.followers, stats.posts, stats.views,
      stats.likes, stats.shares, stats.comments, stats.subscribers, stats.video_views]);
}

export async function saveCommunityEvent(event: CommunityEvent): Promise<void> {
  await query(`
    INSERT INTO community_events 
    (date, source, title, description, url, event_type)
    SELECT $1, $2, $3, $4, $5, $6
    WHERE NOT EXISTS (
      SELECT 1 FROM community_events
      WHERE date = $1 AND event_type = $6 AND COALESCE(NULLIF(url, ''), title) = COALESCE(NULLIF($5, ''), $3)
    )
  `, [event.date, event.source, event.title, event.description, event.url, event.event_type]);
}

export async function saveManualData(data: ManualData): Promise<void> {
  await query(`
    INSERT INTO manual_data (date, category, metric, value, notes)
    VALUES ($1, $2, $3, $4, $5)
  `, [data.date, data.category, data.metric, data.value, data.notes || null]);
}

export async function getSocialStatsByPlatform(platform: string, days: number = 30): Promise<SocialStats[]> {
  const since = shiftDate(getToday(), -days);
  const result = await query(
    'SELECT * FROM social_stats WHERE platform = $1 AND date >= $2 ORDER BY date ASC',
    [platform, since]
  );
  return result.rows;
}

export async function getLatestSocialStats(endDate?: string): Promise<SocialStats[]> {
  const result = await query(`
    SELECT DISTINCT ON (platform) platform, s.*
    FROM social_stats s
    ${endDate ? 'WHERE date <= $1' : ''}
    ORDER BY platform, date DESC
  `, endDate ? [endDate] : undefined);
  return result.rows;
}

export async function getAllSocialPlatforms(): Promise<string[]> {
  const result = await query('SELECT DISTINCT platform FROM social_stats');
  return result.rows.map(r => r.platform);
}

export async function getSocialStatsThrough(endDate: string, platform?: string): Promise<SocialStats[]> {
  if (platform) {
    const result = await query(
      'SELECT * FROM social_stats WHERE date <= $1 AND platform = $2 ORDER BY date ASC',
      [endDate, platform]
    );
    return result.rows;
  }
  const result = await query(
    'SELECT * FROM social_stats WHERE date <= $1 ORDER BY date ASC',
    [endDate]
  );
  return result.rows;
}

export async function getSocialStatsByDateRange(startDate: string, endDate: string, platform?: string): Promise<SocialStats[]> {
  if (platform) {
    const result = await query(
      'SELECT * FROM social_stats WHERE date >= $1 AND date <= $2 AND platform = $3 ORDER BY date ASC',
      [startDate, endDate, platform]
    );
    return result.rows;
  }
  const result = await query(
    'SELECT * FROM social_stats WHERE date >= $1 AND date <= $2 ORDER BY date ASC',
    [startDate, endDate]
  );
  return result.rows;
}

export async function getSocialStatsForDate(date: string): Promise<SocialStats[]> {
  const result = await query('SELECT * FROM social_stats WHERE date = $1', [date]);
  return result.rows;
}

export async function getRecentEvents(days: number = 7, limit: number = 20): Promise<CommunityEvent[]> {
  const since = shiftDate(getToday(), -days);
  const result = await query(
    'SELECT * FROM community_events WHERE date >= $1 ORDER BY date DESC LIMIT $2',
    [since, limit]
  );
  return result.rows;
}

export async function getEventsByDateRange(startDate: string, endDate: string, limit: number = 50): Promise<CommunityEvent[]> {
  const result = await query(
    'SELECT * FROM community_events WHERE date >= $1 AND date <= $2 ORDER BY date DESC LIMIT $3',
    [startDate, endDate, limit]
  );
  return result.rows;
}

export async function getEventsForDate(date: string): Promise<CommunityEvent[]> {
  const result = await query(
    'SELECT * FROM community_events WHERE date = $1 ORDER BY date DESC',
    [date]
  );
  return result.rows;
}

export async function getArchivedGitHubEvents(start: string, end: string): Promise<CommunityEvent[]> {
  const result = await query(`SELECT DISTINCT ON (date,event_type,COALESCE(NULLIF(url,''),title))
    date,source,title,description,url,event_type FROM community_events
    WHERE event_type IN ('github_issue','github_pr') AND date BETWEEN $1 AND $2
    ORDER BY date DESC,event_type,COALESCE(NULLIF(url,''),title),id DESC`, [start,end]);
  return result.rows;
}

export async function getManualData(category?: string, days: number = 90): Promise<ManualData[]> {
  const since = shiftDate(getToday(), -days);
  if (category) {
    const result = await query(
      'SELECT * FROM manual_data WHERE category = $1 AND date >= $2 ORDER BY date DESC',
      [category, since]
    );
    return result.rows;
  }
  const result = await query(
    'SELECT * FROM manual_data WHERE date >= $1 ORDER BY date DESC',
    [since]
  );
  return result.rows;
}

export async function saveReminderSettings(settings: ReminderSettings): Promise<void> {
  await query(`
    INSERT INTO reminder_settings 
    (platform, update_frequency_days, reminder_enabled, webhook_url, updated_at)
    VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
    ON CONFLICT (platform) DO UPDATE SET
      update_frequency_days = EXCLUDED.update_frequency_days,
      reminder_enabled = EXCLUDED.reminder_enabled,
      webhook_url = EXCLUDED.webhook_url,
      updated_at = CURRENT_TIMESTAMP
  `, [settings.platform, settings.update_frequency_days, settings.reminder_enabled,
      settings.webhook_url || null]);
}

function latestTimestamp(a?: string | Date | null, b?: string | Date | null): string | Date | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return new Date(a).getTime() >= new Date(b).getTime() ? a : b;
}

export async function getReminderSettings(platform?: string): Promise<ReminderSettings | ReminderSettings[] | null> {
  const baseQuery = `
    SELECT r.id, r.platform, r.update_frequency_days, r.reminder_enabled, r.webhook_url, r.last_reminder_sent,
      CASE
        WHEN s.run_count > 0 AND r.platform NOT IN ('wechat', 'oschina', 'ctoutiao', 'toutiao', 'zhihu', 'official', 'juejin')
          THEN s.last_success_at
        ELSE GREATEST(r.last_data_updated, ss.last_social_updated)
      END AS last_data_updated
    FROM reminder_settings r
    LEFT JOIN (
      SELECT platform, COUNT(*) AS run_count,
        MAX(finished_at) FILTER (WHERE status = 'success') AS last_success_at
      FROM sync_runs GROUP BY platform
    ) s ON s.platform = r.platform
    LEFT JOIN (
      SELECT platform, MAX(updated_at) AS last_social_updated
      FROM social_stats GROUP BY platform
    ) ss ON ss.platform = r.platform
  `;
  if (platform) {
    const result = await query(`${baseQuery} WHERE r.platform = $1`, [platform]);
    return result.rows[0] || null;
  }
  const result = await query(`${baseQuery} ORDER BY r.platform ASC`);
  return result.rows;
}

export async function updateReminderLastSent(platform: string): Promise<void> {
  await query(`
    UPDATE reminder_settings 
    SET last_reminder_sent = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
    WHERE platform = $1
  `, [platform]);
}

export async function updateReminderLastUpdated(platform: string): Promise<void> {
  await query(`
    UPDATE reminder_settings 
    SET last_data_updated = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
    WHERE platform = $1
  `, [platform]);
}

export async function getStalePlatforms(): Promise<{ platform: string; daysSinceUpdate: number | null; updateFrequency: number }[]> {
  const result = await query(`
    SELECT r.*,
      ss.last_social_updated AS social_updated_at,
      CASE WHEN s.run_count > 0 THEN s.last_success_at ELSE GREATEST(r.last_data_updated, ss.last_social_updated) END AS effective_updated_at
    FROM reminder_settings r
    LEFT JOIN (
      SELECT platform, COUNT(*) AS run_count,
        MAX(finished_at) FILTER (WHERE status = 'success') AS last_success_at
      FROM sync_runs GROUP BY platform
    ) s ON s.platform = r.platform
    LEFT JOIN (
      SELECT platform, MAX(updated_at) AS last_social_updated
      FROM social_stats GROUP BY platform
    ) ss ON ss.platform = r.platform
    WHERE r.reminder_enabled = 1 AND r.platform <> 'juejin'
  `);
  const today = new Date();
  
  return result.rows.map(s => {
    const updatedAt = contentUpdateMode(s.platform) === 'manual'
      ? latestTimestamp(s.last_data_updated, s.social_updated_at)
      : s.effective_updated_at;
    const daysSinceUpdate = updatedAt ? Math.floor((today.getTime() - new Date(updatedAt).getTime()) / 86_400_000) : null;
    return {
      platform: s.platform,
      daysSinceUpdate,
      updateFrequency: s.update_frequency_days
    };
  }).filter(s => s.daysSinceUpdate === null || s.daysSinceUpdate >= s.updateFrequency);
}

export async function logReminderSent(platform: string, status: string): Promise<void> {
  await query('INSERT INTO reminder_log (platform, status) VALUES ($1, $2)', [platform, status]);
}
