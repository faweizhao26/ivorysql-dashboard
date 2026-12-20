import { NextResponse } from 'next/server';
import { getDownloadSummary } from '@/lib/download-stats';
import { eventAccess } from '@/lib/event-access';

const CACHE_TTL_MS = 5 * 60 * 1000;
let cached: { value: Awaited<ReturnType<typeof getDownloadSummary>>; expiresAt: number } | null = null;

export async function GET(request?: Request) {
  try {
    const forceRefresh = request ? new URL(request.url).searchParams.get('refresh') === '1' : false;
    if (forceRefresh && await eventAccess() !== 'admin') {
      return NextResponse.json({ error: '仅管理员可强制刷新下载缓存' }, { status: 403 });
    }
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      const remainingSeconds = Math.max(1, Math.floor((cached.expiresAt - Date.now()) / 1000));
      return NextResponse.json(cached.value, {
        status: 200,
        headers: { 'Cache-Control': `private, max-age=${remainingSeconds}` },
      });
    }

    const result = await getDownloadSummary();
    if (!result.partial) {
      cached = { value: result, expiresAt: Date.now() + CACHE_TTL_MS };
    } else if (forceRefresh) {
      cached = null;
    }
    return NextResponse.json(result, {
      status: result.partial ? 502 : 200,
      headers: result.partial ? { 'Cache-Control': 'no-store' } : { 'Cache-Control': 'private, max-age=300' },
    });
  } catch (error) {
    if (request && new URL(request.url).searchParams.get('refresh') === '1') {
      cached = null;
    }
    console.error('Download statistics error:', error);
    return NextResponse.json({ error: '下载统计暂时不可用' }, { status: 502 });
  }
}
