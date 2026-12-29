import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret === 'dev-secret-change-me' || secret === 'replace-with-a-long-random-secret') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('FATAL: AUTH_SECRET environment variable must be set to a secure secret in production!');
    }
    return 'dev-secret-change-me';
  }
  return secret;
}

function base64UrlToBytes(base64Url: string): Uint8Array {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = (4 - (base64.length % 4)) % 4;
  const padded = base64 + '='.repeat(pad);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

type TokenUser = {
  id: string;
  name?: string;
  userId: string;
  email?: string;
  role: 'ADMIN' | 'OPERATOR' | 'VIEWER' | 'USER';
  database?: string;
};

/**
 * Web Crypto API를 사용한 HMAC-SHA256 세션 토큰 서명 및 만료일 검증
 */
async function verifySessionToken(token: string | undefined): Promise<TokenUser | null> {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  try {
    const secret = getAuthSecret();
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const sigBytes = base64UrlToBytes(signature);
    const dataBytes = encoder.encode(encodedPayload);
    const isValid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes as unknown as BufferSource,
      dataBytes as unknown as BufferSource
    );
    if (!isValid) return null;

    const payloadBytes = base64UrlToBytes(encodedPayload);
    const payloadJson = new TextDecoder().decode(payloadBytes);
    const payload = JSON.parse(payloadJson);

    if (!payload || typeof payload.expiresAt !== 'number' || payload.expiresAt < Date.now()) {
      return null;
    }

    return payload.user as TokenUser;
  } catch {
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const host = request.headers.get('host') || '';
  const urlPort = request.nextUrl.port;
  const isAdminEnv = process.env.ADMIN_PORTAL === 'true';
  const isPort3001 = isAdminEnv || urlPort === '3001' || urlPort === '3003' || (!urlPort && (host.endsWith(':3001') || host.endsWith(':3003')));
  const isPort3000 = !isAdminEnv && (process.env.ADMIN_PORTAL === 'false' || urlPort === '3000' || urlPort === '3002' || (!urlPort && (host.endsWith(':3000') || host.endsWith(':3002'))));

  const path = request.nextUrl.pathname;

  // 0. DuksanGlobal 일회용 SSO 티켓(?sso_ticket=...) 감지 시 /api/auth/sso 엔드포인트로 즉시 위임
  if (request.nextUrl.searchParams.has('sso_ticket')) {
    const proto = (request.headers.get('x-forwarded-proto') || 'http').split(',')[0].trim();
    const externalHost = (request.headers.get('x-forwarded-host') || host || request.nextUrl.host)
      .split(',')[0]
      .trim();
    const ssoUrl = new URL('/api/auth/sso', `${proto}://${externalHost}`);
    request.nextUrl.searchParams.forEach((v, k) => ssoUrl.searchParams.set(k, v));
    return NextResponse.redirect(ssoUrl, 302);
  }

  // 1. 포트별 접근 제어 (Port Isolation)
  // Port 3000: 사용자 포털 (관리자 전용 경로 차단)
  if (isPort3000) {
    if (path.startsWith('/admin') || path.startsWith('/login')) {
      return NextResponse.redirect(new URL('/user-login', request.url));
    }
  }

  // Port 3001: 시스템 관리자 포털 (사용자 전용 경로 차단)
  if (isPort3001) {
    if (path.startsWith('/user-dashboard') || path.startsWith('/user-login')) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
  }

  // Helper functions for role-specific session retrieval
  const getAdminUser = async (): Promise<TokenUser | null> => {
    const adminToken = request.cookies.get('duksan_portal_admin_session')?.value;
    if (adminToken) {
      const u = await verifySessionToken(adminToken);
      if (u && u.role !== 'USER') return u;
    }
    const legacyToken = request.cookies.get('duksan_portal_session')?.value;
    if (legacyToken) {
      const u = await verifySessionToken(legacyToken);
      if (u && u.role !== 'USER') return u;
    }
    return null;
  };

  const getUserUser = async (): Promise<TokenUser | null> => {
    const userToken = request.cookies.get('duksan_portal_user_session')?.value;
    if (userToken) {
      const u = await verifySessionToken(userToken);
      if (u && u.role === 'USER') return u;
    }
    const legacyToken = request.cookies.get('duksan_portal_session')?.value;
    if (legacyToken) {
      const u = await verifySessionToken(legacyToken);
      if (u && u.role === 'USER') return u;
    }
    return null;
  };

  // 2. 관리자 경로 (/admin) 보호
  if (path.startsWith('/admin')) {
    const adminUser = await getAdminUser();
    if (!adminUser) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
  }

  // 3. 사용자 대시보드 (/user-dashboard) 보호
  if (path.startsWith('/user-dashboard')) {
    const userUser = await getUserUser();
    if (!userUser) {
      return NextResponse.redirect(new URL('/user-login', request.url));
    }
  }

  // 4. 이미 로그인된 상태에서 로그인 페이지 접속 시 자동 대시보드 리다이렉트
  if (path === '/login') {
    const adminUser = await getAdminUser();
    if (adminUser) {
      return NextResponse.redirect(new URL('/admin', request.url));
    }
  }

  if (path === '/user-login') {
    const userUser = await getUserUser();
    if (userUser) {
      return NextResponse.redirect(new URL('/user-dashboard', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!api|_next/static|_next/image|favicon.ico).*)',
  ],
};
