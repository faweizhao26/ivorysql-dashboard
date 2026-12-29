import { randomUUID } from 'node:crypto';
import { queryDb, withDbTransaction } from './db';
import { shiftDate } from './date';
import { refreshEventPromotions } from './event-workspace-store';
import {
  buildOperationsReport,
  normalizeReportNotes,
  type ReportDocument,
  type ReportManualNotes,
  type ReportSources,
} from './operations-report';
import { compareReportPeriod, type ReportKind, type ReportPeriod } from './report-period';
import { SOCIAL_PLATFORMS, followerPoints, type SocialFollowRow } from './social-metrics';

export interface StoredReport {
  document: ReportDocument;
  revision: string | null;
  finalized_at: string | null;
  notes: ReportManualNotes;
}

export type ReportPeriodStatus = 'finalized' | 'draft';

const socialLabels: Record<string, string> = {
  wechat: '公众号',
  shipinhao: '视频号',
  twitter: 'Twitter',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  bilibili: 'B 站',
};

export async function generateOperationsReport(period: ReportPeriod) {
  const generatedAt = new Date().toISOString();
  const reportYear = Number(period.start.slice(0, 4));
  const sources = await withDbTransaction(async client => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const data = async (sql: string, params?: unknown[]) => (await client.query(sql, params)).rows;
    const boundary = shiftDate(period.start, -1);
    const bounds = [boundary, period.end];
    const articles = await data(
      `SELECT platform, article_title, article_url, views, content_category, content_source,
        publication_plan_id, independent_article,
        COALESCE(NULLIF(published_date, ''), date) AS date FROM article_details
       WHERE COALESCE(NULLIF(published_date, ''), date) BETWEEN $1 AND $2
          OR (publication_plan_id IS NOT NULL AND (platform = 'wechat' OR independent_article))
       ORDER BY platform, views DESC NULLS LAST, id`,
      [compareReportPeriod(period).prior.start, period.end],
    );
    // Later syncs can backfill the last day of a closed period. Filter by action date in the report.
    const github = await data(
      `SELECT date, main_repo_monthly_activity AS months FROM contributor_stats
       WHERE jsonb_typeof(main_repo_monthly_activity) = 'array' AND main_repo_monthly_activity <> '[]'::jsonb
       ORDER BY date DESC LIMIT 1`,
    );
    const snapshots = await data(
      `WITH bounds AS (SELECT unnest($1::text[]) AS cutoff)
       SELECT cutoff, 'github' AS source, g.date, g.stars AS first, g.forks AS second
         FROM bounds CROSS JOIN LATERAL (SELECT date, stars, forks FROM github_stats WHERE date <= cutoff ORDER BY date DESC LIMIT 1) g
       UNION ALL
       SELECT cutoff, 'downloads', d.date, d.github_total, d.docker_total
         FROM bounds CROSS JOIN LATERAL (SELECT date, github_total, docker_total FROM download_stats WHERE date <= cutoff ORDER BY date DESC LIMIT 1) d
       ORDER BY source, cutoff`,
      [bounds],
    );
    const socialRows = (await data(
      `SELECT platform, date, followers, subscribers
       FROM social_stats
       WHERE date <= $1
       ORDER BY platform, date ASC`,
      [period.end],
    )) as SocialFollowRow[];

    const counter = (label: string, source: string, field: 'first' | 'second') => {
      const read = (cutoff: string) => {
        const row = snapshots.find(r => r.cutoff === cutoff && r.source === source);
        return row ? { date: row.date as string, value: row[field] == null ? null : Number(row[field]) } : null;
      };
      return { label, start: read(boundary), end: read(period.end) };
    };

    const extraSocialPlatforms = [...new Set(socialRows.map(r => r.platform))].filter(
      p => !(SOCIAL_PLATFORMS as readonly string[]).includes(p),
    );
    const orderedSocialPlatforms = [...SOCIAL_PLATFORMS, ...extraSocialPlatforms];
    const socialCounters = orderedSocialPlatforms.flatMap(platform => {
      const points = followerPoints(socialRows, platform, period.end);
      if (points.length === 0) return [];
      const endPoint = points.at(-1) ?? null;
      const startPoint = points.filter(pt => pt.date <= boundary).at(-1) ?? null;
      return [{
        label: `${socialLabels[platform] ?? platform} 粉丝`,
        start: startPoint ? { date: startPoint.date, value: startPoint.count } : null,
        end: endPoint ? { date: endPoint.date, value: endPoint.count } : null,
      }];
    });

    const counters = [
      counter('Stars', 'github', 'first'),
      counter('Forks', 'github', 'second'),
      ...socialCounters,
      counter('GitHub Release 下载', 'downloads', 'first'),
      counter('Docker Hub 拉取', 'downloads', 'second'),
    ];
    const activities = await data(
      'SELECT id, event_name, event_date, event_type, location, participants, registrations, online_viewers, collected_data FROM activity_events ORDER BY event_date, id',
    );
    await refreshEventPromotions(client, activities);
    const materials = await data(
      'SELECT event_id, title, url FROM activity_materials WHERE url IS NOT NULL ORDER BY event_id, sort_order, id',
    );
    const members = await data(
      'SELECT id, name FROM evangelist_participants WHERE program_year = $1 ORDER BY name, id',
      [reportYear],
    );
    const contributions = await data(
      `SELECT c.participant_id, c.date, c.category, c.type, c.title, c.url, COALESCE(c.points, 0) AS points
       FROM evangelist_contributions c
       INNER JOIN evangelist_participants p ON p.id = c.participant_id
       WHERE p.program_year = $1
       ORDER BY c.date, c.id`,
      [reportYear],
    );
    return {
      articles,
      github: github[0] ?? null,
      counters,
      activities,
      materials,
      members,
      contributions,
    } as ReportSources;
  });
  return buildOperationsReport(period, sources, generatedAt);
}

