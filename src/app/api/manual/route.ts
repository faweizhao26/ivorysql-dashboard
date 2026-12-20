import { NextResponse } from 'next/server';
import { getBeijingDate, shiftDate } from '@/lib/date';
import { getManualData, queryDb } from '@/lib/db';
import { buildManualWrite, isDataCategory, metricsByCategory } from '@/lib/manual-data';

function expandStatsRows(
  category: 'social' | 'article',
  rows: Record<string, unknown>[],
) {
  const metricDefs = metricsByCategory[category];
  const entries: Array<{ date: string; category: string; platform: string; metric: string; value: number }> = [];
  for (const row of rows) {
    const date = String(row.date || '');
    const platform = String(row.platform || '');
    let added = 0;
    for (const def of metricDefs) {
      const raw = row[def.value];
      const num = typeof raw === 'number' ? raw : Number(raw);
      if (Number.isFinite(num) && num > 0) {
        entries.push({ date, category, platform, metric: def.value, value: num });
        added += 1;
      }
    }
    if (added === 0 && metricDefs.length > 0) {
      entries.push({ date, category, platform, metric: metricDefs[0].value, value: 0 });
    }
  }
  return entries;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const category = searchParams.get('category') ?? undefined;
  const daysText = searchParams.get('days') ?? '90';
  const days = Number(daysText);
  if ((category !== undefined && !isDataCategory(category)) ||
      !/^\d+$/.test(daysText) || !Number.isSafeInteger(days) || days < 1 || days > 3650) {
    return NextResponse.json({ error: 'Invalid category or days; days must be an integer from 1 to 3650' }, { status: 400 });
  }

  try {
    if (category === 'social' || category === 'article') {
      const since = shiftDate(getBeijingDate(), -days);
      const table = category === 'social' ? 'social_stats' : 'article_stats';
      const result = await queryDb(
        `SELECT * FROM ${table} WHERE date >= $1 ORDER BY date DESC, updated_at DESC LIMIT 50`,
        [since],
      );
      return NextResponse.json(expandStatsRows(category, result.rows as Record<string, unknown>[]));
    }
    const data = await getManualData(category, days);
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error fetching manual data:', error);
    return NextResponse.json({ error: 'Failed to fetch data' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let write: ReturnType<typeof buildManualWrite>;
  try {
    write = buildManualWrite(await request.json());
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof RangeError ? error.message : 'Invalid JSON body' },
      { status: 400 }
    );
  }

  try {
    await queryDb(write.text, write.values);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error saving manual data:', error);
    return NextResponse.json({ error: 'Failed to save data' }, { status: 500 });
  }
}
