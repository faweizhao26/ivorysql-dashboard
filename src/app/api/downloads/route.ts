import { NextResponse } from 'next/server';
import { getDownloadSummary } from '@/lib/download-stats';

const CACHE_TTL_MS = 5 * 60 * 1000;
let cached: { value: Awaited<ReturnType<typeof getDownloadSummary>>; expiresAt: number } | null = null;

export async function GET(request?: Request) {
  try {
    const forceRefresh = request ? new URL(request.url).searchParams.get('refresh') === '1' : false;
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      return NextResponse.json(cached.value, {
        status: 200,
        headers: { 'Cache-Control': 'private, max-age=300' },
      });
    }

    const result = await getDownloadSummary();
    if (!result.partial) {
      cached = { value: result, expiresAt: Date.now() + CACHE_TTL_MS };
    }
    return NextResponse.json(result, {
      status: result.partial ? 502 : 200,
      headers: result.partial ? { 'Cache-Control': 'no-store' } : { 'Cache-Control': 'private, max-age=300' },
    });
  } catch (error) {
    console.error('Download statistics error:', error);
    return NextResponse.json({ error: '下载统计暂时不可用' }, { status: 502 });
  }
}
