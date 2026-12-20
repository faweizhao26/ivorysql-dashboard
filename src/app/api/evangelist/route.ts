import { NextResponse } from 'next/server';
import { getDb, queryDb, withDbTransaction } from '@/lib/db';
import { getBeijingDate } from '@/lib/date';
import { getAvailableEvangelistAvatar, normalizeEvangelistAvatarUrl } from '@/lib/evangelist-avatar';
import { saveEvangelistContribution } from '@/lib/evangelist-store';
import { firstQualificationDate } from '@/lib/evangelist-milestone';

function parseProgramYear(value: unknown): number | null {
  const num = typeof value === 'string' && /^\d{4}$/.test(value) ? Number(value) : value;
  if (typeof num === 'number' && Number.isInteger(num) && num >= 2020 && num <= 2099) return num;
  return null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const participantId = searchParams.get('participant_id');
  const meta = searchParams.get('meta');
  const yearParam = searchParams.get('year');

  try {
    if (meta === 'years') {
      const result = await queryDb('SELECT DISTINCT program_year FROM evangelist_participants ORDER BY program_year DESC');
      const currentYear = Number(getBeijingDate().slice(0, 4));
      const years = Array.from(new Set([
        currentYear,
        currentYear + 1,
        2026,
        ...result.rows.map(r => Number(r.program_year)).filter(n => Number.isInteger(n)),
      ])).sort((a, b) => b - a);
      return NextResponse.json({ years }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    if (participantId) {
      if (!/^[1-9]\d*$/.test(participantId)) {
        return NextResponse.json({ error: 'Invalid participant_id' }, { status: 400 });
      }
      const contResult = await queryDb(
        'SELECT * FROM evangelist_contributions WHERE participant_id=$1 ORDER BY date DESC NULLS LAST, id DESC',
        [participantId]
      );
      const partResult = await queryDb('SELECT * FROM evangelist_participants WHERE id=$1', [participantId]);
      return NextResponse.json(
        { participant: partResult.rows[0] || null, contributions: contResult.rows },
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    const filterYear = yearParam ? parseProgramYear(yearParam) : null;
    if (yearParam && filterYear === null) {
      return NextResponse.json({ error: 'Invalid year' }, { status: 400 });
    }

    const result = await queryDb(`
      SELECT p.*, COALESCE(SUM(c.points), 0) as total_points,
        COALESCE(jsonb_agg(jsonb_build_object('date', c.date, 'points', c.points))
          FILTER (WHERE c.points IS NOT NULL), '[]'::jsonb) AS score_history
      FROM evangelist_participants p
      LEFT JOIN evangelist_contributions c ON c.participant_id = p.id
      ${filterYear !== null ? 'WHERE p.program_year = $1' : ''}
      GROUP BY p.id
      ORDER BY total_points DESC, p.name ASC
    `, filterYear !== null ? [filterYear] : undefined);
    return NextResponse.json(result.rows.map(({ score_history, ...member }) => ({
      ...member,
      program_year: Number(member.program_year ?? 2026),
      total_points: Number(member.total_points),
      first_qualified_on: firstQualificationDate(score_history),
    })), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Evangelist GET error:', error);
    return NextResponse.json({ error: '布道者数据加载失败' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // Import selected participants from a prior cohort year into a target year with 0 points
    if (body.action === 'import_year') {
      const fromYear = parseProgramYear(body.from_year);
      const toYear = parseProgramYear(body.to_year);
      if (fromYear === null || toYear === null || fromYear === toYear) {
        return NextResponse.json({ error: '请选择有效的来源年份和目标年份' }, { status: 400 });
      }
      const selectedIds = Array.isArray(body.participant_ids)
        ? body.participant_ids.filter((id: unknown): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0)
        : null;
      const imported = await withDbTransaction(async client => {
        const source = selectedIds && selectedIds.length > 0
          ? await client.query(
              'SELECT id, name, avatar_url, title, bio, joined_date FROM evangelist_participants WHERE program_year=$1 AND id = ANY($2::int[]) ORDER BY id',
              [fromYear, selectedIds]
            )
          : await client.query(
              'SELECT id, name, avatar_url, title, bio, joined_date FROM evangelist_participants WHERE program_year=$1 ORDER BY id',
              [fromYear]
            );
        const existing = await client.query('SELECT name FROM evangelist_participants WHERE program_year=$1', [toYear]);
        const existingNames = new Set(existing.rows.map(r => String(r.name).trim().toLowerCase()));
        let count = 0;
        for (const row of source.rows) {
          const normalizedName = String(row.name).trim().toLowerCase();
          if (!normalizedName || existingNames.has(normalizedName)) continue;
          existingNames.add(normalizedName);
          await client.query(
            'INSERT INTO evangelist_participants (name, avatar_url, title, bio, joined_date, program_year) VALUES ($1,$2,$3,$4,$5,$6)',
            [row.name, row.avatar_url || null, row.title || null, row.bio || null, row.joined_date || null, toYear]
          );
          count += 1;
        }
        return count;
      });
      return NextResponse.json({ success: true, imported });
    }

    // Handle participant creation
    if (typeof body.name === 'string' && body.name.trim() && !body.participant_id && !body.category) {
      let avatarUrl = normalizeEvangelistAvatarUrl(body.avatar_url);
      const programYear = parseProgramYear(body.program_year) ?? Number(getBeijingDate().slice(0, 4));
      if (!avatarUrl) {
        const members = await queryDb('SELECT id, avatar_url FROM evangelist_participants WHERE program_year=$1 ORDER BY id', [programYear]);
        avatarUrl = getAvailableEvangelistAvatar(members.rows);
      }
      const r = await queryDb(
        `INSERT INTO evangelist_participants (name, avatar_url, title, bio, joined_date, program_year) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [body.name.trim(), avatarUrl, body.title || null, body.bio || null, body.joined_date || null, programYear]
      );
      return NextResponse.json({ id: r.rows[0].id, success: true });
    }

    // Handle contribution creation
    if (body.participant_id && body.category && body.type) {
      const result = await saveEvangelistContribution({ ...body, id: undefined });
      return NextResponse.json({ ...result, success: true });
    }

    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : undefined }, { status: error instanceof RangeError ? 400 : 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();

    // Update participant
    if (body.id && typeof body.name === 'string' && body.name.trim()) {
      const participantId = Number(body.id);
      if (!Number.isInteger(participantId) || participantId <= 0) {
        return NextResponse.json({ error: 'Invalid participant id' }, { status: 400 });
      }
      const avatarUrl = normalizeEvangelistAvatarUrl(body.avatar_url);
      await queryDb(
        `UPDATE evangelist_participants SET name=$2, avatar_url=CASE WHEN $7 THEN $3 ELSE avatar_url END, title=$4, bio=$5, joined_date=$6 WHERE id=$1`,
        [participantId, body.name.trim(), avatarUrl, body.title || null, body.bio || null, body.joined_date || null, Object.hasOwn(body, 'avatar_url')]
      );
      return NextResponse.json({ success: true });
    }

    // Update contribution
    if (body.id && body.category) {
      await saveEvangelistContribution(body);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : undefined }, { status: error instanceof RangeError ? 400 : 500 });
  }
}

export async function DELETE(request: Request) {
  const pool = getDb();
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const type = searchParams.get('type');
  if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });
  if (!/^[1-9]\d*$/.test(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });

  try {
    if (type === 'contribution') {
      await pool.query('DELETE FROM evangelist_contributions WHERE id=$1', [id]);
    } else {
      await pool.query('DELETE FROM evangelist_participants WHERE id=$1', [id]);
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : undefined }, { status: 500 });
  }
}
