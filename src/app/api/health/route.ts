import { NextResponse } from 'next/server';
import { getLatestSocialStats } from '@/lib/db';

export async function GET() {
  try {
    const data = await getLatestSocialStats();
    return NextResponse.json({ ok: true, count: data.length });
  } catch (error) {
    console.error('Health check failed:', error);
    return NextResponse.json({ ok: false, error: 'Database unavailable' }, { status: 500 });
  }
}