function mapStoredRow(row?: {
  document: ReportDocument;
  revision: string | null;
  finalized_at: string | Date | null;
  notes?: unknown;
}): StoredReport | null {
  if (!row) return null;
  return {
    document: row.document,
    revision: row.revision,
    finalized_at: row.finalized_at instanceof Date ? row.finalized_at.toISOString() : (row.finalized_at ?? null),
    notes: normalizeReportNotes(row.notes),
  };
}

export async function getOperationsReport(p: ReportPeriod): Promise<StoredReport | null> {
  const res = await queryDb(
    'SELECT document, revision, finalized_at, notes FROM operations_reports WHERE kind=$1 AND period_key=$2',
    [p.kind, p.key],
  );
  return mapStoredRow(res.rows[0]);
}

export async function listOperationsReportStatuses(
  kind: ReportKind,
  year: number,
): Promise<Record<string, ReportPeriodStatus>> {
  const pattern = kind === 'year' ? `${year}` : `${year}-%`;
  const res = await queryDb(
    `SELECT period_key, finalized_at IS NOT NULL AS finalized
     FROM operations_reports
     WHERE kind = $1 AND period_key LIKE $2`,
    [kind, pattern],
  );
  const statuses: Record<string, ReportPeriodStatus> = {};
  for (const row of res.rows) {
    statuses[String(row.period_key)] = row.finalized ? 'finalized' : 'draft';
  }
  return statuses;
}

export async function saveOperationsDraft(
  p: ReportPeriod,
  automatic = false,
  notesOverride?: ReportManualNotes,
): Promise<StoredReport> {
  const prior = await getOperationsReport(p);
  if (prior?.finalized_at || (automatic && prior?.document.period.closed)) return prior;
  const report = await generateOperationsReport(p);
  const hasNotesOverride = notesOverride !== undefined;
  const normalizedNotes = normalizeReportNotes(notesOverride ?? prior?.notes);
  const result = await queryDb(
    `INSERT INTO operations_reports AS existing (kind, period_key, revision, document, notes)
     VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)
     ON CONFLICT (kind, period_key) DO UPDATE
     SET revision = EXCLUDED.revision,
         document = EXCLUDED.document,
         notes = CASE WHEN $6::boolean THEN EXCLUDED.notes ELSE existing.notes END
     WHERE existing.finalized_at IS NULL AND
       (NOT $7::boolean OR (existing.document->'period'->>'closed') IS DISTINCT FROM 'true')
     RETURNING document, revision, finalized_at, notes`,
    [p.kind, p.key, randomUUID(), JSON.stringify(report), JSON.stringify(normalizedNotes), hasNotesOverride, automatic],
  );
  return mapStoredRow(result.rows[0]) ?? (await getOperationsReport(p))!;
}

export async function saveOperationsNotes(
  p: ReportPeriod,
  notesInput: unknown,
): Promise<StoredReport> {
  const notes = normalizeReportNotes(notesInput);
  const existing = await getOperationsReport(p);
  if (existing?.finalized_at) {
    throw new RangeError('已定稿报告不可修改点评，如需修订请先解除定稿');
  }
  if (!existing) {
    return saveOperationsDraft(p, false, notes);
  }
  const result = await queryDb(
    `UPDATE operations_reports
     SET notes = $3::jsonb
     WHERE kind = $1 AND period_key = $2 AND finalized_at IS NULL
     RETURNING document, revision, finalized_at, notes`,
    [p.kind, p.key, JSON.stringify(notes)],
  );
  const updated = mapStoredRow(result.rows[0]);
  if (!updated) throw new RangeError('已定稿报告不可修改点评，如需修订请先解除定稿');
  return updated;
}

export async function finalizeOperationsDraft(
  p: ReportPeriod,
  revision: string,
  notesInput?: unknown,
): Promise<StoredReport | null> {
  const hasNotes = notesInput !== undefined;
  const notesJson = hasNotes ? JSON.stringify(normalizeReportNotes(notesInput)) : null;
  const res = await queryDb(
    `UPDATE operations_reports
     SET finalized_at = now(),
         notes = COALESCE($4::jsonb, notes)
     WHERE kind = $1 AND period_key = $2 AND revision = $3::uuid AND finalized_at IS NULL
     RETURNING document, revision, finalized_at, notes`,
    [p.kind, p.key, revision, notesJson],
  );
  return mapStoredRow(res.rows[0]);
}

export async function unfinalizeOperationsDraft(
  p: ReportPeriod,
  revision: string,
): Promise<StoredReport | null> {
  const res = await queryDb(
    `UPDATE operations_reports
     SET finalized_at = NULL
     WHERE kind = $1 AND period_key = $2 AND revision = $3::uuid AND finalized_at IS NOT NULL
     RETURNING document, revision, finalized_at, notes`,
    [p.kind, p.key, revision],
  );
  return mapStoredRow(res.rows[0]);
}
