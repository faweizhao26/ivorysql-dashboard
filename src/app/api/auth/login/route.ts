import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ACCESS_TOKEN_MAX_AGE_SECONDS, createAccessToken, getAccessTokenSecret, resolvePasswordAccess } from '@/lib/auth';

const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX_FAILURES = 10;
const failedAttempts = new Map<string, number[]>();

function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || request.headers.get('x-real-ip')?.trim() || 'unknown';
}

function recentFailures(key: string, now: number): number[] {
  const list = (failedAttempts.get(key) || []).filter(ts => now - ts < RATE_LIMIT_WINDOW_MS);
  if (list.length === 0) failedAttempts.delete(key);
  else failedAttempts.set(key, list);
  return list;
}

function recordFailure(key: string, now: number) {
  if (failedAttempts.size > 500) {
    for (const [k, list] of failedAttempts) {
      if (!list.some(ts => now - ts < RATE_LIMIT_WINDOW_MS)) failedAttempts.delete(k);
    }
  }
  const list = recentFailures(key, now);
  list.push(now);
  failedAttempts.set(key, list);
}

export async function POST(request: Request) {
  try {
    const now = Date.now();
    const key = clientKey(request);
    if (recentFailures(key, now).length >= RATE_LIMIT_MAX_FAILURES) {
      return NextResponse.json({ error: '尝试次数过多，请 5 分钟后再试' }, { status: 429 });
    }

    const { password } = await request.json();

    const accessPassword = process.env.ACCESS_PASSWORD;
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!accessPassword || !adminPassword) {
      return NextResponse.json({ error: 'Server not configured' }, { status: 500 });
    }

    const viewerPassword = process.env.VIEWER_PASSWORD;
    const secret = getAccessTokenSecret(accessPassword, adminPassword, viewerPassword);
    const level = resolvePasswordAccess(password, { accessPassword, adminPassword, viewerPassword });
    if (level) {
      failedAttempts.delete(key);
      const cookieStore = await cookies();
      cookieStore.set('access_level', await createAccessToken(level, secret), {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: ACCESS_TOKEN_MAX_AGE_SECONDS
      });
      return NextResponse.json({ level, message: 'Access granted' });
    }

    recordFailure(key, now);
    return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }
}
