import { NextResponse } from 'next/server';
import { getLatestSyncStatus } from '@/lib/sync-runs';
import { eventAccess } from '@/lib/event-access';

export async function GET() {
  try {
    const isAdmin = (await eventAccess()) === 'admin';
    const rawPlatforms = await getLatestSyncStatus();
    const platforms = isAdmin
      ? rawPlatforms
      : rawPlatforms.map(p => ({ ...p, error_message: null }));
    return NextResponse.json(
      { platforms },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('Error fetching sync status:', error);
    return NextResponse.json({ error: 'Failed to fetch sync status' }, { status: 500 });
  }
}
