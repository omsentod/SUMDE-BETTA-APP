import { NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

// Edge-runtime guard for /admin/*, /tasks*, and /customer/*. Runs BEFORE the page mounts, so an
// unauthenticated user never sees a flash of protected page shells or skeletons.
// All APIs are already covered by requireAdmin / requireUser — this is defense in depth
// for the UI surface.

const SESSION_COOKIE = 'sumde-session';

function getSecret() {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error('AUTH_SECRET is not configured.');
  return new TextEncoder().encode(s);
}

async function readSession(request) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return { id: payload.sub, role: payload.role };
  } catch {
    return null;
  }
}

function resolveRedirectBase(request) {
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const hostHeader = forwardedHost || request.headers.get('host')?.split(',')[0]?.trim();
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto = forwardedProto === 'http' || forwardedProto === 'https' ? forwardedProto : 'https';

  // Pertahankan host publik yang sama dengan browser (mis. www vs non-www) agar cookie
  // & navigasi RSC tetap same-origin; fallback ke APP_URL hanya untuk host internal proxy.
  if (hostHeader && !/^(0\.0\.0\.0|127\.0\.0\.1)(:\d+)?$/i.test(hostHeader)) {
    const resolvedProto = /^(localhost)(:\d+)?$/i.test(hostHeader)
      ? (forwardedProto === 'https' ? 'https' : 'http')
      : proto;
    return `${resolvedProto}://${hostHeader}`;
  }

  return process.env.APP_URL || request.url;
}

function isInternalPath(pathname) {
  return pathname.startsWith('/admin') || pathname === '/tasks' || pathname.startsWith('/tasks/');
}

export async function middleware(request) {
  const session = await readSession(request);
  const base = resolveRedirectBase(request);
  const { pathname } = request.nextUrl;

  // 1. Guard /admin/* & /tasks*: Wajib login & role internal (bukan customer)
  if (isInternalPath(pathname)) {
    if (!session) {
      const loginUrl = new URL('/login', base);
      loginUrl.searchParams.set('next', pathname);
      return NextResponse.redirect(loginUrl);
    }

    // Pelanggan reguler (customer) dilarang mengakses panel /admin/* & /tasks*
    if (session.role === 'customer') {
      return NextResponse.redirect(new URL('/customer/dashboard', base));
    }
  }

  // 2. Guard /customer/*: Wajib login
  if (pathname.startsWith('/customer')) {
    if (!session) {
      const loginUrl = new URL('/login', base);
      loginUrl.searchParams.set('next', pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  // 3. Reverse Guard /login & /register: Jika sudah login, langsung lempar ke dashboard
  if (pathname === '/login' || pathname === '/register') {
    if (session) {
      const nextParam = request.nextUrl.searchParams.get('next');
      const isValidNext =
        nextParam &&
        /^\/[a-zA-Z0-9/\-_?=&]*$/.test(nextParam) &&
        !nextParam.startsWith('/login') &&
        !nextParam.startsWith('/register');
      const safeNext = isValidNext ? nextParam : null;
      const allowedNext =
        session.role === 'customer' && safeNext && isInternalPath(safeNext.split('?')[0])
          ? null
          : safeNext;
      const defaultDest = session.role !== 'customer' ? '/admin/dashboard' : '/customer/dashboard';
      return NextResponse.redirect(new URL(allowedNext || defaultDest, base));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/tasks', '/tasks/:path*', '/customer/:path*', '/login', '/register'],
};
