import { shiftDate } from '../date';
import { PUBLIC_EVENT_STAGES } from '../event-workspace';
import { getToday, query } from './client';

export interface ActivityEvent {
  id?: number;
  event_name: string;
  event_date: string;
  event_type: string;
  location?: string;
  venue?: string;
  participants: number;
  registrations: number;
  online_viewers: number;
  collected_data: string | Record<string, unknown>;
  description?: string;
  url?: string;
  source_url?: string;
  updated_at?: string;
}

export interface ActivityEventParsed extends Omit<ActivityEvent, 'collected_data'> {
  collected_data: Record<string, unknown>;
}

export interface ActivityEventListOptions {
  page: number;
  pageSize: number;
  year?: string;
  type?: string;
  search?: string;
  includeInternal?: boolean;
}

export interface ActivityEventListItem extends ActivityEventParsed {
  material_counts: Record<string, number>;
  material_total: number;
}

export interface ActivityEventTotals {
  events: number;
  participants: number;
  registrations: number;
  online_viewers: number;
}

function parseCollectedData(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object') return value as Record<string, unknown>;
  try {
    return JSON.parse(typeof value === 'string' ? value : '{}');
  } catch {
    return {};
  }
}

function buildActivityEventFilters(options: ActivityEventListOptions) {
  const clauses: string[] = [];
  const values: unknown[] = [];
  if (!options.includeInternal) {
    values.push(PUBLIC_EVENT_STAGES);
    clauses.push(`COALESCE(e.collected_data::jsonb->'workspace'->>'visibility','public') = 'public'
      AND COALESCE(e.collected_data::jsonb->'workspace'->>'status','recorded') = ANY($1::text[])
      AND e.event_date <> ''`);
  }
  if (options.year) {
    values.push(options.year);
    clauses.push(`LEFT(e.event_date, 4) = $${values.length}`);
  }
  if (options.type) {
    values.push(options.type);
    clauses.push(`e.event_type = $${values.length}`);
  }
  if (options.search) {
    values.push(`%${options.search}%`);
    clauses.push(`(e.event_name ILIKE $${values.length} OR e.location ILIKE $${values.length} OR e.venue ILIKE $${values.length} OR e.description ILIKE $${values.length})`);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

export async function getPagedActivityEvents(options: ActivityEventListOptions): Promise<{
  items: ActivityEventListItem[];
  total: number;
  facets: { years: string[]; types: string[] };
  totals: ActivityEventTotals;
}> {
  const { where, values } = buildActivityEventFilters(options);
  const pageValues = [...values, options.pageSize, (options.page - 1) * options.pageSize];
  const [itemsResult, totalsResult, yearsResult, typesResult] = await Promise.all([
    query(`
      SELECT e.*,
        COALESCE(m.material_counts, '{}'::jsonb) AS material_counts,
        COALESCE(m.material_total, 0)::integer AS material_total
      FROM activity_events e
      LEFT JOIN (
        SELECT event_id,
          jsonb_object_agg(material_type, type_count) AS material_counts,
          SUM(type_count)::integer AS material_total
        FROM (
          SELECT event_id, material_type, COUNT(*)::integer AS type_count
          FROM activity_materials
          GROUP BY event_id, material_type
        ) grouped_materials
        GROUP BY event_id
      ) m ON m.event_id = e.id
      ${where}
      ORDER BY e.event_date DESC, e.id DESC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}
    `, pageValues),
    query(`
      SELECT COUNT(*)::integer AS events,
        COALESCE(SUM(e.participants), 0)::integer AS participants,
        COALESCE(SUM(e.registrations), 0)::integer AS registrations,
        COALESCE(SUM(e.online_viewers), 0)::integer AS online_viewers
      FROM activity_events e ${where}
    `, values),
    query(`SELECT DISTINCT LEFT(event_date, 4) AS value FROM activity_events WHERE event_date <> '' ORDER BY value DESC`),
    query(`SELECT DISTINCT event_type AS value FROM activity_events WHERE event_type <> '' ORDER BY value ASC`),
  ]);

  const totals = totalsResult.rows[0] || { events: 0, participants: 0, registrations: 0, online_viewers: 0 };
  return {
    items: itemsResult.rows.map(row => ({
      ...row,
      collected_data: parseCollectedData(row.collected_data),
      material_counts: row.material_counts || {},
      material_total: Number(row.material_total || 0),
    })),
    total: Number(totals.events || 0),
    facets: {
      years: yearsResult.rows.map(row => String(row.value)),
      types: typesResult.rows.map(row => String(row.value)),
    },
    totals: {
      events: Number(totals.events || 0),
      participants: Number(totals.participants || 0),
      registrations: Number(totals.registrations || 0),
      online_viewers: Number(totals.online_viewers || 0),
    },
  };
}

export async function saveActivityEvent(event: ActivityEvent): Promise<number> {
  const result = await query(`
    INSERT INTO activity_events 
    (event_name, event_date, event_type, location, venue, participants, registrations, online_viewers, collected_data, description, url)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id
  `, [
    event.event_name,
    event.event_date,
    event.event_type,
    event.location || null,
    event.venue || null,
    event.participants || 0,
    event.registrations || 0,
    event.online_viewers || 0,
    typeof event.collected_data === 'string' ? event.collected_data : JSON.stringify(event.collected_data || {}),
    event.description || null,
    event.url || null
  ]);
  return Number(result.rows[0].id);
}

export async function updateActivityEvent(id: number, event: Partial<ActivityEvent>): Promise<void> {
  const fields: string[] = [];
  const values: unknown[] = [];
  
  if (event.event_name !== undefined) { fields.push('event_name = $' + (fields.length + 1)); values.push(event.event_name); }
  if (event.event_date !== undefined) { fields.push('event_date = $' + (fields.length + 1)); values.push(event.event_date); }
  if (event.event_type !== undefined) { fields.push('event_type = $' + (fields.length + 1)); values.push(event.event_type); }
  if (event.location !== undefined) { fields.push('location = $' + (fields.length + 1)); values.push(event.location); }
  if (event.venue !== undefined) { fields.push('venue = $' + (fields.length + 1)); values.push(event.venue); }
  if (event.participants !== undefined) { fields.push('participants = $' + (fields.length + 1)); values.push(event.participants); }
  if (event.registrations !== undefined) { fields.push('registrations = $' + (fields.length + 1)); values.push(event.registrations); }
  if (event.online_viewers !== undefined) { fields.push('online_viewers = $' + (fields.length + 1)); values.push(event.online_viewers); }
  if (event.collected_data !== undefined) { fields.push('collected_data = $' + (fields.length + 1)); values.push(typeof event.collected_data === 'string' ? event.collected_data : JSON.stringify(event.collected_data)); }
  if (event.description !== undefined) { fields.push('description = $' + (fields.length + 1)); values.push(event.description); }
  if (event.url !== undefined) { fields.push('url = $' + (fields.length + 1)); values.push(event.url); }
  
  if (fields.length === 0) return;
  
  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);
  await query(`UPDATE activity_events SET ${fields.join(', ')} WHERE id = $${values.length}`, values);
}

export async function deleteActivityEvent(id: number): Promise<void> {
  await query('DELETE FROM activity_events WHERE id = $1', [id]);
}

export async function getActivityEvents(days: number = 365): Promise<ActivityEventParsed[]> {
  const since = shiftDate(getToday(), -days);
  const result = await query(
    'SELECT * FROM activity_events WHERE event_date >= $1 ORDER BY event_date DESC',
    [since]
  );
  return result.rows.map(row => ({
    ...row,
    collected_data: parseCollectedData(row.collected_data)
  }));
}

export async function getActivityEventsByDateRange(startDate: string, endDate: string): Promise<ActivityEventParsed[]> {
  const result = await query(
    'SELECT * FROM activity_events WHERE event_date >= $1 AND event_date <= $2 ORDER BY event_date DESC',
    [startDate, endDate]
  );
  return result.rows.map(row => ({
    ...row,
    collected_data: parseCollectedData(row.collected_data)
  }));
}

export async function getAllActivityEvents(): Promise<ActivityEventParsed[]> {
  const result = await query('SELECT * FROM activity_events ORDER BY event_date DESC');
  return result.rows.map(row => ({
    ...row,
    collected_data: parseCollectedData(row.collected_data)
  }));
}

export async function getActivityEventById(id: number): Promise<ActivityEventParsed | null> {
  const result = await query('SELECT * FROM activity_events WHERE id = $1', [id]);
  if (!result.rows[0]) return null;
  const row = result.rows[0];
  return {
    ...row,
    collected_data: parseCollectedData(row.collected_data)
  };
}

export async function getActivityMaterialCounts(eventId: number): Promise<Record<string, number>> {
  const result = await query(
    `SELECT material_type, COUNT(*)::integer AS count
     FROM activity_materials WHERE event_id = $1 GROUP BY material_type`,
    [eventId],
  );
  return Object.fromEntries(result.rows.map(row => [row.material_type, Number(row.count)]));
}
