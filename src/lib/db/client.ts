import { Pool, type PoolClient } from 'pg';
import { getBeijingDate } from '../date';

let pool: Pool | null = null;

let dbInitialization: Promise<void> | null = null;

function getPoolMax(): number {
  const raw = Number(process.env.DB_POOL_MAX);
  return Number.isInteger(raw) && raw >= 1 && raw <= 20 ? raw : 1;
}

function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL || '',
      ssl: { rejectUnauthorized: false },
      max: getPoolMax(),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      allowExitOnIdle: true
    });
  }
  return pool;
}

export async function query(text: string, values?: unknown[]) {
  await initDb();
  return getPool().query(text, values);
}

async function initDb() {
  if (!dbInitialization) {
    dbInitialization = initializeDb().catch((error) => {
      dbInitialization = null;
      throw error;
    });
  }
  return dbInitialization;
}

async function initializeDb() {
  const client = await getPool().connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS github_stats (
        id SERIAL PRIMARY KEY,
        date TEXT NOT NULL UNIQUE,
        stars INTEGER DEFAULT 0,
        forks INTEGER DEFAULT 0,
        watchers INTEGER DEFAULT 0,
        subscribers INTEGER DEFAULT 0,
        open_issues INTEGER DEFAULT 0,
        open_prs INTEGER DEFAULT 0,
        contributors INTEGER DEFAULT 0,
        releases_count INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS contributor_stats (
        id SERIAL PRIMARY KEY,
        date TEXT NOT NULL UNIQUE,
        total_contributors INTEGER DEFAULT 0,
        contributors_before_2026 INTEGER DEFAULT 0,
        new_contributors_daily INTEGER DEFAULT 0,
        new_contributors_weekly INTEGER DEFAULT 0,
        new_contributors_monthly INTEGER DEFAULT 0,
        new_contributors_quarterly INTEGER DEFAULT 0,
        cumulative_2026 INTEGER DEFAULT 0,
        main_repo_issue_creators INTEGER,
        main_repo_pr_creators INTEGER,
        main_repo_unique_creators INTEGER,
        main_repo_issue_count INTEGER,
        main_repo_pr_count INTEGER,
        main_repo_merged_pr_count INTEGER,
        main_repo_unmerged_pr_count INTEGER,
        main_repo_merged_pr_creators INTEGER,
        main_repo_unmerged_pr_creators INTEGER,
        main_repo_top_contributors JSONB,
        main_repo_activity_since TEXT,
        main_repo_code_contributors INTEGER,
        main_repo_monthly_activity JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_issue_creators INTEGER;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_pr_creators INTEGER;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_unique_creators INTEGER;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_issue_count INTEGER;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_pr_count INTEGER;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_merged_pr_count INTEGER;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_unmerged_pr_count INTEGER;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_merged_pr_creators INTEGER;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_unmerged_pr_creators INTEGER;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_top_contributors JSONB;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_activity_since TEXT;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_code_contributors INTEGER;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS main_repo_monthly_activity JSONB;

      ALTER TABLE github_stats ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE contributor_stats ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

      CREATE TABLE IF NOT EXISTS social_stats (
        id SERIAL PRIMARY KEY,
        date TEXT NOT NULL,
        platform TEXT NOT NULL,
        followers INTEGER DEFAULT 0,
        posts INTEGER DEFAULT 0,
        views INTEGER DEFAULT 0,
        likes INTEGER DEFAULT 0,
        shares INTEGER DEFAULT 0,
        comments INTEGER DEFAULT 0,
        subscribers INTEGER DEFAULT 0,
        video_views INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(date, platform)
      );

      CREATE TABLE IF NOT EXISTS article_stats (
        id SERIAL PRIMARY KEY,
        date TEXT NOT NULL,
        platform TEXT NOT NULL,
        article_count INTEGER DEFAULT 0,
        total_views INTEGER DEFAULT 0,
        avg_views INTEGER DEFAULT 0,
        likes INTEGER DEFAULT 0,
        bookmarks INTEGER DEFAULT 0,
        comments INTEGER DEFAULT 0,
        followers INTEGER DEFAULT 0,
        new_articles INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(date, platform)
      );

      CREATE TABLE IF NOT EXISTS article_details (
        id SERIAL PRIMARY KEY,
        date TEXT NOT NULL,
        platform TEXT NOT NULL,
        article_title TEXT NOT NULL,
        article_url TEXT,
        views INTEGER DEFAULT 0,
        likes INTEGER DEFAULT 0,
        comments INTEGER DEFAULT 0,
        content_category TEXT,
        content_source TEXT,
        published_date TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS content_publication_plans (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        planned_date TEXT,
        channels TEXT[] NOT NULL
      );
      ALTER TABLE content_publication_plans ENABLE ROW LEVEL SECURITY;
      ALTER TABLE article_details ADD COLUMN IF NOT EXISTS independent_article BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE article_details ADD COLUMN IF NOT EXISTS publication_plan_id INTEGER
        REFERENCES content_publication_plans(id) ON DELETE SET NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_article_publication_plan_channel
        ON article_details(publication_plan_id, platform) WHERE publication_plan_id IS NOT NULL;

      ALTER TABLE article_details DROP CONSTRAINT IF EXISTS unique_article;
      ALTER TABLE article_details DROP CONSTRAINT IF EXISTS article_details_date_platform_article_title_key;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_article_details_platform_url_unique
        ON article_details(platform, article_url)
        WHERE article_url IS NOT NULL AND article_url <> '';
      CREATE UNIQUE INDEX IF NOT EXISTS idx_article_details_fallback_unique
        ON article_details(date, platform, article_title)
        WHERE article_url IS NULL OR article_url = '';

      CREATE TABLE IF NOT EXISTS website_stats (
        id SERIAL PRIMARY KEY,
        date TEXT NOT NULL UNIQUE,
        pageviews INTEGER DEFAULT 0,
        unique_visitors INTEGER DEFAULT 0,
        top_pages TEXT DEFAULT '[]',
        sources TEXT DEFAULT '[]',
        keywords TEXT DEFAULT '[]',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      ALTER TABLE social_stats ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE article_stats ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE article_details ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE website_stats ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

      CREATE TABLE IF NOT EXISTS community_events (
        id SERIAL PRIMARY KEY,
        date TEXT NOT NULL,
        source TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        url TEXT,
        event_type TEXT DEFAULT 'github',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS manual_data (
        id SERIAL PRIMARY KEY,
        date TEXT NOT NULL,
        category TEXT NOT NULL,
        metric TEXT NOT NULL,
        value REAL NOT NULL,
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS reminder_settings (
        id SERIAL PRIMARY KEY,
        platform TEXT NOT NULL UNIQUE,
        update_frequency_days INTEGER DEFAULT 7,
        reminder_enabled INTEGER DEFAULT 1,
        webhook_url TEXT,
        last_reminder_sent TIMESTAMP,
        last_data_updated TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS reminder_log (
        id SERIAL PRIMARY KEY,
        platform TEXT NOT NULL,
        reminder_sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        status TEXT DEFAULT 'sent'
      );

      CREATE TABLE IF NOT EXISTS activity_events (
        id SERIAL PRIMARY KEY,
        event_name TEXT NOT NULL,
        event_date TEXT NOT NULL,
        event_type TEXT NOT NULL,
        location TEXT,
        venue TEXT,
        participants INTEGER DEFAULT 0,
        registrations INTEGER DEFAULT 0,
        online_viewers INTEGER DEFAULT 0,
        collected_data TEXT DEFAULT '{}',
        description TEXT,
        url TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS activity_materials (
        id SERIAL PRIMARY KEY,
        event_id INTEGER NOT NULL REFERENCES activity_events(id) ON DELETE CASCADE,
        material_type TEXT NOT NULL CHECK (material_type IN ('photo', 'poster', 'ppt', 'video', 'article', 'other')),
        title TEXT NOT NULL,
        url TEXT,
        thumbnail_url TEXT,
        access_note TEXT,
        source_url TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE activity_events ADD COLUMN IF NOT EXISTS source_url TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_activity_events_source_url
        ON activity_events(source_url) WHERE source_url IS NOT NULL;
      ALTER TABLE activity_materials ENABLE ROW LEVEL SECURITY;
      ALTER TABLE activity_events ENABLE ROW LEVEL SECURITY;

      CREATE TABLE IF NOT EXISTS activity_task_templates (
        template_key TEXT PRIMARY KEY,
        tasks JSONB NOT NULL DEFAULT '[]',
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE activity_task_templates ENABLE ROW LEVEL SECURITY;

      CREATE TABLE IF NOT EXISTS sync_runs (
        id SERIAL PRIMARY KEY,
        platform TEXT NOT NULL,
        started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        finished_at TIMESTAMP,
        status TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed')),
        records_seen INTEGER NOT NULL DEFAULT 0,
        records_written INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        trigger TEXT NOT NULL CHECK (trigger IN ('vercel_cron', 'ego_lite', 'manual'))
      );

      CREATE TABLE IF NOT EXISTS quarantined_sample_data (
        id SERIAL PRIMARY KEY,
        source_table TEXT NOT NULL,
        source_id INTEGER NOT NULL,
        row_data JSONB NOT NULL,
        quarantined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(source_table, source_id)
      );

      CREATE INDEX IF NOT EXISTS idx_social_date ON social_stats(date);
      CREATE INDEX IF NOT EXISTS idx_social_platform ON social_stats(platform);
      CREATE INDEX IF NOT EXISTS idx_article_date ON article_stats(date);
      CREATE INDEX IF NOT EXISTS idx_article_platform ON article_stats(platform);
      CREATE INDEX IF NOT EXISTS idx_events_date ON community_events(date);
      CREATE INDEX IF NOT EXISTS idx_manual_date ON manual_data(date);
      CREATE INDEX IF NOT EXISTS idx_article_details_date ON article_details(date);
      CREATE INDEX IF NOT EXISTS idx_article_details_platform ON article_details(platform);
      CREATE INDEX IF NOT EXISTS idx_activity_events_date ON activity_events(event_date);
      CREATE INDEX IF NOT EXISTS idx_activity_materials_event_order ON activity_materials(event_id, sort_order, id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_activity_materials_event_url_unique
        ON activity_materials(event_id, url)
        WHERE url IS NOT NULL AND url <> '';
      CREATE INDEX IF NOT EXISTS idx_sync_runs_platform_started ON sync_runs(platform, started_at DESC);

      CREATE TABLE IF NOT EXISTS download_stats (
        id SERIAL PRIMARY KEY,
        date TEXT NOT NULL UNIQUE,
        github_total INTEGER DEFAULT 0,
        docker_total INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      ALTER TABLE download_stats ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

      CREATE TABLE IF NOT EXISTS evangelist_participants (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        avatar_url TEXT,
        title TEXT,
        bio TEXT,
        joined_date TEXT,
        program_year INTEGER NOT NULL DEFAULT 2026,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE evangelist_participants ADD COLUMN IF NOT EXISTS program_year INTEGER NOT NULL DEFAULT 2026;
      CREATE INDEX IF NOT EXISTS idx_evangelist_participants_year ON evangelist_participants(program_year);

      CREATE TABLE IF NOT EXISTS evangelist_contributions (
        id SERIAL PRIMARY KEY,
        participant_id INTEGER NOT NULL REFERENCES evangelist_participants(id) ON DELETE CASCADE,
        category TEXT NOT NULL,
        type TEXT NOT NULL,
        title TEXT,
        url TEXT,
        points INTEGER DEFAULT 0,
        date TEXT,
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_evangelist_contrib_pid ON evangelist_contributions(participant_id);
      ALTER TABLE evangelist_contributions ADD COLUMN IF NOT EXISTS rules_version TEXT NOT NULL DEFAULT 'legacy';
      ALTER TABLE evangelist_contributions ADD COLUMN IF NOT EXISTS article_key TEXT;

      CREATE TABLE IF NOT EXISTS operations_reports (
        kind TEXT NOT NULL CHECK (kind IN ('month','quarter','year')),
        period_key TEXT NOT NULL,
        revision UUID NOT NULL,
        document JSONB NOT NULL,
        notes JSONB NOT NULL DEFAULT '{}'::jsonb,
        finalized_at TIMESTAMPTZ,
        PRIMARY KEY (kind, period_key)
      );
      ALTER TABLE operations_reports ADD COLUMN IF NOT EXISTS notes JSONB NOT NULL DEFAULT '{}'::jsonb;
      ALTER TABLE operations_reports ENABLE ROW LEVEL SECURITY;
    `);
  } finally {
    client.release();
  }
}

export function getDb() {
  return getPool();
}

export async function queryDb(text: string, values?: unknown[]) {
  return query(text, values);
}

export async function withDbTransaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  await initDb();
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const value = await operation(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export function getToday(): string {
  return getBeijingDate();
}

export async function getDashboardUpdatedAt(): Promise<string | null> {
  const result = await query(`
    SELECT MAX(updated_at) AS updated_at
    FROM (
      SELECT MAX(updated_at) AS updated_at FROM github_stats
      UNION ALL SELECT MAX(updated_at) FROM contributor_stats
      UNION ALL SELECT MAX(updated_at) FROM social_stats
      UNION ALL SELECT MAX(updated_at) FROM article_stats
      UNION ALL SELECT MAX(updated_at) FROM download_stats
      UNION ALL SELECT MAX(updated_at) FROM activity_events
    ) freshness
  `);
  const value = result.rows[0]?.updated_at;
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}
