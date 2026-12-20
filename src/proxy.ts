import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getAccessTokenSecret, readAccessToken, timingSafeEqual } from '@/lib/auth';
import { isMachineSyncAuthorized } from '@/lib/browser-sync-auth.mjs';

const STATIC_PATTERN = /\.(js|css|png|ico|svg|woff2?|map|json|txt)$/;

function isCronRequest(request: NextRequest, pathname: string): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false;
  const isScheduledGet = request.method === 'GET'
    && (/^\/api\/(github|itpub|csdn|cnblogs|modb|sf|events)\/sync$/.test(pathname) || pathname === '/api/reports/schedule');
  const isBrowserImport = request.method === 'POST'
    && pathname === '/api/browser-content/sync';
  if (!isScheduledGet && !isBrowserImport) return false;

  const authHeader = request.headers.get('authorization');
  const secretHeader = request.headers.get('x-cron-secret');
  return (authHeader !== null && timingSafeEqual(authHeader, `Bearer ${cronSecret}`))
    || (secretHeader !== null && timingSafeEqual(secretHeader, cronSecret));
}

export function requiresAdminMutation(pathname: string, method: string): boolean {
  if (method === 'GET' || method === 'HEAD') return false;
  return pathname.startsWith('/api/articles')
    || pathname.startsWith('/api/events')
    || pathname.startsWith('/api/evangelist')
    || pathname.startsWith('/api/manual')
    || pathname.startsWith('/api/reminders');
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (pathname.startsWith('/_next/') || pathname.startsWith('/favicon') || (!pathname.startsWith('/api/') && STATIC_PATTERN.test(pathname))) {
    return NextResponse.next();
  }

  if (pathname === '/auth' || ['/api/auth/login', '/api/auth/check', '/api/auth/logout'].includes(pathname)) {
    return NextResponse.next();
  }

  if (isCronRequest(request, pathname)) {
    return NextResponse.next();
  }

  if (pathname === '/api/browser-content/sync'
    && (request.method === 'GET' || request.method === 'POST')
    && await isMachineSyncAuthorized(request.headers.get('authorization'), process.env.ADMIN_PASSWORD, process.env.CRON_SECRET)) {
    return NextResponse.next();
  }

  const accessPassword = process.env.ACCESS_PASSWORD;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!accessPassword || !adminPassword) {
    console.error('WARNING: ACCESS_PASSWORD or ADMIN_PASSWORD not set. Auth enabled but unavailable.');
    if (pathname.startsWith('/api')) {
      return NextResponse.json({ error: 'Server auth not configured' }, { status: 503 });
    }
    return NextResponse.redirect(new URL('/auth?error=server_not_configured', request.url));
  }

  const accessCookie = request.cookies.get('access_level');
  const accessLevel = await readAccessToken(
    accessCookie?.value,
    getAccessTokenSecret(accessPassword, adminPassword, process.env.VIEWER_PASSWORD)
  );

  if (accessLevel === 'admin') {
    return NextResponse.next();
  }

  if (accessLevel === 'evangelist') {
    if (pathname === '/evangelist' || pathname === '/evangelist/') return NextResponse.next();
    if (pathname === '/api/evangelist' && (request.method === 'GET' || request.method === 'HEAD')) return NextResponse.next();
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: '该密码仅可查看布道者数据', code: 'ACCESS_DENIED' }, { status: 403 });
    }
    return NextResponse.redirect(new URL('/evangelist', request.url));
  }

  if (accessLevel === 'viewer') {
    const normalizedPath = pathname.replace(/\/$/, '');
    if ((request.method === 'GET' || request.method === 'HEAD') && (normalizedPath === '/api/reminders' || normalizedPath === '/api/manual')) {
      return NextResponse.json({ error: '仅管理员可查看后台配置与录入记录' }, { status: 403 });
    }
    if (pathname === '/api/reports' || pathname.startsWith('/api/reports/') || pathname === '/api/content/calendar' || pathname.startsWith('/api/content/calendar/')) {
      return NextResponse.json({ error: 'Unauthorized - Admin access required' }, { status: 403 });
    }
    if (pathname.startsWith('/admin') || pathname === '/reports' || pathname.startsWith('/reports/')) {
      return NextResponse.redirect(new URL('/auth?error=admin_required', request.url));
    }
    if (requiresAdminMutation(pathname, request.method)) {
      return NextResponse.json({ error: 'Unauthorized - Admin access required' }, { status: 401 });
    }
    if (/^\/api\/(github|itpub|csdn|cnblogs|juejin|modb|sf|browser-content|events)\/sync/.test(pathname)) {
      return NextResponse.json({ error: 'Unauthorized - Admin access required' }, { status: 401 });
    }
    return NextResponse.next();
  }

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: '登录已失效，请重新登录', code: 'AUTH_REQUIRED' }, { status: 401 });
  }
  const loginUrl = new URL('/auth', request.url);
  loginUrl.searchParams.set('redirect', pathname + request.nextUrl.search);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
